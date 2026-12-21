import { defaultConfigManager } from '../../core/ConfigManager.js';
import { canMeleeAttackTarget } from '../../lib/CollisionUtils.js';
import { shortestAngleDiff } from '../../lib/MathUtils.js';

/**
 * Steers and evaluates role-specific Pirate AI (Escape, Combat, Looting, Guarding, Invasion).
 */
export function stepPirateAI(
  pirate,
  dt,
  {
    raidPhase,
    playerPos,
    obstacles = [],
    peers = [],
    boatPos,
    getFloorY = null,
    lootTargets = [],
    onStealLoot = null,
    attackRangeOverride = 0,
    cameraPos = null,
    zombies = [],
  }
) {
  pirate.fenceAttackEvent = null;
  if (pirate.mixer) pirate.mixer.update(dt);

  if (pirate.flashTimer > 0) {
    pirate.flashTimer = Math.max(0, pirate.flashTimer - dt);
    const emissiveHex = pirate.flashTimer > 0 ? 0xff4500 : 0x000000;
    for (const m of pirate.hitMeshes) {
      if (m.material?.emissive) m.material.emissive.setHex(emissiveHex);
    }
  }

  if (pirate.dead) {
    pirate.deathTimer -= dt;
    if (pirate.deathTimer <= 0) pirate.readyToRemove = true;
    return { playerDamage: 0 };
  }

  if (pirate.hpGroup?.visible && cameraPos) {
    pirate.hpGroup.lookAt(cameraPos);
  }

  if (pirate.knockback.lengthSq() > 0.01) {
    pirate.mesh.position.x += pirate.knockback.x * dt;
    pirate.mesh.position.z += pirate.knockback.z * dt;
    pirate.knockback.multiplyScalar(Math.max(0, 1 - dt * 10));
  }

  if (pirate.attackCooldown > 0) pirate.attackCooldown = Math.max(0, pirate.attackCooldown - dt);
  if (pirate.lootCooldown > 0) pirate.lootCooldown = Math.max(0, pirate.lootCooldown - dt);

  const oceanLevel = Number(defaultConfigManager.get('world', 'oceanLevel', -0.26));
  const curY = pirate.mesh.position.y;
  const rawFloorY = getFloorY ? getFloorY(pirate.mesh.position.x, pirate.mesh.position.z, curY) : 0;
  // Prevent pirates from snapping straight up onto the Watchtower deck without climbing the North stairs
  const floorY = rawFloorY - curY > 0.95 ? curY : rawFloorY;
  pirate.inSwimWater = floorY < oceanLevel - 0.68;
  pirate._swimClock = (pirate._swimClock || 0) + dt;
  if (pirate.inSwimWater) {
    pirate.mesh.position.y = oceanLevel - 0.92 + Math.sin(pirate._swimClock * 3.2) * 0.035;
  } else {
    pirate.mesh.position.y = Math.max(oceanLevel - 0.68, floorY);
  }

  // Escape back to home boat cleanly
  if (raidPhase === 'Escape' || pirate.returningLoot) {
    pirate.aiState = 'Escape';
    const distToBoat = Math.hypot(boatPos.x - pirate.mesh.position.x, boatPos.z - pirate.mesh.position.z);
    if (distToBoat <= 2.4) {
      pirate.boarded = true;
      return { playerDamage: 0 };
    }
    pirate._moveTowardPoint(boatPos.x, boatPos.z, dt, obstacles, peers, 1.08);
    return { playerDamage: 0 };
  }

  const dxP = playerPos.x - pirate.mesh.position.x;
  const dzP = playerPos.z - pirate.mesh.position.z;
  const distP = Math.hypot(dxP, dzP);
  const meleeReach = Math.max(pirate.attackRange, attackRangeOverride || 0);
  const hasLootCapacity = pirate.roleSpec.carryCapacity && pirate.carriedTotal < pirate.roleSpec.carryCapacity;

  let nearestZombie = null;
  let nearestZombieDist = Infinity;
  for (const z of zombies) {
    if (!z || z.dead || !z.mesh) continue;
    const d = Math.hypot(z.mesh.position.x - pirate.mesh.position.x, z.mesh.position.z - pirate.mesh.position.z);
    if (d < nearestZombieDist) {
      nearestZombieDist = d;
      nearestZombie = z;
    }
  }

  // Attack nearby Zombies directly with cutlass
  if (nearestZombie && nearestZombieDist <= Math.max(pirate.attackRange, 1.95)) {
    pirate.aiState = 'Combat';
    const dxZ = nearestZombie.mesh.position.x - pirate.mesh.position.x;
    const dzZ = nearestZombie.mesh.position.z - pirate.mesh.position.z;
    const faceYaw = Math.atan2(-dxZ, -dzZ);
    pirate.yaw += shortestAngleDiff(pirate.yaw, faceYaw) * Math.min(1, dt * 12);
    pirate.mesh.rotation.y = pirate.yaw;
    if (pirate.attackCooldown <= 0) {
      pirate.attackCooldown = 1.1;
      pirate._playState('Attack', 0.1, true);
      const zHit = nearestZombie.takeDamage?.(pirate.damage, false, pirate.mesh.position);
      if (zHit?.killed) {
        return {
          playerDamage: 0,
          killedZombie: { x: nearestZombie.mesh.position.x, z: nearestZombie.mesh.position.z },
        };
      }
    }
    return { playerDamage: 0 };
  }

  // Close-quarters melee combat against Player (blocked across solid walls/fences/high elevation)
  if (distP <= meleeReach) {
    if (!pirate._wasInMeleeRange) {
      pirate._wasInMeleeRange = true;
      pirate.attackCooldown = Math.max(pirate.attackCooldown, 0.32);
    }
    const faceYaw = Math.atan2(-dxP, -dzP);
    pirate.yaw += shortestAngleDiff(pirate.yaw, faceYaw) * Math.min(1, dt * 12);
    pirate.mesh.rotation.y = pirate.yaw;

    const meleeCheck = canMeleeAttackTarget(pirate.mesh.position, playerPos, 2.25, obstacles);
    if (meleeCheck.allowed) {
      pirate.aiState = 'Combat';
      if (pirate.attackCooldown <= 0) {
        pirate.attackCooldown = 1.25;
        pirate._playState('Attack', 0.1, true);
        return { playerDamage: pirate.damage };
      }
      return { playerDamage: 0 };
    }
    if (meleeCheck.blockingObstacle?.fenceId) {
      pirate.aiState = 'Combat';
      if (pirate.attackCooldown <= 0) {
        pirate.attackCooldown = 1.3;
        pirate._playState('Attack', 0.1, true);
        pirate.fenceAttackEvent = {
          fenceId: meleeCheck.blockingObstacle.fenceId,
          damage: Math.round(pirate.damage * 1.4),
        };
      }
      return { playerDamage: 0 };
    }
    if (meleeCheck.verticalBlocked) {
      pirate.aiState = 'Combat';
      pirate._playState(pirate.inSwimWater && pirate.actions?.Swim ? 'Swim' : 'Idle', 0.2);
      return { playerDamage: 0 };
    }
  } else {
    pirate._wasInMeleeRange = false;
  }

  // Pursue detected Zombies if nearby (or closer than Player)
  const zAggroRange = pirate.role === 'looter' ? 8.5 : Math.min(pirate.detectRange, 20);
  if (nearestZombie && nearestZombieDist <= zAggroRange && (nearestZombieDist < distP + 1.5 || distP > meleeReach + 2.5)) {
    pirate.aiState = 'Combat';
    const blockedFenceId = pirate._moveTowardPoint(
      nearestZombie.mesh.position.x,
      nearestZombie.mesh.position.z,
      dt,
      obstacles,
      peers,
      1.08
    );
    if (blockedFenceId && pirate.attackCooldown <= 0) {
      pirate.attackCooldown = 1.25;
      pirate._playState('Attack', 0.1, true);
      pirate.fenceAttackEvent = { fenceId: blockedFenceId, damage: Math.round(pirate.damage * 1.35) };
    }
    return { playerDamage: 0 };
  }

  // Looter steals from Silo, Crops, or Drops
  if (pirate.role === 'looter' && hasLootCapacity && lootTargets.length > 0 && distP > 5.5) {
    pirate.aiState = 'Looting';
    let best = lootTargets[0];
    let bestDistSq = Infinity;
    for (const lt of lootTargets) {
      const dSq = (lt.x - pirate.mesh.position.x) ** 2 + (lt.z - pirate.mesh.position.z) ** 2;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        best = lt;
      }
    }
    if (bestDistSq <= 2.4 * 2.4) {
      pirate._playState(pirate.inSwimWater && pirate.actions?.Swim ? 'Swim' : 'Idle', 0.15);
      if (pirate.inSwimWater && pirate.actions?.Swim) {
        pirate.actions.Swim.timeScale = 0.55;
      }
      if (pirate.lootCooldown <= 0 && onStealLoot) {
        pirate.lootCooldown = 2.6;
        const stolen = onStealLoot(pirate, best);
        if (stolen > 0) {
          pirate._playState('Celebrate', 0.1, true);
          if (pirate.carriedTotal >= (pirate.roleSpec.carryCapacity || 5)) {
            pirate.returningLoot = true;
          }
        }
      }
    } else {
      const blockedFenceId = pirate._moveTowardPoint(best.x, best.z, dt, obstacles, peers, 1.0);
      if (blockedFenceId && pirate.attackCooldown <= 0) {
        pirate.attackCooldown = 1.4;
        pirate._playState('Attack', 0.1, true);
        pirate.fenceAttackEvent = { fenceId: blockedFenceId, damage: Math.round(pirate.damage * 1.1) };
      }
    }
    return { playerDamage: 0 };
  }

  // Guard sticks near nearest active Looter unless Player closes within 12m
  if (pirate.role === 'guard' && distP > 12) {
    const activeLooter = peers.find((p) => !p.dead && p.role === 'looter' && !p.boarded);
    if (activeLooter) {
      pirate.aiState = 'Guarding';
      const dLooter = Math.hypot(
        activeLooter.mesh.position.x - pirate.mesh.position.x,
        activeLooter.mesh.position.z - pirate.mesh.position.z
      );
      if (dLooter > 3.2) {
        pirate._moveTowardPoint(activeLooter.mesh.position.x, activeLooter.mesh.position.z, dt, obstacles, peers, 0.95);
      } else {
        pirate._playState(pirate.inSwimWater && pirate.actions?.Swim ? 'Swim' : 'Idle', 0.2);
        if (pirate.inSwimWater && pirate.actions?.Swim) {
          pirate.actions.Swim.timeScale = 0.55;
        }
      }
      return { playerDamage: 0 };
    }
  }

  // Fighter, Captain, Scout, or alerted Guard engage Player (steer to Watchtower North stairs if player is on tower deck)
  let targetX = distP <= pirate.detectRange || pirate.health < pirate.maxHealth ? playerPos.x : 0;
  let targetZ = distP <= pirate.detectRange || pirate.health < pirate.maxHealth ? playerPos.z : 0;
  const onTowerSpot = Math.abs(targetX - -7.5) <= 2.3 && Math.abs(targetZ - 18.8) <= 2.3 && playerPos.y > floorY + 1.5;
  if (onTowerSpot && pirate.mesh.position.z > 14.0 && pirate.mesh.position.y < 1.5) {
    targetX = -7.5;
    targetZ = 13.5;
  }
  pirate.aiState = distP <= pirate.detectRange ? 'Combat' : 'Invasion';
  const blockedFenceId = pirate._moveTowardPoint(
    targetX,
    targetZ,
    dt,
    obstacles,
    peers,
    pirate.aiState === 'Combat' ? 1.05 : 0.92
  );
  if (blockedFenceId && pirate.attackCooldown <= 0) {
    pirate.attackCooldown = 1.3;
    pirate._playState('Attack', 0.1, true);
    pirate.fenceAttackEvent = { fenceId: blockedFenceId, damage: Math.round(pirate.damage * 1.4) };
  }

  return { playerDamage: 0 };
}

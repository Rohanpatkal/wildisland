import * as THREE from 'three';
import { ObjectPool } from '../../lib/ObjectPool.js';

/**
 * Creates a shared ObjectPool for airborne ship cannonball meshes.
 */
export function createCannonballPool(scene, geo, mat) {
  return new ObjectPool({
    create: () => {
      const mesh = new THREE.Mesh(geo, mat);
      mesh.visible = false;
      return mesh;
    },
    reset: (mesh) => {
      mesh.visible = false;
      mesh.position.set(0, 0, 0);
      scene?.remove?.(mesh);
    },
    initialSize: 6,
    maxSize: 32,
  });
}

/**
 * Updates active cannonballs, resolves splash/fence impacts cleanly, and releases expired projectiles.
 */
export function updateCannonballs(
  dt,
  { scene, cannonballs, cannonMeshes, cannonballPool, world, playerPos, oceanLevel, resultOut }
) {
  for (let i = cannonballs.length - 1; i >= 0; i -= 1) {
    const cb = cannonballs[i];
    cb.life -= dt;
    cb.vel.y -= cb.grav * dt;
    cb.pos.addScaledVector(cb.vel, dt);

    if (!cannonMeshes[i]) {
      const m = cannonballPool.acquire();
      m.visible = true;
      scene?.add?.(m);
      cannonMeshes[i] = m;
    }
    cannonMeshes[i].position.copy(cb.pos);

    const floorY = world?.getFloorY ? world.getFloorY(cb.pos.x, cb.pos.z) : 0;
    if (cb.pos.y <= Math.max(oceanLevel, floorY) || cb.life <= 0) {
      resultOut.cannonExplosion = true;
      if (playerPos) {
        const dist = Math.hypot(playerPos.x - cb.pos.x, playerPos.z - cb.pos.z);
        if (dist <= cb.radius) {
          const factor = Math.max(0.35, 1 - dist / cb.radius);
          resultOut.playerDamage += Math.round(cb.damage * factor);
        }
      }
      const hitFence = world?.findNearestFence?.({ x: cb.pos.x, z: cb.pos.z }, cb.radius);
      if (hitFence) {
        const fRes = world.damageFence(hitFence.id, 30);
        if (fRes?.damaged) resultOut.fenceHit = true;
        if (fRes?.destroyed) resultOut.fenceDestroyed = true;
      }
      cannonballPool.release(cannonMeshes[i]);
      cannonMeshes.splice(i, 1);
      cannonballs.splice(i, 1);
    }
  }
}

export function findNearestPirate(pirates, pos, maxDist = 2.6) {
  let best = null;
  let bestDSq = maxDist * maxDist;
  for (const p of pirates) {
    if (p.dead) continue;
    const dx = p.mesh.position.x - pos.x;
    const dz = p.mesh.position.z - pos.z;
    const dSq = dx * dx + dz * dz;
    if (dSq <= bestDSq) {
      bestDSq = dSq;
      best = p;
    }
  }
  return best;
}

export function damagePiratesInRadius(pirates, centerPos, radius = 3.5, maxDamage = 120, knockVec = new THREE.Vector3()) {
  let hits = 0;
  let kills = 0;
  for (const p of pirates) {
    if (p.dead) continue;
    const dx = p.mesh.position.x - centerPos.x;
    const dz = p.mesh.position.z - centerPos.z;
    const d = Math.hypot(dx, dz);
    if (d <= radius) {
      const dmg = Math.round(maxDamage * Math.max(0.35, 1 - d / radius));
      knockVec.set(dx, 0, dz);
      const res = p.takeDamage(dmg, false, knockVec);
      if (res.damage > 0) hits += 1;
      if (res.killed) kills += 1;
    }
  }
  return { hits, kills };
}

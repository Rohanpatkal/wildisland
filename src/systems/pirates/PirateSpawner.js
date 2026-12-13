import { Pirate } from '../../entities/Pirate.js';

function randInt(min, max) {
  return min + Math.floor(Math.random() * (max - min + 1));
}

/**
 * Picks open West/South/North beaches cleanly avoiding East volcano cone/bridge.
 */
export function pickApproachAngle(world) {
  const candidates = [2.45, 3.35, -2.35, 1.55, -1.65];
  const angle = candidates[Math.floor(Math.random() * candidates.length)];
  const jitter = (Math.random() - 0.5) * 0.35;
  const finalAngle = angle + jitter;
  const coastR = world?.getCoastRadiusAt ? world.getCoastRadiusAt(finalAngle) : 27;
  return { finalAngle, coastR };
}

/**
 * Spawns landing pirate crew along the shoreline with faction tiers, cutlasses, and Captain role.
 */
export function spawnLandingCrew({ scene, assets, ship, faction, world, piratesOut, nextNetIdRef, difficulty = null }) {
  if (!ship || !faction) return;
  const count = randInt(faction.crewCount[0], faction.crewCount[1]);
  const origin = ship.getLandingPoint();
  const shore = ship.shorePos;

  for (let i = 0; i < count; i += 1) {
    let role;
    if (i === 0 && faction.rolesPool.includes('captain')) {
      role = 'captain';
    } else {
      const pool = faction.rolesPool.filter((r) => r !== 'captain');
      role = pool[i % pool.length] || 'fighter';
    }

    const spreadAngle = ship.approachAngle + ((i - (count - 1) * 0.5) * 0.14);
    const landR = Math.max(12, Math.hypot(shore.x, shore.z) - 2.6 - (i % 2) * 1.2);
    const sx = Math.cos(spreadAngle) * landR || origin.x;
    const sz = Math.sin(spreadAngle) * landR || origin.z;
    const sy = world?.getFloorY ? world.getFloorY(sx, sz) : 0;

    const inst = assets?.createInstance('pirate') || { model: null, animations: [] };
    const cutlass = assets?.clone('cutlass') || null;
    const pirate = new Pirate(sx, sz, inst.model, inst.animations, sy, {
      netId: nextNetIdRef.value++,
      role,
      faction,
      cutlassModel: cutlass,
      difficulty,
    });
    scene?.add?.(pirate.mesh);
    piratesOut.push(pirate);
  }
}

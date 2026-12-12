import { STORAGE_SPOT } from '../../entities/FarmStorage.js';

function randInt(min, max) {
  return min + Math.floor(Math.random() * (max - min + 1));
}

/**
 * Builds island loot targets (Grain Silo storage, ripe stage-3 crops, and dropped resources).
 * Supports Map-backed `farm.plots` cleanly via `.values()`.
 */
export function buildLootTargets(storage, farm, world, storageSpot = STORAGE_SPOT) {
  const targets = [];

  if (storage && storage.getTotalStored() > 0) {
    targets.push({ kind: 'storage', x: storageSpot.x, z: storageSpot.z });
  }

  if (farm?.plots) {
    const plotValues = farm.plots instanceof Map ? farm.plots.values() : farm.plots;
    for (const plot of plotValues) {
      if (plot && plot.stage === 3) {
        targets.push({ kind: 'crop', x: plot.x, z: plot.z, plot });
      }
    }
  }

  if (world?.drops) {
    for (const drop of world.drops) {
      if (!drop.collected && ['crop', 'wood', 'stone', 'gold'].includes(drop.itemId)) {
        targets.push({ kind: 'drop', x: drop.mesh.position.x, z: drop.mesh.position.z, drop });
      }
    }
  }

  return targets;
}

/**
 * Resolves a pirate stealing from Silo storage, ripe farm crops, or island drops.
 */
export function handlePirateSteal({ pirate, target, storage, farm, world, faction, stolenTotal, stolenByType }) {
  if (!faction || stolenTotal >= faction.maxLootSteal) {
    return { qty: 0, itemId: null, alert: null };
  }

  let itemId = null;
  let qty = 0;

  if (target.kind === 'storage' && storage) {
    for (const id of ['gold', 'crop', 'wood', 'stone']) {
      const taken = storage.takeDirect(id, 2);
      if (taken > 0) {
        itemId = id;
        qty = taken;
        break;
      }
    }
  } else if (target.kind === 'crop' && target.plot && target.plot.stage === 3) {
    target.plot.stage = 1;
    target.plot.growth = 0;
    target.plot.meshDirty = true;
    farm?._refreshPlotVisual?.(target.plot);
    itemId = 'crop';
    qty = 1;
  } else if (target.kind === 'drop' && target.drop && !target.drop.collected && world) {
    itemId = target.drop.itemId;
    qty = target.drop.count;
    target.drop.collected = true;
    world.scene?.remove?.(target.drop.mesh);
  }

  if (qty > 0 && itemId) {
    pirate.carriedLoot[itemId] = (pirate.carriedLoot[itemId] || 0) + qty;
    pirate.carriedTotal += qty;
    if (stolenByType) {
      stolenByType[itemId] = (stolenByType[itemId] || 0) + qty;
    }
    return {
      qty,
      itemId,
      alert: `⚠️ ${faction.name} stole ${qty}x ${itemId}! Stop them before they escape!`,
    };
  }

  return { qty: 0, itemId: null, alert: null };
}

/**
 * Rolls defeat supply chest rewards for a defeated pirate faction.
 */
export function rollRewards(faction) {
  const rw = faction?.rewards || {};
  const out = { coins: 0, items: {}, blueprint: rw.blueprint || null };
  if (Array.isArray(rw.coins)) out.coins = randInt(rw.coins[0], rw.coins[1]);
  for (const key of ['wood', 'stone', 'gold', 'crop']) {
    if (Array.isArray(rw[key])) {
      out.items[key] = randInt(rw[key][0], rw[key][1]);
    }
  }
  for (const fixedKey of ['ammo556', 'ammo9', 'medkit']) {
    if (rw[fixedKey] > 0) out.items[fixedKey] = rw[fixedKey];
  }
  return out;
}

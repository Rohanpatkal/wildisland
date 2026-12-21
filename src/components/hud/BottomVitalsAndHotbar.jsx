import React from 'react';
import { defaultUIStore, useUISlice } from '../../ui/UIStore.js';
import { SlotButton } from '../common/SlotButton.jsx';
import { ItemIcon } from '../common/ItemIcon.jsx';

const BOOST_SEGMENTS = [
  { id: 'boost-seg-1', min: 0, max: 20, cls: 'seg-1' },
  { id: 'boost-seg-2', min: 20, max: 60, cls: 'seg-2' },
  { id: 'boost-seg-3', min: 60, max: 90, cls: 'seg-3' },
  { id: 'boost-seg-4', min: 90, max: 100, cls: 'seg-4' },
];

/**
 * Bottom-center PUBG vitals bars (Oxygen, Boost Energy, Health) + 9-slot Hotbar.
 */
export function BottomVitalsAndHotbar() {
  const vitals = useUISlice('vitals');
  const inv = useUISlice('inventory');
  const save = useUISlice('save');
  const actions = defaultUIStore.actions;

  if (!save.hasActiveWorld) return null;

  const hp = Math.round(vitals.health);
  const en = Math.round(vitals.energy);
  const hpPct = Math.max(0, Math.min(100, (vitals.health / Math.max(1, vitals.maxHealth)) * 100));
  const enPct = Math.max(0, Math.min(100, (vitals.energy / Math.max(1, vitals.maxEnergy)) * 100));
  const ox = Math.round(vitals.oxygen);
  const oxPct = Math.max(0, Math.min(100, (vitals.oxygen / Math.max(1, vitals.maxOxygen)) * 100));
  const arm = Math.round(vitals.armor || 0);
  const armMax = Math.max(0, Math.round(vitals.maxArmor || 0));
  const armLv = Math.max(0, Math.round(vitals.armorLevel || 0));
  const armPct = armMax > 0 ? Math.max(0, Math.min(100, (arm / armMax) * 100)) : 0;

  let boostLabel = '⚡ BOOST';
  let boostSpeed = false;
  if (vitals.boostTier >= 4) {
    boostLabel = '⚡ T4 +10% SPD';
    boostSpeed = true;
  } else if (vitals.boostTier === 3) {
    boostLabel = '⚡ T3 +6% SPD';
    boostSpeed = true;
  } else if (vitals.boostTier >= 1) {
    boostLabel = `⚡ BOOST T${vitals.boostTier}`;
  }

  return (
    <section className="bottom-hud" aria-label="Player vitals and hotbar">
      <div className="pubg-vitals">
        <div className="boost-row" id="oxygen-row" hidden={!vitals.showOxygen}>
          <span className="boost-badge is-oxygen">O2</span>
          <div
            className="pubg-boost-track"
            id="oxygen-progressbar"
            role="progressbar"
            aria-label="Underwater Oxygen"
            aria-valuemin={0}
            aria-valuemax={vitals.maxOxygen}
            aria-valuenow={ox}
          >
            <div
              className={`pubg-oxygen-fill${oxPct <= 25 ? ' is-low' : ''}`}
              id="oxygen-fill"
              style={{ width: `${oxPct}%` }}
            />
          </div>
          <span className="vital-num" id="oxygen-text">
            {ox}
          </span>
        </div>

        <div className="boost-row" id="armor-row" hidden={armMax <= 0 || arm <= 0}>
          <span className="boost-badge is-armor" id="armor-badge">
            🛡️ LV {armLv}
          </span>
          <div
            className="pubg-boost-track"
            id="armor-progressbar"
            role="progressbar"
            aria-label="Armor Vest Durability"
            aria-valuemin={0}
            aria-valuemax={armMax || 100}
            aria-valuenow={arm}
          >
            <div className="pubg-armor-fill" id="armor-fill" style={{ width: `${armPct}%` }} />
          </div>
          <span className="vital-num" id="armor-text">
            {arm}
          </span>
        </div>

        <div className="boost-row">
          <span className={`boost-badge${boostSpeed ? ' is-speed' : ''}`} id="boost-badge">
            {boostLabel}
          </span>
          <div
            className="pubg-boost-track"
            id="energy-progressbar"
            role="progressbar"
            aria-label="Boost Energy"
            aria-valuemin={0}
            aria-valuemax={vitals.maxEnergy}
            aria-valuenow={en}
          >
            {BOOST_SEGMENTS.map((seg) => {
              const span = seg.max - seg.min;
              const pct = Math.max(0, Math.min(100, ((enPct - seg.min) / span) * 100));
              return (
                <div key={seg.id} className={`boost-segment ${seg.cls}`}>
                  <div className="boost-seg-fill" id={seg.id} style={{ width: `${pct}%` }} />
                </div>
              );
            })}
          </div>
          <span className="vital-num" id="energy-text">
            {en}
          </span>
        </div>

        <div
          className={`pubg-health-track${hpPct <= 35 ? ' is-dark-text-off' : ''}`}
          id="health-progressbar"
          role="progressbar"
          aria-label="Health"
          aria-valuemin={0}
          aria-valuemax={vitals.maxHealth}
          aria-valuenow={hp}
        >
          <div className="pubg-health-ghost" id="health-ghost" style={{ width: `${hpPct}%` }} />
          <div
            className={`pubg-health-fill${hpPct <= 50 && hpPct > 25 ? ' is-warn' : ''}${hpPct <= 25 ? ' is-critical' : ''}`}
            id="health-fill"
            style={{ width: `${hpPct}%` }}
          />
          <div className="pubg-cap-marker" title="Bandage / First Aid 75% Healing Cap" />
          <span className="pubg-health-label">
            <span>+</span>
            <span id="health-text">
              {hp} / {vitals.maxHealth}
            </span>
          </span>
        </div>
      </div>

      <div id="selected-item-label" className="selected-item-caption" hidden={!inv.selectedLabel}>
        {(() => {
          const sel = inv.slots[inv.selectedSlot];
          if (!sel) return inv.selectedLabel;
          const sid = sel.id || sel.meta?.id;
          const meta = sel.meta;
          if (!meta) return inv.selectedLabel;
          const waterSuffix =
            meta.maxWater > 0 ? ` (${sel.water ?? meta.maxWater}/${meta.maxWater})` : '';
          return (
            <>
              <ItemIcon itemId={sid} icon={meta.icon} size="1.15em" /> {meta.name}
              {waterSuffix}
            </>
          );
        })()}
      </div>
      <div className="hotbar-row">
        <button
          id="hotbar-prev-btn"
          className="hotbar-cycle-btn"
          type="button"
          aria-label="Previous hotbar slot"
          onClick={() =>
            actions.onSelectHotbarSlot?.((inv.selectedSlot - 1 + inv.hotbarSize) % inv.hotbarSize)
          }
        >
          ◀
        </button>
        <div className="hotbar" id="hotbar" role="toolbar" aria-label="Hotbar">
          {Array.from({ length: inv.hotbarSize }, (_, i) => (
            <SlotButton
              key={i}
              index={i}
              entry={inv.slots[i]}
              keyHint={String(i + 1)}
              selected={i === inv.selectedSlot}
              onClick={(slot) => actions.onSelectHotbarSlot?.(slot)}
            />
          ))}
        </div>
        <button
          id="hotbar-next-btn"
          className="hotbar-cycle-btn"
          type="button"
          aria-label="Next hotbar slot"
          onClick={() => actions.onSelectHotbarSlot?.((inv.selectedSlot + 1) % inv.hotbarSize)}
        >
          ▶
        </button>
      </div>
    </section>
  );
}

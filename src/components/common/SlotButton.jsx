import React from 'react';
import { ItemIcon } from './ItemIcon.jsx';

/**
 * Reusable inventory / hotbar / storage item slot tile.
 */
export function SlotButton({
  index,
  entry,
  keyHint = '',
  selected = false,
  picked = false,
  dragSource = false,
  dragTarget = false,
  onClick,
  onPointerDown,
}) {
  const classNames = ['inv-slot'];
  if (selected) classNames.push('is-selected');
  if (picked) classNames.push('is-picked');
  if (dragSource) classNames.push('is-drag-source');
  if (dragTarget) classNames.push('is-drop-target');

  const hasWaterLimit = Boolean(entry?.meta?.maxWater);
  const waterCur = hasWaterLimit ? (entry.water ?? entry.meta.maxWater) : 0;
  const slotLabel = entry?.meta?.name
    ? hasWaterLimit
      ? `${entry.meta.name} (${waterCur}/${entry.meta.maxWater} water)`
      : `${entry.meta.name}${entry.count > 1 ? ` x${entry.count}` : ''}`
    : `Empty slot ${index + 1}`;

  return (
    <button
      type="button"
      data-slot-index={index}
      className={classNames.join(' ')}
      title={slotLabel}
      aria-label={slotLabel}
      onPointerDown={(e) => onPointerDown?.(index, e)}
      onClick={(e) => onClick?.(index, e)}
    >
      {keyHint ? <span className="slot-key">{keyHint}</span> : null}
      {entry?.meta ? (
        <>
          <span className="slot-icon">
            <ItemIcon itemId={entry.id || entry.meta.id} icon={entry.meta.icon} />
          </span>
          {hasWaterLimit ? (
            <span className={`slot-count slot-water${waterCur <= 0 ? ' is-empty' : ''}`}>
              {waterCur}/{entry.meta.maxWater}
            </span>
          ) : entry.count > 1 ? (
            <span className="slot-count">{entry.count}</span>
          ) : null}
        </>
      ) : null}
    </button>
  );
}

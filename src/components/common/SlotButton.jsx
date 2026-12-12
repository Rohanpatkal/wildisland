import React from 'react';

/**
 * Reusable inventory / hotbar / storage item slot tile.
 */
export function SlotButton({
  index,
  entry,
  keyHint = '',
  selected = false,
  picked = false,
  onClick,
}) {
  const classNames = ['inv-slot'];
  if (selected) classNames.push('is-selected');
  if (picked) classNames.push('is-picked');

  const slotLabel = entry?.meta?.name
    ? `${entry.meta.name}${entry.count > 1 ? ` x${entry.count}` : ''}`
    : `Empty slot ${index + 1}`;

  return (
    <button
      type="button"
      className={classNames.join(' ')}
      title={slotLabel}
      aria-label={slotLabel}
      onClick={() => onClick?.(index)}
    >
      {keyHint ? <span className="slot-key">{keyHint}</span> : null}
      {entry?.meta ? (
        <>
          <span className="slot-icon">{entry.meta.icon}</span>
          {entry.count > 1 ? <span className="slot-count">{entry.count}</span> : null}
        </>
      ) : null}
    </button>
  );
}

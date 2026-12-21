import React from 'react';
import { ITEM_SVG_SHAPES } from '../../lib/ItemSvgShapes.js';

/**
 * Renders crisp custom 32x32 vector SVG icons for fences, tools, weapons,
 * resources, seeds, machinery, and medical consumables, with emoji fallback.
 */
export function ItemIcon({ itemId, icon, size = '1em', className = '' }) {
  const shapes = ITEM_SVG_SHAPES[itemId];
  if (shapes) {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 32 32"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={className || undefined}
        aria-hidden="true"
        style={{ display: 'inline-block', verticalAlign: 'middle' }}
      >
        {shapes.map(([Tag, props], idx) => (
          <Tag key={idx} {...props} />
        ))}
      </svg>
    );
  }
  return <>{icon}</>;
}

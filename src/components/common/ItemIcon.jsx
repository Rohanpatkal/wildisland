import React from 'react';

/**
 * Renders an item icon, using a custom SVG for tools without a faithful emoji (e.g. Farming Hoe).
 */
export function ItemIcon({ itemId, icon, size = '1em' }) {
  if (itemId === 'hoe') {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 32 32"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        style={{ display: 'inline-block', verticalAlign: 'middle' }}
      >
        {/* Wooden handle */}
        <path
          d="M6.5 25.5L21.5 10.5"
          stroke="#b47b44"
          strokeWidth="3.4"
          strokeLinecap="round"
        />
        <path
          d="M6.5 25.5L21.5 10.5"
          stroke="#7c4a21"
          strokeWidth="1.2"
          strokeLinecap="round"
        />
        {/* Metal collar / socket */}
        <circle cx="21.5" cy="10.5" r="2.1" fill="#64748b" stroke="#334155" strokeWidth="1" />
        {/* Curved steel hoe blade */}
        <path
          d="M17.5 6.5L23 12L26.5 17.5L22.5 18.8L18.8 13L15.8 8.2Z"
          fill="#cbd5e1"
          stroke="#475569"
          strokeWidth="1.3"
          strokeLinejoin="round"
        />
        {/* Sharp edge highlight */}
        <path d="M22.8 18.2L26 17.2" stroke="#f8fafc" strokeWidth="1.2" strokeLinecap="round" />
      </svg>
    );
  }
  return <>{icon}</>;
}

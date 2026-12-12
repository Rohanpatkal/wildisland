import React from 'react';

/**
 * Accessible overlay dialog wrapper shared across WildLand modals.
 */
export function Modal({
  id,
  className = 'overlay',
  panelClassName = 'panel',
  titleId,
  open,
  children,
}) {
  if (!open) return null;

  return (
    <div id={id} className={className} role="dialog" aria-modal="true" aria-labelledby={titleId}>
      <div className={panelClassName}>{children}</div>
    </div>
  );
}

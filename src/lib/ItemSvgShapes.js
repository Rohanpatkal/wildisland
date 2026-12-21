/**
 * Shared 32x32 vector SVG primitive descriptors for all WildLand items, fences,
 * tools, weapons, resources, machinery, and consumables.
 * Rendered by both React <ItemIcon /> and StorePreview SVG badges.
 */

const h = (tag, props) => [tag, props];

export const ITEM_SVG_SHAPES = {
  fence: [
    // Left vertical fence post (with chamfered top)
    h('polygon', { points: '5,7 8,4 11,7 11,28 5,28', fill: '#a16207', stroke: '#451a03', strokeWidth: '1.2', strokeLinejoin: 'round' }),
    h('rect', { x: '6.3', y: '8', width: '1.6', height: '19', rx: '0.6', fill: '#ca8a04', opacity: '0.65' }),
    // Right vertical fence post
    h('polygon', { points: '21,7 24,4 27,7 27,28 21,28', fill: '#a16207', stroke: '#451a03', strokeWidth: '1.2', strokeLinejoin: 'round' }),
    h('rect', { x: '22.3', y: '8', width: '1.6', height: '19', rx: '0.6', fill: '#ca8a04', opacity: '0.65' }),
    // Upper horizontal cross-rail
    h('rect', { x: '2.5', y: '10.5', width: '27', height: '4.4', rx: '1', fill: '#d97706', stroke: '#451a03', strokeWidth: '1.2' }),
    h('line', { x1: '4', y1: '12', x2: '28', y2: '12', stroke: '#fbbf24', strokeWidth: '0.9', opacity: '0.7' }),
    // Lower horizontal cross-rail
    h('rect', { x: '2.5', y: '19', width: '27', height: '4.4', rx: '1', fill: '#b45309', stroke: '#451a03', strokeWidth: '1.2' }),
    h('line', { x1: '4', y1: '20.5', x2: '28', y2: '20.5', stroke: '#f59e0b', strokeWidth: '0.9', opacity: '0.6' }),
    // Iron bolt studs
    h('circle', { cx: '8', cy: '12.7', r: '0.95', fill: '#cbd5e1' }),
    h('circle', { cx: '24', cy: '12.7', r: '0.95', fill: '#cbd5e1' }),
    h('circle', { cx: '8', cy: '21.2', r: '0.95', fill: '#cbd5e1' }),
    h('circle', { cx: '24', cy: '21.2', r: '0.95', fill: '#cbd5e1' }),
  ],

  hoe: [
    h('path', { d: 'M6.5 25.5L21.5 10.5', stroke: '#b47b44', strokeWidth: '3.4', strokeLinecap: 'round' }),
    h('path', { d: 'M6.5 25.5L21.5 10.5', stroke: '#7c4a21', strokeWidth: '1.2', strokeLinecap: 'round' }),
    h('circle', { cx: '21.5', cy: '10.5', r: '2.1', fill: '#64748b', stroke: '#334155', strokeWidth: '1' }),
    h('path', { d: 'M17.5 6.5L23 12L26.5 17.5L22.5 18.8L18.8 13L15.8 8.2Z', fill: '#cbd5e1', stroke: '#475569', strokeWidth: '1.3', strokeLinejoin: 'round' }),
    h('path', { d: 'M22.8 18.2L26 17.2', stroke: '#f8fafc', strokeWidth: '1.2', strokeLinecap: 'round' }),
  ],

  axe: [
    h('path', { d: 'M6.5 26L22 10.5', stroke: '#9a6234', strokeWidth: '3.5', strokeLinecap: 'round' }),
    h('path', { d: 'M17 7.5L24.5 6.5C26.5 9.8 26.8 14 24 17.2L19 13.5Z', fill: '#cbd5e1', stroke: '#334155', strokeWidth: '1.3', strokeLinejoin: 'round' }),
    h('path', { d: 'M24.2 7.5C25.8 10.4 25.8 13.8 23.6 16.5', stroke: '#f8fafc', strokeWidth: '1.3', strokeLinecap: 'round' }),
    h('rect', { x: '17.6', y: '9.5', width: '4.2', height: '3.2', rx: '0.8', transform: 'rotate(-45 19.7 11.1)', fill: '#64748b', stroke: '#334155', strokeWidth: '1' }),
  ],

  pickaxe: [
    h('path', { d: 'M6.5 25.5L22 10', stroke: '#9a6234', strokeWidth: '3.4', strokeLinecap: 'round' }),
    h('path', { d: 'M12.5 5.5C18.5 5.2 24.5 9 26.8 18.5L23.6 17.6C21.8 12.2 18.6 9.6 13.6 8.5Z', fill: '#cbd5e1', stroke: '#334155', strokeWidth: '1.3', strokeLinejoin: 'round' }),
    h('rect', { x: '19.5', y: '8.5', width: '4', height: '3.6', rx: '0.8', transform: 'rotate(-45 21.5 10.3)', fill: '#64748b', stroke: '#1e293b', strokeWidth: '1' }),
    h('path', { d: 'M14 6.5C18.5 7 22 9.5 24.8 16', stroke: '#f8fafc', strokeWidth: '1', strokeLinecap: 'round' }),
  ],

  hammer: [
    h('path', { d: 'M7 25.5L20 12.5', stroke: '#a16207', strokeWidth: '3.4', strokeLinecap: 'round' }),
    h('rect', { x: '15.2', y: '5.5', width: '11', height: '6.2', rx: '1.4', transform: 'rotate(45 20.7 8.6)', fill: '#94a3b8', stroke: '#1e293b', strokeWidth: '1.3' }),
    h('line', { x1: '18.5', y1: '6.5', x2: '24.5', y2: '12.5', stroke: '#e2e8f0', strokeWidth: '1.1', strokeLinecap: 'round' }),
  ],

  sickle: [
    h('path', { d: 'M7.5 25.5L13 20', stroke: '#92400e', strokeWidth: '3.4', strokeLinecap: 'round' }),
    h('circle', { cx: '13.5', cy: '19.5', r: '1.8', fill: '#64748b', stroke: '#334155', strokeWidth: '1' }),
    h('path', { d: 'M13.5 18.2C10.5 11.5 15.5 5.2 25 6.8C20 9 18 13.8 16 18.2Z', fill: '#e2e8f0', stroke: '#334155', strokeWidth: '1.3', strokeLinejoin: 'round' }),
    h('path', { d: 'M15.5 11.5C17.2 8.8 20 7.6 23.2 7.4', stroke: '#ffffff', strokeWidth: '1', strokeLinecap: 'round' }),
  ],

  wateringcan: [
    h('path', { d: 'M9 12.5C9 7.8 14.5 7 17.5 11', stroke: '#0284c7', strokeWidth: '2.4', fill: 'none', strokeLinecap: 'round' }),
    h('rect', { x: '11', y: '12', width: '12.5', height: '12', rx: '2.2', fill: '#38bdf8', stroke: '#0369a1', strokeWidth: '1.4' }),
    h('path', { d: 'M11 16L4.5 11.5L5.8 9.6L11.5 13.8', fill: '#38bdf8', stroke: '#0369a1', strokeWidth: '1.2', strokeLinejoin: 'round' }),
    h('circle', { cx: '4.6', cy: '10.4', r: '1.9', fill: '#bae6fd', stroke: '#0369a1', strokeWidth: '1' }),
    h('path', { d: 'M17.2 15.2C17.2 15.2 15.2 18 15.2 19.3A2 2 0 0 0 19.2 19.3C19.2 18 17.2 15.2 17.2 15.2Z', fill: '#e0f2fe' }),
  ],

  rifle: [
    h('polygon', { points: '3,16 8,14.5 8,19.5 3.5,20.5', fill: '#334155', stroke: '#0f172a', strokeWidth: '1.1' }),
    h('rect', { x: '8', y: '13.5', width: '13', height: '4.2', rx: '0.8', fill: '#475569', stroke: '#0f172a', strokeWidth: '1.2' }),
    h('rect', { x: '21', y: '14.5', width: '8', height: '1.8', rx: '0.6', fill: '#94a3b8', stroke: '#1e293b', strokeWidth: '1' }),
    h('rect', { x: '11.5', y: '11', width: '6', height: '2.2', rx: '0.5', fill: '#0f172a' }),
    h('polygon', { points: '15.5,17.7 18.2,17.7 17.4,24 14.8,23.6', fill: '#64748b', stroke: '#0f172a', strokeWidth: '1' }),
    h('polygon', { points: '10.5,17.7 12.6,17.7 11.4,22.2 9.4,21.8', fill: '#1e293b' }),
  ],

  pistol: [
    h('rect', { x: '7', y: '10', width: '17', height: '4.8', rx: '1.2', fill: '#64748b', stroke: '#0f172a', strokeWidth: '1.3' }),
    h('rect', { x: '9', y: '14.8', width: '11', height: '2.4', fill: '#334155' }),
    h('polygon', { points: '8.5,14.8 13,14.8 11.2,24.5 6.8,24', fill: '#475569', stroke: '#0f172a', strokeWidth: '1.2' }),
    h('path', { d: 'M13.5 16.5C15.5 16.5 16.2 19 14.2 19.8H12', stroke: '#1e293b', strokeWidth: '1.2', fill: 'none' }),
    h('rect', { x: '19.5', y: '8.7', width: '2.2', height: '1.3', fill: '#facc15' }),
  ],

  ammo556: [
    h('rect', { x: '6', y: '13', width: '4.5', height: '14', rx: '0.8', fill: '#eab308', stroke: '#713f12', strokeWidth: '1.1' }),
    h('polygon', { points: '6,13 8.25,5.5 10.5,13', fill: '#f97316', stroke: '#713f12', strokeWidth: '1.1' }),
    h('rect', { x: '13.7', y: '12', width: '4.6', height: '15', rx: '0.8', fill: '#facc15', stroke: '#713f12', strokeWidth: '1.1' }),
    h('polygon', { points: '13.7,12 16,4.5 18.3,12', fill: '#ea580c', stroke: '#713f12', strokeWidth: '1.1' }),
    h('rect', { x: '21.5', y: '13', width: '4.5', height: '14', rx: '0.8', fill: '#eab308', stroke: '#713f12', strokeWidth: '1.1' }),
    h('polygon', { points: '21.5,13 23.75,5.5 26,13', fill: '#f97316', stroke: '#713f12', strokeWidth: '1.1' }),
  ],

  ammo9: [
    h('rect', { x: '7.5', y: '14', width: '6.5', height: '13', rx: '1', fill: '#fbbf24', stroke: '#78350f', strokeWidth: '1.2' }),
    h('path', { d: 'M7.5 14C7.5 9.5 14 9.5 14 14Z', fill: '#d97706', stroke: '#78350f', strokeWidth: '1.2' }),
    h('rect', { x: '18', y: '14', width: '6.5', height: '13', rx: '1', fill: '#fbbf24', stroke: '#78350f', strokeWidth: '1.2' }),
    h('path', { d: 'M18 14C18 9.5 24.5 9.5 24.5 14Z', fill: '#d97706', stroke: '#78350f', strokeWidth: '1.2' }),
  ],

  wood: [
    h('rect', { x: '5', y: '14.5', width: '21', height: '9.5', rx: '2', fill: '#92400e', stroke: '#451a03', strokeWidth: '1.3' }),
    h('ellipse', { cx: '25.5', cy: '19.2', rx: '3', ry: '4.7', fill: '#fde68a', stroke: '#78350f', strokeWidth: '1.2' }),
    h('rect', { x: '7.5', y: '8', width: '17', height: '8', rx: '2', fill: '#b45309', stroke: '#451a03', strokeWidth: '1.3' }),
    h('ellipse', { cx: '24', cy: '12', rx: '2.6', ry: '4', fill: '#fef3c7', stroke: '#78350f', strokeWidth: '1.1' }),
    h('line', { x1: '8', y1: '19', x2: '20', y2: '19', stroke: '#451a03', strokeWidth: '1', opacity: '0.55' }),
  ],

  stone: [
    h('polygon', { points: '5,23 9,10 18,7 26,13 27,23 16,26', fill: '#94a3b8', stroke: '#334155', strokeWidth: '1.4', strokeLinejoin: 'round' }),
    h('polygon', { points: '9,10 18,7 17,16 7,17', fill: '#cbd5e1' }),
    h('polygon', { points: '17,16 26,13 27,23 16,26', fill: '#64748b' }),
  ],

  gold: [
    h('polygon', { points: '6,23 10,11 19,8 26,15 24,24 13,26', fill: '#facc15', stroke: '#854d0e', strokeWidth: '1.4', strokeLinejoin: 'round' }),
    h('polygon', { points: '10,11 19,8 17,17 9,16', fill: '#fef08a' }),
    h('path', { d: 'M24 5V9M22 7H26', stroke: '#fef9c3', strokeWidth: '1.6', strokeLinecap: 'round' }),
  ],

  crop: [
    h('path', { d: 'M16 27V11', stroke: '#ca8a04', strokeWidth: '2.4', strokeLinecap: 'round' }),
    h('path', { d: 'M12 26L15 13M20 26L17 13', stroke: '#eab308', strokeWidth: '2', strokeLinecap: 'round' }),
    h('ellipse', { cx: '16', cy: '8.5', rx: '2.6', ry: '4.4', fill: '#facc15', stroke: '#854d0e', strokeWidth: '1' }),
    h('ellipse', { cx: '11.5', cy: '11.5', rx: '2.2', ry: '3.8', transform: 'rotate(-25 11.5 11.5)', fill: '#eab308', stroke: '#854d0e', strokeWidth: '1' }),
    h('ellipse', { cx: '20.5', cy: '11.5', rx: '2.2', ry: '3.8', transform: 'rotate(25 20.5 11.5)', fill: '#eab308', stroke: '#854d0e', strokeWidth: '1' }),
    h('rect', { x: '11.5', y: '20.5', width: '9', height: '2.6', rx: '1', fill: '#b45309' }),
  ],

  wheatseed: [
    h('path', { d: 'M9 11L12.5 6H19.5L23 11L25 25C25 26.5 23.5 27.5 21 27.5H11C8.5 27.5 7 26.5 7 25Z', fill: '#d97706', stroke: '#78350f', strokeWidth: '1.3', strokeLinejoin: 'round' }),
    h('path', { d: 'M11 10.5H21', stroke: '#92400e', strokeWidth: '2', strokeLinecap: 'round' }),
    h('ellipse', { cx: '16', cy: '18.5', rx: '2.4', ry: '4', fill: '#fef08a', stroke: '#854d0e', strokeWidth: '1' }),
    h('circle', { cx: '12.5', cy: '21.5', r: '1.4', fill: '#fde047' }),
    h('circle', { cx: '19.5', cy: '21.5', r: '1.4', fill: '#fde047' }),
  ],

  sapling: [
    h('rect', { x: '14.5', y: '20', width: '3', height: '7', rx: '0.8', fill: '#78350f' }),
    h('polygon', { points: '16,4.5 8.5,14.5 23.5,14.5', fill: '#22c55e', stroke: '#14532d', strokeWidth: '1.2', strokeLinejoin: 'round' }),
    h('polygon', { points: '16,10 6.5,21.5 25.5,21.5', fill: '#16a34a', stroke: '#14532d', strokeWidth: '1.2', strokeLinejoin: 'round' }),
    h('ellipse', { cx: '16', cy: '27', rx: '5.5', ry: '2', fill: '#92400e' }),
  ],

  decostone: [
    h('polygon', { points: '4.5,24 7,16 14,14.5 18,24', fill: '#94a3b8', stroke: '#334155', strokeWidth: '1.2', strokeLinejoin: 'round' }),
    h('polygon', { points: '14,25 17,12 25,11 28,24', fill: '#cbd5e1', stroke: '#334155', strokeWidth: '1.2', strokeLinejoin: 'round' }),
    h('circle', { cx: '12', cy: '24', r: '3.2', fill: '#64748b', stroke: '#334155', strokeWidth: '1.1' }),
  ],

  sandcollector: [
    // Chimney + steam
    h('rect', { x: '17.5', y: '4.5', width: '3.8', height: '6', rx: '0.6', fill: '#475569', stroke: '#1e293b', strokeWidth: '1' }),
    // Wooden frame + furnace drum
    h('rect', { x: '13.5', y: '10', width: '10.5', height: '12', rx: '1.6', fill: '#64748b', stroke: '#1e293b', strokeWidth: '1.2' }),
    h('rect', { x: '16', y: '13', width: '5', height: '4.5', rx: '0.8', fill: '#f97316', stroke: '#fef08a', strokeWidth: '0.9' }),
    // Underwater scoop & conveyor arm
    h('path', { d: 'M4.5 23.5L13.5 13.5', stroke: '#b45309', strokeWidth: '3.4', strokeLinecap: 'round' }),
    h('rect', { x: '3', y: '21.5', width: '4.8', height: '4.2', rx: '1', fill: '#94a3b8', stroke: '#334155', strokeWidth: '1' }),
    // Drive gear + sand mound
    h('circle', { cx: '14', cy: '16.5', r: '3.1', fill: '#cbd5e1', stroke: '#334155', strokeWidth: '1.1' }),
    h('polygon', { points: '22,26.5 26,20.5 30,26.5', fill: '#fde047', stroke: '#ca8a04', strokeWidth: '1' }),
  ],

  silo: [
    h('path', { d: 'M9 11C9 6.5 23 6.5 23 11Z', fill: '#94a3b8', stroke: '#334155', strokeWidth: '1.2' }),
    h('rect', { x: '9', y: '11', width: '14', height: '16', fill: '#cbd5e1', stroke: '#334155', strokeWidth: '1.2' }),
    h('line', { x1: '9', y1: '16', x2: '23', y2: '16', stroke: '#64748b', strokeWidth: '1.1' }),
    h('line', { x1: '9', y1: '21.5', x2: '23', y2: '21.5', stroke: '#64748b', strokeWidth: '1.1' }),
    h('rect', { x: '13.5', y: '21.5', width: '5', height: '5.5', fill: '#92400e', stroke: '#451a03', strokeWidth: '1' }),
  ],

  bandage: [
    h('rect', { x: '5', y: '11.5', width: '22', height: '9', rx: '3.2', transform: 'rotate(-20 16 16)', fill: '#f8fafc', stroke: '#94a3b8', strokeWidth: '1.3' }),
    h('rect', { x: '12', y: '12.5', width: '8', height: '7', rx: '1', transform: 'rotate(-20 16 16)', fill: '#fee2e2' }),
    h('path', { d: 'M16 13V19M13 16H19', stroke: '#ef4444', strokeWidth: '2', strokeLinecap: 'round' }),
  ],

  firstaid: [
    h('path', { d: 'M12 9V6.5H20V9', stroke: '#7f1d1d', strokeWidth: '2', fill: 'none', strokeLinejoin: 'round' }),
    h('rect', { x: '5', y: '9', width: '22', height: '16.5', rx: '2.5', fill: '#ef4444', stroke: '#7f1d1d', strokeWidth: '1.3' }),
    h('path', { d: 'M16 13V21.5M11.8 17.25H20.2', stroke: '#ffffff', strokeWidth: '3', strokeLinecap: 'round' }),
  ],

  medkit: [
    h('path', { d: 'M12 8.5V6H20V8.5', stroke: '#064e3b', strokeWidth: '2', fill: 'none' }),
    h('rect', { x: '4.5', y: '8.5', width: '23', height: '17', rx: '2.8', fill: '#10b981', stroke: '#064e3b', strokeWidth: '1.3' }),
    h('rect', { x: '6.5', y: '10.5', width: '19', height: '13', rx: '1.6', fill: '#ecfdf5', opacity: '0.28' }),
    h('path', { d: 'M16 12.5V21.5M11.5 17H20.5', stroke: '#ffffff', strokeWidth: '3.2', strokeLinecap: 'round' }),
  ],

  energydrink: [
    h('rect', { x: '10', y: '6.5', width: '12', height: '20', rx: '2.2', fill: '#0284c7', stroke: '#0c4a6e', strokeWidth: '1.3' }),
    h('rect', { x: '10', y: '5.5', width: '12', height: '2.6', rx: '1', fill: '#cbd5e1', stroke: '#334155', strokeWidth: '1' }),
    h('polygon', { points: '17,10.5 12.8,17.5 16,17.5 14.5,23.5 19.5,16 16.3,16', fill: '#facc15', stroke: '#fef9c3', strokeWidth: '0.6' }),
  ],

  painkiller: [
    h('rect', { x: '10.5', y: '5.5', width: '11', height: '3.8', rx: '1', fill: '#f8fafc', stroke: '#475569', strokeWidth: '1.1' }),
    h('rect', { x: '9.5', y: '9.5', width: '13', height: '16.5', rx: '2.2', fill: '#f59e0b', stroke: '#78350f', strokeWidth: '1.3' }),
    h('rect', { x: '10.8', y: '13.5', width: '10.4', height: '7', fill: '#fef3c7' }),
    h('path', { d: 'M16 14.8V19.2M13.8 17H18.2', stroke: '#dc2626', strokeWidth: '1.8', strokeLinecap: 'round' }),
  ],

  vest1: [
    h('path', { d: 'M9 6H13L14.5 9.5H17.5L19 6H23L26 12.5V26H6V12.5Z', fill: '#92400e', stroke: '#451a03', strokeWidth: '1.3', strokeLinejoin: 'round' }),
    h('rect', { x: '10', y: '14', width: '12', height: '9', rx: '1.2', fill: '#b45309', stroke: '#451a03', strokeWidth: '1' }),
    h('line', { x1: '12', y1: '18.5', x2: '20', y2: '18.5', stroke: '#fef3c7', strokeWidth: '1.4', strokeLinecap: 'round' }),
  ],

  vest2: [
    h('path', { d: 'M8.5 5.5H13L14.5 9.5H17.5L19 5.5H23.5L26.5 12V26.5H5.5V12Z', fill: '#334155', stroke: '#0f172a', strokeWidth: '1.3', strokeLinejoin: 'round' }),
    h('rect', { x: '9.5', y: '13.5', width: '13', height: '9.5', rx: '1.4', fill: '#38bdf8', stroke: '#0c4a6e', strokeWidth: '1.1' }),
    h('line', { x1: '10', y1: '18', x2: '22', y2: '18', stroke: '#e0f2fe', strokeWidth: '1.3' }),
  ],

  vest3: [
    h('path', { d: 'M8 5H13L14.5 9H17.5L19 5H24L27 12V27H5V12Z', fill: '#1e293b', stroke: '#020617', strokeWidth: '1.4', strokeLinejoin: 'round' }),
    h('polygon', { points: '16,12 22,15 20.5,23.5 16,25.5 11.5,23.5 10,15', fill: '#facc15', stroke: '#713f12', strokeWidth: '1.2', strokeLinejoin: 'round' }),
    h('line', { x1: '16', y1: '14', x2: '16', y2: '23', stroke: '#451a03', strokeWidth: '1.4' }),
  ],
};

export function serializeSvgShapes(shapes = []) {
  return shapes
    .map(([tag, props]) => {
      const attrs = Object.entries(props)
        .map(([k, v]) => {
          const attr = k.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`);
          return `${attr}="${String(v).replace(/"/g, '&quot;')}"`;
        })
        .join(' ');
      return `<${tag} ${attrs}/>`;
    })
    .join('');
}

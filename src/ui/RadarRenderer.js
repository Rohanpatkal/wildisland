/**
 * Shared 2D Canvas rendering helpers for the circular Pirate Radar and
 * square Vehicle Tactical Minimap, eliminating duplicate island/arrow drawing in HUD.js.
 */

export function drawIslandCoastline(
  ctx,
  { cx, cy, originX, originZ, scale, world, steps = 36, fillColor = '#3f6212', strokeColor = '#d6c38d', lineWidth = 2 }
) {
  ctx.beginPath();
  for (let i = 0; i <= steps; i += 1) {
    const a = (i / steps) * Math.PI * 2;
    const r = world.getCoastRadiusAt(a);
    const rx = cx + (Math.cos(a) * r - originX) * scale;
    const ry = cy + (Math.sin(a) * r - originZ) * scale;
    if (i === 0) ctx.moveTo(rx, ry);
    else ctx.lineTo(rx, ry);
  }
  ctx.closePath();
  ctx.fillStyle = fillColor;
  ctx.fill();
  ctx.lineWidth = lineWidth;
  ctx.strokeStyle = strokeColor;
  ctx.stroke();
}

export function drawPlayerArrow(ctx, cx, cy, yaw, { size = 7, tail = 6, notch = 3, strokeColor = null } = {}) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-yaw);
  ctx.beginPath();
  ctx.moveTo(0, -size);
  ctx.lineTo(tail * 0.85, tail);
  ctx.lineTo(0, notch);
  ctx.lineTo(-tail * 0.85, tail);
  ctx.closePath();
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  if (strokeColor) {
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = strokeColor;
    ctx.stroke();
  }
  ctx.restore();
}

export function renderPirateRadar(ctx, { pos, yaw = 0, world = null, markers = [] } = {}) {
  if (!ctx || !pos || !world) return;

  const w = 128;
  const h = 128;
  const cx = w / 2;
  const cy = h / 2;
  const scale = 1.18;

  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = '#073654';
  ctx.beginPath();
  ctx.arc(cx, cy, cx - 1, 0, Math.PI * 2);
  ctx.fill();

  const toRadar = (wx, wz) => [cx + (wx - pos.x) * scale, cy + (wz - pos.z) * scale];

  drawIslandCoastline(ctx, {
    cx,
    cy,
    originX: pos.x,
    originZ: pos.z,
    scale,
    world,
    steps: 28,
    fillColor: '#4d7c0f',
    strokeColor: '#fde68a',
    lineWidth: 2,
  });

  // Volcano island silhouette to the East
  const [vx, vy] = toRadar(52, -10.5);
  ctx.fillStyle = '#57534e';
  ctx.beginPath();
  ctx.arc(vx, vy, 15, 0, Math.PI * 2);
  ctx.fill();
  const [pkx, pky] = toRadar(55, -11.5);
  ctx.fillStyle = '#f97316';
  ctx.beginPath();
  ctx.arc(pkx, pky, 4.5, 0, Math.PI * 2);
  ctx.fill();

  // Watchtower & Dock markers
  const [tx, ty] = toRadar(-7.5, 18.8);
  ctx.fillStyle = '#d97706';
  ctx.fillRect(tx - 2.5, ty - 2.5, 5, 5);
  const [dx, dy] = toRadar(-2.0, 27.5);
  ctx.fillStyle = '#b45309';
  ctx.fillRect(dx - 2, dy - 4, 4, 8);

  // Pirate Ship & Raider threat dots
  for (const m of markers) {
    const [mx, my] = toRadar(m.x, m.z);
    ctx.fillStyle = m.color || '#ef4444';
    ctx.beginPath();
    ctx.arc(mx, my, m.kind === 'ship' ? 4.8 : m.kind === 'captain' ? 3.8 : 2.8, 0, Math.PI * 2);
    ctx.fill();
    if (m.kind === 'ship') {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }
  }

  drawPlayerArrow(ctx, cx, cy, yaw, { size: 5, tail: 4.5, notch: 2.2 });
}

export function renderVehicleMinimap(ctx, data, coordsEl = null) {
  if (!ctx || !data?.world) return;

  const w = 168;
  const h = 168;
  const cx = w / 2;
  const cy = h / 2;
  const scale = 2.15;

  ctx.fillStyle = '#0c4a6e';
  ctx.fillRect(0, 0, w, h);

  const worldToMap = (wx, wz) => [cx + (wx - data.pos.x) * scale, cy + (wz - data.pos.z) * scale];

  drawIslandCoastline(ctx, {
    cx,
    cy,
    originX: data.pos.x,
    originZ: data.pos.z,
    scale,
    world: data.world,
    steps: 36,
    fillColor: '#3f6212',
    strokeColor: '#d6c38d',
    lineWidth: 5,
  });

  // Packed countryside dirt lanes
  ctx.strokeStyle = 'rgba(180, 148, 102, 0.65)';
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  for (const [ax, az, bx, bz] of [
    [-16.5, -5.8, -14.2, 2.5],
    [-14.2, 2.5, -5.2, 2.8],
    [-5.2, 2.8, -10.5, 11.2],
    [-5.2, 2.8, 4.0, 3.8],
    [-5.2, 2.8, 13.8, 6.2],
  ]) {
    const [x1, y1] = worldToMap(ax, az);
    const [x2, y2] = worldToMap(bx, bz);
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
  }
  ctx.stroke();

  // Oasis Water Pool (east)
  const [poolX, poolY] = worldToMap(19, 7);
  ctx.fillStyle = '#0284c7';
  ctx.beginPath();
  ctx.ellipse(poolX, poolY, 4.6 * scale, 3.6 * scale, 0, 0, Math.PI * 2);
  ctx.fill();

  // Supply Store, Unified Parking, Grain Silo, Red Barn & Diesel Pump
  const [parkX, parkY] = worldToMap(-19.5, 3.0);
  ctx.fillStyle = '#475569';
  ctx.fillRect(parkX - 6, parkY - 8, 12, 16);

  const [storeX, storeY] = worldToMap(-20, -6);
  ctx.fillStyle = '#f59e0b';
  ctx.fillRect(storeX - 4, storeY - 4, 8, 8);

  const [fuelX, fuelY] = worldToMap(-15.0, -2.0);
  ctx.fillStyle = '#ef4444';
  ctx.fillRect(fuelX - 2.5, fuelY - 2.5, 5, 5);

  const [barnX, barnY] = worldToMap(-16.0, 12.6);
  ctx.fillStyle = '#b91c1c';
  ctx.fillRect(barnX - 4.5, barnY - 4, 9, 8);

  const [siloX, siloY] = worldToMap(-11.5, 11.2);
  ctx.fillStyle = '#eab308';
  ctx.beginPath();
  ctx.arc(siloX, siloY, 3.5, 0, Math.PI * 2);
  ctx.fill();

  // Farm plots
  if (data.farm?.plots) {
    for (const plot of data.farm.plots.values()) {
      const [px, py] = worldToMap(plot.gx, plot.gz);
      ctx.fillStyle =
        plot.stage === 'ripe'
          ? '#facc15'
          : plot.stage === 'watered' || plot.stage === 'seeded'
            ? '#4ade80'
            : '#78350f';
      ctx.fillRect(px - 1.5, py - 1.5, 3, 3);
    }
  }

  // Wooden Fences
  ctx.fillStyle = '#d97706';
  for (const f of data.world.fences || []) {
    const [fx, fy] = worldToMap(f.x, f.z);
    ctx.fillRect(fx - 2, fy - 2, 4, 4);
  }

  // Active Zombies
  ctx.fillStyle = '#ef4444';
  for (const z of data.zombies?.zombies || []) {
    if (z.dead) continue;
    const [zx, zy] = worldToMap(z.mesh.position.x, z.mesh.position.z);
    ctx.beginPath();
    ctx.arc(zx, zy, 2.5, 0, Math.PI * 2);
    ctx.fill();
  }

  drawPlayerArrow(ctx, cx, cy, data.yaw, { size: 7, tail: 6, notch: 3, strokeColor: '#0f172a' });

  if (coordsEl) {
    let deg = Math.round((-data.yaw * 180) / Math.PI) % 360;
    if (deg < 0) deg += 360;
    coordsEl.textContent = `${deg}° · ${Math.round(data.pos.x)}, ${Math.round(data.pos.z)}`;
  }
}

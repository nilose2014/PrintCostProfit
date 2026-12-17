/** Parametric vent layout helpers. Coordinates are millimetres. */
const finite = (v, name) => { const n = Number(v); if (!Number.isFinite(n)) throw new TypeError(`${name} must be finite`); return n; };
export function generateGridVents(bounds, options = {}) {
  const minX = finite(bounds.minX, 'bounds.minX'), minY = finite(bounds.minY, 'bounds.minY');
  const maxX = finite(bounds.maxX, 'bounds.maxX'), maxY = finite(bounds.maxY, 'bounds.maxY');
  if (maxX <= minX || maxY <= minY) throw new RangeError('Invalid vent bounds');
  const spacing = finite(options.spacing ?? 10, 'spacing');
  const edgeOffset = finite(options.edgeOffset ?? 5, 'edgeOffset');
  const diameter = finite(options.diameter ?? 1, 'diameter');
  const maxCount = Math.floor(finite(options.maxCount ?? 5000, 'maxCount'));
  if (spacing <= 0 || edgeOffset < 0 || diameter <= 0 || maxCount < 1) throw new RangeError('Invalid vent parameters');
  const usableMinX = minX + edgeOffset, usableMaxX = maxX - edgeOffset;
  const usableMinY = minY + edgeOffset, usableMaxY = maxY - edgeOffset;
  if (usableMaxX < usableMinX || usableMaxY < usableMinY) return { vents: [], stats: { count: 0, diameter, spacing } };
  const vents = [];
  for (let y = usableMinY; y <= usableMaxY + 1e-9; y += spacing) {
    for (let x = usableMinX; x <= usableMaxX + 1e-9; x += spacing) {
      if (vents.length >= maxCount) return { vents, stats: { count: vents.length, diameter, spacing, truncated: true } };
      vents.push({ id: `vent-${vents.length + 1}`, x: Number(x.toFixed(4)), y: Number(y.toFixed(4)), diameter });
    }
  }
  return { vents, stats: { count: vents.length, diameter, spacing, truncated: false } };
}
export function filterVentsByExclusion(vents, exclusionZones = []) {
  const inside = (point, zone) => point.x >= zone.minX && point.x <= zone.maxX && point.y >= zone.minY && point.y <= zone.maxY;
  const filtered = vents.filter((v) => !exclusionZones.some((z) => inside(v, z)));
  return { vents: filtered, removed: vents.length - filtered.length };
}
export function validateVentLayout(vents, bounds, minSpacing = 0) {
  const errors = [], warnings = [];
  const ids = new Set();
  vents.forEach((vent, i) => {
    if (!vent.id || ids.has(vent.id)) errors.push({ code: 'VENT_ID_DUPLICATE', index: i });
    ids.add(vent.id);
    if (![vent.x, vent.y, vent.diameter].every((v) => Number.isFinite(Number(v))) || Number(vent.diameter) <= 0) errors.push({ code: 'VENT_VALUE_INVALID', index: i });
    if (vent.x < bounds.minX || vent.x > bounds.maxX || vent.y < bounds.minY || vent.y > bounds.maxY) errors.push({ code: 'VENT_OUT_OF_BOUNDS', index: i });
  });
  if (minSpacing > 0) for (let i = 0; i < vents.length; i++) for (let j = i + 1; j < vents.length; j++) {
    const distance = Math.hypot(vents[i].x - vents[j].x, vents[i].y - vents[j].y);
    if (distance < minSpacing) warnings.push({ code: 'VENT_SPACING_LOW', first: vents[i].id, second: vents[j].id, distance });
  }
  return { ok: errors.length === 0, errors, warnings };
}

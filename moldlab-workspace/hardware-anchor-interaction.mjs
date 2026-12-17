/** Hit-testing shared by the direct 3D hardware drag controller. */
export function findHardwareAnchorHit(clientX, clientY, candidates, padding = 8) {
  const x = Number(clientX), y = Number(clientY), extra = Math.max(0, Number(padding) || 0);
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Array.isArray(candidates)) return null;
  let nearest = null;
  let nearestDistance = Infinity;
  for (const candidate of candidates) {
    const rect = candidate?.rect;
    const index = Number(candidate?.index);
    if (!rect || !Number.isInteger(index)) continue;
    const left = Number(rect.left), top = Number(rect.top), width = Number(rect.width), height = Number(rect.height);
    if (![left, top, width, height].every(Number.isFinite) || width <= 0 || height <= 0) continue;
    const cx = left + width / 2, cy = top + height / 2;
    const dx = x - cx, dy = y - cy;
    const distance = Math.hypot(dx, dy);
    const tolerance = Math.max(width, height) / 2 + extra;
    if (distance <= tolerance && distance < nearestDistance) {
      nearest = index;
      nearestDistance = distance;
    }
  }
  return nearest;
}

/** Place the draggable gizmo just outside the real contour point, oriented away from the part. */
export function getHardwareGizmoScreenPosition(anchorPoint, outwardPoint, distance = 36) {
  const ax = Number(anchorPoint?.x), ay = Number(anchorPoint?.y);
  const ox = Number(outwardPoint?.x), oy = Number(outwardPoint?.y);
  const offset = Math.max(12, Math.min(64, Number(distance) || 36));
  if (![ax, ay, ox, oy].every(Number.isFinite)) return null;
  let dx = ox - ax, dy = oy - ay;
  let length = Math.hypot(dx, dy);
  if (length < 0.001) { dx = 0; dy = -1; length = 1; }
  dx /= length; dy /= length;
  return {
    x: ax + dx * offset,
    y: ay + dy * offset,
    direction: [dx, dy],
    angle: Math.atan2(dy, dx) * 180 / Math.PI,
    anchorOffset: offset,
  };
}

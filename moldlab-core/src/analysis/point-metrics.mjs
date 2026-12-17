/** PCP/MoldLab-owned planar metric primitives used by independent design tools. */
export function euclideanDistance2D(first, second) {
  const dx = Number(first?.[0]) - Number(second?.[0]);
  const dy = Number(first?.[1]) - Number(second?.[1]);
  if (!Number.isFinite(dx) || !Number.isFinite(dy)) throw new TypeError('Los puntos 2D deben contener coordenadas finitas.');
  return Math.hypot(dx, dy);
}

export function distanceToSegment2D(point, start, end) {
  const px = Number(point?.[0]), py = Number(point?.[1]);
  const ax = Number(start?.[0]), ay = Number(start?.[1]);
  const bx = Number(end?.[0]), by = Number(end?.[1]);
  if (![px, py, ax, ay, bx, by].every(Number.isFinite)) throw new TypeError('La distancia al segmento requiere coordenadas 2D finitas.');
  const vx = bx - ax, vy = by - ay;
  const lengthSquared = vx * vx + vy * vy;
  if (lengthSquared <= Number.EPSILON) return Math.hypot(px - ax, py - ay);
  const projection = Math.max(0, Math.min(1, ((px - ax) * vx + (py - ay) * vy) / lengthSquared));
  const nearest = { x: ax + projection * vx, y: ay + projection * vy };
  return Math.hypot(px - nearest.x, py - nearest.y);
}

export function midpoint2D(first, second) {
  return [0, 1].map((axis) => (Number(first[axis]) + Number(second[axis])) * 0.5);
}


/** Midpoint of an axis-aligned 2D envelope represented by min/max coordinates. */
export function centerOfBounds2D(bounds) {
  const minX = Number(bounds?.min?.[0]), minY = Number(bounds?.min?.[1]);
  const maxX = Number(bounds?.max?.[0]), maxY = Number(bounds?.max?.[1]);
  if (![minX, minY, maxX, maxY].every(Number.isFinite)) {
    throw new TypeError('Los límites 2D deben proporcionar coordenadas mínimas y máximas finitas.');
  }
  return [minX + (maxX - minX) * 0.5, minY + (maxY - minY) * 0.5];
}

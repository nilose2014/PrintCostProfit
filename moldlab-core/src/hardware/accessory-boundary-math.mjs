import { signedArea } from '../geometry/polygon.mjs?build=2.1.0';

export const ACCESSORY_BOUNDARY_EPSILON = 1e-7;
const EPS = ACCESSORY_BOUNDARY_EPSILON;
export function finite(value, fallback = 0) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}
export function clamp(value, min, max) { return Math.max(min, Math.min(max, value)); }

export function ringBounds(rings) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const ring of rings ?? []) for (const point of ring ?? []) {
    const x = Number(point?.[0]), y = Number(point?.[1]);
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    minX = Math.min(minX, x); minY = Math.min(minY, y);
    maxX = Math.max(maxX, x); maxY = Math.max(maxY, y);
  }
  if (minX === Infinity) throw new RangeError('The accessory boundary contains no finite points.');
  return { minX, maxX, minY, maxY };
}
export function cleanRing(input) {
  if (!Array.isArray(input)) return null;
  const ring = input.map((point) => [Number(point?.[0]), Number(point?.[1])])
    .filter(([x, y]) => Number.isFinite(x) && Number.isFinite(y));
  if (ring.length > 1 && Math.hypot(ring[0][0] - ring.at(-1)[0], ring[0][1] - ring.at(-1)[1]) < ACCESSORY_BOUNDARY_EPSILON) ring.pop();
  return ring.length >= 3 && Math.abs(signedArea(ring)) > EPS ? ring : null;
}

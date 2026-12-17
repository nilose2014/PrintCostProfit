import { ACCESSORY_BOUNDARY_EPSILON as EPS, clamp } from './accessory-boundary-math.mjs?build=2.1.0';
import { canonicalizeThermoformBoundaryRing } from './accessory-boundary-frame.mjs?build=2.1.0';

export function projectThermoformPointerToBoundary(input, pointer) {
  const ring = canonicalizeThermoformBoundaryRing(input);
  const px = Number(pointer?.[0]), py = Number(pointer?.[1]);
  if (!ring || !Number.isFinite(px) || !Number.isFinite(py)) {
    throw new TypeError('A valid thermoform contour and pointer position are required.');
  }
  let start = 0;
  for (let index = 1; index < ring.length; index += 1) {
    const dy = ring[index][1] - ring[start][1];
    if (dy > EPS || (Math.abs(dy) <= EPS && ring[index][0] < ring[start][0])) start = index;
  }
  const lengths = [];
  let total = 0;
  for (let index = 0; index < ring.length; index += 1) {
    const a = ring[(start + index) % ring.length], b = ring[(start + index + 1) % ring.length];
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    lengths.push(length);
    total += length;
  }
  if (!(total > EPS)) throw new TypeError('The thermoform contour has no measurable perimeter.');
  let walked = 0, bestDistance = Infinity, best = null;
  for (let index = 0; index < ring.length; index += 1) {
    const a = ring[(start + index) % ring.length], b = ring[(start + index + 1) % ring.length];
    const dx = b[0] - a[0], dy = b[1] - a[1], length = lengths[index];
    const length2 = dx * dx + dy * dy || 1;
    const t = clamp(((px - a[0]) * dx + (py - a[1]) * dy) / length2, 0, 1);
    const q = [a[0] + dx * t, a[1] + dy * t];
    const distance = Math.hypot(px - q[0], py - q[1]);
    if (distance < bestDistance) {
      bestDistance = distance;
      const unit = length > EPS ? [dx / length, dy / length] : [1, 0];
      // The canonical outside ring is CCW; its right-hand normal points out.
      const normal = [unit[1], -unit[0]];
      const delta = [px - q[0], py - q[1]];
      best = {
        point: q,
        tangent: unit,
        normal,
        pos: clamp((walked + length * t) / total, 0, 0.999999),
        offsetOutMm: clamp(delta[0] * normal[0] + delta[1] * normal[1], -20, 35),
      };
    }
    walked += length;
  }
  return best;
}

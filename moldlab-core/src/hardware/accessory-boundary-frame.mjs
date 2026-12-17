import { signedArea } from '../geometry/polygon.mjs?build=2.1.0';
import { ACCESSORY_BOUNDARY_EPSILON as EPS, finite, clamp, ringBounds, cleanRing } from './accessory-boundary-math.mjs?build=2.1.0';

const restar2 = (a, b) => [a[0] - b[0], a[1] - b[1]];
const productoCruz2 = (a, b) => a[0] * b[1] - a[1] * b[0];

function corteRayoConSegmento(origin, direction, start, end) {
  const edge = restar2(end, start);
  const displacement = restar2(start, origin);
  const denominator = productoCruz2(direction, edge);
  if (Math.abs(denominator) < 1e-12) return null;

  const rayDistance = productoCruz2(displacement, edge) / denominator;
  const edgePosition = productoCruz2(displacement, direction) / denominator;
  if (rayDistance <= 0 || edgePosition < -EPS || edgePosition > 1 + EPS) return null;

  return {
    distance: rayDistance,
    point: [
      origin[0] + direction[0] * rayDistance,
      origin[1] + direction[1] * rayDistance,
    ],
  };
}

export function canonicalizeThermoformBoundaryRing(input) {
  const source = cleanRing(input);
  if (!source) return null;
  let ring = signedArea(source) < 0 ? [...source].reverse() : [...source];
  // Raster/image coordinates are Y-down, then the vector bridge maps them
  // into the manufacturing plane with (cy - y). Therefore the visible top
  // becomes the maximum manufactured Y. Keep the saved perimeter origin there.
  let topY = -Infinity;
  for (const point of ring) topY = Math.max(topY, Number(point[1]));
  const candidates = ring.map((point, index) => ({ point, index }))
    .filter(({ point }) => Math.abs(point[1] - topY) <= Math.max(EPS, Math.abs(topY) * 1e-10));
  candidates.sort((a, b) => a.point[0] - b.point[0] || a.point[1] - b.point[1] || a.index - b.index);
  const start = candidates[0]?.index ?? 0;
  if (start) ring = [...ring.slice(start), ...ring.slice(0, start)];
  return ring;
}
export function sampleThermoformBoundaryPoint(ring, accessory) {
  const bounds = ringBounds([ring]);
  const center = [(bounds.minX + bounds.maxX) / 2, (bounds.minY + bounds.maxY) / 2];
  let target = null;
  if (Number.isFinite(Number(accessory?.dir))) {
    // `dir` follows the visible editor convention: 90° is the upper edge
    // and 270° is the lower edge. The raster-to-vector bridge converts image
    // Y-down coordinates with (cy - y), so the visible top is manufactured +Y.
    const angle = Number(accessory.dir) * Math.PI / 180;
    const direction = [Math.cos(angle), Math.sin(angle)];
    let farthestForwardHit = null;

    for (let edgeIndex = 0; edgeIndex < ring.length; edgeIndex += 1) {
      const hit = corteRayoConSegmento(
        center,
        direction,
        ring[edgeIndex],
        ring[(edgeIndex + 1) % ring.length],
      );
      if (hit && (!farthestForwardHit || hit.distance > farthestForwardHit.distance)) {
        farthestForwardHit = hit;
      }
    }
    if (farthestForwardHit) target = farthestForwardHit.point;
  }
  if (!target) {
    let start = 0;
    for (let i = 1; i < ring.length; i += 1) {
      const dy = ring[i][1] - ring[start][1];
      if (dy > EPS || (Math.abs(dy) <= EPS && ring[i][0] < ring[start][0])) start = i;
    }
    const lengths = [], total = ring.reduce((sum, p, i) => sum + Math.hypot(ring[(i + 1) % ring.length][0] - p[0], ring[(i + 1) % ring.length][1] - p[1]), 0);
    for (let k = 0; k < ring.length; k += 1) {
      const a = ring[(start + k) % ring.length], b = ring[(start + k + 1) % ring.length]; lengths.push(Math.hypot(b[0] - a[0], b[1] - a[1]));
    }
    let remaining = clamp(finite(accessory?.pos, 0), 0, 0.999999) * total;
    for (let k = 0; k < ring.length; k += 1) {
      if (remaining <= lengths[k] || k === ring.length - 1) {
        const a = ring[(start + k) % ring.length], b = ring[(start + k + 1) % ring.length], u = lengths[k] ? remaining / lengths[k] : 0;
        target = [a[0] * (1 - u) + b[0] * u, a[1] * (1 - u) + b[1] * u]; break;
      }
      remaining -= lengths[k];
    }
  }
  // Recover the local edge tangent from the closest edge to the chosen point.
  let tangent = [1, 0], best = Infinity;
  for (let i = 0; i < ring.length; i += 1) {
    const a = ring[i], b = ring[(i + 1) % ring.length], dx = b[0] - a[0], dy = b[1] - a[1], ll = dx * dx + dy * dy || 1;
    const u = clamp(((target[0] - a[0]) * dx + (target[1] - a[1]) * dy) / ll, 0, 1);
    const q = [a[0] + u * dx, a[1] + u * dy], distance = Math.hypot(target[0] - q[0], target[1] - q[1]);
    if (distance < best) { best = distance; const length = Math.hypot(dx, dy) || 1; tangent = [dx / length, dy / length]; }
  }
  // `canonicalizeThermoformBoundaryRing` returns the outside ring CCW.
  // Its right-hand normal is therefore the true local exterior normal, even
  // on concave sections where a vector from the bounding-box centre can point
  // back into the artwork. Keep winding as a fallback for direct callers.
  const ccw = signedArea(ring) >= 0;
  const normal = ccw ? [tangent[1], -tangent[0]] : [-tangent[1], tangent[0]];
  return { point: target, tangent, normal };
}

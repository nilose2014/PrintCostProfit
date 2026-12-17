/**
 * Print-orientation search and polygon-footprint multi-plate nesting.
 * Concave silhouettes are approximate raster outlines; internal holes are filled
 * conservatively and disconnected islands fall back to a convex envelope.
 */
import { findSelfIntersections } from '../geometry/polygon.mjs';
import { signedTurn2D } from '../geometry/orientation2d.mjs?build=2.1.0';
const PERMUTATIONS = [
  [0, 1, 2], [0, 2, 1], [1, 0, 2],
  [1, 2, 0], [2, 0, 1], [2, 1, 0],
];
const parity = ([a, b, c]) => ((a > b) + (a > c) + (b > c)) % 2 ? -1 : 1;
const finite = (value, label, minimum = 0) => {
  const number = Number(value);
  if (!Number.isFinite(number) || number < minimum) throw new RangeError(`${label} must be finite and >= ${minimum}.`);
  return number;
};


function bounds2D(points) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const point of points) {
    minX = Math.min(minX, point[0]); minY = Math.min(minY, point[1]);
    maxX = Math.max(maxX, point[0]); maxY = Math.max(maxY, point[1]);
  }
  return { minX, minY, maxX, maxY };
}

/** Returns a rigid print rotation and its resulting envelope for a segment. */
export function choosePrintOrientation(sizeMm, { printerBedMm = [220, 220, 250], marginMm = 5 } = {}) {
  if (!Array.isArray(sizeMm) || sizeMm.length !== 3) throw new TypeError('sizeMm must be [x, y, z].');
  if (!Array.isArray(printerBedMm) || printerBedMm.length !== 3) throw new TypeError('printerBedMm must be [x, y, z].');
  const size = sizeMm.map((value, index) => finite(value, `sizeMm[${index}]`, 0.001));
  const bed = printerBedMm.map((value, index) => finite(value, `printerBedMm[${index}]`, 1));
  const margin = finite(marginMm, 'marginMm', 0);
  const usable = bed.map((value) => value - 2 * margin);
  if (usable.some((value) => value <= 0)) throw new RangeError('Margin leaves no usable printer volume.');
  const options = PERMUTATIONS.map((axisMap) => {
    const flipZ = parity(axisMap) < 0;
    const orientedSizeMm = axisMap.map((sourceAxis) => size[sourceAxis]);
    const overflowMm = orientedSizeMm.reduce((sum, value, index) => sum + Math.max(0, value - usable[index]), 0);
    const fits = overflowMm <= 1e-5;
    const footprintMm2 = orientedSizeMm[0] * orientedSizeMm[1];
    return { id: `R${axisMap.join('')}${flipZ ? 'N' : 'P'}`, axisMap, flipZ, orientedSizeMm, usableBedMm: usable, fits, overflowMm, footprintMm2, heightMm: orientedSizeMm[2] };
  });
  options.sort((a, b) => Number(b.fits) - Number(a.fits) || a.overflowMm - b.overflowMm || a.heightMm - b.heightMm || b.footprintMm2 - a.footprintMm2 || a.id.localeCompare(b.id));
  const best = options[0];
  return { ...best, candidateCount: options.length, search: 'six-right-handed-axis-rotations' };
}

const cross2 = signedTurn2D;
/**
 * Graham scan over a polar ordering. The lowest/leftmost point anchors the
 * sweep; collinear rays retain only their farthest sample. The returned ring
 * is CCW and deliberately omits a repeated closing vertex.
 */
export function convexHull2D(points) {
  if (!Array.isArray(points)) throw new TypeError('points must be an array.');

  const ordered = points.map((point, index) => {
    if (!Array.isArray(point) || point.length < 2) {
      throw new TypeError(`Point ${index} must be [x,y].`);
    }
    const x = Number(point[0]);
    const y = Number(point[1]);
    if (!Number.isFinite(x) || !Number.isFinite(y)) {
      throw new TypeError(`Point ${index} must contain finite coordinates.`);
    }
    return [x, y];
  });

  ordered.sort((a, b) => a[1] - b[1] || a[0] - b[0]);
  const unique = [];
  for (const point of ordered) {
    const previous = unique[unique.length - 1];
    if (!previous || Math.hypot(point[0] - previous[0], point[1] - previous[1]) > 1e-7) {
      unique.push(point);
    }
  }
  if (unique.length < 3) return unique;

  const pivot = unique[0];
  const polar = unique.slice(1).sort((a, b) => {
    const angleA = Math.atan2(a[1] - pivot[1], a[0] - pivot[0]);
    const angleB = Math.atan2(b[1] - pivot[1], b[0] - pivot[0]);
    if (Math.abs(angleA - angleB) > 1e-12) return angleA - angleB;
    const da = (a[0] - pivot[0]) ** 2 + (a[1] - pivot[1]) ** 2;
    const db = (b[0] - pivot[0]) ** 2 + (b[1] - pivot[1]) ** 2;
    return da - db;
  });

  const boundaryCandidates = [pivot];
  for (const point of polar) {
    const last = boundaryCandidates[boundaryCandidates.length - 1];
    if (boundaryCandidates.length > 1
      && Math.abs(cross2(pivot, last, point)) <= 1e-9) {
      const oldDistance = (last[0] - pivot[0]) ** 2 + (last[1] - pivot[1]) ** 2;
      const newDistance = (point[0] - pivot[0]) ** 2 + (point[1] - pivot[1]) ** 2;
      if (newDistance > oldDistance) boundaryCandidates[boundaryCandidates.length - 1] = point;
      continue;
    }
    boundaryCandidates.push(point);
  }

  if (boundaryCandidates.length < 3) return boundaryCandidates;

  const hull = [];
  for (const point of boundaryCandidates) {
    while (hull.length >= 2
      && cross2(hull[hull.length - 2], hull[hull.length - 1], point) <= 1e-9) {
      hull.pop();
    }
    hull.push(point);
  }
  return hull;
}

/** Validate and orient a simple (possibly concave) footprint ring without convexifying it. */
export function normaliseFootprintPolygon(points) {
  if (!Array.isArray(points) || points.length < 3) throw new TypeError('A footprint polygon needs at least three points.');
  const ring = points.map((point, index) => {
    if (!Array.isArray(point) || point.length < 2) throw new TypeError(`Footprint point ${index} must be [x,y].`);
    const x = Number(point[0]); const y = Number(point[1]);
    if (!Number.isFinite(x) || !Number.isFinite(y)) throw new TypeError(`Footprint point ${index} must be finite.`);
    return [x, y];
  }).filter((point, index, list) => !index || Math.hypot(point[0] - list[index - 1][0], point[1] - list[index - 1][1]) > 1e-7);
  if (ring.length > 2 && Math.hypot(ring[0][0] - ring.at(-1)[0], ring[0][1] - ring.at(-1)[1]) <= 1e-7) ring.pop();
  if (ring.length < 3) throw new RangeError('Footprint polygon has fewer than three unique vertices.');
  // Self-crossing outlines produce unsafe collision results; reject them before
  // checking signed area because a bow-tie may have a zero algebraic area.
  if (findSelfIntersections(ring).length) throw new RangeError('Footprint polygon must be a simple non-self-intersecting ring.');
  if (Math.abs(polygonAreaSigned(ring)) < 1e-7) throw new RangeError('Footprint polygon has zero area.');
  return polygonAreaSigned(ring) >= 0 ? ring : ring.reverse();
}

/** Project actual mesh vertices through the selected print rotation and return a local convex footprint. */
export function createSolidPrintFootprint(solid, orientation, { rotateXY = false } = {}) {
  if (!solid || typeof solid.getMesh !== 'function') throw new TypeError('A Manifold solid is required to create a print footprint.');
  if (!orientation?.axisMap) throw new TypeError('A valid print orientation is required.');
  const mesh = solid.getMesh();
  const projected = [];
  for (let index = 0; index < mesh.numVert; index += 1) {
    const point = mesh.position(index);
    let mapped = orientation.axisMap.map((axis, destinationAxis) => point[axis] * (destinationAxis === 2 && orientation.flipZ ? -1 : 1));
    if (rotateXY) mapped = [mapped[1], -mapped[0], mapped[2]];
    projected.push([mapped[0], mapped[1]]);
  }
  const hull = convexHull2D(projected);
  if (hull.length < 3) throw new RangeError('The projected solid footprint is degenerate.');
  const { minX, minY } = bounds2D(hull);
  return hull.map(([x, y]) => [Number((x - minX).toFixed(5)), Number((y - minY).toFixed(5))]);
}

function rotateFootprintXY(polygon) {
  const rotated = polygon.map(([x, y]) => [y, -x]);
  const { minX, minY } = bounds2D(rotated);
  return rotated.map(([x, y]) => [x - minX, y - minY]);
}
function polygonBounds(polygon) { return bounds2D(polygon); }
function worldPolygon(placement) {
  const [x, y] = placement.positionMm;
  return placement.footprintPolygonMm.map(([px, py]) => [px + x, py + y]);
}
const orientation2 = signedTurn2D;
function pointSegmentDistance(point, a, b) {
  const dx = b[0] - a[0]; const dy = b[1] - a[1];
  const length2 = dx * dx + dy * dy;
  if (length2 <= 1e-16) return Math.hypot(point[0] - a[0], point[1] - a[1]);
  const t = Math.max(0, Math.min(1, ((point[0] - a[0]) * dx + (point[1] - a[1]) * dy) / length2));
  return Math.hypot(point[0] - (a[0] + t * dx), point[1] - (a[1] + t * dy));
}
function segmentsProperlyIntersect(a, b, c, d, epsilon = 1e-8) {
  const abC = orientation2(a, b, c); const abD = orientation2(a, b, d);
  const cdA = orientation2(c, d, a); const cdB = orientation2(c, d, b);
  return ((abC > epsilon && abD < -epsilon) || (abC < -epsilon && abD > epsilon))
    && ((cdA > epsilon && cdB < -epsilon) || (cdA < -epsilon && cdB > epsilon));
}
function pointInPolygonStrict(point, polygon) {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[j]; const b = polygon[i];
    if (pointSegmentDistance(point, a, b) < 1e-7) return false;
    const crosses = ((a[1] > point[1]) !== (b[1] > point[1]))
      && (point[0] < (b[0] - a[0]) * (point[1] - a[1]) / (b[1] - a[1]) + a[0]);
    if (crosses) inside = !inside;
  }
  return inside;
}
function polygonAreaSigned(polygon) {
  return polygon.reduce((sum, point, index) => {
    const next = polygon[(index + 1) % polygon.length];
    return sum + point[0] * next[1] - next[0] * point[1];
  }, 0) / 2;
}
function polygonInteriorSamples(polygon) {
  const ccw = polygonAreaSigned(polygon) >= 0;
  const samples = [];
  for (let index = 0; index < polygon.length; index += 1) {
    const a = polygon[index]; const b = polygon[(index + 1) % polygon.length];
    const dx = b[0] - a[0]; const dy = b[1] - a[1]; const length = Math.hypot(dx, dy);
    if (length < 1e-8) continue;
    const direction = ccw ? 1 : -1;
    const offset = Math.min(1e-4, length * 1e-4);
    samples.push([(a[0] + b[0]) / 2 - dy / length * offset * direction, (a[1] + b[1]) / 2 + dx / length * offset * direction]);
  }
  return samples;
}
function polygonsOverlapArea(a, b) {
  for (let i = 0; i < a.length; i += 1) {
    const a1 = a[i]; const a2 = a[(i + 1) % a.length];
    for (let j = 0; j < b.length; j += 1) {
      if (segmentsProperlyIntersect(a1, a2, b[j], b[(j + 1) % b.length])) return true;
    }
  }
  if (a.some((point) => pointInPolygonStrict(point, b))) return true;
  if (b.some((point) => pointInPolygonStrict(point, a))) return true;
  if (polygonInteriorSamples(a).some((point) => pointInPolygonStrict(point, b))) return true;
  if (polygonInteriorSamples(b).some((point) => pointInPolygonStrict(point, a))) return true;
  return false;
}
function polygonBoundaryDistance(a, b) {
  let minimum = Infinity;
  for (let i = 0; i < a.length; i += 1) {
    const a1 = a[i]; const a2 = a[(i + 1) % a.length];
    for (let j = 0; j < b.length; j += 1) {
      const b1 = b[j]; const b2 = b[(j + 1) % b.length];
      if (segmentsProperlyIntersect(a1, a2, b1, b2)) return 0;
      minimum = Math.min(minimum,
        pointSegmentDistance(a1, b1, b2), pointSegmentDistance(a2, b1, b2),
        pointSegmentDistance(b1, a1, a2), pointSegmentDistance(b2, a1, a2));
      if (minimum <= 1e-8) return 0;
    }
  }
  return minimum;
}
function polygonsSeparate(a, b, spacing, epsilon = 1e-5) {
  if (polygonsOverlapArea(a, b)) return false;
  if (spacing <= epsilon) return true;
  return polygonBoundaryDistance(a, b) >= spacing - epsilon;
}
function polygonCollision(a, b, spacing) { return !polygonsSeparate(a, b, spacing); }
function sampleHull(polygon, maximum = 24) {
  if (polygon.length <= maximum) return polygon;
  const result = [];
  for (let index = 0; index < maximum; index += 1) result.push(polygon[Math.floor(index * polygon.length / maximum)]);
  return result;
}

/** Polygon-aware bottom-left packing across printer plates. */
export function planPrintPlates(parts, {
  printerBedMm = [220, 220, 250], marginMm = 5, spacingMm = 3,
  allowRotateXY = true, maxPlates = 64,
} = {}) {
  if (!Array.isArray(parts)) throw new TypeError('parts must be an array.');
  const bed = printerBedMm.map((value, index) => finite(value, `printerBedMm[${index}]`, 1));
  const margin = finite(marginMm, 'marginMm', 0);
  const spacing = finite(spacingMm, 'spacingMm', 0);
  const limit = Math.floor(finite(maxPlates, 'maxPlates', 1));
  const usable = [bed[0] - 2 * margin, bed[1] - 2 * margin];
  if (usable.some((value) => value <= 0)) throw new RangeError('Margin leaves no usable XY plate area.');
  const sorted = parts.map((part, index) => {
    if (!part?.printOrientation?.orientedSizeMm) throw new TypeError(`Part ${index} has no print orientation.`);
    const size = part.printOrientation.orientedSizeMm.map((value, axis) => finite(value, `part ${index} size[${axis}]`, 0.001));
    let polygon;
    let footprintFallback = null;
    if (part.footprintPolygonMm) {
      try { polygon = normaliseFootprintPolygon(part.footprintPolygonMm); }
      catch (error) {
        // Malformed raster loops must not abort mold splitting. A convex hull is
        // conservative for bed collision and never understates occupied area.
        polygon = convexHull2D(part.footprintPolygonMm);
        footprintFallback = { mode: 'convex-hull-fallback', reason: error.message };
        if (polygon.length < 3) polygon = [[0, 0], [size[0], 0], [size[0], size[1]], [0, size[1]]];
      }
    } else polygon = [[0, 0], [size[0], 0], [size[0], size[1]], [0, size[1]]];
    if (polygon.length < 3) throw new RangeError(`Part ${index} has a degenerate footprint.`);
    const bounds = polygonBounds(polygon);
    const normalised = polygon.map(([x, y]) => [x - bounds.minX, y - bounds.minY]);
    const footprint = polygonBounds(normalised);
    return { part, id: part.id ?? `part-${index + 1}`, size, polygon: normalised, bounds: footprint, footprintFallback, area: Math.abs(normalised.reduce((sum, point, i) => { const next = normalised[(i + 1) % normalised.length]; return sum + point[0] * next[1] - next[0] * point[1]; }, 0)) / 2 };
  }).sort((a, b) => b.area - a.area || Math.max(b.size[0], b.size[1]) - Math.max(a.size[0], a.size[1]) || a.id.localeCompare(b.id));

  const plates = []; const unplaced = [];
  const tryPlace = (plate, entry) => {
    const variants = [{ polygon: entry.polygon, rotatedXY: false }];
    if (allowRotateXY && Math.abs(entry.bounds.maxX - entry.bounds.minX - (entry.bounds.maxY - entry.bounds.minY)) > 1e-6) variants.push({ polygon: rotateFootprintXY(entry.polygon), rotatedXY: true });
    for (const variant of variants) {
      const bounds = polygonBounds(variant.polygon);
      const width = bounds.maxX - bounds.minX; const depth = bounds.maxY - bounds.minY;
      if (width > usable[0] + 1e-5 || depth > usable[1] + 1e-5) continue;
      const xs = new Set([margin, bed[0] - margin - width]);
      const ys = new Set([margin, bed[1] - margin - depth]);
      for (const placed of plate.placements) {
        xs.add(placed.positionMm[0] + placed.footprintMm[0] + spacing);
        ys.add(placed.positionMm[1] + placed.footprintMm[1] + spacing);
        const pSamples = sampleHull(placed.footprintPolygonMm);
        const cSamples = sampleHull(variant.polygon);
        for (const p of pSamples) for (const c of cSamples) {
          const x = p[0] + placed.positionMm[0] - c[0];
          const y = p[1] + placed.positionMm[1] - c[1];
          xs.add(x); ys.add(y);
        }
      }
      const xCandidates = [...xs].filter((value) => value >= margin - 1e-5 && value + width <= bed[0] - margin + 1e-5).sort((a, b) => a - b).slice(0, 72);
      const yCandidates = [...ys].filter((value) => value >= margin - 1e-5 && value + depth <= bed[1] - margin + 1e-5).sort((a, b) => a - b).slice(0, 72);
      const candidates = [];
      for (const y of yCandidates) for (const x of xCandidates) {
        const candidatePolygon = variant.polygon.map(([px, py]) => [px + x, py + y]);
        if (plate.placements.every((placed) => {
          const world = worldPolygon(placed);
          const boundsA = polygonBounds(candidatePolygon); const boundsB = polygonBounds(world);
          const separatedByBounds = boundsA.maxX + spacing <= boundsB.minX || boundsB.maxX + spacing <= boundsA.minX || boundsA.maxY + spacing <= boundsB.minY || boundsB.maxY + spacing <= boundsA.minY;
          return separatedByBounds || !polygonCollision(candidatePolygon, world, spacing);
        })) candidates.push({ x, y });
      }
      candidates.sort((a, b) => a.y - b.y || a.x - b.x);
      if (candidates.length) {
        const { x, y } = candidates[0];
        plate.placements.push({ id: entry.id, positionMm: [x, y, margin], footprintMm: [width, depth], sizeMm: [width, depth, entry.size[2]], rotatedXY: variant.rotatedXY, footprintPolygonMm: variant.polygon });
        return true;
      }
    }
    return false;
  };
  for (const entry of sorted) {
    let placed = false;
    for (const plate of plates) if (tryPlace(plate, entry)) { placed = true; break; }
    if (!placed && plates.length < limit) {
      const plate = { id: `plate-${String(plates.length + 1).padStart(3, '0')}`, index: plates.length + 1, printerBedMm: bed, placements: [] };
      plates.push(plate); placed = tryPlace(plate, entry);
    }
    if (!placed) unplaced.push({ id: entry.id, reason: 'Part footprint does not fit the usable XY bed area or the plate limit was reached.' });
  }
  const placementById = new Map(plates.flatMap((plate) => plate.placements.map((placement) => [placement.id, { ...placement, plateId: plate.id, plateIndex: plate.index }])));
  return {
    schema: 'pcp-moldlab-print-plate-layout-2.1', nestingMode: parts.some((part) => part.footprintMode === 'raster-concave-outline') ? 'concave-outline-polygon-distance' : parts.some((part) => part.footprintPolygonMm) ? 'polygon-distance' : 'rectangular-fallback',
    printerBedMm: bed, marginMm: margin, spacingMm: spacing, plateCount: plates.length,
    placedCount: placementById.size, unplacedCount: unplaced.length, complete: unplaced.length === 0,
    plates, unplaced, placements: Object.fromEntries(placementById),
  };
}

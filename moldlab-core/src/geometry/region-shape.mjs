/** Normalise an outer contour plus optional cut-outs, preserving hole winding. */
import { normaliseRing, orientRing, findSelfIntersections, pointInRing, ringsIntersect } from './polygon.mjs?build=2.1.0';

const GEOMETRY_EPSILON = 1e-8;

function ringEdgesIntersect(a, b) {
  return ringsIntersect(a, b, { includeTouch: true });
}

function ringBounds(ring) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const [x, y] of ring) {
    minX = Math.min(minX, x); minY = Math.min(minY, y);
    maxX = Math.max(maxX, x); maxY = Math.max(maxY, y);
  }
  return { minX, minY, maxX, maxY };
}

function boundsAreDisjoint(a, b) {
  return a.maxX < b.minX - GEOMETRY_EPSILON || b.maxX < a.minX - GEOMETRY_EPSILON
    || a.maxY < b.minY - GEOMETRY_EPSILON || b.maxY < a.minY - GEOMETRY_EPSILON;
}

export function normaliseRegionContours(region, {
  allowTouchingHoles = false,
  allowEvenOddRaster = false,
  allowOverlappingHoles = false,
  allowHolesOutside = false,
} = {}) {
  // Raster readiness checks may inspect finite contours before the definitive
  // Manifold EvenOdd + boolean-union repair performed by createRegionCrossSection.
  if (allowEvenOddRaster) return looseEvenOddContours(region);
  const outer = orientRing(normaliseRing(region.contour), 'ccw');
  const outerErrors = findSelfIntersections(outer);
  if (outerErrors.length) {
    const error = new Error(`Region ${region.id ?? ''} outer contour self-intersects.`);
    error.code = 'REGION_OUTER_SELF_INTERSECTION';
    error.details = { edges: outerErrors };
    throw error;
  }
  const holes = (region.holes ?? []).map((input, index) => {
    const hole = orientRing(normaliseRing(input), 'cw');
    const crossings = findSelfIntersections(hole);
    if (crossings.length) {
      const error = new Error(`Region ${region.id ?? ''} hole ${index + 1} self-intersects.`);
      error.code = 'REGION_HOLE_SELF_INTERSECTION';
      error.details = { holeIndex: index, edges: crossings };
      throw error;
    }
    if (!allowHolesOutside && (!pointInRing(hole[0], outer, { includeBoundary: allowTouchingHoles }) || ringEdgesIntersect(hole, outer))) {
      const error = new Error(`Region ${region.id ?? ''} hole ${index + 1} is not completely inside the outer contour.`);
      error.code = 'REGION_HOLE_OUTSIDE';
      error.details = { holeIndex: index };
      throw error;
    }
    return hole;
  });
  if (!allowOverlappingHoles && holes.length > 1) {
    // Sweep by minX and reject disjoint bounding boxes before testing expensive
    // ring intersections/containment. Raster segmentation can create hundreds
    // of cut-outs in one region; all-pairs ring tests made the UI appear frozen.
    const ordered = holes.map((ring, index) => ({ ring, index, bounds: ringBounds(ring) }))
      .sort((a, b) => a.bounds.minX - b.bounds.minX || a.bounds.minY - b.bounds.minY);
    for (let i = 0; i < ordered.length; i += 1) {
      const a = ordered[i];
      for (let j = i + 1; j < ordered.length; j += 1) {
        const b = ordered[j];
        if (b.bounds.minX > a.bounds.maxX + GEOMETRY_EPSILON) break;
        if (boundsAreDisjoint(a.bounds, b.bounds)) continue;
        if (ringEdgesIntersect(a.ring, b.ring)
          || pointInRing(a.ring[0], b.ring, { includeBoundary: false })
          || pointInRing(b.ring[0], a.ring, { includeBoundary: false })) {
          const error = new Error(`Region ${region.id ?? ''} contains overlapping or nested holes.`);
          error.code = 'REGION_HOLES_OVERLAP';
          error.details = { holeA: a.index, holeB: b.index };
          throw error;
        }
      }
    }
  }
  return [outer, ...holes];
}

function looseEvenOddContours(region) {
  const source = [region?.contour, ...(Array.isArray(region?.holes) ? region.holes : [])];
  return source.map((input) => {
    if (!Array.isArray(input)) throw new TypeError('A contour must be an array of XY points.');
    const points = [];
    for (const point of input) {
      if (!Array.isArray(point) || point.length < 2) continue;
      const x = Number(point[0]), y = Number(point[1]);
      if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
      const previous = points.at(-1);
      if (!previous || Math.hypot(previous[0] - x, previous[1] - y) > GEOMETRY_EPSILON) points.push([x, y]);
    }
    if (points.length > 1 && Math.hypot(points[0][0] - points.at(-1)[0], points[0][1] - points.at(-1)[1]) <= GEOMETRY_EPSILON) points.pop();
    if (points.length < 3) throw new RangeError('An even-odd repair contour needs at least three points.');
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const [x, y] of points) {
      minX = Math.min(minX, x); minY = Math.min(minY, y);
      maxX = Math.max(maxX, x); maxY = Math.max(maxY, y);
    }
    // A self-crossing bow-tie can have zero signed (shoelace) area while its
    // EvenOdd fill still contains two valid lobes. Manifold decides the area.
    if (maxX - minX <= GEOMETRY_EPSILON || maxY - minY <= GEOMETRY_EPSILON) {
      throw new RangeError('An even-odd repair contour must have a non-zero two-dimensional extent.');
    }
    return points;
  });
}

function makeEvenOddSection(runtime, ring) {
  const section = runtime.CrossSection.ofPolygons([ring], 'EvenOdd');
  if (!section || section.isEmpty() || !(section.area() > GEOMETRY_EPSILON)) {
    try { section?.delete?.(); } catch { /* best effort */ }
    throw new RangeError('A repaired contour has no filled area.');
  }
  return section;
}

/**
 * Resolve a region whose cut-out rings overlap or nest by subtracting their
 * geometric UNION from the outer silhouette. EvenOdd across all rings would
 * XOR overlapping holes and incorrectly refill their intersection.
 * Holes outside the outer contour are safely clipped by the subtraction.
 */
function buildBooleanHoleUnion(runtime, contours) {
  const [outerRing, ...holeRings] = contours;
  const outer = makeEvenOddSection(runtime, outerRing);
  const holeSections = [];
  let holeUnion = null;
  let result = null;
  try {
    for (const hole of holeRings) holeSections.push(makeEvenOddSection(runtime, hole));
    if (!holeSections.length) result = outer.clone();
    else {
      holeUnion = holeSections.length === 1 ? holeSections[0].clone() : runtime.CrossSection.union(holeSections);
      result = outer.subtract(holeUnion);
    }
    if (!result || result.isEmpty() || !(result.area() > GEOMETRY_EPSILON)) {
      try { result?.delete?.(); } catch { /* best effort */ }
      result = null;
      throw new RangeError('Hole repair removed the complete region or produced an empty cross-section.');
    }
    return result;
  } finally {
    try { outer.delete(); } catch { /* best effort */ }
    try { holeUnion?.delete?.(); } catch { /* best effort */ }
    for (const section of holeSections) { try { section.delete(); } catch { /* best effort */ } }
  }
}

/**
 * Build a Manifold cross-section. Well-formed regions use the strict path. If a
 * raster/editor supplied a weakly-simple contour, self-crossing loop, hole
 * outside the silhouette, or overlapping/nested cut-outs, rebuild the exact
 * filled area with explicit EvenOdd contours and a boolean union of holes.
 * Invalid/empty results still fail; there is no convex-hull fallback.
 */
export function createRegionCrossSection(runtime, region) {
  try {
    return runtime.CrossSection.ofPolygons(normaliseRegionContours(region));
  } catch (error) {
    const repairable = new Set([
      'REGION_OUTER_SELF_INTERSECTION',
      'REGION_HOLE_SELF_INTERSECTION',
      'REGION_HOLE_OUTSIDE',
      'REGION_HOLES_OVERLAP',
    ]);
    const zeroSignedAreaSelfCrossing = error instanceof RangeError
      && /contour must enclose a non-zero area/i.test(error.message);
    if (!repairable.has(error?.code) && !zeroSignedAreaSelfCrossing) throw error;
    const contours = looseEvenOddContours(region);
    const hasMultipleHoles = contours.length > 2;
    const requiresBooleanHoleUnion = error?.code === 'REGION_HOLES_OVERLAP'
      || error?.code === 'REGION_HOLE_OUTSIDE'
      || (hasMultipleHoles && (error?.code === 'REGION_HOLE_SELF_INTERSECTION' || zeroSignedAreaSelfCrossing));
    const repaired = requiresBooleanHoleUnion
      ? buildBooleanHoleUnion(runtime, contours)
      : runtime.CrossSection.ofPolygons(contours, 'EvenOdd');
    if (!repaired || repaired.isEmpty() || !(repaired.area() > GEOMETRY_EPSILON)) {
      try { repaired?.delete?.(); } catch { /* best effort WASM cleanup */ }
      throw error;
    }
    return repaired;
  }
}

/**
 * PCP / MoldLab Core — independent 2D boundary geometry for thermoform edges.
 *
 * This module deliberately has no dependency on the viewer or the host UI.
 * It owns ring validation, signed area, interior probes, ray/boundary
 * intersections and conversion of an edge frame into a Manifold transform.
 */

const EPSILON = 1e-9;
const SQUARED_EPSILON = EPSILON * EPSILON;

const finite = (value) => Number.isFinite(Number(value));
const point2 = (value) => Array.isArray(value) && value.length >= 2 && finite(value[0]) && finite(value[1]);
const cross = (ax, ay, bx, by) => ax * by - ay * bx;
const samePoint = (a, b, epsilon = EPSILON) => Math.abs(a[0] - b[0]) <= epsilon && Math.abs(a[1] - b[1]) <= epsilon;

/** Minimum clear opening between an edge accessory and a thermoformed sheet. */
export const MIN_HUECO = 10;
/** Minimum area used to distinguish a small void from a relevant hole. */
export const MIN_AREA_HUECO = 0.5;
/** Nominal sheet thickness used only when a caller has no project measurement. */
export const GROSOR_LAMINA = 0.6;

/**
 * Return a clean, open ring. Consecutive duplicates and a repeated closing
 * vertex are removed; the caller's source array is never modified.
 */
export function normalizarAnilloBorde(ring) {
  if (!Array.isArray(ring)) return [];
  const points = [];
  for (const point of ring) {
    if (!point2(point)) return [];
    const next = [Number(point[0]), Number(point[1])];
    if (!points.length || !samePoint(points[points.length - 1], next)) points.push(next);
  }
  if (points.length > 1 && samePoint(points[0], points[points.length - 1])) points.pop();
  return points.length >= 3 ? points : [];
}

/** Signed shoelace area. Positive rings are counter-clockwise. */
export function areaAnillo(ring) {
  const points = normalizarAnilloBorde(ring);
  if (points.length < 3) return 0;
  let twiceArea = 0;
  for (let index = 0; index < points.length; index += 1) {
    const a = points[index], b = points[(index + 1) % points.length];
    twiceArea += a[0] * b[1] - b[0] * a[1];
  }
  return Math.abs(twiceArea) <= SQUARED_EPSILON ? 0 : twiceArea / 2;
}

function pointOnSegment(point, a, b, epsilon = EPSILON) {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const px = point[0] - a[0], py = point[1] - a[1];
  if (Math.abs(cross(dx, dy, px, py)) > epsilon * Math.max(1, Math.hypot(dx, dy))) return false;
  const dot = px * dx + py * dy;
  return dot >= -epsilon && dot <= dx * dx + dy * dy + epsilon;
}

/** Point-in-ring test. The boundary is considered inside. */
export function puntoDentroAnillo(point, ring) {
  if (!point2(point)) return false;
  const points = normalizarAnilloBorde(ring);
  if (points.length < 3) return false;
  const p = [Number(point[0]), Number(point[1])];
  let inside = false;
  for (let index = 0, previous = points.length - 1; index < points.length; previous = index, index += 1) {
    const a = points[previous], b = points[index];
    if (pointOnSegment(p, a, b)) return true;
    const crosses = (a[1] > p[1]) !== (b[1] > p[1]);
    if (!crosses) continue;
    const xAtY = a[0] + ((p[1] - a[1]) * (b[0] - a[0])) / (b[1] - a[1]);
    if (p[0] < xAtY) inside = !inside;
  }
  return inside;
}

function polygonCentroid(points) {
  let twiceArea = 0, x = 0, y = 0;
  for (let index = 0; index < points.length; index += 1) {
    const a = points[index], b = points[(index + 1) % points.length];
    const factor = cross(a[0], a[1], b[0], b[1]);
    twiceArea += factor;
    x += (a[0] + b[0]) * factor;
    y += (a[1] + b[1]) * factor;
  }
  if (Math.abs(twiceArea) <= EPSILON) return null;
  return [x / (3 * twiceArea), y / (3 * twiceArea)];
}

/**
 * Find a deterministic interior probe for a simple ring. The area centroid is
 * preferred; for concave rings whose centroid lies outside, the widest valid
 * horizontal scanline interval is used instead.
 */
export function puntoInteriorAnillo(ring) {
  const points = normalizarAnilloBorde(ring);
  if (points.length < 3 || areaAnillo(points) === 0) return null;
  const centroid = polygonCentroid(points);
  if (centroid && puntoDentroAnillo(centroid, points)) return centroid;

  const ys = [...new Set(points.map((point) => point[1]))].sort((a, b) => a - b);
  let best = null;
  for (let index = 0; index < ys.length - 1; index += 1) {
    if (ys[index + 1] - ys[index] <= EPSILON) continue;
    const y = (ys[index] + ys[index + 1]) / 2;
    const intersections = [];
    for (let edge = 0; edge < points.length; edge += 1) {
      const a = points[edge], b = points[(edge + 1) % points.length];
      if ((a[1] > y) === (b[1] > y)) continue;
      intersections.push(a[0] + ((y - a[1]) * (b[0] - a[0])) / (b[1] - a[1]));
    }
    intersections.sort((a, b) => a - b);
    for (let cursor = 0; cursor + 1 < intersections.length; cursor += 2) {
      const left = intersections[cursor], right = intersections[cursor + 1];
      const width = right - left;
      if (width <= EPSILON || (best && width <= best.width)) continue;
      const candidate = [(left + right) / 2, y];
      if (puntoDentroAnillo(candidate, points)) best = { point: candidate, width };
    }
  }
  return best?.point ?? null;
}

function nearestPerimeterFraction(ring, point) {
  const points = normalizarAnilloBorde(ring);
  if (points.length < 3 || !point2(point)) return 0;
  const lengths = points.map((a, index) => {
    const b = points[(index + 1) % points.length];
    return Math.hypot(b[0] - a[0], b[1] - a[1]);
  });
  const perimeter = lengths.reduce((sum, length) => sum + length, 0);
  if (!(perimeter > EPSILON)) return 0;

  let traversed = 0, bestDistance = Infinity, bestAlong = 0;
  for (let index = 0; index < points.length; index += 1) {
    const a = points[index], b = points[(index + 1) % points.length];
    const dx = b[0] - a[0], dy = b[1] - a[1], length = lengths[index];
    if (length <= EPSILON) continue;
    const t = Math.max(0, Math.min(1, ((point[0] - a[0]) * dx + (point[1] - a[1]) * dy) / (length * length)));
    const px = a[0] + dx * t, py = a[1] + dy * t;
    const distance = (point[0] - px) ** 2 + (point[1] - py) ** 2;
    const along = traversed + t * length;
    if (distance < bestDistance - SQUARED_EPSILON || (Math.abs(distance - bestDistance) <= SQUARED_EPSILON && along < bestAlong)) {
      bestDistance = distance;
      bestAlong = along;
    }
    traversed += length;
  }
  return ((bestAlong / perimeter) % 1 + 1) % 1;
}

function raySegmentIntersection(origin, direction, a, b) {
  const edgeX = b[0] - a[0], edgeY = b[1] - a[1];
  const deltaX = a[0] - origin[0], deltaY = a[1] - origin[1];
  const denominator = cross(direction[0], direction[1], edgeX, edgeY);
  if (Math.abs(denominator) <= EPSILON) return null;
  const rayT = cross(deltaX, deltaY, edgeX, edgeY) / denominator;
  const edgeT = cross(deltaX, deltaY, direction[0], direction[1]) / denominator;
  if (rayT < -EPSILON || edgeT < -EPSILON || edgeT > 1 + EPSILON) return null;
  const t = Math.max(0, rayT);
  return { t, point: [origin[0] + direction[0] * t, origin[1] + direction[1] * t] };
}

/**
 * Return the perimeter fraction where a ray from a valid interior point exits
 * a ring. Concave outlines use the first positive crossing, not an arbitrary
 * far-side crossing through a later lobe.
 */
export function fraccionEnDireccion(ring, degrees) {
  const points = normalizarAnilloBorde(ring);
  if (points.length < 3 || !finite(degrees) || areaAnillo(points) === 0) return 0;
  const origin = puntoInteriorAnillo(points);
  if (!origin) return 0;
  const angle = (Number(degrees) * Math.PI) / 180;
  const direction = [Math.cos(angle), Math.sin(angle)];
  const intersections = [];
  for (let index = 0; index < points.length; index += 1) {
    const hit = raySegmentIntersection(origin, direction, points[index], points[(index + 1) % points.length]);
    if (!hit || hit.t <= EPSILON) continue;
    if (!intersections.some((other) => Math.abs(other.t - hit.t) <= EPSILON * 10)) intersections.push(hit);
  }
  intersections.sort((a, b) => a.t - b.t);
  return intersections.length ? nearestPerimeterFraction(points, intersections[0].point) : 0;
}

/** Create a filled outer silhouette and retain its largest outer ring. */
export function siluetaLlena(wasm, transform, crossSections) {
  if (!wasm?.CrossSection || !crossSections || typeof crossSections.values !== 'function') return null;
  const source = [...crossSections.values()].filter((section) => section && typeof section.toPolygons === 'function' && !(typeof section.isEmpty === 'function' && section.isEmpty()));
  if (!source.length) return null;
  const apply = typeof transform === 'function' ? transform : (value) => value;
  const silhouette = apply(wasm.CrossSection.union(source));
  const outer = silhouette.toPolygons()
    .map(normalizarAnilloBorde)
    .filter((ring) => ring.length >= 3 && areaAnillo(ring) > EPSILON);
  if (!outer.length) return null;
  const principal = outer.reduce((largest, ring) => areaAnillo(ring) > areaAnillo(largest) ? ring : largest);
  return {
    llena: apply(new wasm.CrossSection(outer, 'NonZero')),
    principal,
  };
}

/** Rotation to orient an accessory around the supplied edge tangent. */
export const giroEnBorde = (edge) => {
  const tangent = edge?.tg ?? edge?.tangent;
  if (!point2(tangent)) throw new TypeError('An edge tangent is required.');
  const length = Math.hypot(Number(tangent[0]), Number(tangent[1]));
  if (length <= EPSILON) throw new RangeError('The edge tangent cannot be zero.');
  return (Math.atan2(-Number(tangent[1]) / length, -Number(tangent[0]) / length) * 180) / Math.PI;
};

/** Orient a Manifold/section object along an edge point and translate it. */
export const enBorde = (transform, edge, mesh, z0 = 0) => {
  if (!edge || !point2(edge.p) || !mesh || typeof mesh.rotate !== 'function' || typeof mesh.translate !== 'function') {
    throw new TypeError('A valid edge point and transformable mesh are required.');
  }
  const apply = typeof transform === 'function' ? transform : (value) => value;
  const z = finite(z0) ? Number(z0) : 0;
  const rotated = apply(mesh.rotate([0, 0, giroEnBorde(edge)]));
  return apply(rotated.translate([Number(edge.p[0]), Number(edge.p[1]), z]));
};

/**
 * Shared geometry primitives for clearance-aware hardware seats in native
 * sampled-grid thermoforming tools (front and rear faces).
 *
 * The caller owns Manifold objects. Pass a keep callback tied to its arena or
 * transient cleanup list so raw/offset CrossSections follow the same lifetime
 * as the corresponding boolean operation.
 */
import { pointInRing, signedArea } from '../geometry/polygon.mjs?build=2.1.0';

const EPS = 1e-6;

export const THERMOFORM_FRONT_GRID_SEAT_ROLES = Object.freeze([
  'argolla', 'arito', 'rosca', 'gancho', 'saliente-tab',
  'hinge', 'neck-front', 'neck-foot',
]);

export const THERMOFORM_REAR_GRID_SEAT_ROLES = Object.freeze([
  'argolla', 'arito', 'rosca', 'gancho', 'saliente-tab',
  'hinge', 'neck-rear', 'neck-foot',
]);

function cleanRing(input, epsilon = EPS) {
  if (!Array.isArray(input)) return null;
  const ring = input.map((point) => [Number(point?.[0]), Number(point?.[1])])
    .filter(([x, y]) => Number.isFinite(x) && Number.isFinite(y));
  if (ring.length > 1 && Math.hypot(ring[0][0] - ring.at(-1)[0], ring[0][1] - ring.at(-1)[1]) < epsilon) ring.pop();
  return ring.length >= 3 && Math.abs(signedArea(ring)) > epsilon ? ring : null;
}

/**
 * Project the actual closed accessory triangles to a positive-fill 2D section.
 * Face winding is normalised before union so internal openings remain open.
 * `keep` must register all returned/intermediate Manifold objects for cleanup.
 */
export function projectThermoformAccessoryFootprint(runtime, mesh, clearance = 0, { keep = (value) => value, epsilon = EPS } = {}) {
  if (typeof keep !== 'function' || !runtime?.CrossSection?.ofPolygons || !(Number.isFinite(epsilon) && epsilon > 0)) return null;
  if (!(mesh?.vert instanceof Float32Array) || !(mesh?.tri instanceof Uint32Array)
    || mesh.vert.length < 9 || mesh.tri.length < 3 || mesh.vert.length % 3 || mesh.tri.length % 3) return null;

  const polygons = [];
  const vertices = mesh.vert, triangles = mesh.tri;
  for (let index = 0; index + 2 < triangles.length; index += 3) {
    const a = triangles[index] * 3, b = triangles[index + 1] * 3, c = triangles[index + 2] * 3;
    if (a + 2 >= vertices.length || b + 2 >= vertices.length || c + 2 >= vertices.length) continue;
    const polygon = [
      [vertices[a], vertices[a + 1]],
      [vertices[b], vertices[b + 1]],
      [vertices[c], vertices[c + 1]],
    ];
    const area2 = (polygon[1][0] - polygon[0][0]) * (polygon[2][1] - polygon[0][1])
      - (polygon[1][1] - polygon[0][1]) * (polygon[2][0] - polygon[0][0]);
    if (Math.abs(area2) < 1e-7) continue;
    if (area2 < 0) polygon.reverse();
    polygons.push(polygon);
  }
  if (!polygons.length) return null;

  const raw = keep(runtime.CrossSection.ofPolygons(polygons, 'Positive'));
  if (!raw || raw.isEmpty() || raw.area() < 0.05) return null;
  const rawAreaMm2 = raw.area();
  const requestedClearance = Number(clearance);
  if (!(Number.isFinite(requestedClearance) && requestedClearance > epsilon)) {
    return { section: raw, rawAreaMm2, expandedAreaMm2: rawAreaMm2 };
  }

  let expanded = null;
  try { expanded = raw.offset(requestedClearance, 'Round', 2, 24); }
  catch { /* retain exact footprint if the offset is numerically unstable */ }
  if (expanded && !expanded.isEmpty() && expanded.area() + 1e-6 >= rawAreaMm2) {
    return { section: keep(expanded), rawAreaMm2, expandedAreaMm2: expanded.area() };
  }
  expanded?.delete?.();
  return { section: raw, rawAreaMm2, expandedAreaMm2: rawAreaMm2 };
}

/** Sample the female formed surface under a 2D accessory footprint. */
export function measureThermoformFemaleSurfaceRange(footprint, field, femaleSurface, { epsilon = EPS } = {}) {
  if (!footprint || !field || !femaleSurface || !Number.isInteger(field.nx) || !Number.isInteger(field.ny)
    || !(field.paso > 0) || femaleSurface.length < field.nx * field.ny
    || !(Number.isFinite(epsilon) && epsilon > 0)) return null;
  const rings = footprint.toPolygons().map((ring) => cleanRing(ring, epsilon)).filter(Boolean);
  if (!rings.length) return null;
  let min = Infinity, max = -Infinity, samples = 0;
  for (let y = 0; y < field.ny; y += 1) {
    const py = field.y0 + y * field.paso;
    for (let x = 0; x < field.nx; x += 1) {
      const px = field.x0 + x * field.paso;
      let inside = false;
      for (const ring of rings) if (pointInRing([px, py], ring, { includeBoundary: true })) inside = !inside;
      if (!inside) continue;
      const value = Number(femaleSurface[y * field.nx + x]);
      if (!Number.isFinite(value)) continue;
      min = Math.min(min, value);
      max = Math.max(max, value);
      samples += 1;
    }
  }
  return samples ? { min, max, samples } : null;
}

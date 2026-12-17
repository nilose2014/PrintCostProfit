/**
 * 2D region operations built on Manifold CrossSection.
 * Inputs and outputs are arrays of XY contours in millimetres.
 */
import { normaliseRing, findSelfIntersections } from './polygon.mjs';

function validateContours(contours, label) {
  if (!Array.isArray(contours) || contours.length === 0) {
    throw new TypeError(`${label} must contain at least one contour.`);
  }
  return contours.map((contour, index) => {
    // Keep ring winding: Manifold uses opposite winding to represent holes.
    const ring = normaliseRing(contour);
    const intersections = findSelfIntersections(ring);
    if (intersections.length) {
      const error = new Error(`${label}[${index}] self-intersects.`);
      error.code = 'CONTOUR_SELF_INTERSECTION';
      error.details = { contourIndex: index, intersections };
      throw error;
    }
    return ring;
  });
}

export function combineRegions(runtime, contours, operation = 'union') {
  const validated = validateContours(contours, 'contours');
  const sections = [];
  try {
    for (const ring of validated) sections.push(runtime.CrossSection.ofPolygons([ring]));
    let result;
    if (operation === 'union') result = runtime.CrossSection.union(sections);
    else if (operation === 'intersect') result = runtime.CrossSection.intersection(sections);
    else if (operation === 'difference') {
      if (sections.length < 2) throw new RangeError('Difference needs a base contour and at least one cutter.');
      result = sections.slice(1).reduce((current, next) => {
        const updated = current.subtract(next);
        if (current !== sections[0]) current.delete();
        return updated;
      }, sections[0].clone());
    } else {
      throw new RangeError(`Unsupported region operation: ${operation}`);
    }
    try {
      return result.toPolygons().map((ring) => normaliseRing(ring));
    } finally { result.delete(); }
  } finally {
    for (let i = sections.length - 1; i >= 0; i -= 1) {
      try { sections[i].delete(); } catch { /* best-effort WASM cleanup */ }
    }
  }
}

export function offsetRegion(runtime, contour, distanceMm, { join = 'Round', miterLimit = 2, segments = 16 } = {}) {
  const [ring] = validateContours([contour], 'contour');
  const distance = Number(distanceMm);
  if (!Number.isFinite(distance) || Math.abs(distance) > 20) throw new RangeError('Offset distance must be between -20 and 20 mm.');
  const source = runtime.CrossSection.ofPolygons([ring]);
  try {
    const expanded = source.offset(distance, join, miterLimit, segments);
    try {
      return expanded.toPolygons().map((poly) => normaliseRing(poly));
    } finally { expanded.delete(); }
  } finally { source.delete(); }
}

export function measureRegion(runtime, contours) {
  const validated = validateContours(contours, 'contours');
  const section = runtime.CrossSection.ofPolygons(validated);
  try {
    const bounds = section.bounds();
    return {
      areaMm2: section.area(),
      perimeterMm: section.toPolygons().reduce((sum, ring) => {
        let length = 0;
        for (let i = 0; i < ring.length; i += 1) {
          const a = ring[i]; const b = ring[(i + 1) % ring.length];
          length += Math.hypot(b[0] - a[0], b[1] - a[1]);
        }
        return sum + length;
      }, 0),
      boundsMm: { min: [...bounds.min], max: [...bounds.max] },
    };
  } finally { section.delete(); }
}

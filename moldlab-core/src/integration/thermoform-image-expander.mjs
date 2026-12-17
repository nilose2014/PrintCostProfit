/**
 * Native MoldLab implementation of Thermoform's image-protection expander.
 * It offsets the source silhouette and carries each exterior colour region
 * outward while keeping the original artwork geometry unchanged inside.
 */
import { signedArea } from '../geometry/polygon.mjs?build=2.1.0';

const EPS = 1e-8;
const finite = (value, fallback = 0) => Number.isFinite(Number(value)) ? Number(value) : fallback;

function cleanRing(input) {
  if (!Array.isArray(input)) return null;
  const ring = input.map((point) => [Number(point?.[0]), Number(point?.[1])])
    .filter(([x, y]) => Number.isFinite(x) && Number.isFinite(y));
  if (ring.length > 1 && Math.hypot(ring[0][0] - ring.at(-1)[0], ring[0][1] - ring.at(-1)[1]) < EPS) ring.pop();
  return ring.length >= 3 && Math.abs(signedArea(ring)) > EPS ? ring : null;
}

/** Return a prepared design, leaving the editor's saved object untouched. */
export function prepareThermoformImageExpander(runtime, design) {
  const options = design?.opciones || {};
  const widthMm = options.cuidarImagen ? Math.max(0, finite(options.anchoExpansor, 3)) : 0;
  if (!(widthMm > EPS) || design?.expansor) {
    return { supported: true, design, expanded: Boolean(design?.expansor), widthMm: design?.expansor?.ancho || 0, reason: null };
  }
  if (!runtime?.CrossSection?.ofPolygons) throw new TypeError('MoldLab CrossSection runtime is required for image expansion.');
  const drawing = (design.dibujo || []).map(cleanRing).filter(Boolean);
  const positive = drawing.filter((ring) => signedArea(ring) > 0);
  const negative = drawing.filter((ring) => signedArea(ring) < 0);
  const borderWidth = Math.max(0, finite(design.borde?.ancho, 0));
  if (!positive.length || !(borderWidth > EPS) || design.borde?.hacia === 'adentro') {
    return { supported: true, design, expanded: false, widthMm: 0, reason: 'expander-needs-outward-border' };
  }
  // Scan bounds iteratively: raster contours can contain hundreds of thousands
  // of vertices, which must not be spread into Math.min/Math.max arguments.
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const ring of positive) for (const [x, y] of ring) {
    if (x < minX) minX = x; if (x > maxX) maxX = x;
    if (y < minY) minY = y; if (y > maxY) maxY = y;
  }
  const side = Math.max(maxX - minX, maxY - minY);
  const targetSize = Math.max(EPS, finite(options.ancho, 100));
  if (!(side > EPS)) return { supported: true, design, expanded: false, widthMm: 0, reason: 'expander-empty-outline' };
  // The source image is normalised to its requested size; convert the mm
  // expander width back into the drawing's own coordinate system.
  const offset = widthMm * side / targetSize;
  const owned = [];
  const keep = (value) => { if (value && typeof value.delete === 'function') owned.push(value); return value; };
  try {
    const core = keep(runtime.CrossSection.ofPolygons(positive, 'NonZero'));
    const expanded = keep(core.offset(offset, 'Round', 2, 64));
    const annulus = keep(expanded.subtract(core));
    const regionSections = (design.regiones || []).map((region) => {
      const polygons = (region?.poligonos || []).map(cleanRing).filter(Boolean);
      return polygons.length ? keep(runtime.CrossSection.ofPolygons(polygons, 'EvenOdd')) : null;
    });
    const outsideAreaByRegion = [];
    const adjusted = regionSections.map((section, index) => {
      if (!section) { outsideAreaByRegion[index] = 0; return null; }
      const inside = keep(section.intersect(core));
      const outside = keep(section.subtract(core));
      const outsideArea = outside.area();
      outsideAreaByRegion[index] = outsideArea;
      let carried = null;
      if (outsideArea > EPS) {
        const union = keep(core.add(outside));
        const grown = keep(union.offset(offset, 'Round', 2, 64));
        carried = keep(grown.subtract(expanded));
      }
      let result = carried && !carried.isEmpty() ? keep(inside.add(carried)) : keep(inside.clone());
      return result;
    });
    let colourIndex = -1, largestOutside = 0;
    for (let index = 0; index < outsideAreaByRegion.length; index += 1) {
      if (outsideAreaByRegion[index] > largestOutside) { largestOutside = outsideAreaByRegion[index]; colourIndex = index; }
    }
    if (colourIndex >= 0 && adjusted[colourIndex]) {
      const combined = keep(adjusted[colourIndex].add(annulus));
      adjusted[colourIndex].delete();
      adjusted[colourIndex] = combined;
    }
    const regions = (design.regiones || []).map((region, index) => adjusted[index]
      ? { ...region, poligonos: adjusted[index].toPolygons() }
      : region);
    const expandedDrawing = [
      ...expanded.toPolygons().filter((ring) => signedArea(ring) > 0),
      ...negative,
    ];
    const prepared = {
      ...design,
      regiones: regions,
      dibujo: expandedDrawing,
      expansor: { dibujo: positive.map((ring) => ring.map((point) => [...point])), ancho: widthMm, color: colourIndex },
      opciones: { ...options, cuidarImagen: false },
    };
    return { supported: true, design: prepared, expanded: true, widthMm, reason: null, colourIndex };
  } finally {
    for (let index = owned.length - 1; index >= 0; index -= 1) {
      try { owned[index].delete(); } catch { /* best-effort WASM cleanup */ }
    }
  }
}

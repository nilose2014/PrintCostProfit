// Geometría 2D del marco, su franja flexible y el anillo del expansor.
// MoldLab Core es propietario de las operaciones CrossSection; el host inyecta
// el runtime Manifold y la función de ciclo de vida WASM para mantener la arena.

export const LAMINATE_FRAME_MIN_SOLID_MM = 1.5;
export const LAMINATE_FRAME_OFFSET_SEGMENTS = 64;

/**
 * Structural perimeter must rise above the thermoplastic sheet instead of
 * ending flush with (or below) it. Keep a practical minimum 0.8 mm lip and
 * scale the extra height for thicker sheets so the rim always grows with the
 * selected sheet thickness.
 */
export function resolveThermoformPerimeterHeightMm(sheetThicknessMm, configuredHeightMm = 0) {
  const thickness = Math.max(0.4, Number.isFinite(Number(sheetThicknessMm)) ? Number(sheetThicknessMm) : 1);
  const minimumExtra = Math.max(0.8, thickness * 0.25);
  const configured = Number.isFinite(Number(configuredHeightMm)) ? Number(configuredHeightMm) : 0;
  return Math.max(thickness + minimumExtra, configured);
}

/**
 * Return the exact top Z of the visible artwork on the printed sheet. The
 * mesh-margin band must finish at this height (never above it), including
 * classic per-colour steps. `impresion` is the same extra height consumed by
 * the production sheet and native print-zone builders.
 */
export function resolveThermoformMeshTopHeightMm(design, sheetThicknessMm) {
  const thickness = Math.max(0.4, Number.isFinite(Number(sheetThicknessMm)) ? Number(sheetThicknessMm) : 1);
  const options = design?.opciones || {};
  if (options.modo !== 'altura') return thickness;
  const regions = Array.isArray(design?.regiones) ? design.regiones : [];
  const colours = Array.isArray(design?.colores) ? design.colores : [];
  let maximumExtra = 0;
  for (let index = 0; index < regions.length; index += 1) {
    const sourceIndex = Number.isInteger(Number(regions[index]?.sourceColorIndex))
      ? Number(regions[index].sourceColorIndex) : index;
    const colour = colours[sourceIndex] || {};
    if (colour.incluir === false) continue;
    const extra = Number(colour.impresion);
    if (Number.isFinite(extra)) maximumExtra = Math.max(maximumExtra, extra);
  }
  return Number((thickness + Math.max(0, maximumExtra)).toFixed(6));
}

const keepSection = (keep, section) => (typeof keep === 'function' ? keep(section) : section);
const addSections = (keep, first, second) => {
  if (!first) return second || null;
  if (!second) return first;
  return keep(first.add(second));
};

/**
 * Construct the frame band used by both the printed laminate and the final
 * pressed part. `largeHoles` is already classified by the host, so this module
 * only owns the geometric offsets/booleans and does not decide which holes are
 * manufacturable.
 *
 * @param {object} wasm Manifold WASM runtime exposing CrossSection.
 * @param {(value:any)=>any} keep Host-owned WASM lifetime registration callback.
 * @param {object} input
 * @returns {{band: object|null, widthMm: number}}
 */
export function buildThermoformFrameBand(wasm, keep, {
  filledSilhouette,
  drawingSection = null,
  holesSection = null,
  largeHoles = null,
  border = null,
  frameOptions = {},
} = {}) {
  if (!wasm?.CrossSection || !filledSilhouette) {
    throw new TypeError('A Manifold CrossSection runtime and filled silhouette are required.');
  }

  const hasUniformBorder = !!(drawingSection && Number(border?.ancho) > 0);
  const widthMm = hasUniformBorder ? Number(border.ancho) : Number(frameOptions.ancho) || 0;
  const frameEnabled = Boolean(frameOptions.activo);
  const includeHoles = frameOptions.huecos !== false;
  let band = null;

  const holeRing = (width) => {
    if (!largeHoles || !(width > 0)) return null;
    const expanded = keepSection(keep, largeHoles.offset(width, 'Round', 2, LAMINATE_FRAME_OFFSET_SEGMENTS));
    const outside = keepSection(keep, expanded.subtract(largeHoles));
    return keepSection(keep, outside.intersect(filledSilhouette));
  };

  if (frameEnabled && hasUniformBorder) {
    const inner = border.hacia === 'adentro'
      ? keepSection(keep, drawingSection.offset(-Number(border.ancho), 'Round', 2, LAMINATE_FRAME_OFFSET_SEGMENTS))
      : drawingSection;
    band = keepSection(keep, filledSilhouette.subtract(inner));

    // Outward uniform border: use the strip already removed from the original
    // large hole contours. Inward border: add a matching ring around the hole.
    if (includeHoles && largeHoles) {
      const holeBand = holesSection && border.hacia !== 'adentro'
        ? keepSection(keep, keepSection(keep, holesSection.subtract(largeHoles)).intersect(filledSilhouette))
        : holeRing(Number(border.ancho));
      band = addSections(keep, band, holeBand);
    }
    if (band.isEmpty()) band = null;
  } else if (frameEnabled && Number(frameOptions.ancho) > 0) {
    const inner = keepSection(keep, filledSilhouette.offset(-Number(frameOptions.ancho), 'Round', 2, LAMINATE_FRAME_OFFSET_SEGMENTS));
    band = keepSection(keep, filledSilhouette.subtract(inner));
    if (includeHoles) band = addSections(keep, band, holeRing(Number(frameOptions.ancho)));
    if (band?.isEmpty()) band = null;
  }

  return { band, widthMm };
}

/**
 * Split the inner side of a frame into a solid outer rim and a flexible strip.
 * The remaining solid rim is never allowed to become thinner than 1.5 mm.
 * The exact historical offset/rounding parameters are retained.
 */
export function splitThermoformFlexibleFrame(wasm, keep, {
  filledSilhouette,
  band,
  frameWidthMm = 0,
  requestedFlexWidthMm = 1,
  minimumSolidWidthMm = LAMINATE_FRAME_MIN_SOLID_MM,
} = {}) {
  if (!band) return { solidBand: null, flexibleBand: null, flexWidthMm: 0 };
  if (!filledSilhouette) throw new TypeError('A filled silhouette is required when splitting a frame band.');

  const requested = Number(requestedFlexWidthMm ?? 1) || 0;
  const width = Math.max(0, Math.min(requested, (Number(frameWidthMm) || 0) - minimumSolidWidthMm));
  const innerArea = keepSection(keep, filledSilhouette.subtract(band));
  let solidBand = band;
  if (width > 0 && !innerArea.isEmpty()) {
    const innerOffset = keepSection(keep, innerArea.offset(width, 'Round', 2, LAMINATE_FRAME_OFFSET_SEGMENTS));
    const candidate = keepSection(keep, band.subtract(innerOffset));
    solidBand = candidate.isEmpty() ? band : candidate;
  }
  const flexibleBand = solidBand !== band ? keepSection(keep, band.subtract(solidBand)) : null;
  return {
    solidBand,
    flexibleBand: flexibleBand?.isEmpty() ? null : flexibleBand,
    flexWidthMm: solidBand === band ? 0 : width,
  };
}

/**
 * Build the expansion ring between the expanded outline and its original
 * outline. The frame is subtracted so the ring only belongs to the laminate
 * area, not to the coloured frame band.
 *
 * @param {object} wasm Manifold WASM runtime exposing CrossSection.
 * @param {(value:any)=>any} keep Host-owned WASM lifetime registration callback.
 * @param {object} input
 * @returns {object|null}
 */
export function buildThermoformExpansionGeometry(wasm, keep, {
  expandedDrawingSection,
  originalDrawingPolygons = [],
  centerX = 0,
  centerY = 0,
  scale = 1,
  frameBand = null,
} = {}) {
  if (!expandedDrawingSection || !Array.isArray(originalDrawingPolygons) || !originalDrawingPolygons.length) {
    return { originalDrawingSection: null, ring: null };
  }
  if (!wasm?.CrossSection) throw new TypeError('A Manifold CrossSection runtime is required.');
  const scaledOriginal = originalDrawingPolygons.map((ring) => ring.map(([x, y]) => [
    (x - centerX) * scale,
    (y - centerY) * scale,
  ]));
  const original = keepSection(keep, new wasm.CrossSection(scaledOriginal, 'NonZero'));
  let ring = keepSection(keep, expandedDrawingSection.subtract(original));
  if (frameBand) ring = keepSection(keep, ring.subtract(frameBand));
  return { originalDrawingSection: original, ring: ring.isEmpty() ? null : ring };
}

import { areaAnillo } from '../vector/raster-vectorizer.mjs';

export const THERMOFORM_EXPANSION_OFFSET_SEGMENTS = 64;

function ringBounds(rings) {
  const bounds = { min: [Infinity, Infinity], max: [-Infinity, -Infinity] };
  for (const ring of rings) {
    for (const [x, y] of ring) {
      if (x < bounds.min[0]) bounds.min[0] = x;
      if (y < bounds.min[1]) bounds.min[1] = y;
      if (x > bounds.max[0]) bounds.max[0] = x;
      if (y > bounds.max[1]) bounds.max[1] = y;
    }
  }
  return bounds;
}

/**
 * Expand the drawing and its outside colour regions for the thermoforming
 * stretch-protection ring. The host owns the UI option and warning text; Core
 * owns all reusable CrossSection offsets, unions and colour-region booleans.
 *
 * Every temporary Manifold CrossSection is disposed before returning. Only
 * plain polygon arrays and the original design data cross the host boundary.
 *
 * @param {object} wasm Manifold WASM runtime exposing CrossSection.
 * @param {object} design PCP-neutral thermoform design record.
 * @param {number} requestedWidthMm requested expansion width in millimetres.
 * @param {number} targetSizeMm drawing's target longest side in millimetres.
 * @returns {{design: object, applied: boolean, warning: string|null, expansionWidthMm: number, imageOffset: number}}
 */
export function buildThermoformExpansionDesign(wasm, design, requestedWidthMm, targetSizeMm) {
  const widthMm = Math.max(0, Number(requestedWidthMm) || 0);
  if (!design || typeof design !== 'object') throw new TypeError('A thermoform design is required.');
  if (!(widthMm > 0) || design.expansor) {
    return { design, applied: false, warning: null, expansionWidthMm: widthMm, imageOffset: 0 };
  }
  if (!design.dibujo?.length || !(Number(design.borde?.ancho) > 0) || design.borde.hacia === 'adentro') {
    return { design, applied: false, warning: 'expansion-requires-outward-uniform-border', expansionWidthMm: widthMm, imageOffset: 0 };
  }
  if (!wasm?.CrossSection) throw new TypeError('A Manifold CrossSection runtime is required.');
  if (!Array.isArray(design.regiones)) throw new TypeError('Thermoform design regions must be an array.');

  const positiveRings = design.dibujo.filter((ring) => areaAnillo(ring) > 0);
  const negativeRings = design.dibujo.filter((ring) => areaAnillo(ring) < 0);
  if (!positiveRings.length) {
    return { design, applied: false, warning: null, expansionWidthMm: widthMm, imageOffset: 0 };
  }

  const bounds = ringBounds(positiveRings.length ? positiveRings : design.dibujo);
  const longestSide = Math.max(bounds.max[0] - bounds.min[0], bounds.max[1] - bounds.min[1]);
  if (!(longestSide > 0)) {
    return { design, applied: false, warning: null, expansionWidthMm: widthMm, imageOffset: 0 };
  }
  const imageOffset = (widthMm * longestSide) / (Number(targetSizeMm) || 100);
  const arena = [];
  const keep = (value) => {
    if (value && typeof value.delete === 'function') arena.push(value);
    return value;
  };

  try {
    const drawing = keep(new wasm.CrossSection(positiveRings, 'NonZero'));
    const expandedDrawing = keep(drawing.offset(imageOffset, 'Round', 2, THERMOFORM_EXPANSION_OFFSET_SEGMENTS));
    const expansionRing = keep(expandedDrawing.subtract(drawing));

    // Preserve the inner part of each colour; expand only its portion outside
    // the original drawing so the drawing's raised relief is not stretched.
    const regionSections = design.regiones.map((region) => (
      region?.poligonos?.length ? keep(new wasm.CrossSection(region.poligonos, 'EvenOdd')) : null
    ));
    let expansionColourIndex = -1;
    let largestOutsideArea = 0;
    const expandedOutsideRegions = regionSections.map((regionSection, index) => {
      if (!regionSection) return null;
      const outside = keep(regionSection.subtract(drawing));
      const outsideArea = outside.area();
      if (!(outsideArea > 1e-9)) return null;
      if (outsideArea > largestOutsideArea) {
        largestOutsideArea = outsideArea;
        expansionColourIndex = index;
      }
      const expandedRegion = keep(keep(drawing.add(outside)).offset(
        imageOffset,
        'Round',
        2,
        THERMOFORM_EXPANSION_OFFSET_SEGMENTS,
      ));
      return keep(expandedRegion.subtract(expandedDrawing));
    });

    const regions = design.regiones.map((region, index) => {
      const source = regionSections[index];
      if (!source) return region;
      let result = keep(source.intersect(drawing));
      if (expandedOutsideRegions[index]) result = keep(result.add(expandedOutsideRegions[index]));
      if (index === expansionColourIndex) result = keep(result.add(expansionRing));
      return { ...region, poligonos: result.toPolygons() };
    });

    const drawingPolygons = [
      ...expandedDrawing.toPolygons().filter((ring) => areaAnillo(ring) > 0),
      ...negativeRings,
    ];
    return {
      design: {
        ...design,
        regiones: regions,
        dibujo: drawingPolygons,
        expansor: { dibujo: positiveRings, ancho: widthMm, color: expansionColourIndex },
      },
      applied: true,
      warning: null,
      expansionWidthMm: widthMm,
      imageOffset,
    };
  } finally {
    for (let index = arena.length - 1; index >= 0; index -= 1) {
      try { arena[index].delete(); } catch { /* release all other WASM handles */ }
    }
  }
}

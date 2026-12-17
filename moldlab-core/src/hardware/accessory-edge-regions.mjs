/**
 * PCP / MoldLab Core — deterministic classification of thermoform edge regions.
 * Owns hole analysis and dominant boundary-colour selection using Manifold
 * CrossSection operations supplied by the caller.
 */
import { areaAnillo, MIN_HUECO, MIN_AREA_HUECO } from './accessory-edge-geometry.mjs';

const keep = (track, value) => (typeof track === 'function' ? track(value) : value);
const sectionEmpty = (section) => !section || (typeof section.isEmpty === 'function' && section.isEmpty());
const finitePositive = (value, fallback) => Number.isFinite(Number(value)) ? Math.max(0, Number(value)) : fallback;

function validSections(colorSections) {
  if (!(colorSections instanceof Map)) return new Map();
  return new Map([...colorSections].filter(([key, section]) => key != null && section && typeof section.intersect === 'function'));
}

/**
 * Analyse voids in the colour composition, retain large openings and choose
 * the colour with greatest area along the outer silhouette boundary.
 * The result preserves the original public fields and also exposes diagnostics.
 */
export function analyzeThermoformEdgeRegions(wasm, track, {
  colorSections,
  filledSilhouette,
  existingLargeHoles = null,
  minHoleMm = MIN_HUECO,
  minHoleAreaMm2 = MIN_AREA_HUECO,
  requestedFrameColor = null,
  analyseHoles = true,
} = {}) {
  if (!wasm?.CrossSection || !filledSilhouette || typeof filledSilhouette.subtract !== 'function') {
    throw new TypeError('A CrossSection runtime and filled silhouette are required.');
  }
  const sections = validSections(colorSections);
  const minHole = finitePositive(minHoleMm, MIN_HUECO);
  const minArea = finitePositive(minHoleAreaMm2, MIN_AREA_HUECO);
  let holes = null, largeHoles = null, smallHoleCount = 0, largeHoleCount = 0;

  if (analyseHoles && sections.size) {
    const colourUnion = keep(track, wasm.CrossSection.union([...sections.values()]));
    holes = keep(track, filledSilhouette.subtract(colourUnion));
  }

  if (holes && !sectionEmpty(holes)) {
    const largeRings = [];
    for (const rawRing of holes.toPolygons()) {
      const area = areaAnillo(rawRing);
      if (!(area > 0)) continue;
      const candidate = keep(track, new wasm.CrossSection([rawRing], 'Positive'));
      let isLarge = false;
      if (existingLargeHoles && !sectionEmpty(existingLargeHoles)) {
        const overlap = keep(track, candidate.intersect(existingLargeHoles));
        isLarge = !sectionEmpty(overlap) && Number(overlap.area()) > 1e-8;
      } else if (minHole > 0) {
        const eroded = keep(track, candidate.offset(-minHole / 2, 'Round'));
        isLarge = !sectionEmpty(eroded);
      }
      if (isLarge) {
        largeRings.push(rawRing);
        largeHoleCount += 1;
      } else if (area >= minArea) {
        smallHoleCount += 1;
      }
    }
    if (largeRings.length) largeHoles = keep(track, new wasm.CrossSection(largeRings, 'Positive'));
  }

  const contour = largeHoles ? keep(track, filledSilhouette.subtract(largeHoles)) : filledSilhouette;
  let frameColor = requestedFrameColor != null && sections.has(requestedFrameColor) ? requestedFrameColor : null;
  const boundaryAreaByColor = {};
  if (frameColor == null && sections.size) {
    const inset = keep(track, filledSilhouette.offset(-1, 'Round'));
    const boundaryRing = keep(track, filledSilhouette.subtract(inset));
    let greatestArea = -1;
    for (const [key, section] of sections) {
      const intersection = keep(track, section.intersect(boundaryRing));
      const area = intersection && typeof intersection.area === 'function' ? Number(intersection.area()) : 0;
      const measured = Number.isFinite(area) && area > 0 ? area : 0;
      boundaryAreaByColor[key] = measured;
      // Strict > keeps ties deterministic in source Map insertion order.
      if (measured > greatestArea) {
        greatestArea = measured;
        frameColor = key;
      }
    }
  } else if (frameColor != null) {
    for (const [key] of sections) boundaryAreaByColor[key] = null;
  }

  return {
    holes,
    largeHoles,
    contour,
    smallHoleCount,
    frameColor,
    largeHoleCount,
    boundaryAreaByColor,
  };
}

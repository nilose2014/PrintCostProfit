// Builds the stepped thermoform body as a set of exact, ordered CrossSection slices.
// Numerical corner and wall profiles are isolated in thermoform-level-profiles.mjs.

import {
  LEVEL_EPSILON_AREA,
  calculateThermoformStepRadii,
  quarterCircleInset,
  createExpansionWallProfile,
  sampleThermoformLevelCuts,
} from './thermoform-level-profiles.mjs?build=2.1.0';

const EPS_GEOMETRY = 1e-5;
const EPS_CONTACT = 0.05;

export function radiosDelEscalon(options, height, isFrame) {
  return calculateThermoformStepRadii(options, height, isFrame);
}

function normaliseLevels(heights) {
  const values = [...heights.values()]
    .map(Number)
    .filter((height) => Number.isFinite(height) && height > 1e-6)
    .map((height) => Number(height.toFixed(3)));
  return [...new Set(values)].sort((a, b) => a - b);
}

function segmentsForOffset(distance) {
  return Math.max(16, Math.min(128, Math.ceil((2 * Math.PI * distance) / 0.2)));
}

function createCrossSectionTools(wasm, retain) {
  const keep = typeof retain === 'function' ? retain : (value) => value;
  const keepResult = (value) => keep(value);
  const unite = (sections) => keepResult(wasm.CrossSection.union(sections));
  const grow = (section, distance) => distance > EPS_GEOMETRY
    ? keepResult(section.offset(distance, 'Round', 2, segmentsForOffset(distance)))
    : section;
  return { keep: keepResult, unite, grow };
}

function assertLevelInputs({ heights, colorSections, interior, base, boundsRect }) {
  if (!heights || typeof heights[Symbol.iterator] !== 'function') throw new TypeError('Las alturas deben ser un mapa iterable.');
  if (!(colorSections instanceof Map)) throw new TypeError('Las secciones por color deben ser un Map.');
  if (!interior || !base || !boundsRect) throw new TypeError('Faltan las secciones base, interior o límites del termoformado.');
  for (const [color, height] of heights) {
    if (!Number.isFinite(Number(height))) throw new TypeError(`Altura no válida para el color ${String(color)}.`);
  }
}

/**
 * Builds the pressed body from per-colour heights and planar cross-sections.
 * The result preserves the existing `tramos`, `escalones`, `finas`, `maximo` and `paso` contract.
 */
export function buildThermoformLevelGeometry(wasm, retain, input) {
  const {
    options: optionsInput = {},
    heights,
    colorSections,
    interior,
    base,
    boundsRect,
    expansion = null,
  } = input || {};

  const levels = heights && typeof heights.values === 'function' ? normaliseLevels(heights) : [];
  if (levels.length === 0) return { tramos: [], escalones: [], finas: [], paso: 0 };
  assertLevelInputs({ heights, colorSections, interior, base, boundsRect });
  if (!wasm?.CrossSection?.union || typeof retain !== 'function') {
    throw new TypeError('Se necesita el runtime Manifold y su retenedor de CrossSections.');
  }

  const options = optionsInput || {};
  const zLevels = [0, ...levels];
  const count = levels.length;
  const { keep, unite, grow } = createCrossSectionTools(wasm, retain);

  // Threshold regions: A[i] contains all colour areas whose formed height reaches level i.
  const atOrAbove = [base];
  for (let levelIndex = 1; levelIndex <= count; levelIndex += 1) {
    const threshold = zLevels[levelIndex];
    const sections = [];
    for (const [color, height] of heights) {
      if (Number(Number(height).toFixed(3)) < threshold) continue;
      const section = colorSections.get(color);
      if (!section) throw new Error(`No existe una sección geométrica para el color ${String(color)}.`);
      sections.push(section);
    }
    atOrAbove.push(keep(unite(sections).intersect(interior)));
  }

  // Horizontal bands O[j] are the material present exactly between two formed levels.
  const bands = [keep(boundsRect.subtract(atOrAbove[1]))];
  for (let levelIndex = 1; levelIndex <= count; levelIndex += 1) {
    bands.push(levelIndex < count
      ? keep(atOrAbove[levelIndex].subtract(atOrAbove[levelIndex + 1]))
      : null);
  }
  const curvatureBands = expansion
    ? [keep(bands[0].intersect(expansion.dibL)), ...bands.slice(1)]
    : bands;

  // A transition exists only where a lower band physically meets a higher threshold region.
  const steps = [];
  for (let upper = 1; upper <= count; upper += 1) {
    for (let lower = 0; lower < upper; lower += 1) {
      const lowerBand = bands[lower];
      const upperRegion = atOrAbove[upper];
      if (!lowerBand || lowerBand.isEmpty() || upperRegion.isEmpty()) continue;
      const contact = keep(keep(lowerBand.offset(EPS_CONTACT, 'Round')).intersect(upperRegion));
      if (contact.isEmpty() || contact.area() < LEVEL_EPSILON_AREA) continue;
      const stepHeight = zLevels[upper] - zLevels[lower];
      steps.push({
        i: upper,
        j: lower,
        alto: stepHeight,
        ...radiosDelEscalon(options, stepHeight, lower === 0),
      });
    }
  }

  const simplifyTolerance = Math.max(0, Number(options.simplificar) || 0);
  const simplifyCurve = (section) => simplifyTolerance > 0
    ? keep(section.simplify(simplifyTolerance))
    : section;

  // Flat upper plateaus and supporting lower shelves are the stable references for the curves.
  const flatPlatforms = [keep(bands[0].intersect(base))];
  const lowerShelves = [expansion ? keep(flatPlatforms[0].intersect(expansion.dibL)) : flatPlatforms[0]];
  for (let levelIndex = 1; levelIndex <= count; levelIndex += 1) {
    const upperSteps = steps.filter((step) => step.i === levelIndex && step.arriba > EPS_GEOMETRY);
    const cutouts = upperSteps.map((step) => grow(curvatureBands[step.j], step.arriba));
    const combinedCutout = cutouts.length ? unite(cutouts) : null;
    flatPlatforms.push(combinedCutout
      ? keep(atOrAbove[levelIndex].subtract(combinedCutout))
      : atOrAbove[levelIndex]);
    const band = bands[levelIndex];
    lowerShelves.push(band
      ? combinedCutout ? keep(band.subtract(combinedCutout)) : band
      : null);
  }

  const thinZones = [];
  for (let levelIndex = 1; levelIndex <= count; levelIndex += 1) {
    for (const component of atOrAbove[levelIndex].decompose()) {
      keep(component);
      const remainingFlatArea = keep(component.intersect(flatPlatforms[levelIndex])).area();
      if (remainingFlatArea < Math.max(LEVEL_EPSILON_AREA, component.area() * 1e-3)) {
        thinZones.push({ nivel: zLevels[levelIndex], area: component.area() });
      }
    }
  }

  // Optional expansion walls connect the image boundary to the outer support ring.
  const ramps = [];
  if (expansion && Number(expansion.W) > 0) {
    const innerDrawing = keep(expansion.dibL.offset(-EPS_CONTACT, 'Round', 2, 32));
    for (let levelIndex = 1; levelIndex <= count; levelIndex += 1) {
      const edgeBand = keep(atOrAbove[levelIndex].subtract(innerDrawing));
      if (!edgeBand.isEmpty() && edgeBand.area() > LEVEL_EPSILON_AREA) ramps.push({ i: levelIndex, edgeBand });
    }
  }

  const wallProfiles = new Map();
  for (const ramp of ramps) {
    const height = zLevels[ramp.i];
    wallProfiles.set(height, createExpansionWallProfile(expansion.W, height, options));
  }
  const rampLevelIndexes = new Set(ramps.map((ramp) => ramp.i));
  const outsideBand = expansion && ramps.length
    ? keep(bands[0].subtract(expansion.dibL))
    : null;

  const samples = sampleThermoformLevelCuts(zLevels, steps, wallProfiles, options);
  const zCuts = samples.heights;

  // Cross-section of a horizontal slab between za and zb after applying top and bottom curves.
  const sectionBetween = (za, zb) => {
    const contributions = [];

    for (let upper = 1; upper <= count; upper += 1) {
      if (zLevels[upper] < zb - 1e-9) continue;
      const distanceFromTop = zLevels[upper] - zb;
      const cutouts = [];
      for (const step of steps) {
        if (step.i !== upper || !(step.arriba > EPS_GEOMETRY) || distanceFromTop >= step.arriba) continue;
        const offset = options.borde === 'rampa'
          ? step.arriba - distanceFromTop
          : quarterCircleInset(step.arriba, distanceFromTop);
        if (offset > EPS_GEOMETRY) cutouts.push(simplifyCurve(grow(curvatureBands[step.j], offset)));
      }

      // A rounded expansion corner may extend slightly into the formed drawing itself.
      if (outsideBand && rampLevelIndexes.has(upper)) {
        const offset = wallProfiles.get(zLevels[upper]).distanceAt(zb);
        if (offset < -EPS_GEOMETRY) cutouts.push(simplifyCurve(grow(outsideBand, -offset)));
      }

      contributions.push(cutouts.length
        ? keep(atOrAbove[upper].subtract(unite(cutouts)))
        : atOrAbove[upper]);
    }

    for (const step of steps) {
      const heightAboveLower = za - zLevels[step.j];
      if (!(step.abajo > EPS_GEOMETRY)
        || heightAboveLower < -1e-9
        || heightAboveLower >= step.abajo
        || zb <= zLevels[step.j]) continue;
      const offset = quarterCircleInset(step.abajo, Math.max(0, heightAboveLower));
      if (offset > EPS_GEOMETRY && lowerShelves[step.j]) {
        const foot = grow(atOrAbove[step.i], offset);
        contributions.push(keep(simplifyCurve(foot).intersect(lowerShelves[step.j])));
      }
    }

    // At the foot of an expansion wall, its section expands into the annular support.
    for (const ramp of ramps) {
      if (za >= zLevels[ramp.i] - 1e-9) continue;
      const offset = wallProfiles.get(zLevels[ramp.i]).distanceAt(za);
      if (offset > EPS_GEOMETRY) {
        const expanded = grow(ramp.edgeBand, offset);
        contributions.push(keep(simplifyCurve(expanded).intersect(expansion.anillo)));
      }
    }

    return contributions.length === 1 ? contributions[0] : unite(contributions);
  };

  const slices = [];
  for (let index = 0; index + 1 < zCuts.length; index += 1) {
    const za = zCuts[index];
    const zb = zCuts[index + 1];
    if (!(zb > za)) continue;
    const section = sectionBetween(za, zb);
    if (!section.isEmpty()) slices.push({ za, zb, S: section });
  }

  return {
    tramos: slices,
    escalones: steps.map((step) => ({
      alto: zLevels[step.i],
      bajo: zLevels[step.j],
      arriba: step.arriba,
      abajo: step.abajo,
      reducido: step.reducido,
    })),
    finas: thinZones,
    maximo: zLevels[count],
    paso: samples.maxChord,
  };
}

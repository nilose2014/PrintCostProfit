/**
 * MoldLab 2.63.0 — deterministic first-pass manufacturing planner for raster jobs.
 * Recommendations are dimensioned in millimetres and are always reviewable.
 * A flat image never contains real depth, therefore colour-step relief is only a
 * configurable visual height map, not recovered physical geometry.
 */

const MATERIALS = Object.freeze({
  PLA:  { densityGcm3: 1.24, clearanceMm: 0.25, name: 'PLA' },
  PETG: { densityGcm3: 1.27, clearanceMm: 0.32, name: 'PETG' },
  ABS:  { densityGcm3: 1.04, clearanceMm: 0.35, name: 'ABS' },
  ASA:  { densityGcm3: 1.07, clearanceMm: 0.32, name: 'ASA' },
  TPU:  { densityGcm3: 1.21, clearanceMm: 0.4,  name: 'TPU' },
  PC:   { densityGcm3: 1.20, clearanceMm: 0.35, name: 'PC' },
});

const finite = (value, fallback, min, max) => {
  const number = Number(value);
  return Number.isFinite(number) ? Math.max(min, Math.min(max, number)) : fallback;
};

function luminance(rgb = [128, 128, 128]) {
  const linear = rgb.slice(0, 3).map((channel) => {
    const value = Math.max(0, Math.min(255, Number(channel) || 0)) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
}

/**
 * Recommend an initial set of settings for an analysed RGBA image.
 * The caller decides whether to apply them; manual settings are never mutated here.
 */
export function recommendAutomaticThermoformSettings(analysis, preferences = {}) {
  if (!analysis || !Number.isInteger(analysis.width) || !Number.isInteger(analysis.height) || !Array.isArray(analysis.regions) || !analysis.regions.length) {
    throw new TypeError('A raster analysis with at least one region is required.');
  }
  const width = analysis.width;
  const height = analysis.height;
  const maxDimensionMm = finite(preferences.maxDimensionMm, 100, 30, 250);
  const nozzleWidthMm = finite(preferences.nozzleWidthMm, 0.4, 0.2, 1.2);
  const filamentDiameterMm = finite(preferences.filamentDiameterMm, 1.75, 1.0, 3.0);
  const reliefMinHeightMm = finite(preferences.reliefMinHeightMm, 1.2, 0.4, 15);
  const reliefMaxHeightMm = Math.max(reliefMinHeightMm, finite(preferences.reliefMaxHeightMm, 3.6, 0.4, 20));
  const materialProfile = String(preferences.materialProfile ?? 'PLA').toUpperCase();
  const material = MATERIALS[materialProfile] ?? MATERIALS.PLA;
  const maxColorChannels = Math.round(finite(preferences.maxColorChannels, 4, 1, 4));
  const mmPerPixel = maxDimensionMm / Math.max(width, height);
  const palette = Array.isArray(analysis.palette) ? analysis.palette : [];
  const paletteRank = palette.map((entry, index) => ({ index, luminance: luminance(entry.rgb), color: entry.color, percent: Number(entry.percent) || 0 }))
    .sort((a, b) => a.luminance - b.luminance || a.index - b.index);
  const paletteHeight = new Map();
  paletteRank.forEach((entry, rank) => {
    const fraction = paletteRank.length <= 1 ? 0.5 : rank / (paletteRank.length - 1);
    paletteHeight.set(entry.index, Number((reliefMinHeightMm + fraction * (reliefMaxHeightMm - reliefMinHeightMm)).toFixed(3)));
  });
  const heightMode = preferences.heightMode === 'color-steps' ? 'color-steps' : 'uniform';
  const regionHeightMm = {};
  const regionMetrics = analysis.regions.map((region) => {
    const bounds = region.bounds ?? {};
    const widthMm = Math.max(0, Number(bounds.width) || 0) * mmPerPixel;
    const heightMm = Math.max(0, Number(bounds.height) || 0) * mmPerPixel;
    const bboxMinimumMm = Math.min(widthMm, heightMm);
    const areaMm2 = Math.max(0, Number(region.areaPixels) || 0) * mmPerPixel * mmPerPixel;
    const minFeatureTargetMm = nozzleWidthMm * 2.5;
    const paletteIndex = Number(region.paletteIndex) || 0;
    const recommendedHeight = heightMode === 'color-steps'
      ? (paletteHeight.get(paletteIndex) ?? finite(preferences.reliefHeightMm, 2.4, 0.4, 15))
      : finite(preferences.reliefHeightMm, 2.4, 0.4, 15);
    if (heightMode === 'color-steps') regionHeightMm[region.id] = recommendedHeight;
    return {
      id: region.id,
      color: region.color,
      paletteIndex,
      areaMm2: Number(areaMm2.toFixed(3)),
      bboxWidthMm: Number(widthMm.toFixed(3)),
      bboxHeightMm: Number(heightMm.toFixed(3)),
      bboxMinimumMm: Number(bboxMinimumMm.toFixed(3)),
      estimatedHeightMm: recommendedHeight,
      detailReview: bboxMinimumMm < minFeatureTargetMm || areaMm2 < minFeatureTargetMm ** 2,
      minFeatureTargetMm: Number(minFeatureTargetMm.toFixed(3)),
    };
  });
  const smallDetails = regionMetrics.filter((region) => region.detailReview);
  const tinyPalette = paletteRank.filter((entry) => entry.percent > 0 && entry.percent < 1.0);
  const coverage = Number(analysis.summary?.coveredPercent ?? 100);
  const warnings = [];
  if (smallDetails.length) warnings.push({ code: 'DETAILS_BELOW_NOZZLE_TARGET', level: 'review', count: smallDetails.length, regionIds: smallDetails.map((region) => region.id), message: 'Some region bounds or areas are below the recommended nozzle detail target. Inspect these areas in the slicer.' });
  if (palette.length > maxColorChannels) warnings.push({ code: 'PALETTE_WILL_BE_REDUCED_TO_CHANNELS', level: 'review', paletteCount: palette.length, maxColorChannels, message: 'The source palette will be reduced to the configured toolhead count. Inspect representative channel colours before printing.' });
  if (tinyPalette.length) warnings.push({ code: 'LOW_AREA_PALETTE_COLOURS', level: 'info', colours: tinyPalette.map((entry) => entry.color), message: 'Some colours cover less than 1% of the opaque image and may be difficult to print reliably.' });
  if (coverage < 70) warnings.push({ code: 'LOW_IMAGE_COVERAGE', level: 'review', coveredPercent: coverage, message: 'The image contains large transparent or excluded areas; verify the intended outer contour.' });
  if (analysis.summary?.discardedRegions > 0) warnings.push({ code: 'SMALL_COMPONENTS_DISCARDED', level: 'review', count: analysis.summary.discardedRegions, message: 'Small connected components were excluded by the image analysis threshold.' });

  const settings = {
    maxDimensionMm,
    materialProfile: material.name,
    densityGcm3: material.densityGcm3,
    filamentDiameterMm,
    nozzleWidthMm,
    maxColorChannels,
    machineMode: ['monocolor', 'multicolor', 'auto'].includes(preferences.machineMode) ? preferences.machineMode : 'auto',
    heightMode,
    reliefMinHeightMm,
    reliefMaxHeightMm,
    ...(heightMode === 'color-steps' ? { regionHeightMm } : {}),
    sheetThicknessMm: Math.max(finite(preferences.sheetThicknessMm, 1.6, 0.4, 8), nozzleWidthMm * 3),
    clearanceMm: material.clearanceMm,
  };
  return {
    schema: 'pcp-moldlab-automatic-thermoform-plan-1.0',
    engine: 'MoldLab',
    engineVersion: '2.63.0',
    settings,
    regionMetrics,
    warnings,
    summary: {
      widthPx: width,
      heightPx: height,
      regionCount: analysis.regions.length,
      colorCount: palette.length,
      coveredPercent: coverage,
      mmPerPixel: Number(mmPerPixel.toFixed(6)),
      materialProfile: material.name,
      densityGcm3: material.densityGcm3,
      filamentDiameterMm,
      nozzleWidthMm,
      maxColorChannels,
      detailsToReview: smallDetails.length,
      warnings: warnings.length,
    },
    notes: [
      'Colour luminance is used only to assign a suggested relief order; it does not recover physical depth from the image.',
      'Feature width is estimated from each component bounding box and is not a local medial-axis measurement.',
      'Material settings are starting recommendations. Calibrate clearance and shrinkage with a fit coupon for the selected filament and printer.',
    ],
  };
}

export function getAutomaticMaterialProfiles() {
  return Object.entries(MATERIALS).map(([id, profile]) => ({ id, ...profile }));
}

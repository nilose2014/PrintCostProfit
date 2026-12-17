/**
 * MoldLab 2.7.0 — converts segmented raster contours into a real positive/negative
 * Manifold tooling set. Pixel geometry is planar; relief height is an explicit
 * manufacturing default because a 2D picture does not contain physical depth.
 */
import { createProject } from '../domain/project-schema.mjs';
import { squaredRgbDistance } from '../color/rgb-distance.mjs?build=2.1.0';
import { buildMouldSet } from '../geometry/build-mould-set.mjs?build=2.1.0';
import { inspectManufacturingReadiness } from '../validation/manufacturing-checks.mjs?build=2.1.0';
import { buildToolReleaseReport } from '../analysis/tool-release-analysis.mjs?build=2.1.0';
import { resolveThermoformToolingDimensions } from '../fabrication/thermoform-tooling-dimensions.mjs?build=2.1.0';

function finite(value, name, min, max) {
  const number = Number(value);
  if (!Number.isFinite(number) || number < min || number > max) {
    throw new RangeError(`${name} must be between ${min} and ${max} mm`);
  }
  return number;
}
function signedArea(ring) {
  let area = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length];
    area += a[0] * b[1] - b[0] * a[1];
  }
  return area / 2;
}

function rgbOf(entry) {
  if (Array.isArray(entry?.rgb) && entry.rgb.length >= 3) return entry.rgb.slice(0, 3).map((v) => Math.max(0, Math.min(255, Number(v) || 0)));
  const match = /^#?([0-9a-f]{6})$/i.exec(String(entry?.color ?? ''));
  if (!match) return [128, 128, 128];
  return [0, 2, 4].map((offset) => Number.parseInt(match[1].slice(offset, offset + 2), 16));
}
function toHex(rgb) { return `#${rgb.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('').toUpperCase()}`; }
const distanceRgb = squaredRgbDistance;
function reducePaletteToChannels(palette, maxChannels, printMode) {
  const colors = palette.map(rgbOf);
  if (printMode === 'monocolor') return { paletteToChannel: palette.map(() => 0), channelColors: [palette[0]?.color ?? '#808080'], merged: Math.max(0, palette.length - 1) };
  if (colors.length <= maxChannels) return { paletteToChannel: colors.map((_, index) => index), channelColors: palette.map((entry) => String(entry.color ?? '#808080').toUpperCase()), merged: 0 };
  const weights = palette.map((entry) => Math.max(1, Number(entry.pixels ?? entry.histogramPixels ?? 1)));
  const centers = [];
  const first = weights.indexOf(Math.max(...weights));
  centers.push([...colors[first]]);
  while (centers.length < maxChannels) {
    let best = 0, bestScore = -1;
    for (let i = 0; i < colors.length; i++) {
      const nearest = Math.min(...centers.map((center) => distanceRgb(colors[i], center)));
      const score = nearest * Math.sqrt(weights[i]);
      if (score > bestScore) { bestScore = score; best = i; }
    }
    centers.push([...colors[best]]);
  }
  let assignments = colors.map((rgb) => centers.reduce((best, center, index) => distanceRgb(rgb, center) < distanceRgb(rgb, centers[best]) ? index : best, 0));
  for (let iteration = 0; iteration < 8; iteration++) {
    const sums = centers.map(() => [0, 0, 0, 0]);
    assignments.forEach((channel, index) => {
      for (let axis = 0; axis < 3; axis++) sums[channel][axis] += colors[index][axis] * weights[index];
      sums[channel][3] += weights[index];
    });
    centers.forEach((center, index) => {
      if (sums[index][3] > 0) for (let axis = 0; axis < 3; axis++) center[axis] = sums[index][axis] / sums[index][3];
    });
    assignments = colors.map((rgb) => centers.reduce((best, center, index) => distanceRgb(rgb, center) < distanceRgb(rgb, centers[best]) ? index : best, 0));
  }
  const usedChannels = [...new Set(assignments)].sort((a, b) => a - b);
  const denseIndex = new Map(usedChannels.map((oldIndex, newIndex) => [oldIndex, newIndex]));
  const paletteToChannel = assignments.map((channel) => denseIndex.get(channel));
  const channelColors = usedChannels.map((oldIndex) => toHex(centers[oldIndex]));
  return { paletteToChannel, channelColors, merged: Math.max(0, palette.length - channelColors.length) };
}

function pixelRingToMm(ring, width, height, scale) {
  return ring.map(([x, y]) => [
    Number(((x - width / 2) * scale).toFixed(5)),
    Number(((height / 2 - y) * scale).toFixed(5)),
  ]);
}

/** Convert the analysis result directly to an editable PCP MoldLab project. */
export function createRasterMouldProject(analysis, options = {}) {
  if (!analysis || !Number.isInteger(analysis.width) || !Number.isInteger(analysis.height) || !Array.isArray(analysis.regions)) {
    throw new TypeError('A complete MoldLab raster analysis is required.');
  }
  if (!analysis.regions.length) throw new Error('The image does not contain any usable connected regions.');
  const width = analysis.width, height = analysis.height;
  const maxDimensionMm = finite(options.maxDimensionMm ?? 100, 'maxDimensionMm', 10, 600);
  const minDimensionMm = finite(options.minDimensionMm ?? 20, 'minDimensionMm', 10, 600);
  const scale = maxDimensionMm / Math.max(width, height);
  // Restore the original automatic thermoform perimeter: the artwork keeps
  // its requested size, while the finished sheet receives a continuous 4 mm
  // silhouette band generated from the union of all raster regions.
  const automaticContourMm = finite(options.frameWidthMm ?? options.meshMarginMm ?? options.automaticContourMm ?? 4, 'automaticContourMm', 0, 30);
  const plateWidth = Math.max(minDimensionMm, width * scale) + automaticContourMm * 2;
  const plateDepth = Math.max(minDimensionMm, height * scale) + automaticContourMm * 2;
  const maxRegions = Math.round(finite(options.maxRegions ?? 96, 'maxRegions', 1, 500));
  const sorted = [...analysis.regions].sort((a, b) => b.areaPixels - a.areaPixels);
  const retained = sorted.slice(0, maxRegions);
  const excludedRegionCount = Math.max(0, sorted.length - retained.length);
  const paletteCount = Math.max(1, Math.min(8, analysis.palette?.length || 1));
  const reliefHeightMm = finite(options.reliefHeightMm ?? 2.4, 'reliefHeightMm', 0.4, 60);
  const reliefMinHeightMm = finite(options.reliefMinHeightMm ?? Math.min(1.2, reliefHeightMm), 'reliefMinHeightMm', 0.4, 60);
  const reliefMaxHeightMm = finite(options.reliefMaxHeightMm ?? reliefHeightMm, 'reliefMaxHeightMm', 0.4, 60);
  if (reliefMaxHeightMm < reliefMinHeightMm) throw new RangeError('reliefMaxHeightMm must be greater than or equal to reliefMinHeightMm');
  const formMode = ['classic', 'plane', 'even'].includes(options.formMode) ? options.formMode : 'plane';
  // Clásico orders palette heights by total visible area (largest colour stays
  // lowest); Plano and Parejo keep every colour at one level. Individual
  // region overrides remain available to the advanced region editor.
  const heightMode = options.heightMode === 'individual' ? 'individual' : formMode === 'classic' ? 'color-steps' : 'uniform';
  const paletteArea = new Map();
  for (const region of analysis.regions) {
    const paletteIndex = Number(region.paletteIndex) || 0;
    paletteArea.set(paletteIndex, (paletteArea.get(paletteIndex) || 0) + Math.max(0, Number(region.areaPixels) || 0));
  }
  const rankedPalette = [...paletteArea.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0]);
  const classicPaletteHeights = Object.fromEntries(rankedPalette.map(([paletteIndex], rank) => [
    paletteIndex,
    rankedPalette.length > 1
      ? reliefMinHeightMm + (rank / (rankedPalette.length - 1)) * (reliefMaxHeightMm - reliefMinHeightMm)
      : reliefHeightMm,
  ]));
  const draftMode = ['release-in', 'release-out'].includes(options.draftMode) ? options.draftMode : 'none';
  const draftAngleDegrees = finite(options.draftAngleDegrees ?? 2, 'draftAngleDegrees', 0, 8);
  const machineMode = ['monocolor', 'multicolor'].includes(options.machineMode) ? options.machineMode : 'auto';
  const printMode = machineMode === 'auto' ? (paletteCount > 1 ? 'multicolor' : 'monocolor') : machineMode;
  const requestedChannels = Number(options.maxColorChannels ?? 4);
  const maxColorChannels = Math.round(Number.isFinite(requestedChannels) ? Math.max(1, Math.min(4, requestedChannels)) : 4);
  const channelPlan = reducePaletteToChannels(analysis.palette ?? [], maxColorChannels, printMode);
  const effectiveChannelCount = printMode === 'monocolor' ? 1 : Math.max(1, Math.min(maxColorChannels, new Set(channelPlan.paletteToChannel).size));
  const sheetThicknessMm = finite(options.sheetThicknessMm ?? 1.6, 'sheetThicknessMm', 0.4, 20);
  const regions = retained.map((region, index) => {
    const rings = Array.isArray(region.contoursPixel) ? region.contoursPixel : [];
    if (!rings.length) throw new Error(`Region ${region.id ?? index + 1} has no vector contour. Re-analyse the image with the current MoldLab engine.`);
    const mapped = rings.map(ring => pixelRingToMm(ring, width, height, scale));
    mapped.sort((a, b) => Math.abs(signedArea(b)) - Math.abs(signedArea(a)));
    const outer = mapped[0];
    // The original thermoform motor ignores microscopic internal holes (< 0.5 mm²).
    // Keep larger intentional contours, but do not turn raster speckle into tiny
    // pins/voids on the cavity surface.
    const minimumHoleAreaMm2 = finite(options.minimumHoleAreaMm2 ?? 0.5, 'minimumHoleAreaMm2', 0, 100);
    const holes = mapped.slice(1).filter((ring) => Math.abs(signedArea(ring)) >= minimumHoleAreaMm2);
    const steppedHeight = heightMode === 'individual'
      ? (options.regionHeightMm?.[region.id] ?? reliefHeightMm)
      : heightMode === 'color-steps'
        ? (options.regionHeightMm?.[region.id] ?? options.paletteHeightMm?.[region.paletteIndex]
          ?? classicPaletteHeights[Number(region.paletteIndex) || 0]
          ?? (paletteCount > 1 ? reliefMinHeightMm + (Math.max(0, Math.min(paletteCount - 1, Number(region.paletteIndex) || 0)) / (paletteCount - 1)) * (reliefMaxHeightMm - reliefMinHeightMm) : reliefHeightMm))
        : undefined;
    const heightMm = finite(steppedHeight ?? reliefHeightMm, `regionHeightMm[${index}]`, 0.4, 60);
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const [x, y] of outer) {
      minX = Math.min(minX, x); minY = Math.min(minY, y);
      maxX = Math.max(maxX, x); maxY = Math.max(maxY, y);
    }
    const minFeatureMm = Math.max(0.1, Math.min(maxX - minX, maxY - minY));
    const draftDeltaMm = heightMm * Math.tan(draftAngleDegrees * Math.PI / 180);
    const requestedTopScale = draftMode === 'release-in'
      ? 1 - (2 * draftDeltaMm / minFeatureMm)
      : draftMode === 'release-out' ? 1 + (2 * draftDeltaMm / minFeatureMm) : 1;
    const topScale = Math.max(0.5, Math.min(1.5, requestedTopScale));
    return {
      id: String(region.id ?? `raster-region-${index + 1}`),
      name: String(region.name || `Region ${index + 1} · ${String(region.color ?? '#808080')}`).slice(0, 100),
      color: channelPlan.channelColors[printMode === 'monocolor' ? 0 : (channelPlan.paletteToChannel[Number(region.paletteIndex) || 0] ?? 0)]?.toLowerCase() ?? String(region.color ?? '#808080').toLowerCase(),
      channel: printMode === 'monocolor' ? 0 : Math.max(0, Math.min(effectiveChannelCount - 1, channelPlan.paletteToChannel[Number(region.paletteIndex) || 0] ?? 0)),
      height: heightMm,
      profile: draftMode === 'release-in' ? 'draft-in' : draftMode === 'release-out' ? 'draft-out' : (formMode === 'even' ? 'soft-crown' : (options.profile ?? 'flat')),
      topScale,
      draft: { mode: draftMode, angleDegrees: draftMode === 'none' ? 0 : draftAngleDegrees, requestedTopScale, appliedTopScale: topScale, limited: Math.abs(requestedTopScale - topScale) > 1e-7, minimumFeatureMm: minFeatureMm },
      contour: outer,
      ...(holes.length ? { holes } : {}),
      source: { areaPixels: region.areaPixels, areaPercent: region.areaPercent, originalColor: region.color, originalPaletteIndex: region.paletteIndex },
    };
  });
  const toolingDimensions = resolveThermoformToolingDimensions({
    frameWidthMm: options.frameWidthMm ?? options.meshMarginMm ?? automaticContourMm,
    anchorWallWidthMm: options.anchorWallWidthMm ?? 0.85,
    wallMm: options.wallMm ?? 8,
    baseMm: options.baseMm ?? 8,
    alignmentPins: options.alignmentPins !== false,
    alignmentPinMode: options.alignmentPinMode ?? (options.alignmentPins === false ? 'none' : 'separate'),
    pinDiameterMm: options.pinDiameterMm ?? 4,
    pinClearanceMm: options.alignmentPinClearanceMm ?? options.clearanceMm ?? 0.3,
    pinHeightMm: options.pinHeightMm ?? 6,
    fastenersEnabled: options.fastenersEnabled === true,
    screwBossDiameterMm: options.screwBossDiameterMm ?? 6,
    screwBossHeightMm: options.screwBossHeightMm ?? 5,
  });
  const project = createProject({
    name: options.designName ?? 'MoldLab · Molde generado desde imagen',
    printMode,
    channelCount: effectiveChannelCount,
    baseColor: channelPlan.channelColors[0] ?? '#D9DFE5',
    plate: { width: Number(plateWidth.toFixed(4)), depth: Number(plateDepth.toFixed(4)), thickness: sheetThicknessMm },
    regions,
    metadata: { source: 'raster-segmentation', rasterLabelPartition: true, regionsAreAreaDisjoint: true, automaticContourMm },
    tooling: {
      wall: options.wallMm ?? 8,
      base: toolingDimensions.baseMm,
      clearance: options.clearanceMm ?? 0.25,
      alignmentPins: options.alignmentPins !== false,
      alignmentPinMode: toolingDimensions.alignmentPinMode,
      pinDiameter: toolingDimensions.pinDiameterMm,
      pinHeight: toolingDimensions.pinHeightMm,
      pinClearance: toolingDimensions.pinClearanceMm,
      pinFlangeWidthMm: toolingDimensions.pinFlangeWidthMm,
      anchorWallWidthMm: toolingDimensions.anchorWallWidthMm,
      frameWidthMm: toolingDimensions.frameWidthMm,
      fastenersEnabled: options.fastenersEnabled === true,
      fastenerFlangeWidthMm: toolingDimensions.pinFlangeWidthMm,
      screwDiameter: options.screwDiameterMm ?? 3,
      screwPitch: options.screwPitchMm ?? 0.5,
      screwThreadDepth: options.screwThreadDepthMm ?? 0.32,
      screwBossDiameter: options.screwBossDiameterMm ?? 6,
      screwBossHeight: options.screwBossHeightMm ?? 5,
      ventilationEnabled: options.ventilationEnabled === true,
      ventDiameter: options.ventDiameterMm ?? 0.8,
      ventSpacing: options.ventSpacingMm ?? 10,
      ventEdgeOffset: options.ventEdgeOffsetMm ?? 2,
      maxVents: options.maxVents ?? 1200,
      vacuumChannelsEnabled: options.vacuumChannelsEnabled !== false,
      channelSpacing: options.channelSpacingMm ?? 20,
      channelDiameter: options.channelDiameterMm ?? 2.4,
      vacuumPortDiameter: options.vacuumPortDiameterMm ?? 4.0,
      channelEdgeInset: options.channelEdgeInsetMm ?? 7,
      reinforcementEnabled: options.reinforcementEnabled === true,
      reinforcementPattern: options.reinforcementPattern ?? 'cross',
      reinforcementRibHeightMm: options.reinforcementRibHeightMm ?? 4,
      reinforcementRibThicknessMm: options.reinforcementRibThicknessMm ?? 2.4,
      reinforcementSpacingMm: options.reinforcementSpacingMm ?? 30,
      reinforcementEdgeInsetMm: options.reinforcementEdgeInsetMm ?? 12,
    },
  });
  return {
    project,
    scaling: { mmPerPixel: scale, sourceWidthPx: width, sourceHeightPx: height },
    toolingDimensions,
    source: { colors: paletteCount, originalColorCount: paletteCount, effectiveColorCount: channelPlan.channelColors.length, mergedColorCount: channelPlan.merged, channelColors: channelPlan.channelColors, paletteToChannel: channelPlan.paletteToChannel, regionsDetected: analysis.regions.length, regionsUsed: regions.length, excludedRegionCount, heightMode, formMode, classicPaletteHeights, draftMode, draftAngleDegrees, machineMode, printMode, channelCount: effectiveChannelCount, recommendedExport: printMode === 'multicolor' ? '3MF' : 'STL' },
    notices: [
      'Relief heights are generated from explicit configurable defaults; physical depth cannot be inferred from a flat raster image.',
      ...(draftMode !== 'none' ? [`A ${draftAngleDegrees}° ${draftMode === 'release-in' ? 'inward' : 'outward'} scaled draft was applied to each raster region; this is a centre-scaled taper approximation, not a constant-offset loft.`] : []),
      ...(regions.some((region) => region.draft.limited) ? ['At least one narrow region reached the safe top-scale clamp; its applied draft is lower than requested.'] : []),
      'Vacuum vents and underside channels are geometric aids; flow rate, vacuum distribution and material draw must be checked on the real machine.',
      ...(channelPlan.merged ? [`The source palette was reduced from ${paletteCount} colours to ${channelPlan.channelColors.length} print channels. Inspect the merged colour approximation before printing.`] : []),
      ...(excludedRegionCount ? [`${excludedRegionCount} smaller regions were omitted to keep the tooling geometry manageable.`] : []),
    ],
  };
}

/** Run the optional directional release review separately from initial mould generation. */
export function runRasterMouldReleaseAnalysis(maleSolid, options = {}) {
  try {
    const preferred = options.pullDirection && options.pullDirection !== 'auto'
      ? ({ 'x+': [1, 0, 0], 'x-': [-1, 0, 0], 'y+': [0, 1, 0], 'y-': [0, -1, 0], 'z+': [0, 0, 1], 'z-': [0, 0, -1] }[options.pullDirection] ?? options.pullDirection)
      : undefined;
    return buildToolReleaseReport(maleSolid, {
      preferredDirection: preferred,
      minimumDraftDegrees: options.minimumDraftDegrees ?? 3,
      maxSampleFaces: options.releaseAnalysisSampleFaces ?? 32,
    });
  } catch (error) {
    return { schema: 'pcp-moldlab-tool-release-report-2.7.0', version: '2.7.0', error: error.message, warnings: [{ code: 'TOOL_RELEASE_ANALYSIS_FAILED', level: 'warning', message: error.message }] };
  }
}


/** Build the positive former and negative cavity with the independent Manifold engine. */
export function buildRasterMouldSet(runtime, analysis, options = {}) {
  const generated = createRasterMouldProject(analysis, options);
  // Automatic Thermoform can request the native production bridge tooling.
  // Skip constructing the older generic block set in that route: it is never
  // used by the final kit and doubled the expensive Manifold booleans.
  const mould = options.skipGenericTooling === true ? null : buildMouldSet(runtime, generated.project, options.tooling ?? {});
  const readiness = inspectManufacturingReadiness(generated.project, { nozzleWidthMm: options.nozzleWidthMm ?? 0.4 });
  let releaseAnalysis = null;
  // Native production tooling is installed by the automatic Thermoform adapter
  // after the raster project has been converted. Defer the release analysis on
  // that path so it can evaluate the actual MoldLab positive tool, not a null
  // generic mould that is deliberately skipped.
  const deferReleaseAnalysis = options.deferReleaseAnalysis === true || options.skipGenericTooling === true;
  const releaseAnalysisState = deferReleaseAnalysis ? 'deferred' : 'complete';
  if (!deferReleaseAnalysis) {
    releaseAnalysis = runRasterMouldReleaseAnalysis(mould.male.solid, options);
  }
  const result = {
    schema: 'pcp-moldlab-raster-mould-2.7.0',
    version: '2.7.0',
    project: generated.project,
    source: generated.source,
    scaling: generated.scaling,
    toolingDimensions: generated.toolingDimensions,
    notices: generated.notices,
    readiness,
    releaseAnalysis,
    releaseAnalysisState,
    analyzeRelease() {
      if (this.releaseAnalysisState === 'complete') return this.releaseAnalysis;
      this.releaseAnalysis = runRasterMouldReleaseAnalysis(this.male.solid, options);
      this.releaseAnalysisState = 'complete';
      return this.releaseAnalysis;
    },
    male: mould?.male ?? null,
    female: mould?.female ?? null,
    maleFrame: mould?.maleFrame ?? null,
    loosePinsSolid: mould?.loosePinsSolid ?? null,
    multicolorComponents: mould?.multicolorComponents ?? [],
    metadata: mould?.metadata ?? { units: 'mm', toolingRoute: 'native-production-bridge-pending' },
    dispose() { mould?.dispose?.(); },
  };
  return result;
}

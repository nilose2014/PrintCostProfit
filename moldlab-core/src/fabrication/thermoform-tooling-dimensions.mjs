/**
 * Resolve the dimensions that depend on the registration system before any
 * laminate, mould or pin geometry is built. Keep this pure so the raster
 * analysis, printed sheet, tooling meshes and manufacturing preflight use the
 * same effective values.
 */
const finite = (value, fallback) => Number.isFinite(Number(value)) ? Number(value) : fallback;
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const ceilTo = (value, step = 0.1) => Math.ceil((value - 1e-9) / step) * step;

export function resolveThermoformToolingDimensions(options = {}) {
  const frameWidthMm = clamp(finite(options.frameWidthMm, 4), 0, 30);
  // Keep the anchor band within the native section-layout limit. If a custom
  // feature exceeds that envelope, readiness reports it instead of building
  // a flange wider than the actual laminate can represent.
  const maximumAnchorWallWidthMm = 12;
  const requestedAnchorWallWidthMm = clamp(finite(options.anchorWallWidthMm, 0.85), 0, maximumAnchorWallWidthMm);
  const requestedWallMm = clamp(finite(options.wallMm, 8), 2, 40);
  const requestedBaseMm = clamp(finite(options.baseMm, 8), 2, 80);
  const alignmentPins = options.alignmentPins !== false && options.alignmentPinMode !== 'none';
  const alignmentPinMode = alignmentPins
    ? (['integrated', 'separate', 'filament'].includes(options.alignmentPinMode) ? options.alignmentPinMode : 'separate')
    : 'none';
  const pinDiameterMm = clamp(finite(options.pinDiameterMm, 4), 1.75, 12);
  const pinClearanceMm = clamp(finite(options.pinClearanceMm, finite(options.clearanceMm, 0.3)), 0, 1.5);
  const pinHeightMm = clamp(finite(options.pinHeightMm, 6), 2, 25);
  const fastenersEnabled = options.fastenersEnabled === true;
  const screwBossDiameterMm = clamp(finite(options.screwBossDiameterMm, 6), 4, 20);
  const screwBossHeightMm = clamp(finite(options.screwBossHeightMm, 5), 2, 20);
  const minimumFloorMm = Math.max(1.2, finite(options.minimumFloorMm, 1.2));

  // Pins and screw bosses sit in the combined structural flange (frame +
  // anchor wall), not in the independent mould-margin/sampling setting.
  const requiredPinFlangeMm = alignmentPinMode === 'none'
    ? 0
    : (pinDiameterMm / 2 + pinClearanceMm) / 0.45;
  const requiredScrewFlangeMm = fastenersEnabled ? screwBossDiameterMm + 2 : 0;
  const requiredStructuralFlangeMm = Math.max(requiredPinFlangeMm, requiredScrewFlangeMm);
  const minimumAnchorWallForFeaturesMm = Math.max(0, requiredStructuralFlangeMm - frameWidthMm);
  const anchorWallRequiredMm = Math.max(requestedAnchorWallWidthMm, minimumAnchorWallForFeaturesMm);
  const anchorWallWidthMm = Math.min(maximumAnchorWallWidthMm, minimumAnchorWallForFeaturesMm > requestedAnchorWallWidthMm + 1e-7
    ? ceilTo(anchorWallRequiredMm)
    : requestedAnchorWallWidthMm);
  const pinFlangeWidthMm = frameWidthMm + anchorWallWidthMm;
  const baseFeatureHeightMm = Math.max(
    alignmentPinMode === 'none' ? 0 : pinHeightMm,
    fastenersEnabled ? screwBossHeightMm : 0,
  );
  const minimumBaseMm = baseFeatureHeightMm > 0 ? baseFeatureHeightMm + minimumFloorMm : 2;
  const baseMm = clamp(Math.max(requestedBaseMm, minimumBaseMm), 2, 80);

  const feasible = pinFlangeWidthMm + 1e-7 >= requiredStructuralFlangeMm
    && baseMm + 1e-7 >= minimumBaseMm;
  return {
    frameWidthMm,
    requestedAnchorWallWidthMm,
    anchorWallWidthMm,
    requestedWallMm,
    wallMm: requestedWallMm,
    requestedBaseMm,
    baseMm,
    alignmentPins,
    alignmentPinMode,
    pinDiameterMm,
    pinClearanceMm,
    pinHeightMm,
    fastenersEnabled,
    screwBossDiameterMm,
    screwBossHeightMm,
    requiredPinFlangeMm,
    requiredScrewFlangeMm,
    requiredStructuralFlangeMm,
    pinFlangeWidthMm,
    minimumBaseMm,
    minimumFloorMm,
    feasible,
    gridMarginMm: requestedWallMm + (alignmentPinMode === 'none' ? 0 : pinDiameterMm + 2 * pinClearanceMm),
    // Match buildMouldSet.registrationPoints(): pins sit at 0.45 of the
    // flange width measured from its outer edge (the other side is 0.55).
    pinGridInsetMm: requestedWallMm + (alignmentPinMode === 'none' ? 0 : pinDiameterMm + 2 * pinClearanceMm) + pinFlangeWidthMm * 0.45,
  };
}

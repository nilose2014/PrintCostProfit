/**
 * Parametric fit and minimum-section screening for native Thermoform hardware.
 * Measurements are taken from the dimensions used to generate the solids.
 * They are a manufacturing preflight, not a substitute for print coupons or
 * a physical load test with the chosen material and printer.
 */
const finite = (value, name, minimum = 0) => {
  const number = Number(value);
  if (!Number.isFinite(number) || number < minimum) throw new RangeError(`${name} must be finite and >= ${minimum}.`);
  return number;
};

export const THERMOFORM_FIT_DEFAULTS = Object.freeze({
  nozzleWidthMm: 0.4,
  minimumWallLines: 2,
  minimumRadialRunningClearanceMm: 0.16,
  minimumAxialRunningGapMm: 0.2,
  minimumThreadFlatMm: 0.2,
  minimumCapRoofMm: 0.8,
});

function finalise(kind, measurements, issues) {
  const blocking = issues.filter((issue) => issue.severity === 'error').length;
  const warnings = issues.filter((issue) => issue.severity === 'warning').length;
  return {
    schema: 'pcp-moldlab-hardware-fit-1.0',
    kind,
    status: blocking ? 'blocked' : warnings ? 'review' : 'ready',
    ok: blocking === 0,
    measurementBasis: 'parametric-design-dimensions',
    measurements,
    issues,
    note: 'Dimensional screening only. Validate the actual material, nozzle, slicer profile and printed fit with a calibration coupon; this report does not certify mechanical strength.',
  };
}

/** Inspect the barrel wall, pin running fit and axial gaps of a native hinge. */
export function inspectThermoformHingeFit({
  nozzleWidthMm = THERMOFORM_FIT_DEFAULTS.nozzleWidthMm,
  pinDiameterMm,
  radialClearanceMm,
  knuckleOuterRadiusMm,
  pinRadiusMm,
  axialGapMm,
} = {}) {
  const nozzle = finite(nozzleWidthMm, 'nozzleWidthMm', 0.1);
  const pinDiameter = finite(pinDiameterMm, 'pinDiameterMm', 0.1);
  const clearance = finite(radialClearanceMm, 'radialClearanceMm', 0);
  const outerRadius = finite(knuckleOuterRadiusMm, 'knuckleOuterRadiusMm', 0.1);
  const pinRadius = finite(pinRadiusMm, 'pinRadiusMm', 0.05);
  const axialGap = finite(axialGapMm, 'axialGapMm', 0);
  const minimumWall = Math.max(0.8, nozzle * THERMOFORM_FIT_DEFAULTS.minimumWallLines);
  const minimumRadial = Math.max(0.12, nozzle * 0.4);
  const minimumAxial = Math.max(0.2, nozzle * 0.5);
  const actualRadialWall = outerRadius - (pinRadius + clearance);
  const issues = [];
  if (actualRadialWall < minimumWall - 1e-6) issues.push({ code: 'HINGE_WALL_BELOW_MINIMUM', severity: 'error', actualMm: +actualRadialWall.toFixed(3), requiredMm: +minimumWall.toFixed(3) });
  if (clearance < minimumRadial - 1e-6) issues.push({ code: 'HINGE_PIN_CLEARANCE_TIGHT', severity: 'warning', actualMm: +clearance.toFixed(3), recommendedMinimumMm: +minimumRadial.toFixed(3) });
  if (clearance > Math.max(0.5, nozzle * 1.25)) issues.push({ code: 'HINGE_PIN_CLEARANCE_LOOSE', severity: 'warning', actualMm: +clearance.toFixed(3), recommendedMaximumMm: +Math.max(0.5, nozzle * 1.25).toFixed(3) });
  if (axialGap < minimumAxial - 1e-6) issues.push({ code: 'HINGE_KNUCKLE_GAP_TIGHT', severity: 'error', actualMm: +axialGap.toFixed(3), requiredMm: +minimumAxial.toFixed(3) });
  return finalise('hinge', {
    nozzleWidthMm: nozzle,
    pinDiameterMm: pinDiameter,
    radialRunningClearanceMm: clearance,
    measuredBarrelWallMm: +actualRadialWall.toFixed(3),
    minimumBarrelWallMm: +minimumWall.toFixed(3),
    axialKnuckleGapMm: axialGap,
    minimumAxialGapMm: +minimumAxial.toFixed(3),
  }, issues);
}

/** Inspect the threaded neck's cap wall, roof, thread flats and radial fit. */
export function inspectThermoformNeckFit({
  nozzleWidthMm = THERMOFORM_FIT_DEFAULTS.nozzleWidthMm,
  capWallMm,
  capRoofMm,
  radialClearanceMm,
  threadCrestMm,
  threadRootFlatMm,
} = {}) {
  const nozzle = finite(nozzleWidthMm, 'nozzleWidthMm', 0.1);
  const wall = finite(capWallMm, 'capWallMm', 0);
  const roof = finite(capRoofMm, 'capRoofMm', 0);
  const clearance = finite(radialClearanceMm, 'radialClearanceMm', 0);
  const crest = finite(threadCrestMm, 'threadCrestMm', 0);
  const root = finite(threadRootFlatMm, 'threadRootFlatMm', 0);
  const minimumWall = Math.max(0.8, nozzle * THERMOFORM_FIT_DEFAULTS.minimumWallLines);
  const minimumRoof = Math.max(0.8, nozzle * 2);
  const minimumRadial = Math.max(0.12, nozzle * 0.4);
  const minimumFlat = Math.max(0.2, nozzle * 0.5);
  const issues = [];
  if (wall < minimumWall - 1e-6) issues.push({ code: 'NECK_CAP_WALL_BELOW_MINIMUM', severity: 'error', actualMm: +wall.toFixed(3), requiredMm: +minimumWall.toFixed(3) });
  if (roof < minimumRoof - 1e-6) issues.push({ code: 'NECK_CAP_ROOF_BELOW_MINIMUM', severity: 'warning', actualMm: +roof.toFixed(3), recommendedMinimumMm: +minimumRoof.toFixed(3) });
  if (clearance < minimumRadial - 1e-6) issues.push({ code: 'NECK_THREAD_CLEARANCE_TIGHT', severity: 'warning', actualMm: +clearance.toFixed(3), recommendedMinimumMm: +minimumRadial.toFixed(3) });
  if (clearance > Math.max(0.5, nozzle * 1.25)) issues.push({ code: 'NECK_THREAD_CLEARANCE_LOOSE', severity: 'warning', actualMm: +clearance.toFixed(3), recommendedMaximumMm: +Math.max(0.5, nozzle * 1.25).toFixed(3) });
  if (crest < minimumFlat - 1e-6) issues.push({ code: 'NECK_THREAD_CREST_BELOW_RESOLUTION', severity: 'warning', actualMm: +crest.toFixed(3), recommendedMinimumMm: +minimumFlat.toFixed(3) });
  if (root < minimumFlat - 1e-6) issues.push({ code: 'NECK_THREAD_ROOT_BELOW_RESOLUTION', severity: 'warning', actualMm: +root.toFixed(3), recommendedMinimumMm: +minimumFlat.toFixed(3) });
  return finalise('threaded-neck', {
    nozzleWidthMm: nozzle,
    capWallMm: wall,
    minimumCapWallMm: +minimumWall.toFixed(3),
    capRoofMm: roof,
    minimumCapRoofMm: +minimumRoof.toFixed(3),
    radialThreadClearanceMm: clearance,
    minimumRadialClearanceMm: +minimumRadial.toFixed(3),
    threadCrestMm: crest,
    threadRootFlatMm: root,
    minimumThreadFlatMm: +minimumFlat.toFixed(3),
  }, issues);
}

import test from 'node:test';
import assert from 'node:assert/strict';
import { inspectThermoformHingeFit, inspectThermoformNeckFit } from '../src/analysis/hardware-fit-analysis.mjs';

test('hinge fit reports actual wall section and printable radial/axial clearances', () => {
  const report = inspectThermoformHingeFit({
    pinDiameterMm: 2.4,
    pinRadiusMm: 1.2,
    radialClearanceMm: 0.2,
    knuckleOuterRadiusMm: 2.7,
    axialGapMm: 0.25,
  });
  assert.equal(report.status, 'ready');
  assert.equal(report.ok, true);
  assert.equal(report.measurements.measuredBarrelWallMm, 1.3);
  assert.equal(report.measurements.minimumBarrelWallMm, 0.8);
  assert.equal(report.measurements.minimumAxialGapMm, 0.2);
});

test('hinge fit blocks a barrel wall or knuckle gap below two-line manufacturing minimum', () => {
  const report = inspectThermoformHingeFit({
    nozzleWidthMm: 0.4,
    pinDiameterMm: 3,
    pinRadiusMm: 1.5,
    radialClearanceMm: 0.2,
    knuckleOuterRadiusMm: 2.45,
    axialGapMm: 0.1,
  });
  assert.equal(report.status, 'blocked');
  assert.ok(report.issues.some((issue) => issue.code === 'HINGE_WALL_BELOW_MINIMUM' && issue.severity === 'error'));
  assert.ok(report.issues.some((issue) => issue.code === 'HINGE_KNUCKLE_GAP_TIGHT' && issue.severity === 'error'));
});

test('hinge fit warns when moving clearance is too tight or too loose', () => {
  const tight = inspectThermoformHingeFit({ pinDiameterMm: 2, pinRadiusMm: 1, radialClearanceMm: 0.05, knuckleOuterRadiusMm: 2.3, axialGapMm: 0.25 });
  const loose = inspectThermoformHingeFit({ pinDiameterMm: 2, pinRadiusMm: 1, radialClearanceMm: 0.8, knuckleOuterRadiusMm: 3.05, axialGapMm: 0.25 });
  assert.equal(tight.status, 'review');
  assert.ok(tight.issues.some((issue) => issue.code === 'HINGE_PIN_CLEARANCE_TIGHT'));
  assert.equal(loose.status, 'review');
  assert.ok(loose.issues.some((issue) => issue.code === 'HINGE_PIN_CLEARANCE_LOOSE'));
});

test('threaded neck fit reports wall, roof, radial clearance and thread flat dimensions', () => {
  const report = inspectThermoformNeckFit({
    capWallMm: 1.7, capRoofMm: 0.8, radialClearanceMm: 0.3,
    threadCrestMm: 0.4, threadRootFlatMm: 0.4,
  });
  assert.equal(report.status, 'ready');
  assert.equal(report.measurements.minimumCapWallMm, 0.8);
  assert.equal(report.measurements.minimumCapRoofMm, 0.8);
  assert.equal(report.measurements.minimumRadialClearanceMm, 0.16);
});

test('threaded neck fit flags undersized roof, flats and running clearance without hiding dimensions', () => {
  const report = inspectThermoformNeckFit({
    capWallMm: 1.2, capRoofMm: 0.5, radialClearanceMm: 0.08,
    threadCrestMm: 0.12, threadRootFlatMm: 0.1,
  });
  assert.equal(report.status, 'review');
  assert.equal(report.ok, true);
  assert.ok(report.issues.some((issue) => issue.code === 'NECK_CAP_ROOF_BELOW_MINIMUM'));
  assert.ok(report.issues.some((issue) => issue.code === 'NECK_THREAD_CLEARANCE_TIGHT'));
  assert.ok(report.issues.some((issue) => issue.code === 'NECK_THREAD_CREST_BELOW_RESOLUTION'));
  assert.ok(report.issues.some((issue) => issue.code === 'NECK_THREAD_ROOT_BELOW_RESOLUTION'));
});

test('fit analysis rejects non-finite and negative dimensions', () => {
  assert.throws(() => inspectThermoformHingeFit({ pinDiameterMm: NaN, pinRadiusMm: 1, radialClearanceMm: 0.2, knuckleOuterRadiusMm: 2, axialGapMm: 0.3 }), /pinDiameterMm/);
  assert.throws(() => inspectThermoformNeckFit({ capWallMm: -1, capRoofMm: 0.8, radialClearanceMm: 0.3, threadCrestMm: 0.4, threadRootFlatMm: 0.4 }), /capWallMm/);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { loadManifoldRuntime } from '../../src/geometry/manifold-runtime.mjs';
import {
  FOLDABLE_DEFAULTS,
  FOLDABLE_PRESETS,
  resolveFoldableDimensions,
} from '../../src/foldable/foldable-options.mjs';
import {
  foldableBayonetCalibrationClearances,
  createFoldableBayonetCalibrationKit,
} from '../../src/foldable/foldable-bayonet-calibration.mjs';

const runtime = await loadManifoldRuntime();

test('bayonet clearance ladder produces five distinct samples centred on the configured tube gap', () => {
  assert.deepEqual(foldableBayonetCalibrationClearances(0.3), [0.1, 0.2, 0.3, 0.4, 0.5]);
  for (const value of [0.1, 0.15, 0.72, 1.5]) {
    const ladder = foldableBayonetCalibrationClearances(value);
    assert.equal(ladder.length, 5);
    assert.equal(new Set(ladder).size, 5);
    assert.ok(ladder.every((entry) => entry >= 0.1 && entry <= 1.5));
    assert.ok(ladder.includes(value));
  }
  assert.throws(() => foldableBayonetCalibrationClearances(2), /holgura entre tubos/i);
});

test('bayonet coupons reproduce each stage radii, 6 mm lift, L-groove turn and retaining drop', () => {
  const kit = createFoldableBayonetCalibrationKit(FOLDABLE_DEFAULTS, { manifoldRuntime: runtime });
  const dimensions = resolveFoldableDimensions(FOLDABLE_DEFAULTS);
  assert.equal(kit.jointCount, 3);
  assert.deepEqual(kit.clearancesMm, [0.1, 0.2, 0.3, 0.4, 0.5]);
  assert.equal(kit.metadata.sampleLiftMm, 6);
  assert.equal(kit.metadata.grooveRadialClearanceMm, 0.6);
  assert.equal(kit.metadata.grooveDepthMm, 1.2);
  assert.equal(kit.metadata.lockRotationDeg, 90);
  assert.equal(kit.metadata.seatDropMm, 2.4);
  assert.equal(kit.files.filter((file) => file.endsWith('.stl')).length, 33);
  assert.ok(kit.files.includes('calibracion/moldlab-foldable-bayonet-calibration.json'));
  assert.ok(kit.files.includes('LEEME.txt'));
  assert.equal(kit.data[0], 0x50);
  assert.equal(kit.data[1], 0x4b);

  kit.metadata.stages.forEach((stage, index) => {
    const expectedLowerRadius = index === 0
      ? dimensions.tubeOuterRadiusMm
      : dimensions.tubeSections[index - 1].outerRadiusMm;
    assert.equal(stage.stage, index + 1);
    assert.ok(Math.abs(stage.lowerSleeveDimensionsMm.outerRadius - expectedLowerRadius) < 1e-6);
    assert.equal(stage.groove.lockRotation, 90);
    assert.equal(stage.groove.retainingSeatDrop, 2.4);
    assert.ok(Math.abs(stage.groove.axialStart - 4.4) < 1e-6);
    assert.ok(Math.abs(stage.groove.axialEnd - 15) < 1e-6);
    assert.equal(stage.samples.length, 5);
    for (const sample of stage.samples) {
      assert.equal(sample.dimensionsMm.axialSampleLift, 6);
      assert.equal(sample.dimensionsMm.pinHoleDiameter, sample.dimensionsMm.pinDiameter + 0.2);
      assert.ok(Math.abs(sample.dimensionsMm.upperInnerRadius - (expectedLowerRadius + sample.clearanceMm)) < 1e-6);
      assert.equal(sample.meshAudit.upperSleeve.closed, true);
      assert.equal(sample.meshAudit.upperSleeve.boundaryEdges, 0);
      assert.equal(sample.meshAudit.upperSleeve.nonManifoldEdges, 0);
      assert.ok(sample.meshAudit.upperSleeve.signedVolumeMm3 > 0);
      assert.equal(sample.meshAudit.pinPair.closed, true);
      assert.equal(sample.meshAudit.pinPair.boundaryEdges, 0);
      assert.equal(sample.meshAudit.pinPair.nonManifoldEdges, 0);
      assert.ok(sample.meshAudit.pinPair.signedVolumeMm3 > 0);
    }
    assert.equal(stage.lowerSleeveAudit.closed, true);
    assert.equal(stage.lowerSleeveAudit.boundaryEdges, 0);
    assert.equal(stage.lowerSleeveAudit.nonManifoldEdges, 0);
    assert.ok(stage.lowerSleeveAudit.signedVolumeMm3 > 0);
  });
});

test('small and large Apilado designs create one coupon group for each telescopic stage', () => {
  for (const size of ['small', 'large']) {
    const options = { ...FOLDABLE_DEFAULTS, size, ...FOLDABLE_PRESETS.sizes[size] };
    const kit = createFoldableBayonetCalibrationKit(options, { manifoldRuntime: runtime });
    assert.equal(kit.jointCount, options.floors);
    assert.equal(kit.metadata.stages.length, options.floors);
  }
});

test('bayonet calibration refuses Compacto and Antena instead of producing misleading drawer-model parts', () => {
  assert.throws(() => createFoldableBayonetCalibrationKit({ ...FOLDABLE_DEFAULTS, model: 'compacto' }, { manifoldRuntime: runtime }), /solo está disponible para el modelo Apilado/);
  assert.throws(() => createFoldableBayonetCalibrationKit({ ...FOLDABLE_DEFAULTS, model: 'antena' }, { manifoldRuntime: runtime }), /solo está disponible para el modelo Apilado/);
});

test('bayonet calibration requires the real MoldLab Manifold runtime and rejects invalid settings', () => {
  assert.throws(() => createFoldableBayonetCalibrationKit(FOLDABLE_DEFAULTS), /Se necesita el motor Manifold/);
  assert.throws(() => createFoldableBayonetCalibrationKit({ ...FOLDABLE_DEFAULTS, tubeClearanceMm: 0 }, { manifoldRuntime: runtime }), /holgura entre tubos/i);
});

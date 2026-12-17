import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FOLDABLE_DEFAULTS,
  foldableCalibrationClearances,
  createFoldableHingeCalibrationKit as createFoldableHingeCalibrationKitCore,
  buildFoldableAssembly as buildFoldableAssemblyCore,
  inspectFoldableMesh,
} from '../../src/foldable/index.mjs';
import { buildFoldableAssemblyWithRuntime as buildFoldableAssembly, createFoldableHingeCalibrationKitWithRuntime as createFoldableHingeCalibrationKit } from './foldable-test-runtime.mjs';

test('calibration ladder contains five distinct radial clearances and keeps the configured value', () => {
  const normal = foldableCalibrationClearances(0.25);
  assert.deepEqual(normal, [0.05, 0.15, 0.25, 0.35, 0.45]);
  for (const base of [0.05, 0.1, 0.72, 0.8]) {
    const values = foldableCalibrationClearances(base);
    assert.equal(values.length, 5);
    assert.equal(new Set(values).size, 5);
    assert.ok(values.every((value) => value >= 0.05 && value <= 0.8));
    assert.ok(values.includes(base));
  }
});

test('horizontal calibration sleeves keep circular bores, a flat print foot and closed positive-volume meshes', () => {
  const kit = createFoldableHingeCalibrationKit({ ...FOLDABLE_DEFAULTS, hingePinDiameterMm: 2.4, hingeClearanceMm: 0.3 });
  assert.equal(kit.samples.length, 5);
  for (const sample of kit.samples) {
    assert.equal(sample.meshAudit.closed, true);
    assert.equal(sample.meshAudit.boundaryEdges, 0);
    assert.equal(sample.meshAudit.nonManifoldEdges, 0);
    assert.ok(sample.meshAudit.signedVolumeMm3 > 0);
    assert.ok(Math.abs(sample.meshAudit.bounds.min[2]) < 1e-5);
    assert.ok(Math.abs(sample.boreDiameterMm - (2.4 + 2 * sample.radialClearanceMm)) < 1e-6);
    assert.ok(sample.outerDiameterMm > sample.boreDiameterMm);
    assert.equal(sample.lengthMm, 8);
  }
  assert.ok(kit.samples.some((sample) => sample.recommended && sample.radialClearanceMm === 0.3));
});

test('calibration package includes the real generated hinge pin and Spanish calibration instructions', () => {
  const options = { ...FOLDABLE_DEFAULTS, floors: 1, petalCount: 4, hingePinDiameterMm: 2.2, hingeClearanceMm: 0.2 };
  const assembly = buildFoldableAssembly(options);
  const productionPin = assembly.parts.find((part) => part.group === 'hinge');
  const kit = createFoldableHingeCalibrationKit(options);
  assert.equal(kit.pinDiameterMm, productionPin.metadata.pinDiameterMm);
  assert.ok(kit.files.includes('probetas/pasador-real-de-referencia.stl'));
  assert.equal(kit.files.filter((file) => file.endsWith('.stl')).length, 6);
  assert.ok(kit.files.includes('calibracion/moldlab-foldable-hinge-calibration.json'));
  assert.ok(kit.files.includes('LEEME.txt'));
  assert.equal(kit.data[0], 0x50);
  assert.equal(kit.data[1], 0x4b);
  assert.match(kit.metadata.method, /horizontal-bore-production-orientation/);
  assert.match(kit.metadata.instructions.join(' '), /holgura radial/i);
});

test('calibration export rejects invalid configuration instead of silently clamping it', () => {
  assert.throws(() => createFoldableHingeCalibrationKit({ ...FOLDABLE_DEFAULTS, hingeClearanceMm: 9 }), /Holgura radial de bisagras/);
});

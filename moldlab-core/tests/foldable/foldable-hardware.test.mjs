import test from 'node:test';
import assert from 'node:assert/strict';
import { FOLDABLE_DEFAULTS, validateFoldableOptions } from '../../src/foldable/foldable-options.mjs';
import { buildFoldableAssembly as buildFoldableAssemblyCore, inspectFoldableMesh } from '../../src/foldable/foldable-geometry.mjs';
import { createFoldableKinematicPose } from '../../src/foldable/foldable-kinematics.mjs';
import { buildFoldableAssemblyWithRuntime as buildFoldableAssembly } from './foldable-test-runtime.mjs';

test('each foldable joint exports a retained pin, two leaf knuckles and one anchor knuckle', () => {
  const assembly = buildFoldableAssembly({ ...FOLDABLE_DEFAULTS, floors: 2, petalCount: 6 });
  const expected = 12;
  const anchors = assembly.parts.filter((part) => part.group === 'hinge-anchor');
  const petals = assembly.parts.filter((part) => part.group === 'petal');
  const pins = assembly.parts.filter((part) => part.group === 'hinge');
  const retainers = assembly.parts.filter((part) => part.group === 'hinge-retainer');
  assert.equal(anchors.length, expected);
  assert.equal(petals.length, expected);
  assert.equal(pins.length, expected);
  assert.equal(retainers.length, expected);
  assert.equal(assembly.summary.hingeCount, expected);
  assert.equal(assembly.summary.hingePinCount, expected);
  for (const part of [...anchors, ...petals, ...pins, ...retainers]) {
    assert.equal(inspectFoldableMesh(part.mesh).closed, true, part.id);
    assert.equal(part.metadata.knuckleLayout, 'leaf-anchor-leaf');
  }
});

test('pin, anchor bore and leaf bores use the same radial clearance', () => {
  const assembly = buildFoldableAssembly({ ...FOLDABLE_DEFAULTS, hingePinDiameterMm: 2.4, hingeClearanceMm: 0.3, floors: 1, petalCount: 4 });
  const pin = assembly.parts.find((part) => part.id === 'hinge-1-1');
  const anchor = assembly.parts.find((part) => part.id === 'hinge-anchor-1-1');
  const petal = assembly.parts.find((part) => part.id === 'petal-1-1');
  assert.ok(Math.abs(pin.metadata.pinDiameterMm - 2.4) < 1e-8);
  assert.ok(Math.abs(anchor.metadata.boreDiameterMm - 3.0) < 1e-8);
  assert.ok(Math.abs(petal.metadata.hingeBoreDiameterMm - 3.0) < 1e-8);
  assert.ok(Math.abs(anchor.metadata.boreDiameterMm - pin.metadata.pinDiameterMm - 2 * assembly.options.hingeClearanceMm) < 1e-8);
  assert.equal(pin.metadata.retainedBy, 'press-fit-washer');
  const retainer = assembly.parts.find((part) => part.id === 'hinge-retainer-1-1');
  assert.ok(retainer.metadata.retainerBoreDiameterMm < pin.metadata.pinDiameterMm);
});

test('each hinge anchor clips over its floor carrier and remains a separate printable part', () => {
  const assembly = buildFoldableAssembly({ ...FOLDABLE_DEFAULTS, floors: 3, petalCount: 8, bedWidthMm: 120, bedDepthMm: 120 });
  const carriers = assembly.parts.filter((part) => part.group === 'crown');
  const anchors = assembly.parts.filter((part) => part.group === 'hinge-anchor');
  assert.equal(carriers.length, 3);
  assert.equal(anchors.length, 24);
  for (const anchor of anchors) {
    assert.ok(anchor.metadata.hingeCarrierOuterRadiusMm > anchor.metadata.hingeCarrierInnerRadiusMm);
    assert.ok(anchor.metadata.hingeClipClearanceMm > 0);
    assert.ok(anchor.bounds.width < 40 && anchor.bounds.depth < 40, anchor.id);
  }
  for (const carrier of carriers) {
    assert.ok(carrier.bounds.width <= 104.01, `${carrier.id}: ${carrier.bounds.width}`);
    assert.ok(carrier.metadata.hingeCount === 8);
  }
});

test('hinge pins and anchors follow their telescopic floor while petals rotate around the same pivot', () => {
  const assembly = buildFoldableAssembly({ ...FOLDABLE_DEFAULTS, floors: 3, petalCount: 6 });
  const pose = createFoldableKinematicPose(assembly, 100, 100);
  for (const id of ['tube-2', 'hinge-anchor-2-1', 'hinge-2-1', 'hinge-retainer-2-1']) {
    assert.ok(pose.transforms[id], `${id} must follow its telescopic stage`);
    assert.ok(Math.abs(pose.transforms[id].translation[2] - 103) < 1e-8, id);
  }
  const petalTransform = pose.transforms['petal-2-1'];
  const anchor = assembly.parts.find((part) => part.id === 'hinge-anchor-2-1');
  assert.deepEqual(petalTransform.pivot, anchor.metadata.hingePivot);
  assert.ok(petalTransform.angle > 0);
});

test('hinge pin diameter is validated and persisted in the native project options', () => {
  const tooLarge = validateFoldableOptions({ ...FOLDABLE_DEFAULTS, floorHeightMm: 10, hingePinDiameterMm: 5 });
  assert.equal(tooLarge.valid, false);
  assert.equal(tooLarge.errors[0].field, 'hingePinDiameterMm');
  const valid = validateFoldableOptions({ ...FOLDABLE_DEFAULTS, hingePinDiameterMm: 2.6 });
  assert.equal(valid.valid, true);
  assert.equal(valid.options.hingePinDiameterMm, 2.6);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { loadManifoldRuntime } from '../../src/geometry/manifold-runtime.mjs';
import { buildFoldableAssembly as buildFoldableAssemblyCore } from '../../src/foldable/foldable-geometry.mjs';
import { FOLDABLE_DEFAULTS, applyFoldablePreset, normaliseFoldableOptions, resolveFoldableDimensions, validateFoldableOptions } from '../../src/foldable/foldable-options.mjs';
import { buildFoldableAssemblyWithRuntime as buildFoldableAssembly } from './foldable-test-runtime.mjs';

const runtime = await loadManifoldRuntime();
const assembly = buildFoldableAssembly(FOLDABLE_DEFAULTS, { manifoldRuntime: runtime });
const dimensions = resolveFoldableDimensions(FOLDABLE_DEFAULTS);

function near(actual, expected, tolerance = 1e-5) {
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} should be within ${tolerance} of ${expected}`);
}

test('Ø150 / 3 pisos adopts the exact source Apilado tube radii and floor datums', () => {
  assert.deepEqual(dimensions.floorBaseZsMm, [3, 33, 63]);
  assert.deepEqual(dimensions.tubeSections.map((section) => [
    +section.innerRadiusMm.toFixed(1), +section.outerRadiusMm.toFixed(1), section.baseZMm, section.footBaseZMm, section.topZMm,
  ]), [
    [7.3, 9.3, 3, 3, 114],
    [9.6, 11.6, 33, 33, 114],
    [11.9, 13.9, 43, 63, 115],
  ]);
  near(dimensions.lidSeatZMm, 96.8);
  near(dimensions.lidRoofTopZMm, 118.2);
  near(dimensions.lidLockPinAxisZMm, 119.9);
  near(dimensions.maxTelescopicTravelMm, 146);
});

test('fixed mast and lower sleeves contain native L-shaped bayonet grooves, not exterior guide rails', () => {
  const base = assembly.parts.find((part) => part.id === 'base');
  assert.ok(base.metadata.fixedTubeBayonetGroove);
  near(base.metadata.fixedTubeBayonetGroove.axialStartMm, 4.4);
  near(base.metadata.fixedTubeBayonetGroove.axialEndMm, 69);
  const tubes = assembly.parts.filter((part) => part.group === 'tube');
  assert.equal(tubes.length, 3);
  assert.deepEqual(tubes.map((part) => part.metadata.bayonetGroove?.jointIndex ?? null), [2, 3, null]);
  near(tubes[0].metadata.bayonetGroove.slotHalfAngleDeg, 16.0181749176, 1e-6);
  near(tubes[1].metadata.bayonetGroove.slotHalfAngleDeg, 12.8421574771, 1e-6);
  assert.equal(assembly.parts.filter((part) => part.group === 'tube-guide').length, 0);
});

test('native telescopic sleeves have closed Manifold meshes and the two real pin bores per floor', () => {
  const tubes = assembly.parts.filter((part) => part.group === 'tube');
  assert.deepEqual(tubes.map((part) => part.metadata.pinHoleZMm), [7, 37, 67]);
  for (const tube of tubes) {
    assert.equal(tube.metadata.solidValidation, 'NoError');
    assert.equal(tube.audit.closed, true, `${tube.id} is closed`);
    assert.equal(tube.audit.boundaryEdges, 0, `${tube.id} has no boundary edges`);
    assert.equal(tube.audit.nonManifoldEdges, 0, `${tube.id} has no non-manifold edges`);
    assert.ok(tube.audit.signedVolumeMm3 > 0);
  }
  const pins = assembly.parts.filter((part) => part.group === 'tube-lock-pin');
  assert.equal(pins.length, 6);
  assert.deepEqual(pins.map((part) => part.metadata.pinCentreZMm).sort((a,b) => a-b), [7,7,37,37,67,67]);
  assert.ok(pins.every((part) => part.metadata.retention === 'opposed-radial-pins-in-native-L-grooves'));
});

test('native geometry uses the 2.4 mm lower retaining seat from the MoldLab joint-clearance contract', () => {
  const grooves = [
    assembly.parts.find((part) => part.id === 'base').metadata.fixedTubeBayonetGroove,
    ...assembly.parts.filter((part) => part.group === 'tube').map((part) => part.metadata.bayonetGroove).filter(Boolean),
  ];
  assert.equal(grooves.length, 3);
  assert.ok(grooves.every((groove) => groove.seatDropMm === 2.4));
  assert.ok(grooves.every((groove) => groove.lockRotationDeg === 90));
});


test('native bayonet end stops retain at least 0.8 mm of backing wall in Normal and Eco Apilado', () => {
  const normalGrooves = [
    assembly.parts.find((part) => part.id === 'base').metadata.fixedTubeBayonetGroove,
    ...assembly.parts.filter((part) => part.group === 'tube').map((part) => part.metadata.bayonetGroove).filter(Boolean),
  ];
  assert.ok(normalGrooves.every((groove) => groove.remainingStopWallMm >= 0.8 - 1e-8));
  assert.ok(normalGrooves.every((groove) => groove.mechanicalStops?.physical === true));
  assert.ok(normalGrooves.every((groove) => groove.mechanicalStops?.lockStop === 'reinforced-closed-end-wall'));

  const ecoOptions = normaliseFoldableOptions({ ...FOLDABLE_DEFAULTS, size: 'medium', preset: 'eco', autoTubeSizing: false, tubeWallMm: 1.6 });
  const ecoAssembly = buildFoldableAssembly(ecoOptions, { manifoldRuntime: runtime });
  const ecoGrooves = [
    ecoAssembly.parts.find((part) => part.id === 'base').metadata.fixedTubeBayonetGroove,
    ...ecoAssembly.parts.filter((part) => part.group === 'tube').map((part) => part.metadata.bayonetGroove).filter(Boolean),
  ];
  assert.equal(ecoOptions.tubeWallMm, 1.6);
  assert.ok(ecoGrooves.every((groove) => Math.abs(groove.channelDepthMm - 0.8) < 1e-8));
  assert.ok(ecoGrooves.every((groove) => Math.abs(groove.remainingStopWallMm - 0.8) < 1e-8));
  assert.ok(ecoGrooves.every((groove) => Math.abs(groove.radialSlotRangeMm[0] - (groove.lowerOuterRadiusMm - 0.8)) < 1e-8));
  assert.ok(ecoAssembly.parts.filter((part) => part.group === 'tube').every((part) => part.audit.closed));
  assert.ok(ecoAssembly.parts.filter((part) => part.group === 'tube-lock-pin').every((part) => part.metadata.stopBackingWallMm >= 0.8));
});

test('Apilado rejects tube walls below the minimum needed for a reinforced bayonet stop', () => {
  const validation = validateFoldableOptions({ ...FOLDABLE_DEFAULTS, tubeWallMm: 0.9 });
  assert.equal(validation.valid, false);
  assert.ok(validation.errors.some((entry) => entry.field === 'tubeWallMm'));
});

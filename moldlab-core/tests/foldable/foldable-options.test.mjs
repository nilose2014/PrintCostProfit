import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FOLDABLE_DEFAULTS, FOLDABLE_PRESETS, applyFoldablePreset, normaliseFoldableOptions,
  parseFoldableProject, resolveFoldableDimensions, resolveFoldableTubeSizing, serialiseFoldableProject, validateFoldableOptions,
} from '../../src/foldable/foldable-options.mjs';

test('new foldable designs start assembled and closed; opening remains an explicit mechanism action', () => {
  assert.equal(FOLDABLE_DEFAULTS.openingProgress, 0);
  assert.equal(FOLDABLE_DEFAULTS.telescopicProgress, 0);
  assert.equal(validateFoldableOptions(FOLDABLE_DEFAULTS).valid, true);
  assert.equal(resolveFoldableDimensions(FOLDABLE_DEFAULTS).openRiseMm, 0);
  assert.ok(FOLDABLE_DEFAULTS.baseStorageHeightMm >= 8);
  const opened = resolveFoldableDimensions({ ...FOLDABLE_DEFAULTS, openingProgress: 100 });
  assert.ok(opened.openRiseMm > 1);
  assert.equal(FOLDABLE_DEFAULTS.openingProgress, 0);
});

test('size and material presets preserve independent user options', () => {
  const base = normaliseFoldableOptions({ name: 'Mi diseño', model: 'stacked', openingAngleDeg: 31 });
  const updated = applyFoldablePreset(base, { size: 'large', preset: 'eco' });
  assert.equal(updated.name, 'Mi diseño');
  assert.equal(updated.model, 'apilado');
  assert.equal(updated.openingAngleDeg, FOLDABLE_PRESETS.sizes.large.openingAngleDeg);
  assert.equal(updated.diameterMm, 200);
  assert.equal(updated.wallMm, 0.8);
});

test("Apilado uses MoldLab staged travel and locking contract", () => {
  const dimensions = resolveFoldableDimensions(FOLDABLE_DEFAULTS);
  assert.equal(FOLDABLE_DEFAULTS.firstFloorTravelMm, 60);
  assert.equal(FOLDABLE_DEFAULTS.tubeTravelMm, 43);
  assert.equal(FOLDABLE_DEFAULTS.upperTubeRiseMm, 51);
  assert.equal(FOLDABLE_DEFAULTS.tubeLockRotationDeg, 90);
  assert.equal(dimensions.baseOriginZMm, -16);
  assert.ok(Math.abs(dimensions.baseHousingTopZMm - 3) < 1e-8);
  assert.equal(dimensions.baseToDrawerSeatGapMm, 0);
  assert.deepEqual(dimensions.floorBaseZsMm, [3, 33, 63]);
  assert.deepEqual(dimensions.tubeSections.map((section) => section.baseZMm), [3, 33, 43]);
  assert.deepEqual(dimensions.tubeSections.map((section) => section.topZMm), [114, 114, 115]);
  assert.deepEqual(dimensions.tubeSections.map((section) => Math.round(section.lengthMm)), [111, 81, 72]);
  assert.equal(dimensions.tubeGuideRadialHeightMm, 0);
  assert.equal(dimensions.tubeStageRadialPitchMm, 2.3);
  for (let index = 0; index < dimensions.tubeSections.length; index += 1) {
    const lowerOuterRadius = index === 0 ? dimensions.tubeOuterRadiusMm : dimensions.tubeSections[index - 1].outerRadiusMm;
    const guideOuterRadius = lowerOuterRadius + dimensions.tubeGuideRadialHeightMm;
    assert.ok(Math.abs(dimensions.tubeSections[index].innerRadiusMm - guideOuterRadius - FOLDABLE_DEFAULTS.tubeClearanceMm) < 1e-8);
  }
  assert.equal(dimensions.totalHeightMm, 134.2);
  assert.equal(dimensions.maxTelescopicTravelMm, 146);
  assert.equal(dimensions.maxDeployedHeightMm, 280.2);
});

test('validation rejects dimensions outside manufacturing limits', () => {
  const result = validateFoldableOptions({ ...FOLDABLE_DEFAULTS, diameterMm: 20, floors: 7 });
  assert.equal(result.valid, false);
  assert.ok(result.errors.some((entry) => entry.field === 'diameterMm'));
});

test('project JSON has a MoldLab-owned schema and round-trips options', () => {
  const project = serialiseFoldableProject({ ...FOLDABLE_DEFAULTS, name: 'Prueba propia', floors: 2 });
  assert.equal(project.schema, 'moldlab.foldable-project');
  assert.equal(project.engine, 'MoldLab Core');
  const parsed = parseFoldableProject(project);
  assert.equal(parsed.valid, true);
  assert.equal(parsed.options.name, 'Prueba propia');
  assert.equal(parsed.options.floors, 2);
});

test('project parser rejects foreign or unsupported schemas', () => {
  assert.throws(() => parseFoldableProject({ schema: 'unknown.external.foldable', schemaVersion: 1, options: {} }), /no es un proyecto plegable compatible/i);
});


test('native target slicer and rectangular bed dimensions are validated and serialised', () => {
  const valid = validateFoldableOptions({ targetSlicer: 'orca', bedWidthMm: 220, bedDepthMm: 180 });
  assert.equal(valid.valid, true);
  assert.equal(valid.options.targetSlicer, 'orca');
  assert.equal(valid.options.bedDepthMm, 180);
  const fallback = normaliseFoldableOptions({ targetSlicer: 'unknown' });
  assert.equal(fallback.targetSlicer, 'snapmaker');
  const invalidDepth = validateFoldableOptions({ bedDepthMm: 90 });
  assert.equal(invalidDepth.valid, false);
  assert.equal(invalidDepth.errors[0].field, 'bedDepthMm');
});


test('MoldLab product presets resolve a bounded centre-tube envelope', () => {
  const small = applyFoldablePreset(FOLDABLE_DEFAULTS, { size: 'small', preset: 'normal' });
  const medium = applyFoldablePreset(FOLDABLE_DEFAULTS, { size: 'medium', preset: 'normal' });
  const large = applyFoldablePreset(FOLDABLE_DEFAULTS, { size: 'large', preset: 'normal' });
  assert.deepEqual([small.diameterMm, small.floors, small.floorHeightMm, small.openingAngleDeg], [90, 2, 30, 25]);
  assert.equal(small.centralRodDiameterMm, 7, 'small preset must retain clearance inside its auto-sized fixed tube');
  assert.deepEqual([medium.diameterMm, medium.floors, medium.floorHeightMm, medium.openingAngleDeg], [150, 3, 30, 25]);
  assert.deepEqual([large.diameterMm, large.floors, large.floorHeightMm, large.openingAngleDeg], [200, 4, 30, 25]);
  assert.deepEqual([small.tubeInnerDiameterMm, medium.tubeInnerDiameterMm, large.tubeInnerDiameterMm], [12, 14, 17]);
  assert.deepEqual([small.tubeWallMm, medium.tubeWallMm, large.tubeWallMm], [2, 2, 2.3]);
  assert.equal(small.autoTubeSizing, true);
  const custom = applyFoldablePreset(large, { size: 'custom', preset: 'normal' });
  assert.equal(custom.autoTubeSizing, false);
  const manuallySized = normaliseFoldableOptions({ ...large, autoTubeSizing: false, tubeInnerDiameterMm: 19, tubeWallMm: 2.7 });
  assert.deepEqual([manuallySized.tubeInnerDiameterMm, manuallySized.tubeWallMm], [19, 2.7]);
});

test('Eco preset follows the MoldLab material envelope without invalidating its rod seat', () => {
  const eco = applyFoldablePreset(FOLDABLE_DEFAULTS, { size: 'medium', preset: 'eco' });
  assert.deepEqual([eco.wallMm, eco.drawerFloorMm, eco.drawerOuterWallMm, eco.baseWallMm], [0.8, 0.8, 0.8, 1.2]);
  assert.ok(eco.baseThicknessMm >= 3.7);
  assert.equal(validateFoldableOptions(eco).valid, true);
});


test('MoldLab continuous tube sizing is bounded, monotonic and stable at supported product presets', () => {
  const small = resolveFoldableTubeSizing({ diameterMm: 90, floors: 2 });
  const medium = resolveFoldableTubeSizing({ diameterMm: 150, floors: 3 });
  const large = resolveFoldableTubeSizing({ diameterMm: 200, floors: 4 });
  assert.deepEqual([small.tubeInnerDiameterMm, medium.tubeInnerDiameterMm, large.tubeInnerDiameterMm], [12, 14, 17]);
  assert.deepEqual([small.tubeWallMm, medium.tubeWallMm, large.tubeWallMm], [2, 2, 2.3]);
  assert.equal(medium.method, 'moldlab-continuous-load-envelope-v1');
  const byDiameter = [90, 110, 130, 150, 175, 200, 240, 300]
    .map((diameterMm) => resolveFoldableTubeSizing({ diameterMm, floors: 3 }).tubeInnerDiameterMm);
  assert.ok(byDiameter.every((value, index) => index === 0 || value >= byDiameter[index - 1]));
  assert.ok(byDiameter.every((value) => value >= 10 && value <= 24));
  const byFloors = [1, 2, 3, 4, 5, 6]
    .map((floors) => resolveFoldableTubeSizing({ diameterMm: 150, floors }).tubeInnerDiameterMm);
  assert.ok(byFloors.every((value, index) => index === 0 || value >= byFloors[index - 1]));
});

test('automatic tube sizing responds continuously to intermediate dimensions without a stage lookup table', () => {
  const left = resolveFoldableTubeSizing({ diameterMm: 174, floors: 3 });
  const right = resolveFoldableTubeSizing({ diameterMm: 176, floors: 3 });
  const mid = resolveFoldableTubeSizing({ diameterMm: 175, floors: 3 });
  assert.ok(left.tubeInnerDiameterMm <= mid.tubeInnerDiameterMm);
  assert.ok(mid.tubeInnerDiameterMm <= right.tubeInnerDiameterMm);
  assert.ok(left.tubeWallMm >= 2 && left.tubeWallMm <= 3.2);
  assert.ok(right.tubeWallMm >= 2 && right.tubeWallMm <= 3.2);
  assert.equal(resolveFoldableTubeSizing({ diameterMm: 150, floors: 3 }).tubeInnerDiameterMm, 14);
});

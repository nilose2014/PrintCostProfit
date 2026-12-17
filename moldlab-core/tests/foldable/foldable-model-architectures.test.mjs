import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveFoldableArchitectureDimensions } from '../../src/foldable/foldable-model-architectures.mjs';

const common = {
  floors: 3, fixedTubeOutsideDiameterMm: 14, tubeWallMm: 2, tubeClearanceMm: 0.3,
  tubeTravelMm: 12, upperTubeRiseMm: 8, fixedTubeHeightMm: 70,
  tubeLockPinDiameterMm: 4, pinEdgeMarginMm: 4, slotClearanceMm: 0.6,
  tubeSeatDropExtraMm: 1.2, channelDepthMm: 1.2, tubeLockRotationDeg: 45,
  topRodOverhangMm: 7,
};

test('Compacto resolves an outward radial stack and independent support datums', () => {
  const d = resolveFoldableArchitectureDimensions('compacto', common);
  assert.equal(d.model, 'compacto');
  assert.equal(d.designFamily, 'telescopic-outward');
  assert.deepEqual(d.tubeStages.map((stage) => Number(stage.outerRadiusMm.toFixed(1))), [7, 9.3, 11.6, 13.9]);
  assert.deepEqual(d.tubeStages.map((stage) => stage.baseZMm), [0, 0, 8, 16]);
  assert.deepEqual(d.tubeStages.map((stage) => stage.topZMm), [70, 70, 70, 77]);
  assert.deepEqual(d.tubeStages.map((stage) => Math.round(stage.lengthMm)), [70, 70, 62, 61]);
  assert.deepEqual(d.tubeStages.map((stage) => stage.hexFootAcrossFlatsMm == null ? null : Number(stage.hexFootAcrossFlatsMm.toFixed(1))), [null, 23.2, 27.8, 32.4]);
  assert.equal(d.tubeStages.every((stage, index) => index === 0 || stage.outerRadiusMm > d.tubeStages[index - 1].outerRadiusMm), true);
  assert.equal(d.support, 'nested-hex-seat');
  assert.equal(d.includesStopRings, false);
  assert.equal(d.includesLid, false);
  assert.equal(d.knobRequired, true);
  assert.equal(d.joints.length, 3);
  assert.deepEqual(d.joints.map((joint) => [joint.liftStartZMm, joint.liftEndZMm]), [[4, 16], [12, 24], [12, 24]]);
  assert.ok(d.joints.every((joint) => joint.seatDropMm === 2.4 && joint.grooveDepthMm === 1.2));
  assert.ok(d.joints.every((joint) => joint.grooveHalfAngleDeg > 0 && joint.pinTipRadiusMm > 0));
});

test('Antena resolves an inward radial stack with the fixed sleeve at the outer boundary', () => {
  const d = resolveFoldableArchitectureDimensions('antena', common);
  assert.equal(d.model, 'antena');
  assert.equal(d.designFamily, 'telescopic-inward');
  assert.deepEqual(d.tubeStages.map((stage) => Number(stage.outerRadiusMm.toFixed(1))), [13.9, 11.6, 9.3, 7]);
  assert.equal(d.tubeStages[0].role, 'fixed');
  assert.ok(d.tubeStages.slice(1).every((stage) => stage.role === 'moving'));
  assert.equal(d.tubeStages.slice(0, -1).every((stage, index) => stage.outerRadiusMm > d.tubeStages[index + 1].outerRadiusMm), true);
  assert.equal(d.support, 'upper-hex-stop');
  assert.equal(d.joints.length, 3);
  assert.deepEqual(d.joints.map((joint) => joint.liftEndZMm), [54, 62, 70]);
});

test('the dimensional solver refuses to route Apilado through a telescopic-only contract', () => {
  assert.throws(() => resolveFoldableArchitectureDimensions('apilado', common), /no está implementada/);
});

test('both radial families remain dimensionally valid from one to six moving stages', () => {
  for (const model of ['compacto', 'antena']) {
    for (const floors of [1, 6]) {
      const d = resolveFoldableArchitectureDimensions(model, { ...common, floors });
      assert.equal(d.tubeStages.length, floors + 1);
      assert.equal(d.joints.length, floors);
      assert.ok(d.tubeStages.every((stage) => Number.isFinite(stage.innerRadiusMm) && stage.innerRadiusMm > 0));
      assert.ok(d.tubeStages.every((stage) => Number.isFinite(stage.lengthMm) && stage.lengthMm > 0));
      assert.ok(d.joints.every((joint) => Number.isFinite(joint.seatDropMm) && joint.seatDropMm > 0));
    }
  }
});

test('invalid wall, clearance and groove combinations are rejected before solid construction', () => {
  assert.throws(() => resolveFoldableArchitectureDimensions('compacto', { ...common, tubeWallMm: 8 }), /pared útil/);
  const depthLimited = resolveFoldableArchitectureDimensions('compacto', { ...common, channelDepthMm: 3 });
  assert.ok(depthLimited.joints.every((joint) => joint.grooveDepthMm <= 1.2 + 1e-8));
  assert.ok(depthLimited.joints.every((joint) => joint.bayonetStopDesign.stopBackingWallMm >= 0.8 - 1e-8));
});

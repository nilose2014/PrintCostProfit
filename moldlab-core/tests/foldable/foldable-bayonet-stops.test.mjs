import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FOLDABLE_BAYONET_MIN_BACKING_WALL_MM,
  resolveFoldableBayonetStopDesign,
} from '../../src/foldable/foldable-bayonet-stops.mjs';

const base = {
  wallMm: 2,
  requestedGrooveDepthMm: 1.2,
  pinDiameterMm: 4,
  lockRotationDeg: 90,
  radialClearanceMm: 0.6,
  seatDropMm: 2.4,
};

test('Normal bayonet keeps the existing 1.2 mm track depth and leaves a reinforced 0.8 mm stop wall', () => {
  const design = resolveFoldableBayonetStopDesign(base);
  assert.equal(design.effectiveGrooveDepthMm, 1.2);
  assert.equal(design.stopBackingWallMm, 0.8);
  assert.equal(design.minimumBackingWallMm, FOLDABLE_BAYONET_MIN_BACKING_WALL_MM);
  assert.equal(design.nominalStopBearingAreaMm2, 3.2);
  assert.equal(design.physicalEntryStop, true);
  assert.equal(design.physicalLockStop, true);
  assert.equal(design.lockingStopAngleDeg, -90);
  assert.equal(design.strengthCertification, false);
});

test('Eco bayonet automatically reduces track depth so the terminal stop keeps 0.8 mm backing stock', () => {
  const design = resolveFoldableBayonetStopDesign({ ...base, wallMm: 1.6 });
  assert.equal(design.requestedGrooveDepthMm, 1.2);
  assert.equal(design.effectiveGrooveDepthMm, 0.8);
  assert.equal(design.stopBackingWallMm, 0.8);
  assert.equal(design.nominalStopBearingAreaMm2, 3.2);
});

test('minimum valid wall keeps a manufacturable 0.2 mm track and 0.8 mm stop backing', () => {
  const design = resolveFoldableBayonetStopDesign({ ...base, wallMm: 1 });
  assert.equal(design.effectiveGrooveDepthMm, 0.2);
  assert.equal(design.stopBackingWallMm, 0.8);
});

test('undersized tube wall is rejected instead of leaving a fragile bayonet stop', () => {
  assert.throws(
    () => resolveFoldableBayonetStopDesign({ ...base, wallMm: 0.9 }),
    /espesor del tubo es insuficiente.*pared de refuerzo mínima/i,
  );
});

test('thicker pins scale the backing-wall minimum and inward tracks keep their positive CAD stop angle', () => {
  const design = resolveFoldableBayonetStopDesign({
    ...base, wallMm: 1.4, pinDiameterMm: 5, direction: 'inward', lockRotationDeg: 45,
  });
  assert.equal(design.minimumBackingWallMm, 1);
  assert.ok(design.stopBackingWallMm >= 1);
  assert.equal(design.lockingStopAngleDeg, 45);
  assert.equal(design.angularTravelDeg, 45);
  assert.throws(() => resolveFoldableBayonetStopDesign({ ...base, wallMm: 1.1, pinDiameterMm: 5 }), /espesor del tubo es insuficiente/i);
});

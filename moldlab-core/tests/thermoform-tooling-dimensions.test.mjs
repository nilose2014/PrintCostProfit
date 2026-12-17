import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveThermoformToolingDimensions } from '../src/fabrication/thermoform-tooling-dimensions.mjs';

test('pin diameter and clearance automatically grow only the structural anchor band', () => {
  const dimensions = resolveThermoformToolingDimensions({
    frameWidthMm: 4,
    anchorWallWidthMm: 0.85,
    wallMm: 2.5,
    baseMm: 4,
    alignmentPins: true,
    pinDiameterMm: 6,
    pinClearanceMm: 0.4,
    pinHeightMm: 9,
  });
  assert.equal(dimensions.wallMm, 2.5, 'the independent mould margin remains at its requested value');
  assert.equal(dimensions.pinFlangeWidthMm, 7.6);
  assert.equal(dimensions.anchorWallWidthMm, 3.6);
  assert.ok(dimensions.pinFlangeWidthMm >= dimensions.requiredPinFlangeMm);
  assert.equal(dimensions.baseMm, 10.2, 'the base grows to leave the minimum floor below the pin seat');
  assert.equal(dimensions.gridMarginMm, 9.3);
  assert.ok(Math.abs(dimensions.pinGridInsetMm - 12.72) < 1e-8);
  assert.equal(dimensions.feasible, true);
});

test('standard pins preserve the usual frame and add only the required small anchor allowance', () => {
  const dimensions = resolveThermoformToolingDimensions({
    frameWidthMm: 4,
    anchorWallWidthMm: 0.85,
    wallMm: 8,
    baseMm: 8,
    alignmentPins: true,
    pinDiameterMm: 4,
    pinClearanceMm: 0.25,
    pinHeightMm: 6,
  });
  assert.equal(dimensions.anchorWallWidthMm, 1);
  assert.equal(dimensions.pinFlangeWidthMm, 5);
  assert.ok(dimensions.baseMm >= 7.2);
  assert.equal(dimensions.feasible, true);
});

test('disabling alignment pins removes their dependent flange, base and grid margin', () => {
  const dimensions = resolveThermoformToolingDimensions({
    frameWidthMm: 4,
    anchorWallWidthMm: 0.85,
    wallMm: 2.5,
    baseMm: 4,
    alignmentPins: false,
    pinDiameterMm: 8,
    pinClearanceMm: 0.5,
    pinHeightMm: 15,
  });
  assert.equal(dimensions.alignmentPinMode, 'none');
  assert.equal(dimensions.anchorWallWidthMm, 0.85);
  assert.equal(dimensions.pinFlangeWidthMm, 4.85);
  assert.equal(dimensions.baseMm, 4);
  assert.equal(dimensions.gridMarginMm, 2.5);
  assert.equal(dimensions.feasible, true);
});

test('larger fastener bosses automatically widen the shared structural flange', () => {
  const dimensions = resolveThermoformToolingDimensions({
    frameWidthMm: 4,
    anchorWallWidthMm: 0.85,
    wallMm: 3,
    baseMm: 4,
    alignmentPins: true,
    pinDiameterMm: 4,
    pinClearanceMm: 0.25,
    pinHeightMm: 6,
    fastenersEnabled: true,
    screwBossDiameterMm: 8,
    screwBossHeightMm: 7,
  });
  assert.equal(dimensions.requiredScrewFlangeMm, 10);
  assert.equal(dimensions.pinFlangeWidthMm, 10);
  assert.equal(dimensions.anchorWallWidthMm, 6);
  assert.ok(dimensions.baseMm >= 8.2);
  assert.equal(dimensions.feasible, true);
});

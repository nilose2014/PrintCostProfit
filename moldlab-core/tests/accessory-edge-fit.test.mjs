import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveGrapaUFit, resolveSalienteClipFit, resolveFemaleThreadDimensions } from '../src/hardware/accessory-edge-fit.mjs';

 test('U-clip opening scales from the 3 mm base reference, including thinner and thicker bases', () => {
  const thin = resolveGrapaUFit(1.5);
  const reference = resolveGrapaUFit(3);
  const thick = resolveGrapaUFit(4.5);
  assert.equal(reference.openingMm, 4.2);
  assert.equal(reference.clearanceMm, 1.2);
  assert.equal(thin.openingMm, 2.1);
  assert.equal(thick.openingMm, 6.3);
  assert.ok(thin.openingMm < reference.openingMm && reference.openingMm < thick.openingMm);
  assert.ok(thin.outerHeightMm < reference.outerHeightMm && reference.outerHeightMm < thick.outerHeightMm);
});

test('C-clip mouth includes both tabs and their specified clearance', () => {
  assert.deepEqual(resolveSalienteClipFit(0.6), {
    sheetThicknessMm: 0.6, totalTabThicknessMm: 1.2, clearanceMm: 0.8, openingMm: 2,
  });
  assert.equal(resolveSalienteClipFit(1.2).openingMm, 3.2);
});

test('female M3 thread rejects insufficient boss wall and too-short threaded length', () => {
  assert.throws(() => resolveFemaleThreadDimensions({ alto: 6, interior: 1.25, exterior: 2 }), /at least 0.35 mm/);
  assert.throws(() => resolveFemaleThreadDimensions({ alto: 1.2, interior: 1.25, exterior: 3 }), /too short/);
  assert.equal(resolveFemaleThreadDimensions({ alto: 6, interior: 1.25, exterior: 3 }).threadLength, 5.2);
});

test('U-clip refuses a base that would force non-printable proportional walls', () => {
  assert.throws(() => resolveGrapaUFit(0.6), /too thin for a printable, proportionally scaled U-clip/);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { estimateSolidEquivalentMaterial } from '../src/automatic/material-estimator.mjs';

test('solid-equivalent filament estimate groups by channel and preserves explicit assumptions', () => {
  const estimate = estimateSolidEquivalentMaterial({ summary: [
    { id: 'red-a', name: 'Red A', color: '#ff0000', channel: 0, volumeMm3: 10000 },
    { id: 'red-b', name: 'Red B', color: '#ff0000', channel: 0, volumeMm3: 5000 },
    { id: 'blue', name: 'Blue', color: '#0000ff', channel: 1, volumeMm3: 5000 },
  ] }, { densityGcm3: 1.24, filamentDiameterMm: 1.75 });
  assert.equal(estimate.basis, '100-percent-solid-model-volume');
  assert.equal(estimate.totalVolumeCm3, 20);
  assert.equal(estimate.totalGrams, 24.8);
  assert.equal(estimate.rows.length, 2);
  assert.equal(estimate.rows[0].bodyCount, 2);
  assert.ok(estimate.totalFilamentLengthM > 0);
  assert.match(estimate.notice, /infill/i);
});

test('material estimator rejects missing model summaries', () => {
  assert.throws(() => estimateSolidEquivalentMaterial({}), /summary/);
});

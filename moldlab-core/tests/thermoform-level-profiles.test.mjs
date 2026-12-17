import test from 'node:test';
import assert from 'node:assert/strict';
import {
  quarterCircleInset,
  calculateThermoformStepRadii,
  createExpansionWallProfile,
  sampleThermoformLevelCuts,
} from '../src/fabrication/thermoform-level-profiles.mjs?test=2.0.591';

test('quarter-circle inset is bounded and reaches the full radius at the flat end', () => {
  assert.equal(quarterCircleInset(0.5, -1), 0.5);
  assert.equal(quarterCircleInset(0.5, 0), 0.5);
  assert.equal(quarterCircleInset(0.5, 0.5), 0);
  assert.equal(quarterCircleInset(0, 12), 0);
  assert.ok(quarterCircleInset(0.5, 0.25) > 0 && quarterCircleInset(0.5, 0.25) < 0.5);
});

test('step radii reduce proportionally when the two profiles exceed the step', () => {
  assert.deepEqual(
    calculateThermoformStepRadii({ borde: 'redondeado', medida: 2, curvaBase: 2 }, 3, true),
    { arriba: 1.5, abajo: 1.5, reducido: true },
  );
  assert.deepEqual(
    calculateThermoformStepRadii({ borde: 'recto', medida: 2, curvaBase: 2 }, 3, true),
    { arriba: 0, abajo: 2, reducido: false },
  );
});

test('straight expansion profile starts at the outer width and closes at the top', () => {
  const profile = createExpansionWallProfile(10, 2, { borde: 'rampa', arco: 0.2, muestrasMax: 8 });
  assert.equal(profile.distanceAt(0), 10);
  assert.equal(profile.distanceAt(2), 0);
  assert.ok(profile.samples.includes(0));
  assert.ok(profile.samples.includes(2));
  assert.ok(profile.maxChord > 0);
});

test('rounded expansion profile is finite, sampled and clamped to its working height', () => {
  const profile = createExpansionWallProfile(12, 3, { borde: 'redondeado', medida: 1.2, arco: 0.15, muestrasMax: 12 });
  assert.ok(profile.samples.length >= 8);
  assert.ok(profile.samples.every((height) => Number.isFinite(height) && height >= 0 && height <= 3));
  for (const z of [0, 0.5, 1, 2, 3]) assert.ok(Number.isFinite(profile.distanceAt(z)));
  assert.ok(profile.maxChord > 0);
});

test('sample merger keeps exact level boundaries while removing near-duplicate curve cuts', () => {
  const levels = [0, 1, 2];
  const steps = [{ i: 1, j: 0, arriba: 0.4, abajo: 0.2 }, { i: 2, j: 1, arriba: 0.3, abajo: 0.1 }];
  const wallProfiles = new Map();
  const result = sampleThermoformLevelCuts(levels, steps, wallProfiles, { borde: 'redondeado', arco: 0.2, muestrasMax: 8 });
  assert.ok(result.heights.includes(0));
  assert.ok(result.heights.includes(1));
  assert.ok(result.heights.includes(2));
  assert.ok(result.heights.every((height, index, list) => index === 0 || height > list[index - 1]));
  assert.ok(result.maxChord > 0);
});

test('invalid expansion dimensions return a harmless empty wall profile', () => {
  const profile = createExpansionWallProfile(0, 2, {});
  assert.deepEqual(profile.samples, [0, 2]);
  assert.equal(profile.distanceAt(1), 0);
  assert.equal(profile.maxChord, 0);
});

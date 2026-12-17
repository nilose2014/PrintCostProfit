import test from 'node:test';
import assert from 'node:assert/strict';
import { enTramos, deTramos, enRangos, deRangos } from '../src/workflow/thermoform-project-serialization.mjs?test=2.0.591';

test('pixel runs round-trip typed maps and keep negative sentinel labels', () => {
  const source = Int16Array.from([-2, -2, 0, 0, 0, 1, 1, -2]);
  const encoded = enTramos(source);
  assert.deepEqual([...encoded], [-2, 2, 0, 3, 1, 2, -2, 1]);
  assert.deepEqual([...deTramos(encoded, Int16Array, source.length)], [...source]);
});

test('empty maps round-trip and exact dimensions are enforced', () => {
  assert.deepEqual([...enTramos(new Int16Array())], []);
  assert.deepEqual([...deTramos(new Int32Array(), Uint8Array)], []);
  assert.throws(() => deTramos(Int32Array.from([4, 2]), Int16Array, 3), /no coincide/);
});

test('run decoder rejects truncated, zero-length and fractional records', () => {
  assert.throws(() => deTramos(Int32Array.from([1]), Int16Array), /pares/);
  assert.throws(() => deTramos([1, 0]), /entero/);
  assert.throws(() => deTramos([1.5, 2]), /entero/);
  assert.throws(() => enTramos([0, Number.NaN]), /entero/);
  assert.throws(() => deTramos([40000, 1], Int16Array), /no cabe/);
});

test('pixel ranges sort, de-duplicate and coalesce touching indices', () => {
  const encoded = enRangos([8, 2, 3, 4, 8, 12, 13, 11]);
  assert.deepEqual([...encoded], [2, 3, 8, 1, 11, 3]);
  assert.deepEqual([...deRangos(encoded)], [2, 3, 4, 8, 11, 12, 13]);
});

test('range decoder rejects overlap, unordered and invalid ranges', () => {
  assert.throws(() => deRangos([1]), /pares/);
  assert.throws(() => deRangos([2, 2, 3, 1]), /ordenados/);
  assert.throws(() => deRangos([4, 2, 1, 1]), /ordenados/);
  assert.throws(() => deRangos([-1, 1]), /entero/);
  assert.throws(() => enRangos([1, -2]), /entero/);
});

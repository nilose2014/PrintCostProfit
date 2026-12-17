import test from 'node:test';
import assert from 'node:assert/strict';
import { MAX_SERIALIZED_PIXEL_ITEMS, deTramos, deRangos } from '../src/workflow/thermoform-project-serialization.mjs?test=2.0.593';

test('pixel decoders reject oversized allocations before allocating output arrays', () => {
  assert.throws(() => deTramos([7, MAX_SERIALIZED_PIXEL_ITEMS + 1], Int16Array), /supera el límite/);
  assert.throws(() => deRangos([0, MAX_SERIALIZED_PIXEL_ITEMS + 1]), /supera el límite/);
});

test('pixel decoder accepts only numeric typed-array constructors', () => {
  assert.throws(() => deTramos([1,1], Array), /array tipado numérico/);
  assert.throws(() => deTramos([1,1], BigInt64Array), /valores numéricos/);
  assert.throws(() => deTramos([400,1], Int8Array), /no cabe/);
});

test('range decoder accepts the largest configured safe index count boundary', () => {
  const result = deRangos([10,3]);
  assert.deepEqual([...result], [10,11,12]);
  assert.equal(result.constructor, Int32Array);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { cross3, dot3, normalize3, subtract3 } from '../src/geometry/vector3.mjs';

test('MoldLab 3D vector primitives return independent coordinate triples', () => {
  const a = [1, 2, 3];
  const b = [4, 5, 6];
  assert.deepEqual(cross3(a, b), [-3, 6, -3]);
  assert.equal(dot3(a, b), 32);
  assert.deepEqual(subtract3(b, a), [3, 3, 3]);
  assert.deepEqual(normalize3([0, 3, 4]), [0, 0.6, 0.8]);
  assert.deepEqual(normalize3([0, 0, 0]), [0, 0, 0]);
  assert.deepEqual(a, [1, 2, 3]);
  assert.deepEqual(b, [4, 5, 6]);
});

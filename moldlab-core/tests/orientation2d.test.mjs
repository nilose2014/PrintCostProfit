import test from 'node:test';
import assert from 'node:assert/strict';
import { pointInTriangle2D, signedTurn2D } from '../src/geometry/orientation2d.mjs';

test('PCP 2D orientation predicate returns signed area for either winding', () => {
  assert.equal(signedTurn2D([0, 0], [4, 0], [0, 3]), 12);
  assert.equal(signedTurn2D([0, 0], [0, 3], [4, 0]), -12);
  assert.equal(signedTurn2D([0, 0], [2, 0], [4, 0]), 0);
});

test('PCP point-in-triangle predicate accepts interior and boundary points independent of winding', () => {
  const a = [0, 0], b = [5, 0], c = [0, 5];
  assert.equal(pointInTriangle2D([1, 1], a, b, c), true);
  assert.equal(pointInTriangle2D([2.5, 0], a, b, c), true);
  assert.equal(pointInTriangle2D([4, 4], a, b, c), false);
  assert.equal(pointInTriangle2D([1, 1], a, c, b), true);
});

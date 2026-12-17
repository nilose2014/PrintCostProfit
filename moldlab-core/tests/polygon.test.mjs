import test from 'node:test';
import assert from 'node:assert/strict';
import { normaliseRing, signedArea, orientRing, findSelfIntersections, pointInRing, ringWithinRectangle, ringsIntersect, boundsOfRing } from '../src/geometry/polygon.mjs';

const rect = [[-10, -5], [10, -5], [10, 5], [-10, 5]];

test('normalises closed loops and removes consecutive duplicate points', () => {
  const ring = normaliseRing([...rect, rect[0], rect[0]]);
  assert.equal(ring.length, 4);
  assert.equal(Math.abs(signedArea(ring)), 200);
});

test('orients contours consistently counter-clockwise', () => {
  const ring = orientRing([...rect].reverse(), 'ccw');
  assert.ok(signedArea(ring) > 0);
});

test('detects bow-tie self intersections', () => {
  const bowTie = [[0, 0], [10, 10], [0, 10], [10, 0]];
  assert.ok(findSelfIntersections(bowTie).length > 0);
});

test('classifies points inside and outside a contour', () => {
  assert.equal(pointInRing([0, 0], rect), true);
  assert.equal(pointInRing([20, 0], rect), false);
});

test('checks design bounds against the plate', () => {
  assert.equal(ringWithinRectangle(rect, 24, 14), true);
  assert.equal(ringWithinRectangle(rect, 18, 14), false);
});


test('spatial broad phase finds cross-ring intersections and ignores disjoint contours', () => {
  const a = Array.from({ length: 4000 }, (_, index) => {
    const angle = index * Math.PI * 2 / 4000;
    return [Math.cos(angle) * 20, Math.sin(angle) * 20];
  });
  const b = Array.from({ length: 3500 }, (_, index) => {
    const angle = index * Math.PI * 2 / 3500;
    return [Math.cos(angle) * 5, Math.sin(angle) * 5];
  });
  const separate = b.map(([x, y]) => [x + 60, y]);
  assert.equal(ringsIntersect(a, b), false, 'a contained ring does not cross the outer boundary');
  assert.equal(ringsIntersect(a, separate), false, 'separated rings should not intersect');
  const crossing = b.map(([x, y]) => [x + 18, y]);
  assert.equal(ringsIntersect(a, crossing), true, 'overlapping ring boundaries should be detected');
  assert.equal(ringsIntersect(a, a.map(([x, y]) => [x + 40, y]), { includeTouch: false }), false);
});

test('boundsOfRing handles large raster contours without spreading all vertices', () => {
  const ring = Array.from({ length: 250_000 }, (_, index) => [index - 125_000, (index % 9) - 4]);
  assert.deepEqual(boundsOfRing(ring), { minX: -125_000, minY: -4, maxX: 124_999, maxY: 4 });
});

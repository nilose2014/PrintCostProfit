import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSkinSliceContour, skinPointKey } from '../src/fabrication/thermoform-skin-contours.mjs?test=2.0.591';
import { createSkinSegmentIndex, nearestSkinBoundary } from '../src/fabrication/thermoform-skin-spatial-index.mjs?test=2.0.591';

const rectangle = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
const section = (...rings) => ({ toPolygons: () => rings });

test('slice topology removes the shared wall between adjacent colour regions', () => {
  const left = section(rectangle(0, 0, 5, 10));
  const right = section(rectangle(5, 0, 10, 10));
  const topology = buildSkinSliceContour(new Map([['left', left], ['right', right]]));
  assert.equal(topology.exposed.length, 6);
  assert.equal(topology.ids.size, 6);
  assert.ok(!topology.exposed.some((edge) => edge.ka === skinPointKey([5, 0]) && edge.kb === skinPointKey([5, 10])));
  assert.ok(!topology.exposed.some((edge) => edge.ka === skinPointKey([5, 10]) && edge.kb === skinPointKey([5, 0])));
});

test('slice topology retains separate outer and hole contours', () => {
  const ring = rectangle(0, 0, 10, 10);
  const hole = rectangle(3, 3, 7, 7).reverse();
  const topology = buildSkinSliceContour(new Map([['body', section(ring, hole)]]));
  assert.equal(topology.exposed.length, 8);
});

test('local boundary index returns the nearest segment and an inward-pointing direction', () => {
  const edges = [{ a: [0, 0], b: [10, 0] }];
  const index = createSkinSegmentIndex(edges, 1);
  const closest = nearestSkinBoundary(index, 4, 0.25);
  assert.ok(closest);
  assert.ok(Math.abs(closest.w - 0.25) < 1e-10);
  assert.deepEqual([closest.ux, closest.uy], [0, -1]);
  assert.equal(nearestSkinBoundary(index, 4, 4), null);
});

test('invalid cell sizes and non-finite query points fail closed', () => {
  assert.equal(createSkinSegmentIndex([], 0), null);
  assert.equal(nearestSkinBoundary(null, 0, 0), null);
  assert.equal(nearestSkinBoundary({ cellSize: 1, grid: new Map(), segments: new Float64Array() }, NaN, 0), null);
});

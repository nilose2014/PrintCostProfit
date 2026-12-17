import test from 'node:test';
import assert from 'node:assert/strict';
import { distanceToOutside } from '../src/editor/raster-distance-transform.mjs';

function bruteDistance(labels, width, height) {
  const result = new Float64Array(width * height);
  const seeds = [];
  for (let y = -1; y <= height; y += 1) {
    for (let x = -1; x <= width; x += 1) {
      const outside = x < 0 || y < 0 || x >= width || y >= height;
      if (outside || labels[y * width + x] < 0) seeds.push([x, y]);
    }
  }
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) {
    let best = Infinity;
    for (const [sx, sy] of seeds) best = Math.min(best, Math.hypot(x - sx, y - sy));
    result[y * width + x] = best;
  }
  return result;
}

test('matches exact Euclidean distances against exhaustive nearest-seed search', () => {
  const cases = [
    { width: 1, height: 1, labels: Int16Array.from([0]) },
    { width: 5, height: 4, labels: Int16Array.from(Array.from({ length: 20 }, (_, i) => (i === 6 || i === 17) ? -1 : 0)) },
    { width: 7, height: 6, labels: Int16Array.from(Array.from({ length: 42 }, (_, i) => ((i * 13 + 5) % 11 < 3) ? -1 : 4)) },
  ];
  for (const sample of cases) {
    const actual = distanceToOutside(sample.labels, sample.width, sample.height);
    const expected = bruteDistance(sample.labels, sample.width, sample.height);
    assert.equal(actual.length, expected.length);
    for (let i = 0; i < actual.length; i += 1) assert.ok(Math.abs(actual[i] - expected[i]) < 1e-9, `distance mismatch at pixel ${i}`);
  }
});

test('virtual exterior seeds keep the outermost image pixels one pixel from outside', () => {
  const labels = new Int16Array(5 * 5).fill(0);
  const distance = distanceToOutside(labels, 5, 5);
  assert.equal(distance[0], 1);
  assert.equal(distance[2], 1);
  assert.equal(distance[2 * 5 + 2], 3);
});

test('diagonal clearance uses the exact square-root-of-two distance', () => {
  const labels = new Int16Array(5 * 5).fill(0);
  labels[2 * 5 + 2] = -1;
  const distance = distanceToOutside(labels, 5, 5);
  assert.ok(Math.abs(distance[1 * 5 + 1] - Math.SQRT2) < 1e-9);
  assert.ok(Math.abs(distance[1 * 5 + 2] - 1) < 1e-9);
});

test('rejects invalid dimensions or label buffers', () => {
  assert.throws(() => distanceToOutside(new Int16Array(1), 0, 1), /positive integers/);
  assert.throws(() => distanceToOutside(new Int16Array(3), 2, 2), /incompatible/);
});

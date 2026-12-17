import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeSmallRasterRegions } from '../src/editor/raster-region-merger.mjs';

function regionMap(width, height, paint) {
  const labels = new Int16Array(width * height);
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) labels[y * width + x] = paint(x, y);
  return labels;
}

test('undersized components are absorbed by the neighbour with the longest shared edge', () => {
  const labels = regionMap(7, 7, (x, y) => {
    if (x >= 4 && y >= 1 && y <= 5) return 2;
    if (x >= 1 && x <= 3 && (y === 1 || y === 5)) return 2;
    if (x >= 1 && x <= 3 && y >= 2 && y <= 4) return 1;
    return 0;
  });
  const output = mergeSmallRasterRegions(labels, 7, 7, 10);
  for (let y = 2; y <= 4; y += 1) for (let x = 1; x <= 3; x += 1) assert.equal(output[y * 7 + x], 2);
});

test('small components merge successively while the selected region accumulates area', () => {
  const labels = Int16Array.from([
    0, 0, 0, 0, 0,
    0, 1, 2, 0, 0,
    0, 0, 0, 0, 0,
  ]);
  const output = mergeSmallRasterRegions(labels, 5, 3, 3);
  assert.deepEqual([...output], Array(15).fill(0));
});

test('connected narrow features are preserved rather than smoothed by a neighbourhood vote', () => {
  const labels = new Int16Array(5 * 5).fill(0);
  for (const pixel of [6, 7, 8, 13]) labels[pixel] = 1;
  const output = mergeSmallRasterRegions(labels, 5, 5, 4);
  assert.deepEqual([...output], [...labels]);
});

test('transparent and opaque labels participate in the same region graph', () => {
  const labels = new Int16Array(5 * 5).fill(3);
  labels[12] = -1;
  const output = mergeSmallRasterRegions(labels, 5, 5, 2);
  assert.equal(output[12], 3);
});

test('zero threshold and already-large regions return independent unchanged data', () => {
  const labels = new Int16Array(9).fill(4);
  const zero = mergeSmallRasterRegions(labels, 3, 3, 0);
  const large = mergeSmallRasterRegions(labels, 3, 3, 2);
  assert.notEqual(zero, labels);
  assert.notEqual(large, labels);
  assert.deepEqual([...zero], [...labels]);
  assert.deepEqual([...large], [...labels]);
});

test('invalid raster dimensions are rejected', () => {
  assert.throws(() => mergeSmallRasterRegions(new Int16Array(3), 2, 2, 2), /Dimensiones/);
  assert.throws(() => mergeSmallRasterRegions(new Int16Array(3), 0, 3, 2), /Dimensiones/);
});

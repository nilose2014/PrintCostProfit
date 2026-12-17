import test from 'node:test';
import assert from 'node:assert/strict';
import {
  polygonBounds,
  rasterizeEvenOddGrid,
  createThermoformHeightField,
  measureHeightFieldSlope,
  findUnreachedHeightRegions,
  findHeightFieldPeaks,
} from '../src/fabrication/laminate-field.mjs';

const grid = { nx: 7, ny: 7, x0: 0, y0: 0, paso: 1 };
const square = (x0, y0, x1, y1) => [[[x0, y0], [x1, y0], [x1, y1], [x0, y1]]];

test('polygon bounds are computed from all valid rings and preserve the empty sentinel', () => {
  assert.deepEqual(polygonBounds([square(-2, 1, 4, 8), square(1, -3, 5, 2)]), {
    min: [-2, -3], max: [5, 8],
  });
  assert.deepEqual(polygonBounds([]), { min: [Infinity, Infinity], max: [-Infinity, -Infinity] });
});

test('even-odd rasterization keeps holes and writes to the caller-owned typed buffer', () => {
  const marks = new Int16Array(grid.nx * grid.ny).fill(-1);
  const outer = [[0, 0], [6, 0], [6, 6], [0, 6]];
  const hole = [[2, 2], [4, 2], [4, 4], [2, 4]];
  const returned = rasterizeEvenOddGrid([outer, hole], grid, marks, 3);
  assert.equal(returned, marks);
  assert.equal(marks[1 * grid.nx + 1], 3);
  assert.equal(marks[2 * grid.nx + 3], -1, 'inner hole remains empty');
  assert.equal(marks[5 * grid.nx + 5], 3);
});

test('thermoform field preserves region order, signed heights and border exclusion', () => {
  const result = createThermoformHeightField({
    grid,
    regions: [
      { colourIndex: 0, polygons: square(0, 0, 6, 6), targetHeight: 2.5 },
      { colourIndex: 1, polygons: square(2, 2, 5, 5), targetHeight: -1.25 },
    ],
    bandPolygons: square(0, 0, 1, 6),
    smoothingMode: 'recto',
    smoothingWidthMm: 0,
  });
  assert.equal(result.labels[3 * grid.nx + 3], 1, 'later colour region overwrites earlier overlap as before');
  assert.equal(result.inBand[3 * grid.nx], 1);
  assert.equal(result.heights[3 * grid.nx], 0, 'border has no relief');
  assert.equal(result.heights[3 * grid.nx + 3], -1.25);
  assert.equal(result.targetByColour.get(0), 2.5);
});

test('height-field slope uses the same central-difference calculation', () => {
  const heights = new Float32Array(grid.nx * grid.ny);
  const labels = new Int16Array(heights.length).fill(0);
  for (let y = 0; y < grid.ny; y += 1) for (let x = 0; x < grid.nx; x += 1) heights[y * grid.nx + x] = x;
  const slope = measureHeightFieldSlope(heights, labels, grid);
  assert.ok(Math.abs(slope - 45) < 1e-6);
});

test('unreached-height analysis groups connected regions by colour and ignores the border', () => {
  const labels = new Int16Array(25).fill(0);
  const heights = new Float32Array(25).fill(0.25);
  const inBand = new Uint8Array(25);
  inBand[0] = 1;
  const missing = findUnreachedHeightRegions({
    heights, labels, inBand, targetByColour: new Map([[0, 1.5]]),
    grid: { nx: 5, ny: 5 }, stepMm: 1,
  });
  assert.equal(missing.length, 1);
  assert.equal(missing[0].colourIndex, 0);
  assert.equal(missing[0].regions, 1);
  assert.equal(missing[0].minReachedMm, 0.25);
  assert.equal(missing[0].targetMm, 1.5);
});

test('peak finder returns one centred vent per plateau and supports valleys', () => {
  const nx = 9, ny = 9;
  const labels = new Int16Array(nx * ny).fill(0);
  const heights = new Float32Array(nx * ny);
  for (let y = 3; y <= 5; y += 1) for (let x = 3; x <= 5; x += 1) heights[y * nx + x] = 2;
  const peaks = findHeightFieldPeaks(heights, { nx, ny }, 1, labels);
  assert.equal(peaks.length, 1);
  assert.equal(peaks[0].celdas, 9);
  assert.equal(peaks[0].i, 4 * nx + 4);
  const valleys = findHeightFieldPeaks(Float32Array.from(heights, (value) => -value), { nx, ny }, -1, labels);
  assert.equal(valleys.length, 1);
  assert.equal(valleys[0].i, 4 * nx + 4);
});

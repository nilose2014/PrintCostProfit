import test from 'node:test';
import assert from 'node:assert/strict';
import { loadManifoldRuntime } from '../src/geometry/manifold-runtime.mjs';
import { combineRegions, offsetRegion, measureRegion } from '../src/geometry/region-booleans.mjs';
import { createRegionCrossSection, normaliseRegionContours } from '../src/geometry/region-shape.mjs';

let runtime;
test('unions adjacent planar regions into one measurable contour', async () => {
  runtime ??= await loadManifoldRuntime();
  const result = combineRegions(runtime, [
    [[-10, -5], [0, -5], [0, 5], [-10, 5]],
    [[0, -5], [10, -5], [10, 5], [0, 5]],
  ], 'union');
  assert.equal(result.length, 1);
  assert.ok(Math.abs(measureRegion(runtime, result).areaMm2 - 200) < 1e-5);
});

test('subtracts an inner contour to create a usable ring region', async () => {
  runtime ??= await loadManifoldRuntime();
  const result = combineRegions(runtime, [
    [[-10, -10], [10, -10], [10, 10], [-10, 10]],
    [[-3, -3], [3, -3], [3, 3], [-3, 3]],
  ], 'difference');
  assert.ok(result.length >= 1);
  assert.ok(Math.abs(measureRegion(runtime, result).areaMm2 - 364) < 1e-4);
});

test('offset expands and contracts a contour predictably', async () => {
  runtime ??= await loadManifoldRuntime();
  const source = [[-10, -5], [10, -5], [10, 5], [-10, 5]];
  const expanded = offsetRegion(runtime, source, 1, { segments: 24 });
  const contracted = offsetRegion(runtime, source, -1, { segments: 24 });
  assert.ok(measureRegion(runtime, expanded).areaMm2 > 200);
  assert.ok(measureRegion(runtime, contracted).areaMm2 < 200);
});


test('repairs a raster pinch with an even-odd contour fill instead of rejecting the region', async () => {
  runtime ??= await loadManifoldRuntime();
  const region = {
    id: 'diagonal-pinch',
    contour: [[-10,-10],[0,-10],[0,0],[10,0],[10,10],[0,10],[0,0],[-10,0]],
    holes: [],
  };
  const section = createRegionCrossSection(runtime, region);
  try {
    assert.ok(section.area() > 199.99 && section.area() < 200.01);
  } finally { section.delete(); }
});


test('repairs a self-crossing hole whose signed contour area is zero but even-odd fill is non-empty', async () => {
  runtime ??= await loadManifoldRuntime();
  const outer = [[-10,-10],[10,-10],[10,10],[-10,10]];
  const star = Array.from({ length: 5 }, (_, index) => {
    const vertex = [0, 2, 4, 1, 3][index];
    const angle = -Math.PI / 2 + (2 * Math.PI * vertex / 5);
    return [6 * Math.cos(angle), 6 * Math.sin(angle)];
  }).reverse();
  const section = createRegionCrossSection(runtime, { id: 'self-crossing-hole', contour: outer, holes: [star] });
  try {
    assert.ok(section.area() > 0 && section.area() < 400);
  } finally { section.delete(); }
});
test('repairs a zero-signed-area self-crossing outer raster contour with EvenOdd fill', async () => {
  runtime ??= await loadManifoldRuntime();
  const bowtie = { id: 'zero-area-raster-bowtie', contour: [[-10,-10],[10,10],[-10,10],[10,-10]], holes: [] };
  const section = createRegionCrossSection(runtime, bowtie);
  try {
    assert.ok(section.area() > 0);
  } finally { section.delete(); }
});

test('repairs overlapping holes by subtracting their geometric union, not EvenOdd XOR', async () => {
  runtime ??= await loadManifoldRuntime();
  const outer = [[-50,-50],[50,-50],[50,50],[-50,50]];
  const holeA = [[-30,-30],[10,-30],[10,10],[-30,10]]; // 1600 mm²
  const holeB = [[-10,-10],[30,-10],[30,30],[-10,30]]; // 1600 mm², overlap 400 mm²
  const section = createRegionCrossSection(runtime, { id: 'overlapping-holes', contour: outer, holes: [holeA, holeB] });
  try {
    // 10000 - (1600 + 1600 - 400) = 7200 mm².
    assert.ok(Math.abs(section.area() - 7200) < 1e-4, `unexpected area ${section.area()}`);
  } finally { section.delete(); }
});

test('repairs nested holes by keeping the full union of excluded areas', async () => {
  runtime ??= await loadManifoldRuntime();
  const outer = [[-50,-50],[50,-50],[50,50],[-50,50]];
  const holeA = [[-30,-30],[30,-30],[30,30],[-30,30]]; // 3600 mm²
  const holeB = [[-10,-10],[10,-10],[10,10],[-10,10]]; // fully contained, no additional excluded area
  const section = createRegionCrossSection(runtime, { id: 'nested-holes', contour: outer, holes: [holeA, holeB] });
  try {
    assert.ok(Math.abs(section.area() - 6400) < 1e-4, `unexpected area ${section.area()}`);
  } finally { section.delete(); }
});

test('clips raster cut-outs that extend beyond the outer silhouette', async () => {
  runtime ??= await loadManifoldRuntime();
  const outer = [[-10,-10],[10,-10],[10,10],[-10,10]];
  const crossingHole = [[0,-15],[15,-15],[15,15],[0,15]];
  const section = createRegionCrossSection(runtime, { id: 'clipped-hole', contour: outer, holes: [crossingHole] });
  try {
    // Right half of the outer square is removed; only the left half remains.
    assert.ok(Math.abs(section.area() - 200) < 1e-4, `unexpected area ${section.area()}`);
  } finally { section.delete(); }
});


test('hole overlap validation uses a spatial sweep for large raster regions', () => {
  const holes = Array.from({ length: 250 }, (_, index) => {
    const x = -490 + (index % 25) * 40;
    const y = -490 + Math.floor(index / 25) * 40;
    return [[x, y], [x + 2, y], [x + 2, y + 2], [x, y + 2]];
  });
  const rings = normaliseRegionContours({
    id: 'many-disjoint-holes',
    contour: [[-500,-500],[500,-500],[500,500],[-500,500]],
    holes,
  });
  assert.equal(rings.length, 251);
});

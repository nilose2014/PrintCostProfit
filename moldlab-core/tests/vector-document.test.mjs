import test from 'node:test';
import assert from 'node:assert/strict';
import { loadManifoldRuntime } from '../src/geometry/manifold-runtime.mjs';
import {
  buildPaintedVectorRegions, mergeVectorRegions, borderVectorRegions,
  buildVectorZoneMap, buildVectorZoneMapFromRegions, vectorZoneMapRegions,
  recolourVectorZoneMap, stretchVectorZoneMap, borderVectorZoneMap,
  analyseVectorDocument,
} from '../src/editor/vector-document.mjs';

let wasm;
test('MoldLab vector document test runtime', async () => { wasm = await loadManifoldRuntime(); assert.ok(wasm.CrossSection); });

const rect = (x, y, w, h) => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];

test('paint order creates non-overlapping colour regions from SVG filled shapes', () => {
  const regions = buildPaintedVectorRegions(wasm, [
    { color: '#ff0000', regla: 'nonzero', contornos: [rect(0, 0, 10, 10)] },
    { color: '#0000ff', regla: 'nonzero', contornos: [rect(5, 0, 5, 10)] },
  ]);
  assert.equal(regions.length, 2);
  const red = regions.find((entry) => entry.color === '#ff0000');
  const blue = regions.find((entry) => entry.color === '#0000ff');
  assert.ok(Math.abs(red.area - 50) < 0.02);
  assert.ok(Math.abs(blue.area - 50) < 0.02);
  assert.ok(Math.abs(regions.reduce((sum, item) => sum + item.area, 0) - 100) < 0.02);
});

test('native SVG zone map builds shared half-edges without inconsistent faces', () => {
  const map = buildVectorZoneMap(wasm, [
    { color: '#ff0000', regla: 'nonzero', contornos: [rect(0, 0, 10, 10)] },
    { color: '#0000ff', regla: 'nonzero', contornos: [rect(5, 0, 5, 10)] },
  ]);
  assert.equal(map.engine, 'moldlab-core');
  assert.equal(map.inconsistencias, 0);
  assert.equal(map.encimados, 0);
  assert.equal(map.zonas.length, 2);
  assert.ok(map.fronteras.some((edge) => edge.izq >= 0 && edge.der >= 0));
  const regions = vectorZoneMapRegions(map);
  assert.ok(Math.abs(regions.reduce((sum, item) => sum + item.area, 0) - 100) < 0.02);
});

test('inner rings stay holes in a native vector document', () => {
  const map = buildVectorZoneMap(wasm, [
    { color: '#ff0000', regla: 'evenodd', contornos: [rect(0, 0, 10, 10), [[3, 3], [3, 7], [7, 7], [7, 3]]] },
  ]);
  assert.equal(map.inconsistencias, 0);
  assert.equal(map.zonas.length, 1);
  assert.equal(map.zonas[0].anillos.length, 2);
  assert.ok(Math.abs(map.zonas[0].area - 84) < 0.02);
});

test('native colour merge combines zone geometry by assigned group', () => {
  const regions = buildPaintedVectorRegions(wasm, [
    { color: '#ff0000', contornos: [rect(0, 0, 5, 5)] },
    { color: '#0000ff', contornos: [rect(5, 0, 5, 5)] },
  ]);
  const merged = mergeVectorRegions(wasm, regions, { '#ff0000': 0, '#0000ff': 0 }, 1);
  assert.equal(merged.length, 1);
  assert.ok(Math.abs(merged[0].area - 50) < 0.02);
});

test('native border generation expands the printable silhouette by the requested distance', () => {
  const regions = buildPaintedVectorRegions(wasm, [
    { color: '#ff0000', contornos: [rect(0, 0, 10, 10)] },
  ]);
  const bordered = borderVectorRegions(wasm, regions, 1, 0);
  assert.ok(bordered[0].area > regions[0].area);
  assert.ok(Math.abs(bordered[0].area - 143.14) < 1.5);
});

test('native recolour merges adjacent SVG zones and stretch preserves map topology', () => {
  const map = buildVectorZoneMap(wasm, [
    { color: '#ff0000', contornos: [rect(0, 0, 5, 5)] },
    { color: '#0000ff', contornos: [rect(5, 0, 5, 5)] },
  ]);
  const recoloured = recolourVectorZoneMap(wasm, map, [0, 0], ['#00aa00']);
  assert.equal(recoloured.zonas.length, 1);
  assert.ok(Math.abs(recoloured.zonas[0].area - 50) < 0.02);
  const stretched = stretchVectorZoneMap(wasm, recoloured, 2, 0.5);
  assert.equal(stretched.inconsistencias, 0);
  assert.ok(Math.abs(stretched.zonas[0].area - 50) < 0.02);
});

test('native SVG border map retains an interior hole and reports small holes', () => {
  const map = buildVectorZoneMap(wasm, [
    { color: '#ff0000', regla: 'evenodd', contornos: [rect(0, 0, 20, 20), [[8, 8], [8, 12], [12, 12], [12, 8]]] },
  ]);
  const bordered = borderVectorZoneMap(wasm, map, 1, 0, 'outside', { active: true, minimum: 1 });
  assert.equal(bordered.engine, 'moldlab-core');
  assert.equal(bordered.inconsistencias, 0);
  assert.ok(bordered.zonas.length >= 1);
  assert.ok(bordered.dibujo?.length >= 2);
});

test('vector document diagnostics count elements, contours, points and colours', () => {
  const report = analyseVectorDocument([
    { color: '#ffffff', contornos: [rect(0, 0, 4, 4), rect(5, 5, 2, 2)] },
    { color: '#111111', contornos: [rect(2, 2, 1, 1)] },
  ]);
  assert.equal(report.engine, 'moldlab-core');
  assert.equal(report.shapeCount, 2);
  assert.equal(report.contourCount, 3);
  assert.equal(report.colours.length, 2);
});

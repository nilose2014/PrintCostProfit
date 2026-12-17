import test from 'node:test';
import assert from 'node:assert/strict';
import { loadManifoldRuntime } from '../src/geometry/manifold-runtime.mjs';
import { vectorizarSVG, coser, armarZonas, AFUERA } from '../src/vector/raster-vectorizer.mjs';

let runtimePromise;
const runtime = () => (runtimePromise ??= loadManifoldRuntime());
const rectangle = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];

function close(actual, expected, tolerance = 1e-5) {
  assert.ok(Math.abs(actual - expected) <= tolerance, `expected ${actual} to be within ${tolerance} of ${expected}`);
}

test('SVG vectorizer resolves painter order before generating a conflict-free shared-boundary map', async () => {
  const wasm = await runtime();
  const map = vectorizarSVG(wasm, [
    { color: '#ff0000', regla: 'nonzero', contornos: [rectangle(0, 0, 10, 10)] },
    { color: '#0000ff', regla: 'nonzero', contornos: [rectangle(5, 0, 15, 10)] },
  ]);
  assert.deepEqual(map.colores, ['#ff0000', '#0000ff']);
  assert.equal(map.inconsistencias, 0);
  assert.equal(map.encimados, 0);
  assert.equal(map.zonas.length, 2);
  close(map.zonas.filter((zone) => zone.color === 0).reduce((sum, zone) => sum + zone.area, 0), 50);
  close(map.zonas.filter((zone) => zone.color === 1).reduce((sum, zone) => sum + zone.area, 0), 100);
  assert.ok(map.fronteras.some((edge) => edge.izq >= 0 && edge.der >= 0));
});

test('polygon stitching splits T-junctions and keeps channel identities even when display colours repeat', () => {
  const map = coser(['#ff0000', '#ff0000'], [
    [rectangle(0, 0, 4, 4)],
    [rectangle(4, 1, 8, 3)],
  ], { eps: 1e-5, minArea: 0 });
  assert.deepEqual(map.colores, ['#ff0000', '#ff0000']);
  assert.equal(map.inconsistencias, 0);
  assert.equal(map.encimados, 0);
  close(map.zonas.filter((zone) => zone.color === 0).reduce((sum, zone) => sum + zone.area, 0), 16);
  close(map.zonas.filter((zone) => zone.color === 1).reduce((sum, zone) => sum + zone.area, 0), 8);
  const interfaceEdges = map.fronteras.filter((edge) => edge.izq >= 0 && edge.der >= 0);
  close(interfaceEdges.reduce((sum, edge) => sum + Math.hypot(edge.pts[1][0] - edge.pts[0][0], edge.pts[1][1] - edge.pts[0][1]), 0), 2);
});

test('polygon stitching retains hole winding and rebuilds faces deterministically', () => {
  const outer = rectangle(0, 0, 20, 20);
  const hole = rectangle(5, 5, 15, 15).reverse();
  const map = coser(['#35a36b'], [[outer, hole]], { eps: 1e-5, minArea: 0 });
  assert.equal(map.inconsistencias, 0);
  assert.equal(map.zonas.length, 1);
  close(map.zonas[0].area, 300);
  assert.equal(map.zonas[0].anillos.length, 2);
  const rebuilt = armarZonas({ nodos: map.nodos, fronteras: map.fronteras, colores: map.colores, ancho: map.ancho, alto: map.alto });
  assert.equal(rebuilt.inconsistencias, 0);
  assert.equal(rebuilt.zonas.length, 1);
  close(rebuilt.zonas[0].area, 300);
  assert.ok(rebuilt.fronteras.every((edge) => edge.izq !== edge.der));
  assert.ok(rebuilt.fronteras.some((edge) => edge.izq === AFUERA || edge.der === AFUERA));
});

test('empty SVG and empty polygon channels return a valid empty map', async () => {
  const wasm = await runtime();
  const svg = vectorizarSVG(wasm, []);
  assert.deepEqual(svg.zonas, []);
  assert.equal(svg.inconsistencias, 0);
  const stitched = coser(['#123456', '#abcdef'], [[], []], { minArea: 0 });
  assert.deepEqual(stitched.zonas, []);
  assert.deepEqual(stitched.colores, ['#123456', '#abcdef']);
});

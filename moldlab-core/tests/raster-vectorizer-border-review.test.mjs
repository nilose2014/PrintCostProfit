import test from 'node:test';
import assert from 'node:assert/strict';
import { loadManifoldRuntime } from '../src/geometry/manifold-runtime.mjs';
import { buildVectorZoneMap } from '../src/editor/vector-document.mjs';
import { bordearMapa, revisarMapa } from '../src/vector/raster-vectorizer.mjs';

let runtimePromise;
const runtime = () => (runtimePromise ??= loadManifoldRuntime());
const rectangle = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
const close = (actual, expected, tolerance = 0.08) => {
  assert.ok(Math.abs(actual - expected) <= tolerance, `expected ${actual} to be within ${tolerance} of ${expected}`);
};

test('manufacturing border grows the outside silhouette without changing the source map', async () => {
  const wasm = await runtime();
  const source = buildVectorZoneMap(wasm, [
    { color: '#e53935', regla: 'nonzero', contornos: [rectangle(0, 0, 10, 10)] },
  ]);
  const bordered = bordearMapa(wasm, source, 1, 0, 'afuera');
  close(source.zonas[0].area, 100, 1e-5);
  close(bordered.zonas.reduce((sum, zone) => sum + zone.area, 0), 143.14);
  assert.equal(bordered.inconsistencias, 0);
  assert.equal(bordered.engine, 'moldlab-core');
  assert.ok(bordered.dibujo?.length === 1);
});

test('inside border keeps the original silhouette and transfers its rim to the selected channel', async () => {
  const wasm = await runtime();
  const source = buildVectorZoneMap(wasm, [
    { color: '#e53935', contornos: [rectangle(0, 0, 5, 10)] },
    { color: '#1e88e5', contornos: [rectangle(5, 0, 10, 10)] },
  ]);
  const bordered = bordearMapa(wasm, source, 1, 0, 'adentro');
  const red = bordered.zonas.filter((zone) => zone.color === 0).reduce((sum, zone) => sum + zone.area, 0);
  const blue = bordered.zonas.filter((zone) => zone.color === 1).reduce((sum, zone) => sum + zone.area, 0);
  close(red + blue, 100, 0.08);
  assert.ok(red > 50, 'the selected border channel must receive the inner rim');
  assert.ok(blue < 50, 'the neighbouring channel must lose the covered rim');
  assert.equal(bordered.inconsistencias, 0);
});

test('hole policy keeps only holes that fit the requested frame and counts rejected holes', async () => {
  const wasm = await runtime();
  const source = buildVectorZoneMap(wasm, [
    {
      color: '#6d4c41', regla: 'evenodd', contornos: [
        rectangle(0, 0, 30, 30),
        rectangle(5, 5, 15, 15).reverse(),
        rectangle(20, 20, 21, 21).reverse(),
      ],
    },
  ]);
  const bordered = bordearMapa(wasm, source, 1, 0, 'afuera', { activo: true, minimo: 2 });
  assert.ok(bordered.dibujo.length >= 2, 'the large hole remains available to the manufacturing drawing');
  assert.equal(bordered.huecosChicos, 1);
  assert.equal(bordered.inconsistencias, 0);
});

test('map review distinguishes intended holes from overlaps and open topology', async () => {
  const wasm = await runtime();
  const source = buildVectorZoneMap(wasm, [
    { color: '#43a047', regla: 'evenodd', contornos: [rectangle(0, 0, 20, 20), rectangle(8, 8, 12, 12).reverse()] },
  ]);
  const clean = revisarMapa(wasm, source);
  close(clean.suma, 384, 1e-5);
  close(clean.union, 384, 1e-5);
  close(clean.silueta, 400, 1e-5);
  close(clean.rendijas, 0, 1e-5);
  assert.equal(clean.nRendijas, 0);
  assert.equal(clean.inconsistencias, 0);

  const duplicate = { ...source, zonas: [...source.zonas, structuredClone(source.zonas[0])] };
  const overlap = revisarMapa(wasm, duplicate);
  close(overlap.encimados, 384, 1e-5);

  const broken = { ...source, fronteras: source.fronteras.slice(1) };
  const damaged = revisarMapa(wasm, broken);
  assert.ok(damaged.extremosAbiertos > 0);
  assert.ok(damaged.inconsistencias > 0);
});

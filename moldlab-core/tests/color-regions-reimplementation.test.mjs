import test from 'node:test';
import assert from 'node:assert/strict';
import {
  rgb, hex, lab, distanciaColor, familiasDeColores, sugerirGrupos,
  regionesDeFormas, juntarRegiones, bordearRegiones, nombreColor,
} from '../src/vector/color-regions.mjs?test=color-regions-586';
import { loadManifoldRuntime } from '../src/geometry/manifold-runtime.mjs';

const rect = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
let runtimePromise;
const runtime = () => (runtimePromise ??= loadManifoldRuntime());

 test('RGB helpers normalize short and alpha hex forms and clamp channels', () => {
  assert.deepEqual(rgb('#abc'), [170, 187, 204]);
  assert.deepEqual(rgb('#112233ff'), [17, 34, 51]);
  assert.equal(hex([-10, 128.4, 300]), '#0080ff');
  assert.throws(() => rgb('rgb(1,2,3)'), /hexadecimal/);
});

test('CIELAB conversion uses D65 white and perceptual distance is symmetric', () => {
  const white = lab('#ffffff');
  const black = lab('#000000');
  assert.ok(Math.abs(white[0] - 100) < 0.02);
  assert.ok(Math.abs(white[1]) < 0.02 && Math.abs(white[2]) < 0.02);
  assert.ok(Math.abs(black[0]) < 0.02);
  assert.equal(distanciaColor('#123456', '#123456'), 0);
  assert.ok(Math.abs(distanciaColor('#000000', '#ffffff') - 100) < 0.1);
  assert.ok(Math.abs(distanciaColor('#f02030', '#2530e0') - distanciaColor('#2530e0', '#f02030')) < 1e-10);
});

test('named colour lookup selects the nearest descriptive swatch', () => {
  assert.equal(nombreColor('#000000'), 'Negro carbón');
  assert.equal(nombreColor('#ffffff'), 'Blanco nieve');
  assert.equal(nombreColor('#e0002a'), 'Rojo vivo');
});

test('colour families keep chromatic and neutral samples separate and preserve original indices', () => {
  const families = familiasDeColores([
    { color: '#e62328', area: 60 },
    { color: '#9e1d23', area: 35 },
    { color: '#2346ab', area: 25 },
    { color: '#222222', area: 20 },
    { color: '#303030', area: 10 },
  ], 4);
  assert.ok(families.some((family) => family.includes(0) && family.includes(1)));
  assert.ok(families.some((family) => family.includes(2)));
  assert.ok(families.some((family) => family.includes(3) && family.includes(4)));
  assert.equal(new Set(families.flat()).size, 5);
});

test('weighted medoid palette reduction is deterministic, area-aware and complete', () => {
  const samples = [
    { color: '#ef2525', area: 120 },
    { color: '#d91d21', area: 45 },
    { color: '#172cbd', area: 90 },
    { color: '#202020', area: 35 },
    { color: '#5c5c5c', area: 10 },
  ];
  const first = sugerirGrupos(samples, 3);
  const second = sugerirGrupos(samples, 3);
  assert.deepEqual(first, second);
  assert.equal(first.grupos.length, 3);
  assert.deepEqual(first.grupos.map((group) => group.color), ['#ef2525', '#172cbd', '#202020']);
  assert.equal(Object.keys(first.asignacion).length, samples.length);
  assert.equal(first.grupos.reduce((sum, group) => sum + group.area, 0), 300);
});

test('empty and zero-area grouping requests return a stable empty result', () => {
  assert.deepEqual(sugerirGrupos([], 4), { grupos: [], asignacion: {} });
  assert.deepEqual(sugerirGrupos([{ color: '#ff0000', area: 0 }], 4), { grupos: [], asignacion: {} });
  assert.deepEqual(familiasDeColores([], 4), []);
});

test('painter order assigns overlap to the last drawn colour and preserves colour islands', async () => {
  const wasm = await runtime();
  const result = regionesDeFormas(wasm, [
    { color: '#ff0000', contornos: [rect(0, 0, 10, 10)] },
    { color: '#0000ff', contornos: [rect(5, 0, 15, 10)] },
    { color: '#ff0000', contornos: [rect(7, 0, 12, 10)] },
  ]);
  const byColor = new Map(result.map((region) => [region.color, region]));
  assert.ok(Math.abs(byColor.get('#ff0000').area - 100) < 1e-5);
  assert.ok(Math.abs(byColor.get('#0000ff').area - 50) < 1e-5);
});

test('region fusion ignores invalid group references and emits empty aligned slots', async () => {
  const wasm = await runtime();
  const source = [
    { color: '#ff0000', area: 100, poligonos: [rect(0, 0, 10, 10)] },
    { color: '#0000ff', area: 100, poligonos: [rect(10, 0, 20, 10)] },
    { color: '#00ff00', area: 100, poligonos: [rect(30, 0, 40, 10)] },
  ];
  const joined = juntarRegiones(wasm, source, { '#ff0000': 0, '#0000ff': 0, '#00ff00': 9 }, 2);
  assert.equal(joined.length, 2);
  assert.ok(Math.abs(joined[0].area - 200) < 1e-5);
  assert.equal(joined[1].area, 0);
});

test('uniform border remains a partition of the silhouette and preserves aligned palette entries', async () => {
  const wasm = await runtime();
  const original = [
    { color: '#ff0000', area: 50, poligonos: [rect(0, 0, 5, 10)] },
    { color: '#0000ff', area: 50, poligonos: [rect(5, 0, 10, 10)] },
  ];
  const result = bordearRegiones(wasm, original, 1, 0);
  assert.equal(result.length, 2);
  const total = result.reduce((sum, region) => sum + region.area, 0);
  assert.ok(Math.abs(total - 100) < 1e-4);
  assert.ok(result[0].area > original[0].area);
  assert.ok(result[1].area < original[1].area);
});

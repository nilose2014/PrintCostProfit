import test from 'node:test';
import assert from 'node:assert/strict';
import {
  contarColores, estadoNuevo, etiquetasDe, zonaEn, quitarFondoDeAfuera,
  sugerirFondo, sugerirFondoSVG, aplicarBorde, resumen, cajaPieza,
  colorPromedio, masOscuro,
} from '../src/editor/palette-raster.mjs?build=2.0.664';

function rgba(width, height, paint) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) data.set(paint(x, y), (y * width + x) * 4);
  return { width, height, data };
}

test('few-colour image detection returns representative swatches', () => {
  const image = rgba(20, 10, (x) => x < 10 ? [220, 30, 30, 255] : [20, 40, 220, 255]);
  const result = contarColores(image, { maximo: 3, minimo: 0.01, cobertura: 0.8 });
  assert.equal(result.pocos, true);
  assert.equal(result.paleta.length, 2);
});

test('palette state keeps source labels, remapping and manual overrides separate', () => {
  const state = estadoNuevo(Int16Array.from([0, 0, 1, 1]), 2, 2, 2);
  state.grupo[1] = 0;
  state.over[0] = 1;
  assert.deepEqual([...etiquetasDe(state, [{}, {}])], [1, 0, 0, 0]);
  assert.deepEqual([...etiquetasDe(state, [{}, { quitado: true }])], [-1, 0, 0, 0]);
});

test('connected-zone selection respects four-neighbour connectivity and visited state', () => {
  const labels = Int16Array.from([1, 0, 0, 1]);
  const seen = new Uint8Array(4);
  assert.deepEqual(zonaEn(labels, 2, 2, 0, seen), [0]);
  assert.deepEqual(zonaEn(labels, 2, 2, 3, seen), [3]);
  assert.deepEqual(zonaEn(labels, 2, 2, 0, seen), []);
});

test('outside-background suggestion includes only edge-connected regions', () => {
  const labels = new Int16Array(7 * 7).fill(0);
  for (let y = 2; y <= 4; y++) for (let x = 2; x <= 4; x++) labels[y * 7 + x] = 1;
  const result = quitarFondoDeAfuera(labels, 7, 7);
  assert.equal(result.color, 0);
  assert.equal(result.pixeles.length, 40);
  assert.equal(result.pixeles.includes(24), false);
  assert.equal(sugerirFondo(labels, 7, 7).sugerencia, 'quitar');
});

test('outside-background selection notices transparent perimeter', () => {
  const labels = new Int16Array(5 * 5).fill(-1);
  labels[0] = 2;
  for (let y = 1; y < 4; y++) for (let x = 1; x < 4; x++) labels[y * 5 + x] = 2;
  const result = sugerirFondo(labels, 5, 5);
  assert.equal(result.transparente, true);
  assert.equal(result.sugerencia, 'dejar');
});

test('vector background suggestion detects a full-canvas backing shape', () => {
  const regions = [
    { area: 100, poligonos: [[[0, 0], [10, 0], [10, 10], [0, 10]]] },
    { area: 12, poligonos: [[[2, 2], [5, 2], [5, 6], [2, 6]]] },
  ];
  assert.deepEqual(sugerirFondoSVG(regions, { min: [0, 0], max: [10, 10] }), { i: 0, sugerencia: 'quitar' });
});

test('uniform border grows inward from transparency and image limits', () => {
  const source = new Int16Array(7 * 7).fill(0);
  const result = aplicarBorde(source, 7, 7, 1, 2);
  assert.equal(result[0], 2);
  assert.equal(result[3 * 7 + 3], 0);
  assert.equal(result[1 * 7 + 0], 2);
});

test('raster border uses exact Euclidean distance at diagonal thresholds', () => {
  const source = new Int16Array(5 * 5).fill(0);
  source[2 * 5 + 2] = -1;
  const result = aplicarBorde(source, 5, 5, 1.35, 3);
  assert.equal(result[2 * 5 + 1], 3, 'orthogonal neighbour is within 1 pixel');
  assert.equal(result[1 * 5 + 1], 0, 'diagonal neighbour is sqrt(2), beyond 1.35 pixels');
});

test('statistics and piece bounds count disconnected zones accurately', () => {
  const labels = Int16Array.from([
    -1, 2, -1, -1,
    2, 2, -1, 1,
    -1, -1, -1, 1,
  ]);
  assert.deepEqual(resumen(labels, 4, 3, 3), [
    { pixeles: 0, zonas: 0 },
    { pixeles: 2, zonas: 1 },
    { pixeles: 3, zonas: 1 },
  ]);
  assert.deepEqual(cajaPieza(labels, 4, 3), { x0: 0, y0: 0, x1: 3, y1: 2, lado: 4 });
  assert.equal(cajaPieza(new Int16Array(4).fill(-1), 2, 2), null);
});

test('average and darkest swatches handle transparency and input order', () => {
  const image = rgba(2, 1, (x) => x === 0 ? [255, 0, 0, 255] : [0, 0, 255, 0]);
  assert.equal(colorPromedio(image, [0, 1]), '#ff0000');
  assert.equal(masOscuro(['#ffffff', '#202020', '#ff0000']), '#202020');
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  sugerirPaleta, etiquetar, limpiarEtiquetas, contornosDeMascara,
  simplificar, suavizarLazo, formasDeEtiquetas,
} from '../src/editor/palette-image.mjs?build=2.0.664';

function image(width, height, paint) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const offset = (y * width + x) * 4;
    const value = paint(x, y);
    data.set(value, offset);
  }
  return { width, height, data };
}

const area = (ring) => ring.reduce((sum, point, i) => {
  const next = ring[(i + 1) % ring.length];
  return sum + point[0] * next[1] - next[0] * point[1];
}, 0) / 2;

test('suggested palette is stable, area-ordered and alpha-aware', () => {
  const source = image(24, 12, (x) => x < 12 ? [230, 35, 40, 255] : [25, 50, 215, 255]);
  source.data[3] = 0;
  const first = sugerirPaleta(source, 2);
  const second = sugerirPaleta(source, 2);
  assert.deepEqual(first, second);
  assert.equal(first.length, 2);
  assert.ok(first.some((color) => color.toLowerCase() === '#e62328'));
  assert.ok(first.some((color) => color.toLowerCase() === '#1932d7'));
});

test('pixel labelling uses the nearest swatch and keeps transparent pixels unassigned', () => {
  const source = image(3, 1, (x) => x === 0 ? [250, 0, 0, 255] : x === 1 ? [0, 0, 250, 255] : [15, 15, 15, 0]);
  assert.deepEqual([...etiquetar(source, ['#ff0000', '#0000ff'])], [0, 1, -1]);
  assert.deepEqual([...etiquetar(source, [])], [-1, -1, -1]);
});

test('small islands are reassigned to the strongest neighbouring colour', () => {
  const labels = new Int16Array(7 * 7).fill(0);
  labels[3 * 7 + 3] = 1;
  const cleaned = limpiarEtiquetas(labels, 7, 7, 2);
  assert.equal(cleaned[24], 0);
});

test('small regions merge into the neighbour with the longest shared boundary', () => {
  const labels = new Int16Array(7 * 7).fill(0);
  for (let y = 1; y <= 5; y++) for (let x = 4; x < 7; x++) labels[y * 7 + x] = 2;
  for (let x = 1; x <= 3; x++) {
    labels[1 * 7 + x] = 2;
    labels[5 * 7 + x] = 2;
  }
  for (let y = 2; y <= 4; y++) for (let x = 1; x <= 3; x++) labels[y * 7 + x] = 1;
  const cleaned = limpiarEtiquetas(labels, 7, 7, 10);
  for (let y = 2; y <= 4; y++) for (let x = 1; x <= 3; x++) assert.equal(cleaned[y * 7 + x], 2);
});

test('region merging leaves connected geometry intact instead of applying a local majority filter', () => {
  const labels = new Int16Array(5 * 5).fill(0);
  for (const pixel of [6, 7, 8, 13]) labels[pixel] = 1;
  const cleaned = limpiarEtiquetas(labels, 5, 5, 4);
  assert.deepEqual([...cleaned], [...labels]);
});

test('zero threshold returns an independent copy without changing source labels', () => {
  const labels = Int16Array.from([0, 1, 0, 1]);
  const cleaned = limpiarEtiquetas(labels, 2, 2, 0);
  assert.notEqual(cleaned, labels);
  assert.deepEqual([...cleaned], [...labels]);
});

test('cell-edge contour extraction closes a single pixel and preserves a hole', () => {
  const single = contornosDeMascara(Uint8Array.from([1]), 1, 1);
  assert.equal(single.length, 1);
  assert.equal(single[0].length, 4);
  assert.equal(Math.abs(area(single[0])), 1);

  const ringMask = new Uint8Array(9);
  ringMask.fill(1); ringMask[4] = 0;
  const rings = contornosDeMascara(ringMask, 3, 3);
  assert.equal(rings.length, 2);
  assert.deepEqual(rings.map((ring) => Math.abs(area(ring))).sort((a, b) => b - a), [9, 1]);
  assert.ok(Math.sign(area(rings[0])) !== Math.sign(area(rings[1])));
});

test('diagonal components remain independent closed rings', () => {
  const rings = contornosDeMascara(Uint8Array.from([1, 0, 0, 1]), 2, 2);
  assert.equal(rings.length, 2);
  assert.ok(rings.every((ring) => ring.length === 4));
});

test('closed-ring reduction and smoothing return finite polygons without opening the contour', () => {
  const source = [[0, 0], [1, 0], [2, 0], [2, 1], [2, 2], [1, 2], [0, 2], [0, 1]];
  const reduced = simplificar(source, 0.1);
  const smooth = suavizarLazo(reduced, 2, 0.25);
  assert.ok(reduced.length >= 4 && reduced.length < source.length);
  assert.ok(smooth.every(([x, y]) => Number.isFinite(x) && Number.isFinite(y)));
});

test('label-to-form conversion retains separate colors and scales into millimetres', () => {
  const labels = Int16Array.from([
    0, 0, -1, 1,
    0, 0, -1, 1,
    0, 0, -1, 1,
    0, 0, -1, 1,
  ]);
  const forms = formasDeEtiquetas(labels, 4, 4, ['#ff0000', '#0000ff'], { ancho: 40, detalle: 0 });
  assert.equal(forms.length, 2);
  assert.deepEqual(forms.map((form) => form.color).sort(), ['#0000ff', '#ff0000']);
  assert.ok(forms.every((form) => form.contornos[0].every(([x, y]) => x >= 0 && x <= 40 && y >= 0 && y <= 40)));
});

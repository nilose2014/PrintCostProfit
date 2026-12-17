import test from 'node:test';
import assert from 'node:assert/strict';
import { etiquetarImagen, vectorizarImagen, vectorizarEtiquetas, fundirZonasChicas, AFUERA, parametrosAlisado } from '../src/vector/raster-vectorizer.mjs';

function image(width, height, paint) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const rgba = paint(x, y);
    data.set(rgba, (y * width + x) * 4);
  }
  return { width, height, data };
}
const RED = [230, 30, 30, 255], BLUE = [20, 40, 220, 255];

test('new raster classifier preserves separate labels, transparency and editable mixture channels', () => {
  const source = image(4, 2, (x, y) => x === 0 ? [0, 0, 0, 0] : x === 1 ? [125, 35, 125, 255] : x === 2 ? RED : BLUE);
  const labels = etiquetarImagen(source, ['#E61E1E', '#1428DC'], { nivel: 'poco', mmPorPx: 1 });
  assert.equal(labels.etq[0], AFUERA);
  assert.equal(labels.etq[1], 0);
  assert.equal(labels.par[1], 1);
  assert.ok(labels.fr[1] > 0);
  assert.equal(labels.etq.length, 8);
});

test('cell-edge graph creates one shared interface and correctly oriented colour faces', () => {
  const source = image(8, 4, (x) => x < 4 ? RED : BLUE);
  const map = vectorizarImagen(source, ['#E61E1E', '#1428DC'], { ancho: 16, nivel: 'poco' });
  assert.equal(map.inconsistencias, 0);
  assert.equal(map.zonas.length, 2);
  assert.deepEqual(map.zonas.map((zone) => Math.round(zone.area)).sort((a, b) => a - b), [64, 64]);
  const shared = map.fronteras.filter((edge) => edge.izq >= 0 && edge.der >= 0);
  assert.equal(shared.length, 4, 'the 4 mm high shared boundary is represented by four unique cell segments');
  assert.ok(shared.every((edge) => edge.izq !== edge.der));
});

test('transparent interior creates a hole while disconnected same-colour islands stay separate', () => {
  const source = image(9, 7, (x, y) => {
    if (x === 4 && y >= 2 && y <= 4) return [0, 0, 0, 0];
    if ((x === 1 || x === 7) && y === 3) return RED;
    return BLUE;
  });
  const map = vectorizarImagen(source, ['#E61E1E', '#1428DC'], { ancho: 9, nivel: 'poco' });
  assert.equal(map.inconsistencias, 0);
  assert.equal(map.zonas.filter((zone) => zone.color === 0).length, 2);
  assert.ok(map.zonas.some((zone) => zone.color === 1 && zone.anillos.length > 1));
});

test('label-map input and physical dimensions are validated before tracing', () => {
  assert.throws(() => vectorizarEtiquetas({ etq: new Int16Array(3) }, 2, 2), /no coincide/);
  assert.throws(() => vectorizarImagen(image(2, 2, () => RED), ['#E61E1E'], { ancho: 0 }), /ancho/);
  assert.deepEqual(parametrosAlisado(5), { mota: 1, simplificar: 0.02, sigma: 1, ventana: 4, fina: 0.8 });
});

test('small raster islands merge into the adjacent colour with the longest shared edge', () => {
  const labels = Int16Array.from([1,1,1, 1,0,1, 1,1,1]);
  const map = vectorizarEtiquetas({ etq: labels }, 3, 3, { ancho: 3, colores: ['#E61E1E', '#1428DC'] });
  assert.equal(map.zonas.length, 2);
  fundirZonasChicas(map, 1.1);
  assert.equal(map.inconsistencias, 0);
  assert.equal(map.zonas.length, 1);
  assert.equal(map.zonas[0].color, 1);
});

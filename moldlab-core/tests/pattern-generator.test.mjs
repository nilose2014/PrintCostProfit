import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import {
  GROSOR_MIN, PASO, COLORES_GEN, PREDEFINIDO, NOMBRE_MIN,
  nuevoGenerador, rng, alAzar, contornoBola, generar, elementosDeGenerador,
} from '../src/editor/pattern-generator.mjs?build=2.0.664';
import { leerFuente } from '../src/editor/design-text.mjs?build=2.0.664';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const allPoints = (result) => result.capas.flatMap((layer) => layer.anillos.flat());

test('pattern engine exports stable PCP defaults and physical minimums', () => {
  assert.equal(PASO, 0.2);
  assert.equal(GROSOR_MIN, 1.5);
  assert.equal(NOMBRE_MIN, 8);
  assert.equal(PREDEFINIDO.gen, 'copo');
  assert.equal(COLORES_GEN.figura, '#ffffff');
  assert.equal(nuevoGenerador({ tam: 70 }).tam, 70);
  assert.equal(nuevoGenerador({ tam: 70 }).gen, PREDEFINIDO.gen);
});

test('seeded pattern randomisation is reproducible and does not mutate input', () => {
  const original = nuevoGenerador({ gen: 'copo', semilla: 12345 });
  const before = structuredClone(original);
  const first = alAzar(original, rng(9876));
  const second = alAzar(original, rng(9876));
  assert.deepEqual(first, second);
  assert.deepEqual(original, before);
});

test('snowflake, mandala, stripes and no-pattern modes produce valid closed layers', () => {
  for (const mode of ['copo', 'mandala', 'franjas', 'ninguna']) {
    const result = generar(nuevoGenerador({ gen: mode, nombre: '' }), { paso: 0.6 });
    assert.ok(Array.isArray(result.capas) && result.capas.length > 0, `${mode} should produce printable layers`);
    assert.ok(result.caja && result.caja.x1 > result.caja.x0 && result.caja.y1 > result.caja.y0);
    for (const layer of result.capas) {
      assert.ok(layer.nombre && layer.color);
      assert.ok(layer.anillos.length > 0, `${mode}/${layer.nombre} should contain contours`);
      for (const ring of layer.anillos) {
        assert.ok(ring.length >= 3);
        assert.ok(ring.every(([x, y]) => Number.isFinite(x) && Number.isFinite(y)));
      }
    }
  }
});

test('background field patterns are clipped and produce finite contours', () => {
  for (const background of ['giroide', 'voronoi', 'espiro', 'panal']) {
    const result = generar(nuevoGenerador({ gen: 'mandala', fondo: background, nombre: '' }), { paso: 0.8 });
    assert.ok(result.capas.some((layer) => layer.color === 'patron'), `${background} should expose a pattern layer`);
    assert.ok(allPoints(result).every(([x, y]) => Number.isFinite(x) && Number.isFinite(y)));
  }
});

test('ball outlines cover circle, drop and star variants', () => {
  for (const forma of ['circulo', 'gota', 'estrella']) {
    const ring = contornoBola(nuevoGenerador({ forma, tam: 80 }));
    assert.ok(ring.length >= 24, `${forma} outline should be sufficiently sampled`);
    assert.ok(ring.every(([x, y]) => Number.isFinite(x) && Number.isFinite(y)));
  }
});

test('generated layers map into editable trazo elements with slot colours and placement', () => {
  const result = generar(nuevoGenerador({ gen: 'copo', nombre: '' }), { paso: 0.8 });
  const elements = elementosDeGenerador(result, { figura: '#123456', borde: '#abcdef' }, { x: 12, y: -4, giro: 15 });
  assert.equal(elements.length, result.capas.length);
  assert.ok(elements.every((element) => element.tipo === 'trazo' && element.x === 12 && element.y === -4 && element.giro === 15));
  assert.ok(elements.some((element) => element.color === '#123456'));
  assert.ok(elements.every((element) => element.anillos.length > 0));
});

test('pattern names use the Core font-outline parser and produce a name layer', async () => {
  const bytes = await readFile(path.join(root, 'assets/fonts/DejaVuSans.ttf'));
  const font = leerFuente(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
  const result = generar(nuevoGenerador({ gen: 'copo', nombre: 'PCP 316', ntam: 10, nfondo: 'cinta' }), { paso: 0.8, fuente: font });
  assert.ok(result.capas.some((layer) => layer.nombre === 'nombre'));
  assert.ok(result.capas.some((layer) => layer.nombre === 'cinta'));
});

test('too-thin geometry is clamped and reported before manufacturing', () => {
  const result = generar(nuevoGenerador({ gen: 'copo', gros: 0.2, fondo: 'panal', fgros: 0.2, nombre: '' }), { paso: 1 });
  assert.ok(result.avisos.includes('grosor'));
  assert.ok(result.avisos.includes('grosor-fondo'));
});


test('all published snowflake styles create manufacturable geometry', () => {
  for (const estilo of ['clasico', 'helecho', 'placa', 'estrella']) {
    const result = generar(nuevoGenerador({ gen: 'copo', estilo, ramas: 8, ramitas: 4, gros: 2.1, red: 1.8 }), { paso: 0.6 });
    const rings = allPoints(result);
    assert.ok(rings.length > 0, `${estilo} should create contours`);
    assert.ok(rings.every(([x, y]) => Number.isFinite(x) && Number.isFinite(y)));
  }
});

test('every stripe recipe resolves without empty or non-finite contours', () => {
  for (const festilo of ['mezcla', 'ondas', 'zigzag', 'puntos', 'rayas', 'diagonal', 'nieve']) {
    const result = generar(nuevoGenerador({ gen: 'franjas', festilo, dos: true, gros: 2.2, fcant: 5, famp: 6 }), { paso: 0.6 });
    assert.ok(result.capas.length > 1, `${festilo} should retain the base and pattern layers`);
    for (const layer of result.capas) for (const ring of layer.anillos) {
      assert.ok(ring.length >= 3);
      assert.ok(ring.every(([x, y]) => Number.isFinite(x) && Number.isFinite(y)));
    }
  }
});

test('shape, frame, text placement and cut modes preserve editable layer contracts', async () => {
  const bytes = await readFile(path.join(root, 'assets/fonts/DejaVuSans.ttf'));
  const font = leerFuente(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
  for (const forma of ['circulo', 'gota', 'estrella']) for (const modo of ['relieve', 'calado', 'aro']) {
    const source = nuevoGenerador({ gen: 'mandala', forma, modo, aro: 2.4, nombre: 'PCP', npos: 'abajo', nfondo: 'borde', ntam: 10, tam: 70 });
    const before = structuredClone(source);
    const result = generar(source, { paso: 0.7, fuente: font });
    assert.deepEqual(source, before, 'generator settings are input-only');
    assert.ok(result.capas.length > 1);
    assert.ok(result.capas.some((layer) => layer.nombre === 'nombre'));
    assert.ok(result.capas.some((layer) => layer.nombre === 'borde'));
    for (const layer of result.capas) for (const ring of layer.anillos) {
      assert.ok(ring.length >= 3);
      assert.ok(ring.every((p) => p.length === 2 && p.every(Number.isFinite)));
    }
  }
});

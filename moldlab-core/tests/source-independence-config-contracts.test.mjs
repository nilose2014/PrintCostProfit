import test from 'node:test';
import assert from 'node:assert/strict';
import { PREDEFINIDO, nuevoGenerador } from '../src/editor/pattern-generator.mjs';
import { DESIGN_NUMERIC_RANGES } from '../src/editor/design-editor-panel.mjs';
import { ACCESORIOS, LARGO_3D, SEPARACION_MAX } from '../src/viewer/accessory-placement.mjs';
import { POSICIONES_ACCESORIO, ACCESSORY_NAME_KEYS } from '../src/hardware/accessory-config.mjs';
import { THERMOFORM_NECK_DEFAULTS } from '../src/hardware/thermoform-neck.mjs';
import { clientPointToDesignCanvas } from '../src/editor/design-editor-geometry.mjs';
import { cross3, cross3Into } from '../src/geometry/vector3.mjs';

test('pattern preset is assembled from PCP field records and remains complete', () => {
  assert.equal(PREDEFINIDO.gen, 'copo');
  assert.equal(PREDEFINIDO.semilla, 12345);
  assert.equal(PREDEFINIDO.ramas, 6);
  assert.equal(PREDEFINIDO.tam, 90);
  assert.equal(PREDEFINIDO.nfondo, 'cinta');
  assert.equal(nuevoGenerador({ tam: 75 }).tam, 75);
  assert.equal(nuevoGenerador({ tam: 75 }).ramas, PREDEFINIDO.ramas);
});

test('design controls retain PCP numeric limits and increments', () => {
  assert.deepEqual(DESIGN_NUMERIC_RANGES.ancho, [1, 200, 1000, 0.5]);
  assert.deepEqual(DESIGN_NUMERIC_RANGES.giro, [-180, 180, 360, 1]);
  assert.deepEqual(DESIGN_NUMERIC_RANGES.interior, [0.1, 0.95, 1, 0.05]);
  assert.equal(Object.keys(DESIGN_NUMERIC_RANGES).length, 8);
});

test('accessory geometry catalogue is materialised from named dimension records', () => {
  assert.deepEqual(ACCESORIOS.argolla, { nombre: 'Argolla para colgar', exterior: 5, interior: 2.5 });
  assert.deepEqual(ACCESORIOS.rosca, { nombre: 'Rosca (tornillo M3)', exterior: 4.5, interior: 1.25, alto: 6 });
  assert.deepEqual(ACCESORIOS.grapa, { nombre: 'Grapa (unión fija)', exterior: 0, interior: 0 });
  assert.equal(Object.keys(ACCESORIOS).length, 8);
});

test('accessory offset controls are generated from PCP type groups', () => {
  for (const type of ['cuello', 'rosca', 'argolla', 'arito', 'gancho']) {
    assert.deepEqual(LARGO_3D[type], { clave: 'afuera', nombre: 'Más afuera', max: 10 });
  }
  assert.deepEqual(LARGO_3D.bisagra, { clave: 'separacion', nombre: 'Separación', max: SEPARACION_MAX });
  assert.deepEqual(LARGO_3D.saliente, { clave: 'sale', nombre: 'Cuánto sale', max: 10 });
});

test('accessory direction options preserve panel order and translation keys', () => {
  assert.deepEqual(POSICIONES_ACCESORIO[0], ['', 'tf.e.lugar.libre']);
  assert.deepEqual(POSICIONES_ACCESORIO[1], ['90', 'tf.e.lugar.arriba']);
  assert.deepEqual(POSICIONES_ACCESORIO.at(-1), ['135', 'tf.e.lugar.arriba-izq']);
  assert.equal(POSICIONES_ACCESORIO.length, 9);
  assert.equal(ACCESSORY_NAME_KEYS.argolla, 'tf.e.acc.argolla');
  assert.equal(Object.keys(ACCESSORY_NAME_KEYS).length, 8);
});

test('thread baseline remains a stable MoldLab geometry contract', () => {
  assert.deepEqual(THERMOFORM_NECK_DEFAULTS, {
    diametro: 10, paso: 2, hondo: 1, cresta: 0.4, raiz: 0.4,
    largo: 6, chaflan: 0.3, entrada: 0.6, juego: 0.3,
    pared: 1.7, masHonda: 1, techo: 0.8,
  });
});

test('pointer coordinate conversion is isolated from editor event handling', () => {
  const canvas = { getBoundingClientRect: () => ({ left: 12, top: 24 }) };
  assert.deepEqual(clientPointToDesignCanvas({ clientX: 42, clientY: 64 }, canvas), [30, 40]);
  assert.throws(() => clientPointToDesignCanvas({ clientX: NaN, clientY: 1 }, canvas), /finite/);
});

test('shared 3D cross-product buffer preserves the vector primitive without per-face allocations', () => {
  const expected = cross3([1, 0, 0], [0, 1, 0]);
  const target = new Float64Array(6);
  assert.equal(cross3Into(target, 2, 1, 0, 0, 0, 1, 0), target);
  assert.deepEqual(Array.from(target.slice(2, 5)), expected);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizarAnilloBorde, areaAnillo, puntoDentroAnillo, puntoInteriorAnillo,
  fraccionEnDireccion, giroEnBorde, enBorde,
} from '../src/hardware/accessory-edge-geometry.mjs?test=2.0.593';

const L_SHAPE = [[0,0],[4,0],[4,1],[1,1],[1,4],[0,4]];

test('ring normalisation removes duplicate points without mutating the source', () => {
  const source = [[0,0],[2,0],[2,0],[2,2],[0,2],[0,0]];
  const before = structuredClone(source);
  assert.deepEqual(normalizarAnilloBorde(source), [[0,0],[2,0],[2,2],[0,2]]);
  assert.deepEqual(source, before);
  assert.deepEqual(normalizarAnilloBorde([[0,0],[1,1],[0,0]]), []);
  assert.deepEqual(normalizarAnilloBorde([[0,0],[1,0],[NaN,1]]), []);
});

test('signed area keeps orientation and ignores duplicate closing vertices', () => {
  assert.equal(areaAnillo([[0,0],[3,0],[3,2],[0,2],[0,0]]), 6);
  assert.equal(areaAnillo([[0,2],[3,2],[3,0],[0,0]]), -6);
  assert.equal(areaAnillo([[0,0],[1,1],[2,2]]), 0);
});

test('point-in-ring treats boundary as inside and rejects points outside concave notches', () => {
  assert.equal(puntoDentroAnillo([0.5, 3], L_SHAPE), true);
  assert.equal(puntoDentroAnillo([3, 0.5], L_SHAPE), true);
  assert.equal(puntoDentroAnillo([2, 2], L_SHAPE), false);
  assert.equal(puntoDentroAnillo([1, 1], L_SHAPE), true);
});

test('concave ring interior probe stays inside when its area centroid is outside', () => {
  const probe = puntoInteriorAnillo(L_SHAPE);
  assert.ok(probe);
  assert.equal(puntoDentroAnillo(probe, L_SHAPE), true);
  assert.equal(puntoInteriorAnillo([[0,0],[1,1],[2,2]]), null);
});

test('ray exits at the first positive crossing for a concave outline', () => {
  const fraction = fraccionEnDireccion(L_SHAPE, 90);
  assert.ok(fraction >= 0 && fraction < 1);
  const reversed = fraccionEnDireccion([...L_SHAPE].reverse(), 90);
  assert.ok(reversed >= 0 && reversed < 1);
  assert.equal(fraccionEnDireccion([], 90), 0);
  assert.equal(fraccionEnDireccion(L_SHAPE, Infinity), 0);
});

test('edge mesh rotation accepts non-unit tangents and rejects degenerate data', () => {
  assert.equal(giroEnBorde({ p: [0,0], tg: [5,0] }), -180);
  assert.throws(() => giroEnBorde({ p: [0,0], tg: [0,0] }), /cannot be zero/);
  assert.throws(() => enBorde(null, { p: [0,0], tg: [0,0] }, {}), /transformable mesh/);
});

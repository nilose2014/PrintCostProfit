import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizarAnillos, dentroDe, distanciaA, puntoDentro } from '../src/viewer/viewer-polygon-geometry.mjs?build=2.0.664';
import { ETAPAS, suavizar, tramo, girarVector2, etapaEn } from '../src/viewer/viewer-motion.mjs?build=2.0.664';
import { ratioPorCarga, ratioDuranteMovimiento, siguienteRatioAdaptativo } from '../src/viewer/viewer-quality-policy.mjs?build=2.0.664';
import { vaciarGrupo, liberarArbol } from '../src/viewer/viewer-resource-lifecycle.mjs?build=2.0.664';
import { readFile } from 'node:fs/promises';

test('ring normalisation filters invalid values and collapses repeated adjacent vertices', () => {
  const rings = normalizarAnillos([[[0,0],[0,0],[10,0],[10,10],[0,10],[0,0]], [[NaN,0],[1,1],[2,2]]]);
  assert.equal(rings.length, 1);
  assert.deepEqual(rings[0], [[0,0],[10,0],[10,10],[0,10]]);
});

test('point-in-region uses even-odd topology including interior holes and boundary hits', () => {
  const region = [
    [[0,0],[20,0],[20,20],[0,20]],
    [[6,6],[14,6],[14,14],[6,14]],
  ];
  assert.equal(dentroDe(region, [3,3]), true);
  assert.equal(dentroDe(region, [10,10]), false);
  assert.equal(dentroDe(region, [6,10]), true);
  assert.equal(dentroDe(region, [NaN,1]), false);
});

test('interior point search always returns an actual point in a concave region with a hole', () => {
  const region = [
    [[0,0],[18,0],[18,5],[7,5],[7,18],[0,18]],
    [[1,1],[3,1],[3,3],[1,3]],
  ];
  const point = puntoDentro(region);
  assert.ok(point && point.every(Number.isFinite));
  assert.equal(dentroDe(region, point), true);
  assert.ok(distanciaA(region, point) > 0);
});

test('interior point fails closed for invalid and degenerate regions', () => {
  assert.equal(puntoDentro(null), null);
  assert.equal(puntoDentro([[[0,0],[1,1]]]), null);
  assert.equal(distanciaA([], [0,0]), Infinity);
});

test('distance to polygon rings is the closest Euclidean segment distance', () => {
  const square = [[[0,0],[10,0],[10,10],[0,10]]];
  assert.equal(distanciaA(square, [5,4]), 4);
  assert.ok(Math.abs(distanciaA(square, [12,13]) - Math.sqrt(13)) < 1e-10);
});

test('the authored process stages are ordered and resolve progress consistently', () => {
  assert.equal(ETAPAS.length, 5);
  assert.deepEqual(ETAPAS.map((x) => x.hasta), [0.18,0.38,0.56,0.80,1.01]);
  assert.equal(etapaEn(0), 0);
  assert.equal(etapaEn(0.5), 2);
  assert.equal(etapaEn(1), 4);
});

test('motion curves clamp their input and rotate vectors in the expected direction', () => {
  assert.equal(suavizar(-2), 0);
  assert.equal(suavizar(2), 1);
  assert.equal(tramo(0.5, 0, 1), 0.5);
  const rotated = girarVector2([1,0], 90);
  assert.ok(Math.abs(rotated[0]) < 1e-12);
  assert.ok(Math.abs(rotated[1] - 1) < 1e-12);
});

test('preview quality policy lowers render density without changing model data', () => {
  assert.equal(ratioPorCarga(0, 2), 2);
  assert.equal(ratioPorCarga(150000, 2), 1);
  assert.equal(ratioPorCarga(300000, 2), 0.85);
  assert.equal(ratioPorCarga(1000000, 2), 0.65);
  assert.equal(ratioPorCarga(3000000, 2), 0.5);
  assert.equal(ratioDuranteMovimiento(0.8, true), 0.5);
  assert.equal(ratioDuranteMovimiento(0.8, false), 0.8);
});

test('adaptive quality has a floor and a bounded number of reductions', () => {
  assert.equal(siguienteRatioAdaptativo(1, 20, 0), null);
  assert.equal(siguienteRatioAdaptativo(0.6, 60, 0), 0.5);
  assert.equal(siguienteRatioAdaptativo(0.5, 80, 0), null);
  assert.equal(siguienteRatioAdaptativo(1, 80, 3), null);
});

function fakeResource(label, log) {
  return { label, dispose() { log.push(label); } };
}
function fakeNode({ geometry = null, material = null, children = [] } = {}) {
  const node = {
    geometry, material, children, parent: null,
    traverse(callback) { callback(this); for (const child of this.children) child.traverse(callback); },
    removeFromParent() { if (!this.parent) return; this.parent.children = this.parent.children.filter((x) => x !== this); this.parent = null; },
  };
  for (const child of children) child.parent = node;
  return node;
}

test('resource lifecycle disposes nested and shared Three-like resources once', () => {
  const log = [], geometry = fakeResource('g', log), material = fakeResource('m', log);
  const left = fakeNode({ geometry, material });
  const right = fakeNode({ geometry, material: [material] });
  const group = fakeNode({ children: [left, right] });
  const result = vaciarGrupo(group);
  assert.deepEqual(log.sort(), ['g','m']);
  assert.deepEqual(result, { geometrias: 1, materiales: 1, hijos: 2 });
  assert.equal(group.children.length, 0);
});

test('resource lifecycle can detach transient nodes without disposing borrowed resources', () => {
  const log = [], geometry = fakeResource('g', log), material = fakeResource('m', log);
  const child = fakeNode({ geometry, material });
  const group = fakeNode({ children: [child] });
  const result = liberarArbol(child, { geometria: false, material: false });
  assert.deepEqual(log, []);
  assert.deepEqual(result, { geometrias: 0, materiales: 0 });
  assert.equal(group.children.length, 0);
});


test('viewer refuses a nearest-zone selection when the contour has no valid interior point', async () => {
  const source = await readFile(new URL('../src/viewer/thermoform-viewer.mjs', import.meta.url), 'utf8');
  assert.match(source, /const safeInterior = puntoDentro\(contours\[closest\]\.anillos\);\s*return safeInterior \? \{ zona: closest, k: colourIndex, p: safeInterior \} : null;/);
});

test('viewer lifecycle stops animation, resize observation and pointer listeners on destroy', async () => {
  const source = await readFile(new URL('../src/viewer/thermoform-viewer.mjs', import.meta.url), 'utf8');
  assert.match(source, /this\._resizeObserver\?\.disconnect\(\)/);
  assert.match(source, /this\._abortController\?\.abort\(\)/);
  assert.match(source, /cancelAnimationFrame\(this\._frameId\)/);
  assert.match(source, /this\.orbit\.dispose\(\)/);
  assert.match(source, /destroy\(\)[\s\S]*?renderer\.dispose\(\)/);
  assert.match(source, /if \(viewer\._disposed \|\| viewer\._pausada\) return;/);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import {
  puntoEnBorde,
  fraccionMasCercana,
  ACCESORIOS,
  LARGO_3D,
  GIRO_MAX,
  GIRAN,
  SEPARACION_MAX,
} from '../src/viewer/accessory-placement.mjs?build=2.0.664';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (p) => readFile(path.join(root, p), 'utf8');

test('Core viewer owns its runtime and has no import into the removed inherited tree', async () => {
  const source = await read('moldlab-core/src/viewer/thermoform-viewer.mjs');
  assert.match(source, /from ['"]\.\/accessory-placement\.mjs/);
  assert.doesNotMatch(source, /thermoform-engine\.app/i);
  assert.match(source, /from ['"]three['"]/);
  const manifest = JSON.parse(await read('package.json'));
  assert.ok(manifest.dependencies.three);
  assert.ok(manifest.build.extraResources[0].filter.includes('node_modules/three/**/*'));
  const workspaceHtml = await read('moldlab-workspace/index.html');
  assert.match(workspaceHtml, /"three": "\.\.\/node_modules\/three\/build\/three\.module\.js"/);
  assert.match(workspaceHtml, /"three\/addons\/": "\.\.\/node_modules\/three\/examples\/jsm\/"/);
});

test('current MoldLab workspace owns the active WebGL viewer and instantiates it locally', async () => {
  const workspace = await read('moldlab-workspace/thermoform-workspace.mjs');
  const viewer = await read('moldlab-workspace/thermoform-webgl-viewer.mjs');
  assert.match(workspace, /ThermoformWebGLViewer/);
  assert.match(workspace, /from ['"]\.\/thermoform-webgl-viewer\.mjs/);
  assert.match(viewer, /export class ThermoformWebGLViewer/);
  assert.match(viewer, /getContext\(['"]webgl2['"],/);
  assert.match(viewer, /drawElements/);
  assert.doesNotMatch(workspace, /thermoform-engine\.app/i);
});

test('fabrication placement and viewer share the same Core boundary-placement source', async () => {
  const facade = await read('moldlab-core/src/hardware/thermoform-accessory-placement.mjs');
  const resolver = await read('moldlab-core/src/hardware/accessory-axis-resolution.mjs');
  const boundary = await read('moldlab-core/src/hardware/accessory-boundary-frame.mjs');
  assert.match(facade, /accessory-axis-resolution\.mjs/);
  assert.match(resolver, /createRegionCrossSection/);
  assert.match(resolver, /canonicalizeThermoformBoundaryRing/);
  assert.match(boundary, /export function canonicalizeThermoformBoundaryRing/);
  assert.doesNotMatch(resolver, /thermoform-engine\.app/i);
});

test('Core border placement returns stable perimeter points and outward normals', () => {
  const ring = [[0, 0], [20, 0], [20, 10], [0, 10]];
  const top = puntoEnBorde(ring, 0);
  assert.deepEqual(top.p, [0, 10]);
  assert.ok(Math.abs(top.n[0] + 1) < 1e-12 && Math.abs(top.n[1]) < 1e-12);
  assert.equal(top.perimetro, 60);
  const mid = puntoEnBorde(ring, 0.25);
  assert.ok(mid.p.every(Number.isFinite));
  assert.ok(Math.abs(Math.hypot(...mid.n) - 1) < 1e-12);
});

test('Core border placement projects drags to the nearest continuous segment', () => {
  const ring = [[0, 0], [20, 0], [20, 10], [0, 10]];
  const f = fraccionMasCercana(ring, [11, -2]);
  assert.ok(f > 0.33 && f < 0.37, `unexpected nearest fraction ${f}`);
  assert.equal(fraccionMasCercana(ring, [NaN, 0]), 0);
});

test('accessory visual metadata is owned by Core and remains aligned with fabrication', () => {
  assert.equal(ACCESORIOS.bisagra.alto, 5);
  assert.equal(ACCESORIOS.rosca.alto, 6);
  assert.equal(LARGO_3D.bisagra.max, SEPARACION_MAX);
  assert.equal(GIRO_MAX, 45);
  assert.ok(GIRAN.has('cuello') && GIRAN.has('bisagra'));
  assert.ok(!GIRAN.has('argolla'));
});

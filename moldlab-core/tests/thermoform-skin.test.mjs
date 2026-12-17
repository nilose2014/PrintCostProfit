import test from 'node:test';
import assert from 'node:assert/strict';
import { loadManifoldRuntime } from '../src/geometry/manifold-runtime.mjs';
import { ThermoformSkinBuilder } from '../src/fabrication/thermoform-skin.mjs';

let runtimePromise;
const runtime = () => (runtimePromise ??= loadManifoldRuntime());
const rectangle = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];

function arena() {
  const handles = [];
  return {
    keep(value) { if (value && typeof value?.delete === 'function') handles.push(value); return value; },
    dispose() { for (let i = handles.length - 1; i >= 0; i -= 1) { try { handles[i].delete(); } catch { /* best effort */ } } },
  };
}

function meshBounds(mesh) {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < mesh.vert.length; i += 3) for (let axis = 0; axis < 3; axis += 1) {
    min[axis] = Math.min(min[axis], mesh.vert[i + axis]);
    max[axis] = Math.max(max[axis], mesh.vert[i + axis]);
  }
  return { min, max };
}

test('Core builds the visible top and exposed walls for one pressed-part layer', async () => {
  const wasm = await runtime();
  const scope = arena();
  try {
    const section = scope.keep(wasm.CrossSection.ofPolygons([rectangle(0, 0, 10, 10)], 'EvenOdd'));
    const builder = new ThermoformSkinBuilder(wasm, scope.keep.bind(scope), ['red'], 0);
    builder.addStack([{ za: 0, zb: 1, partes: new Map([['red', section]]) }], false);
    const [part] = builder.buildMeshes();
    assert.equal(part.color, 'red');
    assert.ok(part.malla.vert instanceof Float32Array);
    assert.ok(part.malla.tri instanceof Uint32Array);
    assert.ok(part.malla.norm instanceof Float32Array);
    assert.ok(part.malla.tri.length >= 30);
    assert.equal(part.malla.norm.length, part.malla.vert.length);
    assert.ok([...part.malla.vert, ...part.malla.norm].every(Number.isFinite));
    const bounds = meshBounds(part.malla);
    assert.deepEqual(bounds.min, [0, 0, 0]);
    assert.deepEqual(bounds.max, [10, 10, 1]);
  } finally { scope.dispose(); }
});

test('Core joins coplanar slice walls and does not add a visible wall between adjacent colours', async () => {
  const wasm = await runtime();
  const scope = arena();
  try {
    const base = scope.keep(wasm.CrossSection.ofPolygons([rectangle(0, 0, 10, 10)], 'EvenOdd'));
    const left = scope.keep(wasm.CrossSection.ofPolygons([rectangle(0, 0, 5, 10)], 'EvenOdd'));
    const right = scope.keep(wasm.CrossSection.ofPolygons([rectangle(5, 0, 10, 10)], 'EvenOdd'));
    const builder = new ThermoformSkinBuilder(wasm, scope.keep.bind(scope), ['left', 'right'], 0);
    builder.addStack([
      { za: 0, zb: 1, partes: new Map([['left', left], ['right', right]]) },
      { za: 1, zb: 2, partes: new Map([['left', left], ['right', right]]) },
    ], false);
    const meshes = builder.buildMeshes();
    assert.deepEqual(meshes.map((item) => item.color).sort(), ['left', 'right']);
    for (const { malla } of meshes) {
      const bounds = meshBounds(malla);
      assert.equal(bounds.min[2], 0);
      assert.equal(bounds.max[2], 2);
      assert.equal(malla.norm.length, malla.vert.length);
      // The x=5 shared seam is a top-face edge, not an exposed vertical wall.
      for (let i = 0; i < malla.vert.length; i += 3) {
        if (Math.abs(malla.vert[i] - 5) < 1e-6 && malla.vert[i + 2] > 1e-6 && malla.vert[i + 2] < 2 - 1e-6) {
          assert.ok(Math.abs(malla.norm[i]) < 1e-6, 'internal colour seam must not have an outward X wall normal');
        }
      }
    }
  } finally { scope.dispose(); }
});

test('Core mirrors the visible skin for an inward relief while preserving finite reversed normals', async () => {
  const wasm = await runtime();
  const scope = arena();
  try {
    const section = scope.keep(wasm.CrossSection.ofPolygons([rectangle(0, 0, 8, 6)], 'EvenOdd'));
    const builder = new ThermoformSkinBuilder(wasm, scope.keep.bind(scope), ['blue'], 0);
    builder.addStack([{ za: 0, zb: 1.5, partes: new Map([['blue', section]]) }], true);
    const [part] = builder.buildMeshes();
    const bounds = meshBounds(part.malla);
    assert.deepEqual(bounds.min, [0, 0, -1.5]);
    assert.deepEqual(bounds.max.slice(0, 2), [8, 6]);
    assert.ok(Math.abs(bounds.max[2]) < 1e-9);
    assert.ok([...part.malla.norm].every(Number.isFinite));
  } finally { scope.dispose(); }
});

test('Core smooth-skin mode emits finite unit normals along a stepped transition', async () => {
  const wasm = await runtime();
  const scope = arena();
  try {
    const lower = scope.keep(wasm.CrossSection.ofPolygons([rectangle(0, 0, 10, 10)], 'EvenOdd'));
    const upper = scope.keep(wasm.CrossSection.ofPolygons([rectangle(2, 2, 8, 8)], 'EvenOdd'));
    const builder = new ThermoformSkinBuilder(wasm, scope.keep.bind(scope), ['body'], 1.2);
    builder.addStack([
      { za: 0, zb: 1, partes: new Map([['body', lower]]) },
      { za: 1, zb: 2, partes: new Map([['body', upper]]) },
    ], false);
    const [part] = builder.buildMeshes();
    const normals = part.malla.norm;
    assert.ok(normals.length > 0);
    for (let i = 0; i < normals.length; i += 3) {
      const length = Math.hypot(normals[i], normals[i + 1], normals[i + 2]);
      assert.ok(Number.isFinite(length));
      assert.ok(Math.abs(length - 1) < 1e-5, `normal ${i / 3} length was ${length}`);
    }
    assert.ok(normals.some((value, index) => index % 3 === 2 && value < 0.99), 'stepped transition must retain smoothed normals');
  } finally { scope.dispose(); }
});

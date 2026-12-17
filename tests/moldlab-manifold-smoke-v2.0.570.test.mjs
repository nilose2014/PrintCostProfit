import test from 'node:test';
import assert from 'node:assert/strict';
import { loadManifoldRuntime, withWasmArena, describeSolid } from '../moldlab-core/src/geometry/manifold-runtime.mjs';

test('MoldLab Core inicializa Manifold local y resuelve una booleana con volumen correcto', async () => {
  const wasm = await loadManifoldRuntime();
  const summary = withWasmArena((keep) => {
    const outer = keep(wasm.Manifold.cube([20, 20, 20], true));
    const cutter = keep(wasm.Manifold.cube([10, 10, 30], true));
    const result = keep(outer.subtract(cutter));
    return describeSolid(result);
  });
  assert.equal(summary.status, 'NoError');
  assert.ok(Math.abs(summary.volumeMm3 - 6000) < 0.1);
  assert.equal(summary.triangles, 32);
  assert.deepEqual(summary.boundsMm.min, [-10, -10, -10]);
  assert.deepEqual(summary.boundsMm.max, [10, 10, 10]);
});

test('la arena WASM libera los sólidos al terminar incluso si la operación lanza', async () => {
  const wasm = await loadManifoldRuntime();
  let disposed = false;
  assert.throws(() => withWasmArena((keep) => {
    const solid = keep(wasm.Manifold.cube([2, 2, 2], true));
    const originalDelete = solid.delete.bind(solid);
    solid.delete = () => { disposed = true; originalDelete(); };
    throw new Error('prueba de liberación');
  }), /prueba de liberación/);
  assert.equal(disposed, true);
});

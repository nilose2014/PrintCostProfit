import test from 'node:test';
import assert from 'node:assert/strict';
import { createProject } from '../src/domain/project-schema.mjs';
import { loadManifoldRuntime, describeSolid } from '../src/geometry/manifold-runtime.mjs';
import { buildColourModel, joinBodies } from '../src/geometry/build-colour-model.mjs';

let runtime;
test('initialises the official Manifold 3.5.5 WASM runtime', async () => {
  runtime = await loadManifoldRuntime();
  assert.equal(typeof runtime.Manifold.union, 'function');
  assert.equal(typeof runtime.CrossSection.ofPolygons, 'function');
});

test('builds distinct non-overlapping colour bodies and a joined solid', { skip: !runtime && process.env.SKIP_MANIFOLD === '1' }, async () => {
  runtime ??= await loadManifoldRuntime();
  const project = createProject({
    printMode: 'multicolor',
    channelCount: 8,
    plate: { width: 80, depth: 50, thickness: 1.6 },
    regions: [
      { id: 'left', name: 'Left region', color: '#6f9b89', channel: 0, height: 2, contour: [[-35, -18], [-2, -18], [-2, 18], [-35, 18]] },
      { id: 'right', name: 'Right region', color: '#9f5952', channel: 7, height: 4, contour: [[2, -18], [35, -18], [35, 18], [2, 18]] },
    ],
  });
  const model = buildColourModel(runtime, project);
  try {
    assert.equal(model.bodies.length, 3);
    assert.deepEqual(model.summary.map((body) => body.channel), [0, 0, 7]);
    assert.ok(model.summary.every((body) => body.triangles > 0));
    const totalBodyVolume = model.summary.reduce((sum, body) => sum + body.volumeMm3, 0);
    assert.ok(Math.abs(totalBodyVolume - 13528) < 0.1, `unexpected separated-body volume: ${totalBodyVolume}`);
    const combined = joinBodies(runtime, model);
    try {
      const description = describeSolid(combined);
      assert.ok(description.triangles > 0);
      assert.ok(description.volumeMm3 > 0);
      assert.equal(description.status, 'NoError');
    } finally {
      combined.delete();
    }
  } finally {
    model.dispose();
  }
});

test('uses region cut-outs as base-colour areas instead of filling them with relief', async () => {
  runtime ??= await loadManifoldRuntime();
  const project = createProject({ plate: { width: 40, depth: 40, thickness: 1.6 }, regions: [{
    id: 'frame', name: 'Frame', color: '#6f9b89', channel: 1, height: 2,
    contour: [[-10, -10], [10, -10], [10, 10], [-10, 10]],
    holes: [[[-4, -4], [-4, 4], [4, 4], [4, -4]]],
  }] });
  const model = buildColourModel(runtime, project);
  try {
    assert.equal(model.bodies.length, 2);
    const regionBody = model.bodies.find((body) => body.id === 'frame');
    const baseBody = model.bodies.find((body) => body.id === 'base');
    assert.ok(Math.abs(regionBody.solid.volume() - 336 * 3.6) < 0.2);
    assert.ok(Math.abs(baseBody.solid.volume() - (1600 - 336) * 1.6) < 0.2);
  } finally { model.dispose(); }
});

test('refuses overlapping colour regions instead of creating ambiguous multi-material geometry', async () => {
  runtime ??= await loadManifoldRuntime();
  const project = createProject({
    plate: { width: 80, depth: 50, thickness: 1.6 },
    regions: [
      { id: 'a', color: '#6f9b89', channel: 0, height: 2, contour: [[-30, -20], [5, -20], [5, 20], [-30, 20]] },
      { id: 'b', color: '#9f5952', channel: 1, height: 2, contour: [[-5, -20], [30, -20], [30, 20], [-5, 20]] },
    ],
  });
  assert.throws(() => buildColourModel(runtime, project), (error) => error.code === 'REGION_OVERLAP');
});

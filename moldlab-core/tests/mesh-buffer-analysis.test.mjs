import test from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzeMeshPayload,
  boundsFromManifoldSolid,
  compareMeshBuffers,
  dimensionsFromBounds,
  meshBounds,
  meshPayloadFromManifoldSolid,
  positiveAabbOverlap,
} from '../src/validation/mesh-buffer-analysis.mjs?test=2.0.597';

test('mesh bounds support interleaved vertex properties while reading XYZ only', () => {
  const vertices = Float32Array.from([1, 2, 3, 0.1, -4, 5, 6, 0.2]);
  assert.deepEqual(meshBounds(vertices, 4), { min: [-4, 2, 3], max: [1, 5, 6] });
  assert.deepEqual(dimensionsFromBounds({ min: [-4, 2, 3], max: [1, 5, 6] }), [5, 3, 3]);
  assert.equal(meshBounds([0, 0, Number.NaN], 3), null);
});

test('analysis reports 3MF precision collapses without mutating or deleting native faces', () => {
  const vertices = Float32Array.from([0, 0, 0, 1, 0, 0, 0.000001, 0.000001, 0, 0, 1, 0]);
  const triangles = Uint32Array.from([0, 1, 2, 0, 3, 1]);
  const report = analyzeMeshPayload({ vert: vertices, tri: triangles });
  assert.equal(report.ok, true);
  assert.ok(report.degenerateAt3mfPrecision >= 1);
  assert.equal(report.vertexCount, 4);
  assert.equal(report.triangleCount, 2);
  assert.deepEqual([...triangles], [0, 1, 2, 0, 3, 1]);
});

test('analysis rejects non-finite vertices and out-of-range indices with bounded reports', () => {
  const report = analyzeMeshPayload({
    vert: [0, 0, 0, 1, 0, 0, 0, Number.NaN, 0],
    tri: [0, 1, 8, 0, 1, 2],
  }, { maxIssues: 1 });
  assert.equal(report.ok, false);
  assert.equal(report.issues.length, 1);
  assert.equal(report.issues[0].code, 'non-finite-vertex');
});

test('Manifold conversion strips non-XYZ properties and rejects invalid indices', () => {
  const solid = {
    getMesh() {
      return { numProp: 4, vertProperties: Float64Array.from([1, 2, 3, 9, -1, 0, 4, 8, 0, 1, 2, 7]), triVerts: Uint32Array.from([0, 1, 2]) };
    },
    boundingBox() { return { min: [-1, 0, 2], max: [1, 2, 4] }; },
  };
  assert.deepEqual([...meshPayloadFromManifoldSolid(solid).vert], [1, 2, 3, -1, 0, 4, 0, 1, 2]);
  assert.deepEqual([...meshPayloadFromManifoldSolid(solid).tri], [0, 1, 2]);
  assert.deepEqual(boundsFromManifoldSolid(solid), { min: [-1, 0, 2], max: [1, 2, 4] });
  assert.throws(() => meshPayloadFromManifoldSolid({ getMesh: () => ({ numProp: 3, vertProperties: [0,0,0], triVerts: [0,0,4] }) }), /índice de triángulo inválido/);
});

test('AABB broad phase ignores face contact and requires positive overlap volume', () => {
  const a = { min: [0, 0, 0], max: [10, 10, 10] };
  assert.equal(positiveAabbOverlap(a, { min: [10, 0, 0], max: [20, 10, 10] }), false);
  assert.equal(positiveAabbOverlap(a, { min: [9.999, 0, 0], max: [20, 10, 10] }), true);
  assert.equal(positiveAabbOverlap(a, { min: [9.99995, 0, 0], max: [20, 10, 10] }, 1e-4), false);
});

test('preview/export parity comparison checks coordinates, vertex counts and index order', () => {
  const source = { vert: [0,0,0, 1,0,0, 0,1,0], tri: [0,1,2] };
  assert.equal(compareMeshBuffers(source, source).ok, true);
  const moved = { vert: [0,0,0, 1.01,0,0, 0,1,0], tri: [0,1,2] };
  assert.ok(compareMeshBuffers(source, moved, { toleranceMm: 0.001 }).issues.some((issue) => issue.code === 'COORDINATES_MISMATCH'));
  const reordered = { vert: source.vert, tri: [0,2,1] };
  assert.ok(compareMeshBuffers(source, reordered).issues.some((issue) => issue.code === 'TOPOLOGY_MISMATCH'));
});


test('Manifold conversion rejects finite Float64 coordinates that overflow the Float32 3MF buffer', () => {
  const solid = { getMesh() { return { numProp: 3, vertProperties: new Float64Array([0, 0, 0, 1e100, 0, 0, 0, 1, 0]), triVerts: new Uint32Array([0, 1, 2]) }; } };
  assert.throws(() => meshPayloadFromManifoldSolid(solid), /excede el rango Float32/);
});

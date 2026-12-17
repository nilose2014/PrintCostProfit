import test from 'node:test';
import assert from 'node:assert/strict';
import {
  manifoldSolidToTriangleMesh,
  extrudeCrossSectionToTriangleMesh,
  reflectTriangleMesh,
  triangleMeshBounds,
  triangleMeshVerticalBounds,
} from '../src/geometry/manifold-mesh.mjs';

const solidMesh = {
  numProp: 4,
  // x, y, z plus one additional Manifold vertex property which must not leak
  // into the viewer's three-component position buffer.
  vertProperties: new Float32Array([0, 0, 0, 9, 2, 0, 1, 8, 0, 3, 0, 7]),
  triVerts: new Uint32Array([0, 1, 2]),
};
const fakeSolid = () => ({ getMesh: () => solidMesh, status: () => 'NoError', isEmpty: () => false });

test('Manifold conversion strips non-position properties and computes the established normal buffer', () => {
  const mesh = manifoldSolidToTriangleMesh(fakeSolid());
  assert.deepEqual([...mesh.vert], [0, 0, 0, 2, 0, 1, 0, 3, 0]);
  assert.deepEqual([...mesh.tri], [0, 1, 2]);
  assert.deepEqual([...mesh.norm], [-0.4472135901451111, 0, 0.8944271802902222, -0.4472135901451111, 0, 0.8944271802902222, -0.4472135901451111, 0, 0.8944271802902222]);
  assert.ok(mesh.vert instanceof Float32Array);
  assert.ok(mesh.tri instanceof Uint32Array);
  assert.ok(mesh.norm instanceof Float32Array);
});

test('Manifold conversion rejects absent solids and malformed property/triangle buffers', () => {
  assert.throws(() => manifoldSolidToTriangleMesh(null), /Expected a Manifold solid/);
  assert.throws(() => manifoldSolidToTriangleMesh({ getMesh: () => ({ numProp: 2, vertProperties: new Float32Array(6), triVerts: new Uint32Array([0, 1, 2]) }) }), /invalid triangle mesh buffer/);
  assert.throws(() => manifoldSolidToTriangleMesh({ getMesh: () => ({ numProp: 3, vertProperties: new Float32Array(7), triVerts: new Uint32Array([0, 1, 2]) }) }), /invalid triangle mesh buffer/);
});

test('extrusion keeps the previous minimum height, area and solid-status guards', () => {
  const calls = [];
  const solid = fakeSolid();
  const section = {
    isEmpty: () => false,
    area: () => 1,
    extrude: (...args) => { calls.push(['extrude', ...args]); return { translate: (offset) => { calls.push(['translate', ...offset]); return solid; } }; },
  };
  const kept = [];
  const arena = { keep(value) { kept.push(value); return value; } };
  const mesh = extrudeCrossSectionToTriangleMesh(arena, section, -2, 3, { slices: 4, topScale: 0.92 });
  assert.deepEqual(calls, [['extrude', 5, 4, 0, [0.92, 0.92]], ['translate', 0, 0, -2]]);
  assert.equal(kept.length, 1);
  assert.deepEqual([...mesh.vert], [0, 0, 0, 2, 0, 1, 0, 3, 0]);
  assert.equal(extrudeCrossSectionToTriangleMesh(arena, section, 0, 0.03), null);
  assert.equal(extrudeCrossSectionToTriangleMesh(arena, { ...section, area: () => 0.009 }, 0, 1), null);
  assert.equal(extrudeCrossSectionToTriangleMesh(arena, { ...section, isEmpty: () => true }, 0, 1), null);
});

test('reflection uses the supplied manufacturing reflection direction and reverses triangle winding to preserve the outward normal', () => {
  const source = manifoldSolidToTriangleMesh(fakeSolid());
  const mirrored = reflectTriangleMesh(source, { p: [0, 0], t: [1, 0] });
  assert.deepEqual([...mirrored.vert], [0, 0, 0, -2, 0, 1, 0, 3, 0]);
  assert.deepEqual([...mirrored.tri], [0, 2, 1]);
  assert.deepEqual([...mirrored.norm], [0.4472135901451111, 0, 0.8944271802902222, 0.4472135901451111, 0, 0.8944271802902222, 0.4472135901451111, 0, 0.8944271802902222]);
  assert.notEqual(mirrored.vert, source.vert);
  assert.notEqual(mirrored.tri, source.tri);
});


test('hinge reflection keeps points on the fold line fixed and moves the upper neck to the opposite face', () => {
  const source = {
    // A small triangle positioned above a horizontal hinge at Y = -15.
    vert: new Float32Array([0, 15, 0, 2, 15, 0, 0, 18, 1]),
    tri: new Uint32Array([0, 1, 2]),
  };
  const mirrored = reflectTriangleMesh(source, { p: [0, -15], t: [0, -1] });
  assert.deepEqual([...mirrored.vert], [0, -45, 0, 2, -45, 0, 0, -48, 1]);
  const onHinge = reflectTriangleMesh({
    vert: new Float32Array([0, -15, 0, 2, -15, 0, 1, -15, 1]),
    tri: new Uint32Array([0, 1, 2]),
  }, { p: [0, -15], t: [0, -1] });
  assert.deepEqual([...onHinge.vert], [0, -15, 0, 2, -15, 0, 1, -15, 1]);
});

test('mesh bounds report exact XYZ and vertical extents', () => {
  const mesh = { vert: new Float32Array([-2, 3, -1, 5, -4, 7, 1, 8, 2]) };
  assert.deepEqual(triangleMeshBounds(mesh), { min: [-2, -4, -1], max: [5, 8, 7] });
  assert.deepEqual(triangleMeshVerticalBounds(mesh), { minZ: -1, maxZ: 7 });
  assert.deepEqual(triangleMeshBounds({ vert: new Float32Array() }), {
    min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity],
  });
});

test('reflection normalises the manufacturing direction and rejects a zero vector', () => {
  const source = { vert: new Float32Array([0, 2, 0, 4, 2, 0, 0, 5, 1]), tri: new Uint32Array([0, 1, 2]) };
  const mirrored = reflectTriangleMesh(source, { p: [0, 0], t: [7, 0] });
  assert.deepEqual([...mirrored.vert], [0, 2, 0, -4, 2, 0, 0, 5, 1]);
  assert.throws(() => reflectTriangleMesh(source, { p: [0, 0], t: [0, 0] }), /non-zero/);
});


test('strict mesh bounds reject malformed and non-finite coordinate buffers', () => {
  assert.throws(() => triangleMeshBounds({ vert: new Float32Array([0, 0]) }, { strict: true }), /XYZ mesh positions/);
  assert.throws(() => triangleMeshBounds({ vert: new Float32Array([0, NaN, 1]) }, { strict: true }), /non-finite coordinates/);
  assert.deepEqual(triangleMeshBounds({ vert: new Float32Array([0, 0, 0, 2, 4, 6]) }, { strict: true }), {
    min: [0, 0, 0], max: [2, 4, 6],
  });
});

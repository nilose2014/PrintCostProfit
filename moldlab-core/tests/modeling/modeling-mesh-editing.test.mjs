import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createProfileExtrusionGeometry, createParametricTemplateGeometry,
  mirrorMeshGeometry, moveMeshVertices, extrudeSelectedFaces, repairMeshGeometry,
} from '../../src/modeling/modeling-operations.mjs';

class FakeGeometry {
  constructor(kind = 'fake', args = []) { this.kind = kind; this.args = args; this.attributes = {}; this.index = null; }
  setAttribute(key, value) { this.attributes[key] = value; return this; }
  setIndex(value) { this.index = value; return this; }
  computeVertexNormals() { this.normals = true; }
  computeBoundingBox() { this.boundingBox = {}; }
  computeBoundingSphere() { this.boundingSphere = {}; }
  dispose() { this.disposed = true; }
}
class FakeShape {
  constructor() { this.holes = []; this.commands = []; }
  moveTo(...p) { this.commands.push(['move', ...p]); }
  lineTo(...p) { this.commands.push(['line', ...p]); }
  quadraticCurveTo(...p) { this.commands.push(['quad', ...p]); }
  closePath() { this.commands.push(['close']); }
  absarc(...p) { this.commands.push(['arc', ...p]); }
}
const FakeTHREE = {
  BufferGeometry: FakeGeometry,
  Float32BufferAttribute: class { constructor(array, itemSize) { this.array = array; this.itemSize = itemSize; this.count = array.length / itemSize; } },
  BufferAttribute: class { constructor(array, itemSize) { this.array = array; this.itemSize = itemSize; this.count = array.length / itemSize; } getX(i) { return this.array[i * this.itemSize]; } },
  Shape: FakeShape, Path: FakeShape,
  ExtrudeGeometry: class extends FakeGeometry { constructor(shape, options) { super('extrude', [shape, options]); } },
  BoxGeometry: class extends FakeGeometry { constructor(...args) { super('box', args); } },
  Group: class { constructor() { this.children = []; this.position = { set() {} }; this.name = ''; } add(...items) { this.children.push(...items); } },
  Mesh: class { constructor(geometry) { this.geometry = geometry; } },
  Vector3: class { fromBufferAttribute(attribute, index) { this.x = attribute.getX(index); this.y = attribute.getY(index); this.z = attribute.getZ(index); return this; } applyMatrix4() { return this; } },
};
function meshFrom(vertices, indices = null) {
  const attribute = { count: vertices.length / 3, getX: (i) => vertices[i * 3], getY: (i) => vertices[i * 3 + 1], getZ: (i) => vertices[i * 3 + 2] };
  const geometry = { attributes: { position: attribute }, index: indices ? { count: indices.length, getX: (i) => indices[i] } : null };
  const mesh = { isMesh: true, geometry, matrixWorld: {}, traverse(fn) { fn(this); }, updateMatrixWorld() {} };
  return { isGroup: true, name: 'Editable', children: [mesh], traverse(fn) { fn(this); fn(mesh); }, updateMatrixWorld() {} };
}
const triangle = () => meshFrom([0, 0, 0, 10, 0, 0, 0, 10, 0]);

test('creates profile extrusions with real bevel and rounded-corner parameters', () => {
  const bevelled = createProfileExtrusionGeometry(FakeTHREE, 'rounded-rectangle', { width: 40, depth: 20, height: 6, radius: 3, bevel: 0.8, bevelSegments: 5 });
  assert.equal(bevelled.kind, 'extrude');
  assert.equal(bevelled.args[1].depth, 6);
  assert.equal(bevelled.args[1].bevelEnabled, true);
  assert.equal(bevelled.args[1].bevelSegments, 5);
  const star = createProfileExtrusionGeometry(FakeTHREE, 'star', { width: 30, depth: 30, height: 4, sides: 5, bevel: 0 });
  assert.equal(star.args[1].bevelEnabled, false);
  assert.throws(() => createProfileExtrusionGeometry(FakeTHREE, 'unknown'), /Unsupported profile/);
});

test('builds additional manufacturing templates with parameterised holes and features', () => {
  for (const kind of ['tube', 'hex-nut', 'mounting-plate', 'pulley', 'cable-clip', 'gear-rack']) {
    const geometry = createParametricTemplateGeometry(FakeTHREE, kind, { width: 60, depth: 28, height: 5, holeDiameter: 5, innerDiameter: 8, wall: 2, teeth: 12 });
    assert.equal(geometry.kind, 'extrude', `${kind} should create one extruded solid`);
    assert.ok(geometry.args[0].commands.length > 0 || geometry.args[0].holes.length > 0, `${kind} should contain a real 2D profile`);
  }
  const mounting = createParametricTemplateGeometry(FakeTHREE, 'mounting-plate', { width: 60, depth: 40, height: 4, holeDiameter: 4, holeMargin: 8 });
  assert.equal(mounting.args[0].holes.length, 4);
});

test('mirrors a mesh around a selected axis and reverses winding', () => {
  const geometry = mirrorMeshGeometry(FakeTHREE, triangle(), { axis: 'x', origin: 0 });
  assert.equal(geometry.attributes.position.array[3], -10);
  assert.deepEqual([...geometry.index.array], [0, 2, 1]);
  assert.throws(() => mirrorMeshGeometry(FakeTHREE, triangle(), { axis: 'q' }), /axis/);
});

test('moves only explicitly selected vertices in world millimetres', () => {
  const geometry = moveMeshVertices(FakeTHREE, triangle(), [1], { x: 0, y: 0, z: 2.5 });
  assert.equal(geometry.attributes.position.array[5], 2.5);
  assert.equal(geometry.attributes.position.array[2], 0);
  assert.throws(() => moveMeshVertices(FakeTHREE, triangle(), [], { z: 1 }), /at least one vertex/);
});

test('extrudes selected faces into a new top cap and boundary side walls', () => {
  const geometry = extrudeSelectedFaces(FakeTHREE, triangle(), [0], 3);
  assert.equal(geometry.attributes.position.array.length / 3, 6);
  assert.equal(geometry.index.array.length / 3, 7);
  assert.equal(geometry.attributes.position.array[11], 3);
  assert.throws(() => extrudeSelectedFaces(FakeTHREE, triangle(), [], 3), /at least one face/);
});

test('repairs duplicate vertices and faces while reporting open boundaries honestly', () => {
  const duplicated = meshFrom([0,0,0, 10,0,0, 0,10,0, 0,0,0, 10,0,0, 0,10,0]);
  const result = repairMeshGeometry(FakeTHREE, duplicated, { weldTolerance: 0.001 });
  assert.equal(result.report.weldedVertices, 3);
  assert.equal(result.report.removedDuplicateFaces, 1);
  assert.equal(result.report.outputFaces, 1);
  assert.equal(result.report.boundaryEdges, 3);
  assert.equal(result.report.watertight, false);
  assert.equal(result.geometry.normals, true);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { loadManifoldRuntime } from '../../src/geometry/manifold-runtime.mjs';
import { booleanMeshOperation, splitMeshByPlane, createParametricTemplateGeometry, collectWorldTriangleMesh } from '../../src/modeling/modeling-operations.mjs';

class Vector3 {
  constructor(x = 0, y = 0, z = 0) { this.set(x, y, z); }
  set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
  fromBufferAttribute(attribute, index) {
    this.x = attribute.array[index * 3]; this.y = attribute.array[index * 3 + 1]; this.z = attribute.array[index * 3 + 2]; return this;
  }
  applyMatrix4(matrix) { this.x += matrix.xOffset || 0; this.y += matrix.yOffset || 0; this.z += matrix.zOffset || 0; return this; }
}
class Attribute {
  constructor(array, itemSize) { this.array = array; this.itemSize = itemSize; this.count = array.length / itemSize; }
  getX(index) { return this.array[index * this.itemSize]; }
}
class BufferGeometry {
  constructor() { this.attributes = {}; this.index = null; }
  setAttribute(name, value) { this.attributes[name] = value; return this; }
  setIndex(value) { this.index = value; return this; }
  computeVertexNormals() { this.normalsComputed = true; }
  computeBoundingBox() { this.boundsComputed = true; }
  computeBoundingSphere() { this.sphereComputed = true; }
  dispose() { this.disposed = true; }
}
const THREE = { Vector3, BufferGeometry, Float32BufferAttribute: Attribute, BufferAttribute: Attribute };
const cubePositions = Float32Array.from([
  -10,-10,-10, 10,-10,-10, 10,10,-10, -10,10,-10,
  -10,-10,10, 10,-10,10, 10,10,10, -10,10,10,
]);
// Closed, consistently wound triangles for a 20 × 20 × 20 mm cube.
const cubeTriangles = Uint32Array.from([
  0,2,1, 0,3,2, 4,5,6, 4,6,7,
  0,1,5, 0,5,4, 1,2,6, 1,6,5,
  2,3,7, 2,7,6, 3,0,4, 3,4,7,
]);
function mesh(xOffset = 0) {
  const geometry = {
    attributes: { position: new Attribute(cubePositions, 3) },
    index: new Attribute(cubeTriangles, 1),
  };
  const part = { isMesh: true, geometry, matrixWorld: { xOffset }, traverse(callback) { callback(this); } };
  return { name: `Cube ${xOffset}`, traverse(callback) { callback(this); callback(part); }, updateMatrixWorld() {} };
}

let runtime;
test('loads the bundled Manifold runtime and performs actual 3D CSG operations', async () => {
  runtime = await loadManifoldRuntime();
  assert.ok(runtime.Manifold);
  const left = mesh(0), right = mesh(5);
  const volumeOf = (geometry) => {
    const solid = runtime.Manifold.ofMesh({
      numProp: 3,
      vertProperties: geometry.attributes.position.array,
      triVerts: geometry.index.array,
    });
    try { assert.equal(solid.status(), 'NoError'); return solid.volume(); }
    finally { solid.delete(); }
  };
  const union = booleanMeshOperation(runtime, THREE, [left, right], 'union');
  const difference = booleanMeshOperation(runtime, THREE, [left, right], 'subtract');
  const intersection = booleanMeshOperation(runtime, THREE, [left, right], 'intersect');
  try {
    assert.ok(Math.abs(volumeOf(union) - 10000) < 1e-5, 'overlapping cube union volume');
    assert.ok(Math.abs(volumeOf(difference) - 2000) < 1e-5, 'cube difference volume');
    assert.ok(Math.abs(volumeOf(intersection) - 6000) < 1e-5, 'cube intersection volume');
  } finally { union.dispose(); difference.dispose(); intersection.dispose(); }
});

test('splits a closed mesh into two watertight solids with the bundled Manifold runtime', () => {
  const halves = splitMeshByPlane(runtime, THREE, mesh(0), { normal: [1, 0, 0], offset: 0 });
  try {
    assert.equal(halves.length, 2);
    const volumes = halves.map((geometry) => {
      const solid = runtime.Manifold.ofMesh({ numProp: 3, vertProperties: geometry.attributes.position.array, triVerts: geometry.index.array });
      try { assert.equal(solid.status(), 'NoError'); return solid.volume(); }
      finally { solid.delete(); }
    });
    assert.deepEqual(volumes.map((volume) => Math.round(volume)), [4000, 4000]);
  } finally { halves.forEach((geometry) => geometry.dispose()); }
});

// A compact Three.js-compatible geometry surface for the Core's parametric
// cuboids. The test still runs every solid through the bundled Manifold WASM.
class BoxAttribute {
  constructor(array, itemSize) { this.array = array; this.itemSize = itemSize; this.count = array.length / itemSize; }
  getX(index) { return this.array[index * this.itemSize]; }
}
class BoxBufferGeometry {
  constructor() { this.attributes = {}; this.index = null; }
  setAttribute(name, value) { this.attributes[name] = value; return this; }
  setIndex(value) { this.index = value; return this; }
  computeVertexNormals() {}
  computeBoundingBox() {}
  computeBoundingSphere() {}
  dispose() { this.disposed = true; }
}
class ParametricBoxGeometry extends BoxBufferGeometry {
  constructor(width, depth, height) {
    super();
    const x = width / 2, y = depth / 2, z = height / 2;
    this.setAttribute('position', new BoxAttribute(Float32Array.from([
      -x,-y,-z, x,-y,-z, x,y,-z, -x,y,-z,
      -x,-y,z, x,-y,z, x,y,z, -x,y,z,
    ]), 3));
    this.setIndex(new BoxAttribute(Uint32Array.from([
      0,2,1, 0,3,2, 4,5,6, 4,6,7,
      0,1,5, 0,5,4, 1,2,6, 1,6,5,
      2,3,7, 2,7,6, 3,0,4, 3,4,7,
    ]), 1));
  }
}
class ParametricVector3 {
  constructor(x=0,y=0,z=0) { this.set(x,y,z); }
  set(x,y,z) { this.x=x; this.y=y; this.z=z; return this; }
  fromBufferAttribute(attribute,index) {
    this.x=attribute.getX(index); this.y=attribute.array[index*3+1]; this.z=attribute.array[index*3+2]; return this;
  }
  applyMatrix4(matrix) {
    this.x += matrix.xOffset || 0; this.y += matrix.yOffset || 0; this.z += matrix.zOffset || 0; return this;
  }
}
class ParametricMesh {
  constructor(geometry) {
    this.isMesh = true; this.geometry = geometry; this.position = new ParametricVector3();
    this.matrixWorld = {}; this.parent = null;
  }
  traverse(callback) { callback(this); }
  updateMatrixWorld() {
    const parent = this.parent?.matrixWorld || {};
    this.matrixWorld = {
      xOffset: (parent.xOffset || 0) + this.position.x,
      yOffset: (parent.yOffset || 0) + this.position.y,
      zOffset: (parent.zOffset || 0) + this.position.z,
    };
  }
}
class ParametricGroup {
  constructor() {
    this.children = []; this.position = new ParametricVector3(); this.matrixWorld = {};
    this.parent = null; this.name = ''; this.userData = {};
  }
  add(...items) { this.children.push(...items); for (const item of items) item.parent = this; }
  traverse(callback) { callback(this); for (const child of this.children) child.traverse ? child.traverse(callback) : callback(child); }
  updateMatrixWorld() {
    const walk = (parent, x=0, y=0, z=0) => {
      const px=x+(parent.position?.x||0), py=y+(parent.position?.y||0), pz=z+(parent.position?.z||0);
      parent.matrixWorld={xOffset:px,yOffset:py,zOffset:pz};
      for (const child of parent.children || []) walk(child,px,py,pz);
    };
    walk(this);
  }
}
const ParametricTHREE = {
  BoxGeometry: ParametricBoxGeometry, BufferGeometry: BoxBufferGeometry,
  Float32BufferAttribute: BoxAttribute, BufferAttribute: BoxAttribute,
  Vector3: ParametricVector3, Mesh: ParametricMesh, Group: ParametricGroup,
};

test('snap-fit and sliding-lid assemblies match supplied 3MF reference bounds and merge into printable Manifold solids', async () => {
  const actualRuntime = await loadManifoldRuntime();
  for (const [kind, options] of [
    ['compartment-box', { width: 100, depth: 80, height: 30, wall: 2.4, floor: 2.4, dividersX: 1, dividersY: 1, clearance: 0.3, lidThickness: 2.4 }],
    ['lidded-box', { width: 100, depth: 65, height: 30, wall: 3.2, floor: 2.8, clearance: 0.3, lidThickness: 3 }],
    ['compartment-box', { width: 160, depth: 110, height: 45, wall: 2.8, floor: 2.8, dividersX: 2, dividersY: 1, clearance: 0.3, lidThickness: 2.8 }],
    ['lidded-box', { width: 160, depth: 110, height: 45, wall: 3.2, floor: 2.8, clearance: 0.35, lidThickness: 3 }],
  ]) {
    const assembly = createParametricTemplateGeometry(ParametricTHREE, kind, options);
    assert.equal(assembly.children.length, 2, `${kind} must produce exactly body and lid groups`);
    const assembledSolids = new Map();
    for (const partGroup of assembly.children) {
      const merged = booleanMeshOperation(actualRuntime, ParametricTHREE, partGroup.children, 'union');
      const solid = actualRuntime.Manifold.ofMesh({
        numProp: 3,
        vertProperties: merged.attributes.position.array,
        triVerts: merged.index.array,
      });
      try {
        assert.equal(solid.status(), 'NoError', `${kind}/${partGroup.name} must be a closed printable solid`);
        assert.ok(solid.numTri() > 0);
        assert.ok(solid.volume() > 0);
        assembledSolids.set(partGroup.name, solid);
        const bounds = solid.boundingBox();
        assert.ok(bounds.max[0] > bounds.min[0] && bounds.max[1] > bounds.min[1] && bounds.max[2] > bounds.min[2]);
        if (kind === 'lidded-box' && partGroup.name === 'Caja de molde · Tapa deslizante') {
          assert.ok(Math.abs((bounds.max[1] - bounds.min[1]) - options.depth) < 0.02,
            'sliding lid must match the full outside length of the box at every supported size');
        }
        if (options.width === 100 && options.height === 30 && ((kind === 'compartment-box' && options.depth === 80) || (kind === 'lidded-box' && options.depth === 65))) {
          const near = (actual, expected, message) => assert.ok(Math.abs(actual - expected) < 0.02, `${message}: expected ${expected}, got ${actual}`);
          if (kind === 'compartment-box' && partGroup.name === 'Bandeja · cuerpo') {
            near(bounds.min[0], -50, 'snap body min X'); near(bounds.max[0], 50, 'snap body max X');
            near(bounds.min[1], -40, 'snap body min Y'); near(bounds.max[1], 40, 'snap body max Y');
            near(bounds.min[2], 0, 'snap body min Z'); near(bounds.max[2], 30, 'snap body max Z');
          }
          if (kind === 'compartment-box' && partGroup.name === 'Bandeja · Tapa con pestañas') {
            near(bounds.min[0], -50, 'snap lid min X'); near(bounds.max[0], 50, 'snap lid max X');
            near(bounds.min[1], -40, 'snap lid min Y'); near(bounds.max[1], 40, 'snap lid max Y');
            near(bounds.min[2], 27.6, 'snap lid min Z'); near(bounds.max[2], 32.4, 'snap lid max Z');
          }
          if (kind === 'lidded-box' && partGroup.name === 'Caja de molde · cuerpo') {
            near(bounds.min[0], -50, 'sliding body min X'); near(bounds.max[0], 50, 'sliding body max X');
            near(bounds.min[1], -32.5, 'sliding body min Y'); near(bounds.max[1], 32.5, 'sliding body max Y');
            near(bounds.min[2], 0, 'sliding body min Z'); near(bounds.max[2], 30, 'sliding body max Z');
          }
          if (kind === 'lidded-box' && partGroup.name === 'Caja de molde · Tapa deslizante') {
            near(bounds.min[0], -48.1, 'sliding lid min X'); near(bounds.max[0], 48.1, 'sliding lid max X');
            near(bounds.min[1], -32.5, 'sliding lid min Y'); near(bounds.max[1], 32.5, 'sliding lid max Y');
            near(bounds.min[2], 27, 'sliding lid min Z'); near(bounds.max[2], 30, 'sliding lid max Z');
          }
        }
      } finally {
        merged.dispose();
      }
    }
    const bodySolid = assembledSolids.get(kind === 'compartment-box' ? 'Bandeja · cuerpo' : 'Caja de molde · cuerpo');
    const lidSolid = assembledSolids.get(kind === 'compartment-box' ? 'Bandeja · Tapa con pestañas' : 'Caja de molde · Tapa deslizante');
    if (kind === 'lidded-box') {
      const lidGroup = assembly.children.find((part) => part.name === 'Caja de molde · Tapa deslizante');
      const bodyGroup = assembly.children.find((part) => part.name === 'Caja de molde · cuerpo');
      // A real sliding lid must be able to enter from the open front. Check
      // the full insertion travel, not only the final assembled position.
      const travel = Number(assembly.userData.lidTravel || 26);
      for (let step = 0; step <= 8; step += 1) {
        lidGroup.position.y = -travel * (1 - step / 8);
        assembly.updateMatrixWorld(true);
        const bodyMesh = collectWorldTriangleMesh(ParametricTHREE, bodyGroup);
        const lidMesh = collectWorldTriangleMesh(ParametricTHREE, lidGroup);
        const movingBody = actualRuntime.Manifold.ofMesh({ numProp: 3, vertProperties: bodyMesh.vert, triVerts: bodyMesh.tri });
        const movingLid = actualRuntime.Manifold.ofMesh({ numProp: 3, vertProperties: lidMesh.vert, triVerts: lidMesh.tri });
        const sweptIntersection = movingBody.intersect(movingLid);
        try {
          assert.equal(movingBody.status(), 'NoError');
          assert.equal(movingLid.status(), 'NoError');
          assert.equal(sweptIntersection.status(), 'NoError', 'sliding path intersection must be a valid Manifold result');
          assert.ok(sweptIntersection.isEmpty() || sweptIntersection.volume() < 0.02,
            `sliding lid must clear the rails at insertion step ${step}/8; collision volume ${sweptIntersection.volume()}`);
        } finally {
          sweptIntersection.delete(); movingBody.delete(); movingLid.delete();
        }
      }
      lidGroup.position.y = 0;
      assembly.updateMatrixWorld(true);
    }
    const assembledOverlap = bodySolid.intersect(lidSolid);
    try {
      assert.ok(assembledOverlap.volume() < 0.01, `${kind} assembled lid must fit without overlapping the body; overlap volume ${assembledOverlap.volume()} bounds ${JSON.stringify(assembledOverlap.boundingBox())}`);
    } finally {
      assembledOverlap.delete();
      bodySolid.delete();
      lidSolid.delete();
    }
  }
});

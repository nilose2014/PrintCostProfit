import test from 'node:test';
import assert from 'node:assert/strict';
import { readMeshTransform, setMeshTransform, duplicateMeshArray } from '../src/viewer/mesh-transform.mjs';

function object() {
  const target = {
    position: { x: 0, y: 0, z: 0, set(x, y, z) { Object.assign(this, { x, y, z }); } },
    rotation: { x: 0, y: 0, z: 0, set(x, y, z) { Object.assign(this, { x, y, z }); } },
    scale: { x: 1, y: 1, z: 1, set(x, y, z) { Object.assign(this, { x, y, z }); } },
    updateMatrixWorld() {},
    clone() { const next = object(); setMeshTransform(next, readMeshTransform(this)); return next; },
  };
  return target;
}

test('reads and writes XYZ translation, rotation and scale in millimetres/degrees', () => {
  const mesh = object();
  const result = setMeshTransform(mesh, {
    position: { x: 12.5, y: -4, z: 31 }, rotation: { x: 90, y: 45, z: -30 }, scale: { x: 2, y: 3, z: 0.5 },
  });
  assert.deepEqual(result, { position: { x: 12.5, y: -4, z: 31 }, rotation: { x: 90, y: 45, z: -30 }, scale: { x: 2, y: 3, z: 0.5 } });
});

test('rejects invalid and zero/negative scales without applying them', () => {
  const mesh = object();
  assert.throws(() => setMeshTransform(mesh, { position: { z: Infinity } }), /finite number/);
  assert.throws(() => setMeshTransform(mesh, { scale: { y: 0 } }), /greater than zero/);
  assert.equal(mesh.position.z, 0);
});

test('duplicates a mesh in a 3-axis array with exact spacing', () => {
  const copies = duplicateMeshArray(object(), { countX: 2, countY: 2, countZ: 2, spacingX: 10, spacingY: 20, spacingZ: 5 });
  assert.equal(copies.length, 8);
  assert.deepEqual(copies.map(({ position: p }) => [p.x, p.y, p.z]), [
    [0,0,0], [10,0,0], [0,20,0], [10,20,0], [0,0,5], [10,0,5], [0,20,5], [10,20,5],
  ]);
});

test('limits array sizes to avoid accidental geometry explosions', () => {
  assert.throws(() => duplicateMeshArray(object(), { countX: 101 }), /between 1 and 100/);
});

test('measures world-space XYZ dimensions and resizes each axis independently', async () => {
  const { measureMeshDimensions, resizeMeshToDimensions } = await import('../src/viewer/mesh-transform.mjs');
  class Vector3 { constructor(x=0,y=0,z=0){ Object.assign(this,{x,y,z}); } }
  class Box3 {
    setFromObject(mesh) {
      this.min = { x: mesh.position.x, y: mesh.position.y, z: mesh.position.z };
      this.max = { x: mesh.position.x + 10*mesh.scale.x, y: mesh.position.y + 20*mesh.scale.y, z: mesh.position.z + 5*mesh.scale.z };
      return this;
    }
    isEmpty(){ return false; }
    getSize(target){ target.x=this.max.x-this.min.x; target.y=this.max.y-this.min.y; target.z=this.max.z-this.min.z; return target; }
  }
  const THREE = { Box3, Vector3 };
  const mesh = object();
  mesh.scale.multiply = function(v){ this.x*=v.x; this.y*=v.y; this.z*=v.z; return this; };
  assert.deepEqual(measureMeshDimensions(THREE, mesh), { x:10,y:20,z:5,min:{x:0,y:0,z:0},max:{x:10,y:20,z:5} });
  const resized = resizeMeshToDimensions(THREE, mesh, { x:30,y:10,z:15 });
  assert.deepEqual([resized.x,resized.y,resized.z], [30,10,15]);
});


test('locked proportional resize uses the most recently changed dimension as a uniform scale factor', async () => {
  const { resizeMeshToDimensions } = await import('../src/viewer/mesh-transform.mjs');
  class Vector3 { constructor(x=0,y=0,z=0){ Object.assign(this,{x,y,z}); } }
  class Box3 {
    setFromObject(mesh) { this.min={x:0,y:0,z:0}; this.max={x:10*mesh.scale.x,y:20*mesh.scale.y,z:5*mesh.scale.z}; return this; }
    isEmpty(){ return false; }
    getSize(target){ target.x=this.max.x; target.y=this.max.y; target.z=this.max.z; return target; }
  }
  const THREE={Box3,Vector3}; const mesh=object();
  mesh.scale.multiply=function(v){this.x*=v.x;this.y*=v.y;this.z*=v.z;return this;};
  const resized=resizeMeshToDimensions(THREE,mesh,{x:20,y:20,z:5},{lockRatio:true});
  assert.deepEqual([resized.x,resized.y,resized.z],[20,40,10]);
});

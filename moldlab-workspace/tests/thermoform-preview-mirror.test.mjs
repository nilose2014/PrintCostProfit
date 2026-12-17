import test from 'node:test';
import assert from 'node:assert/strict';
import { createMirroredThermoformPreviewPieces } from '../thermoform-preview.mjs';

test('deferred rear preview mirrors the formed body using the manufacturing reflection direction without mutating the source', () => {
  const front = [{
    id: 'tree-front', name: 'Árbol', color: 0, herraje: false,
    malla: {
      vert: new Float32Array([0, 2, 0, 4, 2, 0, 0, 5, 1]),
      tri: new Uint32Array([0, 1, 2]),
      norm: new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]),
    },
  }, {
    id: 'connector', herraje: true,
    malla: { vert: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]), tri: new Uint32Array([0, 1, 2]) },
  }];
  const originalVertices = front[0].malla.vert.slice();
  const originalTriangles = front[0].malla.tri.slice();
  const rear = createMirroredThermoformPreviewPieces(front, { p: [0, 0], t: [1, 0] });
  assert.equal(rear.length, 1, 'rear preview mirrors the laminate body, not the hardware accessory');
  assert.equal(rear[0].side, 'rear');
  assert.deepEqual([...rear[0].malla.vert], [0, 2, 0, -4, 2, 0, 0, 5, 1]);
  assert.deepEqual([...rear[0].malla.tri], [0, 2, 1], 'reflection reverses winding');
  assert.deepEqual([...front[0].malla.vert], [...originalVertices], 'front source vertices remain unchanged');
  assert.deepEqual([...front[0].malla.tri], [...originalTriangles], 'front source triangles remain unchanged');
});

test('invalid or absent rear axis does not create a false rear body', () => {
  const piece = { malla: { vert: new Float32Array([0,0,0,1,0,0,0,1,0]), tri: new Uint32Array([0,1,2]) } };
  assert.deepEqual(createMirroredThermoformPreviewPieces([piece], null), []);
  assert.deepEqual(createMirroredThermoformPreviewPieces([piece], { p: [0, 0], t: [0, 0] }), []);
});

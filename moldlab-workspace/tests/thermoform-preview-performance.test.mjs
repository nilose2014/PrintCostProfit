import test from 'node:test';
import assert from 'node:assert/strict';
import {
  compactThermoformPreviewObjects,
  countPreviewTriangles,
  previewTriangleStep,
  createTwoSidedThermoformPreviewObjects,
  createInteractiveTwoSidedThermoformPreviewObjects,
} from '../thermoform-preview.mjs';

test('preview compacts meshes by colour without modifying source manufacturing buffers', () => {
  const first = {
    vert: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]),
    tri: new Uint32Array([0, 1, 2]),
    norm: new Float32Array(9).fill(1),
  };
  const second = {
    vert: new Float32Array([2, 0, 0, 3, 0, 0, 2, 1, 0]),
    tri: new Uint32Array([0, 1, 2]),
    norm: new Float32Array(9).fill(2),
  };
  const blue = {
    vert: new Float32Array([4, 0, 0, 5, 0, 0, 4, 1, 0]),
    tri: new Uint32Array([0, 1, 2]),
  };
  const result = compactThermoformPreviewObjects(
    [{ malla: first, color: 0 }, { malla: second, color: 0 }, { malla: blue, color: 1 }],
    [{ color: '#ff0000' }, { color: '#0000ff' }],
  );
  assert.equal(result.length, 2);
  assert.equal(result[0].mesh.vert.length, 18);
  assert.deepEqual([...result[0].mesh.tri], [0, 1, 2, 3, 4, 5]);
  assert.equal(result[0].mesh.norm.length, result[0].mesh.vert.length, 'preview carries smooth vertex normals for solid shading');
  assert.equal(countPreviewTriangles(result), 3);
  assert.equal(first.vert.length, 9);
  assert.equal(first.norm.length, 9, 'source buffers remain unchanged');
});

test('resting preview draws every triangle; only active camera movement uses the global triangle budget', () => {
  assert.equal(previewTriangleStep(150_000, 15_000), 1, 'idle preview must preserve complete connected surfaces');
  assert.equal(previewTriangleStep(150_000, 15_000, true), 10, 'interactive preview may use a bounded transient sample');
  assert.equal(previewTriangleStep(15_000, 15_000, true), 1);
  assert.equal(previewTriangleStep(0, 15_000, true), 1);
  const total = 150_003;
  const step = previewTriangleStep(total, 15_000, true);
  let visible = 0;
  for (let index = 0; index < total; index += 1) if (index % step === 0) visible += 1;
  assert.ok(visible <= 15_001, `global preview budget should remain bounded, got ${visible}`);
});

test('invalid mesh indices fail instead of silently drawing corrupt preview geometry', () => {
  assert.throws(() => compactThermoformPreviewObjects([
    { malla: { vert: new Float32Array([0, 0, 0]), tri: new Uint32Array([0, 1, 0]) }, color: 0 },
  ], [{ color: '#aaaaaa' }]), /fuera de rango/);
});


test('two-sided preview displays front and rear plates side by side without changing manufacturing meshes', () => {
  const makePiece = (id, x0, x1, color = 0) => ({
    id, color,
    malla: {
      vert: new Float32Array([x0, 0, 0, x1, 0, 0, x0, 2, 0, x1, 2, 0]),
      tri: new Uint32Array([0, 1, 2, 1, 3, 2]),
      norm: new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1]),
    },
  });
  const front = [makePiece('front', 0, 10)];
  const rear = [makePiece('rear', 0, 10)];
  const originalFront = [...front[0].malla.vert];
  const originalRear = [...rear[0].malla.vert];
  const objects = createTwoSidedThermoformPreviewObjects(front, rear, [{ color: '#18a050' }]);
  assert.equal(objects.length, 1, 'same-colour face meshes may share one preview draw object');
  const xs = [...objects[0].mesh.vert].filter((_, index) => index % 3 === 0);
  const frontXs = xs.slice(0, front[0].malla.vert.length / 3);
  const rearXs = xs.slice(frontXs.length);
  assert.ok(Math.max(...frontXs) < Math.min(...rearXs), 'front and rear faces must be visually separated');
  assert.deepEqual([...front[0].malla.vert], originalFront, 'front manufacturing mesh remains unchanged');
  assert.deepEqual([...rear[0].malla.vert], originalRear, 'rear manufacturing mesh remains unchanged');
});


test('interactive two-sided preview keeps hardware as individual movable objects on both faces', () => {
  const makePiece = (id, x0, hardware = false, side = 'front') => ({
    id, color: 0, herraje: hardware, accessoryIndex: hardware ? 2 : undefined,
    accessoryRole: hardware ? 'hinge' : undefined, side,
    malla: {
      vert: new Float32Array([x0, 0, 0, x0 + 1, 0, 0, x0, 1, 0]),
      tri: new Uint32Array([0, 1, 2]), norm: new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]),
    },
  });
  const front = [makePiece('front-sheet', 0), makePiece('front-hinge', 10, true)];
  const rear = [makePiece('rear-sheet', 0), makePiece('rear-hinge', 10, true, 'rear')];
  const before = [...front[1].malla.vert];
  const objects = createInteractiveTwoSidedThermoformPreviewObjects(front, rear, [{ color: '#18a050' }]);
  const fittings = objects.filter((item) => item.hardwarePreview);
  assert.equal(fittings.length, 2, 'front and rear hardware must not be colour-compacted together');
  assert.deepEqual(fittings.map((item) => item.accessorySide), ['front', 'rear']);
  assert.deepEqual(fittings.map((item) => item.accessoryIndex), [2, 2]);
  assert.equal(objects.filter((item) => !item.hardwarePreview).length, 1, 'laminate meshes remain colour-compacted');
  assert.deepEqual([...front[1].malla.vert], before, 'live view offsets never mutate manufacturing geometry');
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { moldStudioCameraDirection, moldStudioFaceLighting, moldStudioPartPreviewOffset } from '../moldlab-workspace/mold-studio-workspace.mjs';

test('Mold Studio culls a face whose normal points away from the camera', () => {
  const visible = moldStudioFaceLighting([0, 0, 0], [0, 0, 1], [1, 0, 0], [0, 1, 0]);
  const hidden = moldStudioFaceLighting([0, 0, 0], [1, 0, 0], [0, 0, 1], [0, 1, 0]);
  assert.ok(visible);
  assert.equal(hidden, null);
});

test('coplanar triangles use identical lighting regardless of their diagonal', () => {
  const camera = [0.2, 0.8, 0.5];
  const first = moldStudioFaceLighting([0, 0, 0], [1, 0, 0], [1, 1, 0], camera);
  const second = moldStudioFaceLighting([0, 0, 0], [1, 1, 0], [0, 1, 0], camera);
  assert.ok(first);
  assert.ok(second);
  assert.ok(Math.abs(first.intensity - second.intensity) < 1e-12);
  assert.deepEqual(first.normal, second.normal);
});

test('degenerate triangles are skipped safely', () => {
  assert.equal(moldStudioFaceLighting([0, 0, 0], [1, 1, 1], [2, 2, 2], [0, 0, 1]), null);
});

test('rigid male and female halves are separated only in the preview', () => {
  assert.deepEqual(moldStudioPartPreviewOffset({ id: 'male-former' }, true, 36), [-36, 0, 0]);
  assert.deepEqual(moldStudioPartPreviewOffset({ id: 'female-vacuum-cavity' }, true, 36), [36, 0, 0]);
  assert.deepEqual(moldStudioPartPreviewOffset({ id: 'male-former' }, false, 36), [0, 0, 0]);
  assert.deepEqual(moldStudioPartPreviewOffset({ id: 'container-body' }, true, 36), [0, 0, 0]);
});

test('camera direction matches the viewer depth projection at every yaw and pitch', () => {
  const front = moldStudioCameraDirection(0, 0);
  assert.ok(Math.hypot(...front.map((value, index) => value - [0, 1, 0][index])) < 1e-12);
  for (const [yaw, pitch] of [[0.7, 0.3], [-1.1, 0.5], [2.2, -0.4]]) {
    const direction = moldStudioCameraDirection(yaw, pitch);
    const expected = [Math.sin(yaw) * Math.cos(pitch), Math.cos(yaw) * Math.cos(pitch), -Math.sin(pitch)];
    assert.ok(Math.hypot(...direction.map((value, index) => value - expected[index])) < 1e-12);
  }
});

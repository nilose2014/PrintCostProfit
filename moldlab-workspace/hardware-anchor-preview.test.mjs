import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyHardwareAnchorGrabOffset,
  getHardwareAnchorGrabOffset,
  pullAxisPreviewPlaneNormal,
  transformPreviewPointToSource,
  transformSourcePointToHardwarePreview,
} from './hardware-anchor-preview.mjs';

const axes = ['x+', 'x-', 'y+', 'y-', 'z+', 'z-'];

test('hardware anchor preview transform round-trips all six physical pull axes', () => {
  const source = [12.5, -8.25, 4.75];
  for (const axis of axes) {
    const options = { axis, frontOffset: -31.5, zOffset: 6.25 };
    const preview = transformSourcePointToHardwarePreview(source, options);
    const restored = transformPreviewPointToSource(preview, options);
    for (let index = 0; index < 3; index += 1) {
      assert.ok(Math.abs(restored[index] - source[index]) < 1e-8, `${axis} coordinate ${index}`);
    }
  }
});

test('hardware anchor drag plane normal is a unit vector for all six pull axes', () => {
  for (const axis of axes) {
    const normal = pullAxisPreviewPlaneNormal(axis);
    assert.equal(normal.length, 3);
    assert.ok(Math.abs(Math.hypot(...normal) - 1) < 1e-8);
  }
});

test('preview transforms reject non-finite pointer coordinates and unsupported axes', () => {
  assert.throws(() => transformPreviewPointToSource([1, Number.NaN, 2]), /finite/);
  assert.throws(() => transformSourcePointToHardwarePreview([1, 2, 3], { axis: 'q+' }), /Unsupported pull axis/);
});


test('dragging a handle preserves the exact point where the pointer grabbed it', () => {
  const anchor = [12, -4, 7];
  const pointerAtGrab = [10, -2, 7];
  const offset = getHardwareAnchorGrabOffset(anchor, pointerAtGrab);
  assert.deepEqual(offset, [2, -2, 0]);
  assert.deepEqual(applyHardwareAnchorGrabOffset([20, 5, 7], offset), [22, 3, 7]);
  assert.throws(() => getHardwareAnchorGrabOffset([1, 2], [1, 2, 3]), /3D/);
  assert.throws(() => applyHardwareAnchorGrabOffset([1, 2, 3], [1, Number.NaN, 0]), /finite/);
});

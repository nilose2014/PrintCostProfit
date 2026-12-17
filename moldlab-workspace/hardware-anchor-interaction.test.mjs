import test from 'node:test';
import assert from 'node:assert/strict';
import { findHardwareAnchorHit, getHardwareGizmoScreenPosition } from './hardware-anchor-interaction.mjs';

test('hardware handles are hit-tested on the full marker, including its outer ring', () => {
  const candidates = [
    { index: 0, rect: { left: 100, top: 100, width: 28, height: 28 } },
    { index: 1, rect: { left: 200, top: 100, width: 28, height: 28 } },
  ];
  assert.equal(findHardwareAnchorHit(100, 114, candidates), 0);
  assert.equal(findHardwareAnchorHit(121, 114, candidates), 0);
  assert.equal(findHardwareAnchorHit(214, 114, candidates), 1);
  assert.equal(findHardwareAnchorHit(160, 114, candidates), null);
});

test('hardware handle hit-testing chooses the nearest anchor and ignores invalid rectangles', () => {
  const candidates = [
    { index: 4, rect: { left: 100, top: 100, width: 28, height: 28 } },
    { index: 2, rect: { left: 126, top: 100, width: 28, height: 28 } },
    { index: 3, rect: null },
  ];
  assert.equal(findHardwareAnchorHit(136, 114, candidates), 2);
  assert.equal(findHardwareAnchorHit(114, 114, candidates), 4);
  assert.equal(findHardwareAnchorHit(Number.NaN, 114, candidates), null);
});


test('hardware move gizmo sits outside the part and points away from the contour anchor', () => {
  const gizmo = getHardwareGizmoScreenPosition({ x: 120, y: 180 }, { x: 120, y: 80 }, 36);
  assert.ok(Math.abs(gizmo.x - 120) < 1e-8);
  assert.ok(Math.abs(gizmo.y - 144) < 1e-8);
  assert.deepEqual(gizmo.direction, [0, -1]);
  assert.equal(gizmo.angle, -90);
});

test('hardware move gizmo uses a stable fallback direction and rejects invalid projections', () => {
  const fallback = getHardwareGizmoScreenPosition({ x: 20, y: 30 }, { x: 20, y: 30 });
  assert.deepEqual(fallback.direction, [0, -1]);
  assert.equal(fallback.y, -6);
  assert.equal(getHardwareGizmoScreenPosition({ x: Number.NaN, y: 1 }, { x: 2, y: 3 }), null);
});

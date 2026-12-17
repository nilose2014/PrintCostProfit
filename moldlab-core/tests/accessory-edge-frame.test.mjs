import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normaliseThermoformEdgeFrame, calculateEdgeFrameInsertion, clampEdgeAccessoryOutwardOffset,
  normaliseEdgeAccessoryRotation, rotateEdgeVector2, calculateEdgeRotationClearance,
  isThermoformBoundaryStraight, getThermoformEdgeFrameRotation,
} from '../src/hardware/accessory-edge-frame.mjs?test=2.0.593';

test('normalised edge frame is orthogonal and keeps the supplied origin', () => {
  const frame = normaliseThermoformEdgeFrame({ point: [3,4], normal: [0,5], tangent: [8,2] });
  assert.deepEqual(frame.p, [3,4]);
  assert.ok(Math.abs(Math.hypot(...frame.n) - 1) < 1e-10);
  assert.ok(Math.abs(Math.hypot(...frame.t) - 1) < 1e-10);
  assert.ok(Math.abs(frame.n[0] * frame.t[0] + frame.n[1] * frame.t[1]) < 1e-10);
  assert.throws(() => normaliseThermoformEdgeFrame({ point: [0,0], normal: [0,0] }), /cannot be zero/);
});

test('edge frame helpers clamp finite values and reject impossible angle geometry', () => {
  assert.equal(calculateEdgeFrameInsertion(0), 2);
  assert.equal(calculateEdgeFrameInsertion(1), 0.8);
  assert.equal(clampEdgeAccessoryOutwardOffset(-1), 0);
  assert.equal(clampEdgeAccessoryOutwardOffset(50), 20);
  assert.equal(normaliseEdgeAccessoryRotation({ tipo: 'ring', giro: 45 }, new Set(['ring']), 20), 20);
  assert.equal(normaliseEdgeAccessoryRotation({ tipo: 'other', giro: 45 }, new Set(['ring']), 20), 0);
  assert.deepEqual(rotateEdgeVector2([2,0], 90).map((value) => Number(value.toFixed(8))), [0,2]);
  assert.ok(Math.abs(calculateEdgeRotationClearance(4,45) - 4) < 1e-10);
  assert.throws(() => calculateEdgeRotationClearance(4,90), /below 89.9/);
});

test('boundary straightness is independent of tangent magnitude', () => {
  const straight = [[-10,0],[-5,0],[0,0],[5,0],[10,0]];
  const curved = [[-10,0],[-5,0.8],[0,0],[5,0.8],[10,0]];
  assert.equal(isThermoformBoundaryStraight(straight,[0,0],[1,0],6), true);
  assert.equal(isThermoformBoundaryStraight(straight,[0,0],[8,0],6), true);
  assert.equal(isThermoformBoundaryStraight(curved,[0,0],[1,0],6), false);
  assert.equal(isThermoformBoundaryStraight(straight,[0,0],[0,0],6), false);
});

test('edge frame angle is stable for scaled tangent vectors', () => {
  assert.equal(getThermoformEdgeFrameRotation({ tg: [1,0] }), -180);
  assert.equal(getThermoformEdgeFrameRotation({ tg: [10,0] }), -180);
  assert.throws(() => getThermoformEdgeFrameRotation({ tg: [0,0] }), /cannot be zero/);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { measureToolingStationFrame } from '../src/viewer/tooling-station-frame.mjs?test=tooling-frame-601';

const mesh = (min, max, withLazyBounds = false) => {
  const geometry = { boundingBox: withLazyBounds ? null : { min, max } };
  if (withLazyBounds) geometry.computeBoundingBox = () => { geometry.boundingBox = { min, max }; };
  return { geometry };
};

test('measures a mould station from both local geometry envelopes', () => {
  const frame = measureToolingStationFrame(
    mesh({ x: -30, y: -20, z: -4 }, { x: 30, y: 20, z: 8 }),
    mesh({ x: -10, y: -10, z: -2 }, { x: 10, y: 10, z: 14 }),
  );
  assert.deepEqual(frame, { planeZ: 8, sheetOriginZ: -4, upperToolOriginZ: -2, lateralOffset: 72 });
  assert.equal(Object.isFrozen(frame), true);
});

test('computes missing geometry bounds lazily before positioning', () => {
  const cavity = mesh({ x: 0, y: 0, z: -1 }, { x: 8, y: 8, z: 3 }, true);
  const upper = mesh({ x: 0, y: 0, z: -6 }, { x: 8, y: 8, z: 2 }, true);
  assert.deepEqual(measureToolingStationFrame(cavity, upper), {
    planeZ: 3, sheetOriginZ: -1, upperToolOriginZ: -6, lateralOffset: 20,
  });
});

test('enforces a minimum lateral clearance for narrow moulds', () => {
  const frame = measureToolingStationFrame(
    mesh({ x: 0, y: 0, z: 0 }, { x: 2, y: 2, z: 1 }),
    mesh({ x: 0, y: 0, z: 0 }, { x: 2, y: 2, z: 1 }),
  );
  assert.equal(frame.lateralOffset, 14);
});

test('rejects absent and non-finite geometry bounds', () => {
  assert.throws(() => measureToolingStationFrame({}, mesh({ x: 0, y: 0, z: 0 }, { x: 1, y: 1, z: 1 })), /geometry/);
  assert.throws(() => measureToolingStationFrame(mesh({ x: 0, y: 0, z: 0 }, { x: 1, y: 1, z: NaN }), mesh({ x: 0, y: 0, z: 0 }, { x: 1, y: 1, z: 1 })), /finite/);
});

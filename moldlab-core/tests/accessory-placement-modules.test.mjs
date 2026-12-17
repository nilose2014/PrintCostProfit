import test from 'node:test';
import assert from 'node:assert/strict';
import * as facade from '../src/hardware/thermoform-accessory-placement.mjs?build=2.0.664';
import * as boundary from '../src/hardware/accessory-boundary-frame.mjs?build=2.0.664';
import * as pointer from '../src/hardware/accessory-pointer-projection.mjs?build=2.0.664';
import * as axis from '../src/hardware/accessory-axis-resolution.mjs?build=2.0.664';

const ring = [[-10, -10], [10, -10], [10, 10], [-10, 10]];

test('placement facade preserves the public API while delegating boundary, pointer and axis work', () => {
  assert.equal(facade.canonicalizeThermoformBoundaryRing, boundary.canonicalizeThermoformBoundaryRing);
  assert.equal(facade.projectThermoformPointerToBoundary, pointer.projectThermoformPointerToBoundary);
  assert.equal(facade.resolveThermoformAccessoriesAndAxis, axis.resolveThermoformAccessoriesAndAxis);
});

test('canonical ring and pointer projection return stable independent geometry data', () => {
  const canonical = facade.canonicalizeThermoformBoundaryRing(ring);
  const projected = facade.projectThermoformPointerToBoundary(canonical, [12, 0]);
  assert.deepEqual(canonical[0], [-10, 10]);
  assert.ok(projected.pos >= 0 && projected.pos < 1);
  assert.ok(projected.offsetOutMm > 0);
  canonical[0][0] = 999;
  assert.equal(ring[3][0], -10, 'source ring remains unchanged');
});

test('boundary sampler is independently exposed to axis resolution and uses the physical outward normal', () => {
  const canonical = boundary.canonicalizeThermoformBoundaryRing(ring);
  const frame = boundary.sampleThermoformBoundaryPoint(canonical, { dir: 90 });
  assert.ok(Math.abs(frame.point[1] - 10) < 1e-8);
  assert.ok(frame.normal[1] > 0.99);
  assert.ok(Math.abs(Math.hypot(...frame.tangent) - 1) < 1e-8);
});

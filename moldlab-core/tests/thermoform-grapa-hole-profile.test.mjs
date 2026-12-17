import test from 'node:test';
import assert from 'node:assert/strict';
import { createThermoformGrapaHoleRing, thermoformGrapaHoleMetrics } from '../src/fabrication/thermoform-grapa-hole-profile.mjs';

test('parametric grapa hole has exact dimensions, stable point count and finite vertices', () => {
  const ring = createThermoformGrapaHoleRing();
  const metrics = thermoformGrapaHoleMetrics(ring);
  assert.equal(ring.length, 180);
  assert.equal(metrics.pointCount, 180);
  assert.equal(metrics.widthMm, 11.1544);
  assert.equal(metrics.depthMm, 6.0098);
  assert.ok(metrics.areaMm2 > 0);
  assert.equal(metrics.winding, 'clockwise', 'the sheet boolean contract requires clockwise subtractive profile winding');
  assert.ok(ring.every(([x, y]) => Number.isFinite(x) && Number.isFinite(y)));
});

test('parametric anchor hole scales without changing its local coordinate frame', () => {
  const ring = createThermoformGrapaHoleRing({ widthMm: 22, depthMm: 12, pointCount: 240 });
  const metrics = thermoformGrapaHoleMetrics(ring);
  assert.equal(metrics.widthMm, 22);
  assert.equal(metrics.depthMm, 12);
  assert.equal(metrics.pointCount, 240);
});

test('invalid hole dimensions and point counts are rejected', () => {
  assert.throws(() => createThermoformGrapaHoleRing({ widthMm: -1 }), /positive finite/);
  assert.throws(() => createThermoformGrapaHoleRing({ pointCount: 181 }), /even integer/);
});

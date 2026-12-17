import test from 'node:test';
import assert from 'node:assert/strict';
import {
  THERMOFORM_FRONT_GRID_SEAT_ROLES,
  THERMOFORM_REAR_GRID_SEAT_ROLES,
  projectThermoformAccessoryFootprint,
  measureThermoformFemaleSurfaceRange,
} from '../src/hardware/thermoform-grid-seat-geometry.mjs';

function fakeSection({ area = 1, polygons = [], offsetArea = null, calls = [] } = {}) {
  return {
    isEmpty: () => false,
    area: () => area,
    toPolygons: () => polygons,
    offset(distance, join, miter, segments) {
      calls.push({ distance, join, miter, segments });
      return fakeSection({ area: offsetArea ?? area + 1, polygons, calls });
    },
    delete() { calls.push('delete'); },
  };
}

const triangleMesh = {
  vert: new Float32Array([0, 0, 0, 2, 0, 0, 0, 2, 0, 2, 2, 0]),
  // The second triangle is deliberately reversed; the third is degenerate.
  tri: new Uint32Array([0, 1, 2, 1, 2, 3, 0, 0, 0]),
};

test('front and rear seat policies retain the established attached accessory roles', () => {
  for (const role of ['argolla', 'arito', 'rosca', 'gancho', 'saliente-tab', 'hinge', 'neck-foot']) {
    assert.ok(THERMOFORM_FRONT_GRID_SEAT_ROLES.includes(role), `front seat role ${role}`);
    assert.ok(THERMOFORM_REAR_GRID_SEAT_ROLES.includes(role), `rear seat role ${role}`);
  }
  assert.ok(THERMOFORM_FRONT_GRID_SEAT_ROLES.includes('neck-front'));
  assert.ok(!THERMOFORM_REAR_GRID_SEAT_ROLES.includes('neck-front'));
  assert.ok(THERMOFORM_REAR_GRID_SEAT_ROLES.includes('neck-rear'));
  assert.ok(!THERMOFORM_FRONT_GRID_SEAT_ROLES.includes('neck-rear'));
});

test('footprint projection normalises triangle winding and uses Positive fill', () => {
  const calls = [];
  let supplied = null;
  const runtime = { CrossSection: { ofPolygons(polygons, fill) {
    supplied = { polygons, fill };
    return fakeSection({ area: 2, calls });
  } } };
  const kept = [];
  const result = projectThermoformAccessoryFootprint(runtime, triangleMesh, 0, { keep: (value) => { kept.push(value); return value; } });
  assert.equal(result.rawAreaMm2, 2);
  assert.equal(result.expandedAreaMm2, 2);
  assert.equal(result.section, kept[0]);
  assert.equal(supplied.fill, 'Positive');
  assert.equal(supplied.polygons.length, 2, 'degenerate triangle is excluded');
  for (const triangle of supplied.polygons) {
    const area2 = (triangle[1][0] - triangle[0][0]) * (triangle[2][1] - triangle[0][1])
      - (triangle[1][1] - triangle[0][1]) * (triangle[2][0] - triangle[0][0]);
    assert.ok(area2 > 0, 'every projected triangle is counter-clockwise');
  }
});

test('footprint clearance uses the round offset and preserves actual raw/expanded areas', () => {
  const calls = [];
  const raw = fakeSection({ area: 3, offsetArea: 4, calls });
  const kept = [];
  const runtime = { CrossSection: { ofPolygons: () => raw } };
  const result = projectThermoformAccessoryFootprint(runtime, triangleMesh, 0.3, { keep: (value) => { kept.push(value); return value; } });
  assert.equal(result.rawAreaMm2, 3);
  assert.equal(result.expandedAreaMm2, 4);
  assert.equal(kept.length, 2);
  assert.deepEqual(calls[0], { distance: 0.3, join: 'Round', miter: 2, segments: 24 });
});

test('a contracting or unstable offset falls back to the original footprint', () => {
  const calls = [];
  const raw = fakeSection({ area: 3, offsetArea: 2, calls });
  const kept = [];
  const result = projectThermoformAccessoryFootprint({ CrossSection: { ofPolygons: () => raw } }, triangleMesh, 0.25,
    { keep: (value) => { kept.push(value); return value; } });
  assert.equal(result.section, raw);
  assert.equal(result.expandedAreaMm2, 3);
  assert.equal(kept.length, 1, 'rejected offset is discarded, only raw section remains arena-owned');
  assert.ok(calls.includes('delete'));
});

test('invalid mesh buffers and empty projected polygons are rejected explicitly', () => {
  assert.equal(projectThermoformAccessoryFootprint({}, triangleMesh, 0.2), null);
  assert.equal(projectThermoformAccessoryFootprint({ CrossSection: { ofPolygons: () => fakeSection({ area: 0.01 }) } }, triangleMesh, 0), null);
  assert.equal(projectThermoformAccessoryFootprint({ CrossSection: { ofPolygons: () => fakeSection() } }, { vert: new Float32Array(2), tri: new Uint32Array() }, 0), null);
});

test('female surface sampling returns inclusive footprint min/max and sample count', () => {
  const square = { toPolygons: () => [[[0, 0], [2, 0], [2, 2], [0, 2]]] };
  const field = { nx: 3, ny: 3, x0: 0, y0: 0, paso: 1 };
  const values = new Float32Array([0, 1, 2, 3, 4, 5, 6, 7, 8]);
  assert.deepEqual(measureThermoformFemaleSurfaceRange(square, field, values), { min: 0, max: 8, samples: 9 });
});

test('female surface sampling respects polygon holes and rejects malformed field buffers', () => {
  const withHole = { toPolygons: () => [
    [[0, 0], [4, 0], [4, 4], [0, 4]],
    [[1, 1], [1, 3], [3, 3], [3, 1]],
  ] };
  const field = { nx: 5, ny: 5, x0: 0, y0: 0, paso: 1 };
  const values = Float32Array.from({ length: 25 }, (_, index) => index);
  const result = measureThermoformFemaleSurfaceRange(withHole, field, values);
  assert.ok(result);
  assert.equal(result.samples, 16, 'the four interior grid samples inside the hole are excluded');
  assert.equal(result.min, 0);
  assert.equal(result.max, 24);
  assert.equal(measureThermoformFemaleSurfaceRange(withHole, field, new Float32Array(2)), null);
  assert.equal(measureThermoformFemaleSurfaceRange(withHole, { ...field, paso: 0 }, values), null);
});

test('front and rear retain their historical clearance thresholds independently', () => {
  const makeRuntime = () => ({ CrossSection: { ofPolygons: (polygons) => fakeSection({ area: 2, polygons }) } });
  const mesh = {
    vert: new Float32Array([0, 0, 0, 2, 0, 0, 0, 2, 0]),
    tri: new Uint32Array([0, 1, 2]),
  };
  const front = projectThermoformAccessoryFootprint(makeRuntime(), mesh, 5e-7);
  const rear = projectThermoformAccessoryFootprint(makeRuntime(), mesh, 5e-7, { epsilon: 1e-7 });
  assert.equal(front.expandedAreaMm2, front.rawAreaMm2);
  assert.ok(rear.expandedAreaMm2 > rear.rawAreaMm2);
});

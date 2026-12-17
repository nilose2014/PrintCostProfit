import test from 'node:test';
import assert from 'node:assert/strict';
import {
  booleanDesignContours,
  offsetDesignContours,
  mirrorDesignContours,
  simplifyDesignContours,
  createDesignArrayOffsets,
  createDesignRadialArrayAngles,
} from '../src/editor/design-operations.mjs?build=2.0.664';

const square = (x = 0, y = 0, half = 5) => [[
  [x - half, y - half], [x + half, y - half], [x + half, y + half], [x - half, y + half],
]];

function fakeRuntime() {
  const handles = [];
  class CrossSection {
    constructor(polygons, fillRule) {
      this.polygons = polygons.map((ring) => ring.map((point) => [...point]));
      this.fillRule = fillRule;
      this.deleted = false;
      this.offsetCalls = [];
      handles.push(this);
    }
    isEmpty() { return this.polygons.length === 0; }
    subtract(other) { return new CrossSection(this.polygons, this.fillRule); }
    intersect(other) { return new CrossSection(this.polygons, this.fillRule); }
    offset(distance, join, miterLimit, segments) {
      this.offsetCalls.push({ distance, join, miterLimit, segments });
      const scaled = this.polygons.map((ring) => ring.map(([x, y]) => [x * (1 + distance / 100), y * (1 + distance / 100)]));
      return new CrossSection(scaled, this.fillRule);
    }
    simplify(tolerance) { return new CrossSection(this.polygons, this.fillRule); }
    toPolygons() { return this.polygons.map((ring) => ring.map((point) => [...point])); }
    area() { return this.polygons.reduce((sum, ring) => sum + Math.abs(ring.reduce((area, point, index) => {
      const next = ring[(index + 1) % ring.length];
      return area + point[0] * next[1] - next[0] * point[1];
    }, 0) / 2), 0); }
    delete() { this.deleted = true; }
    static union(sections) { return new CrossSection(sections.flatMap((section) => section.polygons), 'EvenOdd'); }
  }
  return { runtime: { CrossSection }, handles };
}

test('Boolean union, subtraction and intersection operate on closed contours and release WASM handles', () => {
  for (const operation of ['union', 'subtract', 'intersect']) {
    const { runtime, handles } = fakeRuntime();
    const result = booleanDesignContours(runtime, [square(), square(4, 0, 3)], operation);
    assert.ok(result.contours.length > 0);
    assert.ok(result.area > 0);
    assert.equal(result.contourCount, result.contours.length);
    assert.ok(handles.length >= 3);
    assert.ok(handles.every((handle) => handle.deleted), 'all temporary CrossSection handles must be released');
  }
});

test('Boolean operations reject missing, open, non-finite and insufficient contour sets', () => {
  const { runtime } = fakeRuntime();
  assert.throws(() => booleanDesignContours(runtime, [square()], 'union'), /at least two/i);
  assert.throws(() => booleanDesignContours(runtime, [[], square()], 'union'), /closed contour/i);
  assert.throws(() => booleanDesignContours(runtime, [square(), [[[0, 0], [1, 0], [NaN, 1]]]], 'union'), /finite coordinates/i);
  assert.throws(() => booleanDesignContours(runtime, [square(), square()], 'xor'), /unsupported/i);
});

test('Contour offset validates physical distance, forwards round joins and disposes resources', () => {
  const { runtime, handles } = fakeRuntime();
  const result = offsetDesignContours(runtime, square(), 2.5);
  assert.ok(result.area > 0);
  assert.deepEqual(handles[0].offsetCalls[0], { distance: 2.5, join: 'Round', miterLimit: 2, segments: 24 });
  assert.ok(handles.every((handle) => handle.deleted));
  assert.throws(() => offsetDesignContours(runtime, square(), 0), /between/i);
  assert.throws(() => offsetDesignContours(runtime, square(), 101), /between/i);
  assert.throws(() => offsetDesignContours(runtime, square(), 1, { join: 'Invalid' }), /join type/i);
});

test('Mirror reflects around the selected group axis without changing Y or X respectively', () => {
  const input = square(10, 20, 2);
  assert.deepEqual(mirrorDesignContours(input, 'x', 10), [[ [12, 18], [8, 18], [8, 22], [12, 22] ]]);
  assert.deepEqual(mirrorDesignContours(input, 'y', 20), [[ [8, 22], [12, 22], [12, 18], [8, 18] ]]);
  assert.throws(() => mirrorDesignContours(input, 'z', 0), /axis/i);
});

test('Simplification removes redundant nodes while preserving closed non-degenerate contours', () => {
  const contour = [[[0, 0], [5, 0.01], [10, 0], [10, 10], [0, 10]]];
  const simplified = simplifyDesignContours(contour, 0.05);
  assert.ok(simplified[0].length < contour[0].length);
  assert.ok(simplified[0].length >= 3);
  assert.throws(() => simplifyDesignContours(contour, 0), /greater than 0/i);
});

test('2D copy arrays create deterministic row/column offsets, skip the source and enforce limits', () => {
  const offsets = createDesignArrayOffsets({ columns: 3, rows: 2, spacingX: 25, spacingY: 18 });
  assert.equal(offsets.length, 5);
  assert.deepEqual(offsets[0], { x: 25, y: 0, row: 0, column: 1 });
  assert.deepEqual(offsets.at(-1), { x: 50, y: 18, row: 1, column: 2 });
  assert.throws(() => createDesignArrayOffsets({ columns: 100, rows: 100 }), /400 copies/i);
});

test('Radial array angles are deterministic, omit the source and reject invalid counts or sweeps', () => {
  const placements = createDesignRadialArrayAngles({ count: 8, sweep: 360 });
  assert.equal(placements.length, 7);
  assert.deepEqual(placements[0], { angle: 45 });
  assert.deepEqual(placements.at(-1), { angle: 315 });
  assert.equal(createDesignRadialArrayAngles({ count: 5, sweep: -180 })[0].angle, -36);
  assert.throws(() => createDesignRadialArrayAngles({ count: 1 }), /between 2 and 128/i);
  assert.throws(() => createDesignRadialArrayAngles({ count: 4, sweep: 0 }), /between 0.1 and 360/i);
});

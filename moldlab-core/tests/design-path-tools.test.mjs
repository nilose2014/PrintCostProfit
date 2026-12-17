import test from 'node:test';
import assert from 'node:assert/strict';
import {
  insertDesignContourNode, removeDesignContourNode, smoothDesignContours,
  createBezierRibbonContour, warpDesignContoursAlongClosedPath,
  createDesignPatternOffsets, createDesignPerforationContours,
} from '../src/editor/design-path-tools.mjs';

const square = [[0, 0], [20, 0], [20, 20], [0, 20]];

test('node insertion adds the edge midpoint and preserves closed contour', () => {
  const result = insertDesignContourNode([square], 0, 0);
  assert.equal(result.contours[0].length, 5);
  assert.deepEqual(result.point, [10, 0]);
  assert.deepEqual(removeDesignContourNode(result.contours, 0, result.nodeIndex).contours[0], square);
});

test('node removal refuses to create a degenerate contour', () => {
  assert.throws(() => removeDesignContourNode([[[0, 0], [1, 0], [0, 1]]], 0, 0), /three nodes/);
});

test('Bezier smoothing creates a denser closed contour without invalid points', () => {
  const [result] = smoothDesignContours([square], { tension: 0.2, segments: 5 });
  assert.equal(result.length, 20);
  assert.ok(result.flat().every(Number.isFinite));
});

test('Bezier ribbon stays finite and has a measurable closed outline', () => {
  const result = createBezierRibbonContour({ width: 70, height: 24, thickness: 3, segments: 48 });
  assert.equal(result.length, 98);
  assert.ok(result.every(([x, y]) => Number.isFinite(x) && Number.isFinite(y)));
});

test('text contours can be warped onto a closed perimeter', () => {
  const text = [[[0, 0], [12, 0], [12, 5], [0, 5]]];
  const warped = warpDesignContoursAlongClosedPath(text, square);
  assert.equal(warped.length, 1);
  assert.equal(warped[0].length, 4);
  assert.ok(warped.flat(2).every(Number.isFinite));
  assert.throws(() => warpDesignContoursAlongClosedPath([[[0, 0], [80, 0], [80, 5], [0, 5]]], square), /does not fit/);
});

test('repetitive patterns create deterministic staggered and wave placements', () => {
  assert.deepEqual(createDesignPatternOffsets({ mode: 'staggered', count: 4, spacing: 10, amplitude: 3 }), [
    { x: 10, y: 3, angle: 0 }, { x: 20, y: 0, angle: 0 }, { x: 30, y: 3, angle: 0 },
  ]);
  assert.equal(createDesignPatternOffsets({ mode: 'wave', count: 5, spacing: 8, amplitude: 4 }).length, 4);
});

test('perforation grid creates real cutter contours within dimensional bounds', () => {
  const holes = createDesignPerforationContours({ x0: 0, y0: 0, x1: 50, y1: 30 }, { diameter: 3, spacingX: 10, spacingY: 10, margin: 3, segments: 24 });
  assert.ok(holes.length > 0);
  assert.equal(holes[0].length, 24);
  assert.ok(holes.flat(2).every(Number.isFinite));
  assert.throws(() => createDesignPerforationContours({ x0: 0, y0: 0, x1: 5, y1: 5 }, { diameter: 10, spacingX: 12, spacingY: 12 }), /too small/);
});

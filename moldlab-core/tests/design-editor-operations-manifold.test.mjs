import test from 'node:test';
import assert from 'node:assert/strict';
import { loadManifoldRuntime } from '../src/geometry/manifold-runtime.mjs';
import { booleanDesignContours, offsetDesignContours } from '../src/editor/design-operations.mjs';

const rectangle = (x0, y0, x1, y1) => [[[x0, y0], [x1, y0], [x1, y1], [x0, y1]]];

const runtime = await loadManifoldRuntime();

test('real Manifold performs 2D union, subtraction and intersection with expected areas', () => {
  const left = rectangle(-10, -10, 10, 10);
  const right = rectangle(0, -10, 20, 10);
  assert.equal(booleanDesignContours(runtime, [left, right], 'union').area, 600);
  assert.equal(booleanDesignContours(runtime, [left, right], 'subtract').area, 200);
  assert.equal(booleanDesignContours(runtime, [left, right], 'intersect').area, 200);
});

test('real Manifold preserves inner holes after subtracting a circular contour', () => {
  const outer = rectangle(-20, -20, 20, 20);
  const hole = Array.from({ length: 64 }, (_, index) => {
    const angle = Math.PI * 2 * index / 64;
    return [8 * Math.cos(angle), 8 * Math.sin(angle)];
  });
  const result = booleanDesignContours(runtime, [outer, [hole]], 'subtract');
  assert.equal(result.contourCount, 2);
  assert.ok(result.area < 1420 && result.area > 1370);
});

test('real Manifold applies round, miter and square joins for physical contour offsets', () => {
  const source = rectangle(-10, -10, 10, 10);
  const results = ['Round', 'Miter', 'Square'].map((join) => offsetDesignContours(runtime, source, 2, { join }));
  for (const result of results) {
    assert.equal(result.contourCount, 1);
    assert.ok(result.area > 400);
    assert.ok(result.pointCount >= 4);
  }
  assert.ok(results.some((result) => result.pointCount > 4), 'rounded offset should add points to corners');
});

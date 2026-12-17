import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateObjectPrintBounds, calculateSafePrintableRectangle } from '../src/export/browser-3mf.mjs';

function solidWithBounds(min, max) {
  return { boundingBox: () => ({ min, max }) };
}

test('export packing uses the oriented and rotated mesh bounds, not its untransformed source box', () => {
  const object = {
    solid: solidWithBounds([10, 20, 0], [30, 25, 5]),
    printTransform: {
      orientation: { axisMap: [1, 0, 2], flipZ: true },
      offsetMm: [12, 14, 3],
    },
  };
  const bounds = calculateObjectPrintBounds(object);
  assert.deepEqual(bounds.min, [12, 14, 3]);
  // Source X span (20 mm) and Y span (5 mm) are swapped by the axis map.
  assert.deepEqual(bounds.max, [17, 34, 8]);
});

test('export packing includes prior print offsets for a non-oriented solid', () => {
  const object = {
    solid: solidWithBounds([-4, 8, 2], [16, 23, 7]),
    printTransform: { offsetMm: [30, 40, 1] },
  };
  assert.deepEqual(calculateObjectPrintBounds(object), {
    min: [26, 48, 3], max: [46, 63, 8],
  });
});

test('a stale safe rectangle outside the selected machine bed is recalculated from the physical polygon', () => {
  const profile = {
    width: 256, depth: 256, minX: 0, minY: 0, maxX: 256, maxY: 256,
    polygon: [{ x: 0, y: 0 }, { x: 256, y: 0 }, { x: 256, y: 256 }, { x: 0, y: 256 }],
    // This safe area came from an older 270 mm bed and must not be trusted.
    safe: { minX: 8, minY: 8, maxX: 262, maxY: 262, width: 254, depth: 254 },
  };
  const safe = calculateSafePrintableRectangle(profile, 256, 256);
  for (const key of ['minX', 'minY', 'maxX', 'maxY', 'width', 'depth']) {
    const expected = { minX: 8, minY: 8, maxX: 248, maxY: 248, width: 240, depth: 240 }[key];
    assert.ok(Math.abs(safe[key] - expected) < 0.01, `${key} must stay within the physical 256 mm bed`);
  }
});

test('a supplied safe rectangle is retained only when it is inside the active bed', () => {
  const profile = {
    width: 256, depth: 256, minX: 0, minY: 0, maxX: 256, maxY: 256,
    polygon: [{ x: 0, y: 0 }, { x: 256, y: 0 }, { x: 256, y: 256 }, { x: 0, y: 256 }],
    safe: { minX: 5, minY: 6, maxX: 251, maxY: 250, width: 246, depth: 244 },
  };
  assert.deepEqual(calculateSafePrintableRectangle(profile, 256, 256), profile.safe);
});

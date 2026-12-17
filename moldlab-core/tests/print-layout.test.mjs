import test from 'node:test';
import assert from 'node:assert/strict';
import { choosePrintOrientation, planPrintPlates } from '../src/fabrication/print-layout.mjs';
import { loadManifoldRuntime } from '../src/geometry/manifold-runtime.mjs';
import { exportBinaryStlBrowser } from '../src/export/browser-3mf.mjs';

test('orientation search finds a right-angle rotation that fits a bed', () => {
  const result = choosePrintOrientation([150, 40, 50], { printerBedMm: [100, 160, 100], marginMm: 5 });
  assert.equal(result.fits, true);
  assert.equal(result.candidateCount, 6);
  assert.deepEqual(result.orientedSizeMm.slice().sort((a, b) => a - b), [40, 50, 150]);
  assert.ok(result.orientedSizeMm.every((value, axis) => value <= [90, 150, 90][axis] + 1e-6));
});

test('plate packer assigns unique parts to deterministic XY placements', () => {
  const parts = [
    { id: 'frame:A', printOrientation: choosePrintOrientation([75, 50, 20], { printerBedMm: [120, 100, 80], marginMm: 5 }) },
    { id: 'female:A', printOrientation: choosePrintOrientation([75, 50, 20], { printerBedMm: [120, 100, 80], marginMm: 5 }) },
    { id: 'red:A', printOrientation: choosePrintOrientation([45, 45, 25], { printerBedMm: [120, 100, 80], marginMm: 5 }) },
    { id: 'blue:A', printOrientation: choosePrintOrientation([45, 45, 25], { printerBedMm: [120, 100, 80], marginMm: 5 }) },
  ];
  const plan = planPrintPlates(parts, { printerBedMm: [120, 100, 80], marginMm: 5, spacingMm: 2 });
  assert.equal(plan.complete, true);
  assert.equal(plan.placedCount, 4);
  assert.ok(plan.plateCount >= 1);
  for (const plate of plan.plates) {
    for (let i = 0; i < plate.placements.length; i += 1) {
      const a = plate.placements[i];
      assert.ok(a.positionMm[0] >= 5 && a.positionMm[1] >= 5);
      assert.ok(a.positionMm[0] + a.footprintMm[0] <= 115 + 1e-6);
      assert.ok(a.positionMm[1] + a.footprintMm[1] <= 95 + 1e-6);
      for (let j = i + 1; j < plate.placements.length; j += 1) {
        const b = plate.placements[j];
        const intersects = a.positionMm[0] < b.positionMm[0] + b.footprintMm[0]
          && a.positionMm[0] + a.footprintMm[0] > b.positionMm[0]
          && a.positionMm[1] < b.positionMm[1] + b.footprintMm[1]
          && a.positionMm[1] + a.footprintMm[1] > b.positionMm[1];
        assert.equal(intersects, false, 'parts must not overlap on a plate');
      }
    }
  }
});

test('print-oriented STL is rotated and normalised to the origin', async () => {
  const runtime = await loadManifoldRuntime();
  const solid = runtime.Manifold.cube([150, 40, 50]);
  try {
    const orientation = choosePrintOrientation([150, 40, 50], { printerBedMm: [100, 160, 100], marginMm: 5 });
    const stl = exportBinaryStlBrowser(solid, 'oriented print', { orientation });
    const view = new DataView(stl.buffer, stl.byteOffset, stl.byteLength);
    const triangleCount = view.getUint32(80, true);
    const min = [Infinity, Infinity, Infinity]; const max = [-Infinity, -Infinity, -Infinity];
    for (let triangle = 0; triangle < triangleCount; triangle += 1) {
      const base = 84 + triangle * 50 + 12;
      for (let vertex = 0; vertex < 3; vertex += 1) for (let axis = 0; axis < 3; axis += 1) {
        const value = view.getFloat32(base + (vertex * 3 + axis) * 4, true);
        min[axis] = Math.min(min[axis], value); max[axis] = Math.max(max[axis], value);
      }
    }
    assert.ok(min.every((value) => Math.abs(value) < 1e-5));
    assert.deepEqual(max.map((value) => Math.round(value * 1e4) / 1e4), orientation.orientedSizeMm.map((value) => Math.round(value * 1e4) / 1e4));
  } finally { solid.delete(); }
});

test('invalid self-crossing footprint falls back to conservative convex hull instead of aborting plate planning', () => {
  const orientation = choosePrintOrientation([20, 20, 5], { printerBedMm: [40, 40, 20], marginMm: 0 });
  const plan = planPrintPlates([{ id: 'bad-ring', printOrientation: orientation, footprintPolygonMm: [[0, 0], [20, 20], [0, 20], [20, 0]] }], { printerBedMm: [40, 40, 20], marginMm: 0, spacingMm: 0 });
  assert.equal(plan.complete, true);
  assert.equal(plan.placedCount, 1);
  assert.equal(plan.plateCount, 1);
  assert.deepEqual(plan.placements['bad-ring'].footprintMm, [20, 20]);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { convexHull2D, planPrintPlates, choosePrintOrientation, createSolidPrintFootprint } from '../src/fabrication/print-layout.mjs';
import { loadManifoldRuntime } from '../src/geometry/manifold-runtime.mjs';

test('convex hull removes interior and collinear points and accepts signed model coordinates', () => {
  const hull = convexHull2D([[0, 0], [20, 0], [20, 20], [0, 20], [10, 10], [5, 0], [0, 5]]);
  assert.equal(hull.length, 4);
  assert.deepEqual(hull, [[0, 0], [20, 0], [20, 20], [0, 20]]);
  assert.deepEqual(convexHull2D([[-10, -5], [0, -5], [0, 5], [-10, 5], [-5, 0]]), [[-10, -5], [0, -5], [0, 5], [-10, 5]]);
});

test('opposed triangular footprints share a plate although their bounding rectangles overlap', () => {
  const orientation = choosePrintOrientation([40, 40, 8], { printerBedMm: [45, 45, 60], marginMm: 2 });
  const parts = [
    { id: 'triangle-a', printOrientation: orientation, footprintPolygonMm: [[0, 0], [40, 0], [0, 40]] },
    { id: 'triangle-b', printOrientation: orientation, footprintPolygonMm: [[40, 40], [0, 40], [40, 0]] },
  ];
  const plan = planPrintPlates(parts, { printerBedMm: [45, 45, 60], marginMm: 2, spacingMm: 0 });
  assert.equal(plan.nestingMode, 'polygon-distance');
  assert.equal(plan.complete, true);
  assert.equal(plan.plateCount, 1);
  assert.equal(plan.placedCount, 2);
  const [a, b] = plan.plates[0].placements;
  assert.deepEqual(a.positionMm.slice(0, 2), b.positionMm.slice(0, 2));
});

test('mesh projection creates a local hull matching the oriented envelope', async () => {
  const runtime = await loadManifoldRuntime();
  const solid = runtime.Manifold.cube([30, 20, 10]);
  try {
    const orientation = choosePrintOrientation([30, 20, 10], { printerBedMm: [100, 100, 100] });
    const footprint = createSolidPrintFootprint(solid, orientation);
    assert.equal(footprint.length, 4);
    const width = Math.max(...footprint.map((point) => point[0])) - Math.min(...footprint.map((point) => point[0]));
    const depth = Math.max(...footprint.map((point) => point[1])) - Math.min(...footprint.map((point) => point[1]));
    assert.ok(Math.abs(width - orientation.orientedSizeMm[0]) < 1e-5);
    assert.ok(Math.abs(depth - orientation.orientedSizeMm[1]) < 1e-5);
  } finally { solid.delete(); }
});

test('concave Manifold silhouette preserves an L-shaped notch for real nesting', async () => {
  const runtime = await loadManifoldRuntime();
  const horizontal = runtime.Manifold.cube([30, 10, 5]);
  const vertical = runtime.Manifold.cube([10, 30, 5]);
  const lShape = runtime.Manifold.union([horizontal, vertical]);
  try {
    const orientation = choosePrintOrientation([30, 30, 5], { printerBedMm: [30, 30, 20], marginMm: 0 });
    const footprint = (await import('../src/fabrication/concave-footprint.mjs')).createSolidConcavePrintFootprint(lShape, orientation, { resolutionMm: 0.5 });
    assert.equal(footprint.metadata.mode, 'raster-concave-outline');
    assert.ok(footprint.polygon.length >= 6, 'the L outline must retain its inward corner');
    assert.ok(footprint.metadata.areaMm2 < 600, 'the L outline must not collapse to its 30×30 convex hull');
    const smallOrientation = choosePrintOrientation([18, 18, 5], { printerBedMm: [30, 30, 20], marginMm: 0 });
    const plan = planPrintPlates([
      { id: 'l-frame', printOrientation: orientation, footprintPolygonMm: footprint.polygon, footprintMode: footprint.metadata.mode },
      { id: 'notch-insert', printOrientation: smallOrientation },
    ], { printerBedMm: [30, 30, 20], marginMm: 0, spacingMm: 0, maxPlates: 1 });
    assert.equal(plan.complete, true);
    assert.equal(plan.plateCount, 1);
    assert.equal(plan.nestingMode, 'concave-outline-polygon-distance');
    const insert = plan.placements['notch-insert'];
    assert.ok(insert);
    assert.ok(insert.positionMm[0] >= 10 && insert.positionMm[1] >= 10);
  } finally { lShape.delete(); horizontal.delete(); vertical.delete(); }
});

test('concave footprint rejects self-intersecting outlines instead of silently convexifying them', async () => {
  const { normaliseFootprintPolygon } = await import('../src/fabrication/print-layout.mjs');
  assert.throws(() => normaliseFootprintPolygon([[0, 0], [10, 10], [0, 10], [10, 0]]), /simple non-self-intersecting/);
});

test('concave footprint rejects disconnected islands so segmentation can use a safe convex fallback', async () => {
  const runtime = await loadManifoldRuntime();
  const left = runtime.Manifold.cube([12, 12, 5]).translate([-18, -6, 0]);
  const right = runtime.Manifold.cube([12, 12, 5]).translate([6, -6, 0]);
  const islands = runtime.Manifold.union([left, right]);
  try {
    const orientation = choosePrintOrientation([36, 12, 5], { printerBedMm: [50, 30, 20], marginMm: 0 });
    const { createSolidConcavePrintFootprint } = await import('../src/fabrication/concave-footprint.mjs');
    assert.throws(() => createSolidConcavePrintFootprint(islands, orientation, { resolutionMm: 0.5 }), /disconnected footprint islands/);
  } finally { islands.delete(); left.delete(); right.delete(); }
});


test('concave footprint measures large Manifold vertex sets without argument-stack expansion', async () => {
  const { createSolidConcavePrintFootprint } = await import('../src/fabrication/concave-footprint.mjs');
  const vertexCount = 250_000;
  const fakeMesh = {
    numVert: vertexCount,
    triVerts: new Uint32Array([0, 1, 2]),
    position(index) { return [index % 2, Math.floor(index / 2) % 2, 0]; },
  };
  const footprint = createSolidConcavePrintFootprint({ getMesh: () => fakeMesh }, null, { resolutionMm: 0.1 });
  assert.equal(footprint.metadata.vertexCount, vertexCount);
  assert.ok(footprint.polygon.length >= 3);
});

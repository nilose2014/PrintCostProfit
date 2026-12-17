import test from 'node:test';
import assert from 'node:assert/strict';
import { loadManifoldRuntime } from '../src/geometry/manifold-runtime.mjs';
import { choosePrintOrientation } from '../src/fabrication/print-layout.mjs';
import { analyzePrintability } from '../src/analysis/printability-analysis.mjs';

test('flat-bottom cube reports bed contact and does not request supports for its bed face', async () => {
  const runtime = await loadManifoldRuntime();
  const solid = runtime.Manifold.cube([30, 40, 10]);
  try {
    const orientation = choosePrintOrientation([30, 40, 10], { printerBedMm: [220, 220, 250] });
    const report = analyzePrintability(solid, { orientation });
    assert.ok(report.contactAreaMm2 > 1199 && report.contactAreaMm2 < 1201);
    assert.equal(report.overhangAreaMm2, 0);
    assert.equal(report.supportRecommended, false);
    assert.equal(report.stability, 'good');
  } finally { solid.delete(); }
});

test('printability analysis is stable after a right-handed print rotation', async () => {
  const runtime = await loadManifoldRuntime();
  const solid = runtime.Manifold.cube([15, 30, 45]);
  try {
    const orientation = choosePrintOrientation([15, 30, 45], { printerBedMm: [100, 100, 100] });
    const report = analyzePrintability(solid, { orientation });
    assert.equal(report.orientationId, orientation.id);
    assert.ok(report.surfaceAreaMm2 > 0);
    assert.ok(report.contactAreaMm2 > 0);
    assert.ok(report.overhangRiskPercent >= 0 && report.overhangRiskPercent <= 100);
  } finally { solid.delete(); }
});

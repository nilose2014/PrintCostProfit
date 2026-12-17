import test from 'node:test';
import assert from 'node:assert/strict';
import { loadManifoldRuntime } from '../src/geometry/manifold-runtime.mjs';
import { buildBackingRibs, planBackingRibs, summariseBackingReinforcement } from '../src/fabrication/structural-reinforcement.mjs';

test('plans a cross-rib lattice with bounded perimeter and material estimate', () => {
  const plan = planBackingRibs({ widthMm: 120, depthMm: 90, edgeInsetMm: 12, spacingMm: 30, ribThicknessMm: 2.4, ribHeightMm: 4, pattern: 'cross' });
  assert.equal(plan.enabled, true);
  assert.ok(plan.ribCount >= 6);
  assert.ok(plan.ribs.every((rib) => rib.sizeMm[0] > 0 && rib.sizeMm[1] > 0 && rib.sizeMm[2] > 4));
  assert.ok(plan.estimatedAddedVolumeMm3 > 0);
  assert.equal(summariseBackingReinforcement(plan).ribCount, plan.ribCount);
});

test('builds structural ribs as a real watertight Manifold solid', async () => {
  const runtime = await loadManifoldRuntime();
  const base = runtime.Manifold.cube([100, 80, 8]).translate([-50, -40, 0]);
  const plan = planBackingRibs({ widthMm: 100, depthMm: 80, edgeInsetMm: 12, spacingMm: 25, ribThicknessMm: 2.4, ribHeightMm: 4, pattern: 'cross' });
  const ribs = buildBackingRibs(runtime, plan);
  try {
    assert.equal(ribs.status(), 'NoError');
    assert.ok(ribs.volume() > 0);
    const reinforced = base.add(ribs);
    try {
      assert.equal(reinforced.status(), 'NoError');
      assert.ok(reinforced.volume() > base.volume());
      assert.ok(reinforced.boundingBox().min[2] < 0);
    } finally { reinforced.delete(); }
  } finally { base.delete(); ribs.delete(); }
});

test('rejects impossible or excessive reinforcement configurations', () => {
  assert.throws(() => planBackingRibs({ widthMm: 30, depthMm: 30, edgeInsetMm: 15 }), /edge inset/);
  assert.throws(() => planBackingRibs({ widthMm: 220, depthMm: 220, spacingMm: 5, maxRibs: 4 }), /safety limit/);
});

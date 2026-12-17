import test from 'node:test';
import assert from 'node:assert/strict';
import { loadManifoldRuntime } from '../src/geometry/manifold-runtime.mjs';
import { analyzeToolRelease, rankToolPullDirections, buildToolReleaseReport } from '../src/analysis/tool-release-analysis.mjs';

let runtime;
const getRuntime = async () => (runtime ??= await loadManifoldRuntime());

test('release analysis validates inputs and reports a closed cube without false underside undercuts', async () => {
  const { Manifold } = await getRuntime();
  const cube = Manifold.cube([20, 16, 10], true);
  try {
    const report = analyzeToolRelease(cube, { pullDirection: [0, 0, 1], maxSampleFaces: 100 });
    assert.equal(report.version, '2.7.0');
    assert.equal(report.undercutFaces, 0);
    assert.ok(report.sampledFaces > 0);
    assert.ok(Number.isFinite(report.lowDraftAreaPercent));
  } finally { cube.delete(); }
});

test('ray-cast analysis detects a shelf undercut above the base contact band', async () => {
  const { Manifold } = await getRuntime();
  const lower = Manifold.cube([10, 10, 8], true);
  const shelf = Manifold.cube([22, 10, 4], true).translate([0, 0, 6]);
  const solid = lower.add(shelf);
  try {
    const report = analyzeToolRelease(solid, { pullDirection: [0, 0, 1], maxSampleFaces: 1000, ignoreBaseBandRatio: 0.02 });
    assert.ok(report.undercutFaces > 0, 'the projecting shelf underside should be flagged');
    assert.ok(report.undercutAreaMm2 > 0);
  } finally { solid.delete(); lower.delete(); shelf.delete(); }
});

test('six-axis pull ranking returns sorted candidates and a deterministic recommendation', async () => {
  const { Manifold } = await getRuntime();
  const cube = Manifold.cube([16, 12, 8], true);
  try {
    const ranking = rankToolPullDirections(cube, { maxSampleFaces: 100 });
    assert.equal(ranking.candidates.length, 6);
    assert.deepEqual(ranking.candidates.map((item) => item.score), [...ranking.candidates.map((item) => item.score)].sort((a, b) => a - b));
    assert.ok(ranking.recommended.direction.length === 3);
  } finally { cube.delete(); }
});

test('release report includes warnings and a preferred direction summary', async () => {
  const { Manifold } = await getRuntime();
  const lower = Manifold.cube([10, 10, 8], true);
  const shelf = Manifold.cube([22, 10, 4], true).translate([0, 0, 6]);
  const solid = lower.add(shelf);
  try {
    const report = buildToolReleaseReport(solid, { preferredDirection: [0, 0, 1], maxSampleFaces: 120 });
    assert.equal(report.version, '2.7.0');
    assert.ok(report.summary.undercutFaces > 0);
    assert.ok(report.warnings.some((warning) => warning.code === 'TOOL_RELEASE_UNDERCUT'));
  } finally { solid.delete(); lower.delete(); shelf.delete(); }
});

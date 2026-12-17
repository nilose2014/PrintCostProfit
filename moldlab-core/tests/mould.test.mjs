import test from 'node:test';
import assert from 'node:assert/strict';
import { createProject, validateProject } from '../src/domain/project-schema.mjs';
import { loadManifoldRuntime } from '../src/geometry/manifold-runtime.mjs';
import { buildMouldSet } from '../src/geometry/build-mould-set.mjs';
import { inspectManufacturingReadiness } from '../src/validation/manufacturing-checks.mjs';
import { inspectMesh } from '../src/export/mesh-export.mjs';

const demoProject = () => createProject({
  name: 'PCP MoldLab independent tooling demo',
  printMode: 'multicolor', channelCount: 8,
  plate: { width: 80, depth: 50, thickness: 1.6 },
  regions: [
    { id: 'sage', name: 'Verde salvia', color: '#6f9b89', channel: 0, height: 2, profile: 'soft-crown', contour: [[-30, -15], [-2, -15], [-2, 15], [-30, 15]] },
    { id: 'terracotta', name: 'Terracota', color: '#9f5952', channel: 7, height: 4, profile: 'draft-in', topScale: 0.94, contour: [[2, -15], [30, -15], [30, 15], [2, 15]] },
  ],
});

let runtime;
test('generates a positive former and a female cavity with valid Manifold topology', async () => {
  runtime ??= await loadManifoldRuntime();
  const project = demoProject();
  const mould = buildMouldSet(runtime, project);
  try {
    assert.equal(mould.male.summary.status, 'NoError');
    assert.equal(mould.female.summary.status, 'NoError');
    assert.ok(mould.male.summary.volumeMm3 > 0);
    assert.ok(mould.female.summary.volumeMm3 > 0);
    assert.ok(mould.female.summary.triangles > 0);
    assert.equal(inspectMesh(mould.male.solid).watertight, true);
    assert.equal(inspectMesh(mould.female.solid).watertight, true);
    assert.equal(mould.metadata.alignmentPins.length, 4);
    assert.equal(mould.metadata.screwBosses.length, 4);
    assert.ok(mould.metadata.screwBosses.every((item) => item.pitchMm === 0.5));
    assert.ok(mould.metadata.screwBosses.every((item) => item.threadClearanceMm === 0.08));
    assert.ok(mould.female.summary.boundsMm.max[2] > project.tooling.base);
  } finally { mould.dispose(); }
});

test('multicolour print bodies are trimmed against the backing frame and fastener bosses', async () => {
  runtime ??= await loadManifoldRuntime();
  const mould = buildMouldSet(runtime, demoProject());
  try {
    assert.ok(mould.multicolorComponents.length >= 1);
    for (const component of mould.multicolorComponents) {
      const overlap = mould.maleFrame.solid.intersect(component.solid);
      try {
        assert.equal(overlap.status(), 'NoError');
        assert.ok(overlap.volume() <= 1e-4, `${component.name} still overlaps the backing frame`);
      } finally { overlap.delete(); }
      assert.equal(component.solid.status(), 'NoError');
      assert.ok(component.solid.numTri() > 0);
    }
  } finally { mould.dispose(); }
});

test('rejects a flange too narrow to contain the alignment pin and its clearance', async () => {
  runtime ??= await loadManifoldRuntime();
  const project = demoProject();
  project.tooling.wall = 2;
  assert.throws(() => buildMouldSet(runtime, project), (error) => error.code === 'PIN_WALL_TOO_THIN');
});

test('supports tooling without registration pins', async () => {
  runtime ??= await loadManifoldRuntime();
  const project = demoProject();
  project.tooling.alignmentPins = false;
  const mould = buildMouldSet(runtime, project);
  try { assert.equal(mould.metadata.alignmentPins.length, 0); }
  finally { mould.dispose(); }
});

test('manufacturing diagnostics explain thin features and plate setup', () => {
  const project = demoProject();
  project.regions.push({ id: 'thin', name: 'Thin', color: '#e0cc6e', channel: 1, height: 0.2, contour: [[-0.25, -1], [0.25, -1], [0.25, 1], [-0.25, 1]] });
  const report = inspectManufacturingReadiness(project, { nozzleWidthMm: 0.4 });
  assert.equal(report.ok, true);
  assert.ok(report.warnings.some((entry) => entry.code === 'NARROW_REGION_FEATURE'));
  assert.ok(report.warnings.some((entry) => entry.code === 'LOW_RELIEF_HEIGHT'));
});

test('schema validates relief profile settings', () => {
  const project = demoProject();
  project.regions[0].profile = 'unknown';
  assert.equal(validateProject(project).ok, false);
});


test('accepts earlier saved projects whose new optional tooling fields are absent', () => {
  const project = demoProject();
  delete project.tooling.pinHeight;
  delete project.tooling.fastenersEnabled;
  delete project.tooling.screwDiameter;
  delete project.tooling.screwPitch;
  delete project.tooling.screwThreadDepth;
  delete project.tooling.screwBossDiameter;
  delete project.tooling.screwBossHeight;
  assert.equal(validateProject(project).ok, true);
});


test('cuts a female tool around a region that contains a genuine hole', async () => {
  runtime ??= await loadManifoldRuntime();
  const project = createProject({ plate: { width: 50, depth: 40, thickness: 1.6 }, regions: [{
    id: 'ring', name: 'Ring', color: '#6f9b89', channel: 0, height: 2,
    contour: [[-15, -12], [15, -12], [15, 12], [-15, 12]],
    holes: [[[-5, -5], [-5, 5], [5, 5], [5, -5]]],
  }] });
  const mould = buildMouldSet(runtime, project);
  try { assert.equal(mould.male.summary.status, 'NoError'); assert.equal(mould.female.summary.status, 'NoError'); }
  finally { mould.dispose(); }
});

test('builds an older project with omitted optional tooling settings using current defaults', async () => {
  runtime ??= await loadManifoldRuntime();
  const project = demoProject();
  for (const key of ['pinHeight', 'fastenersEnabled', 'screwDiameter', 'screwPitch', 'screwThreadDepth', 'screwThreadClearance', 'screwBossDiameter', 'screwBossHeight']) delete project.tooling[key];
  const mould = buildMouldSet(runtime, project);
  try { assert.equal(mould.male.summary.status, 'NoError'); assert.equal(mould.metadata.screwBosses.length, 4); }
  finally { mould.dispose(); }
});

test('integrates structural backing ribs into the positive frame as a watertight Manifold solid', async () => {
  runtime ??= await loadManifoldRuntime();
  const project = demoProject();
  project.tooling.reinforcementEnabled = true;
  project.tooling.reinforcementPattern = 'cross';
  project.tooling.reinforcementRibHeightMm = 4;
  project.tooling.reinforcementRibThicknessMm = 2.4;
  project.tooling.reinforcementSpacingMm = 24;
  const mould = buildMouldSet(runtime, project);
  try {
    assert.equal(mould.metadata.backingReinforcement.enabled, true);
    assert.ok(mould.metadata.backingReinforcement.ribCount > 0);
    assert.ok(mould.metadata.backingReinforcement.estimatedAddedVolumeMm3 > 0);
    assert.equal(mould.maleFrame.summary.status, 'NoError');
    assert.equal(inspectMesh(mould.maleFrame.solid).watertight, true);
    assert.ok(mould.maleFrame.summary.boundsMm.min[2] < 0, 'reinforcement ribs must extend below the backing plate');
  } finally { mould.dispose(); }
});


test('applies the configured thread fit allowance consistently to boss and pilot bore metadata', async () => {
  runtime ??= await loadManifoldRuntime();
  const tight = demoProject();
  tight.tooling.screwThreadClearance = 0.04;
  const loose = demoProject();
  loose.tooling.screwThreadClearance = 0.2;
  const tightMould = buildMouldSet(runtime, tight);
  const looseMould = buildMouldSet(runtime, loose);
  try {
    assert.ok(tightMould.metadata.screwBosses.every((item) => item.threadClearanceMm === 0.04));
    assert.ok(looseMould.metadata.screwBosses.every((item) => item.threadClearanceMm === 0.2));
    assert.ok(looseMould.maleFrame.summary.volumeMm3 < tightMould.maleFrame.summary.volumeMm3,
      'greater radial clearance removes more thread material from the female boss and pilot bore');
  } finally {
    tightMould.dispose();
    looseMould.dispose();
  }
});

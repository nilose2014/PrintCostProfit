import test from 'node:test';
import assert from 'node:assert/strict';
import { createProject } from '../src/domain/project-schema.mjs';
import { planVacuumVentilation } from '../src/geometry/vacuum-ventilation.mjs';
import { loadManifoldRuntime } from '../src/geometry/manifold-runtime.mjs';
import { buildMouldSet } from '../src/geometry/build-mould-set.mjs';
import { inspectMesh } from '../src/export/mesh-export.mjs';

function project() {
  return createProject({
    plate: { width: 80, depth: 60, thickness: 1.6 },
    regions: [{
      id: 'filled-zone', name: 'Filled zone', color: '#6f9b89', channel: 0, height: 2.4,
      contour: [[-32, -22], [32, -22], [32, 22], [-32, 22]],
      holes: [[[-5, -5], [-5, 5], [5, 5], [5, -5]]],
    }],
    tooling: { ventilationEnabled: true, vacuumChannelsEnabled: true },
  });
}

test('vacuum planner puts vent locations inside region material and aligns rows to channels', () => {
  const p = project();
  const layout = planVacuumVentilation(p, { ventSpacingMm: 8, channelSpacingMm: 12, ventDiameterMm: 0.8 });
  assert.ok(layout.vents.length > 0);
  assert.ok(layout.channels.length > 0);
  assert.ok(layout.port, 'vacuum plan must expose a side inlet');
  assert.ok(layout.channels.some((channel) => channel.id === 'vacuum-side-feed'));
  assert.ok(layout.channels.some((channel) => channel.id === 'vacuum-distribution-trunk'));
  assert.ok(layout.stats.minimumWebThicknessAboveChannelsMm >= 2);
  assert.ok(layout.vents.every((vent) => layout.channels.some((channel) => Math.abs(channel.start[1] - vent.y) < 1e-7)));
  assert.ok(layout.vents.every((vent) => vent.x > -40 && vent.x < 40 && vent.y > -30 && vent.y < 30));
  assert.ok(layout.vents.every((vent) => !((vent.x > -5 && vent.x < 5) && (vent.y > -5 && vent.y < 5))));
});

test('vacuum planner supplies a safe default inlet when project tooling is omitted', () => {
  const rawProject = {
    plate: { width: 80, depth: 60 },
    regions: [{ id: 'zone', contour: [[-30, -20], [30, -20], [30, 20], [-30, 20]] }],
  };
  const layout = planVacuumVentilation(rawProject);
  assert.ok(layout.port);
  assert.ok(layout.port.diameterMm >= 2.6);
  assert.ok(layout.channels.some((channel) => channel.id === 'vacuum-side-feed'));
});

test('ventilated negative mould contains real through vents and underside channels and remains watertight', async () => {
  const runtime = await loadManifoldRuntime();
  const p = project();
  const ventilated = buildMouldSet(runtime, p);
  const plain = buildMouldSet(runtime, p, { ventilationEnabled: false });
  try {
    assert.equal(ventilated.female.solid.status(), 'NoError');
    assert.equal(inspectMesh(ventilated.female.solid).watertight, true);
    assert.ok(ventilated.metadata.vacuumVentilation.ventCount > 0);
    assert.ok(ventilated.metadata.vacuumVentilation.channelCount > 0);
    assert.ok(ventilated.female.summary.volumeMm3 < plain.female.summary.volumeMm3);
    assert.equal(ventilated.metadata.vacuumVentilation.channelsEnabled, true);
    assert.ok(ventilated.metadata.vacuumVentilation.port.diameterMm >= 3);
    assert.ok(ventilated.metadata.vacuumVentilation.channels.some((channel) => channel.id === 'vacuum-side-feed'));
    assert.ok(ventilated.maleFrame.summary.volumeMm3 > 0);
  } finally {
    ventilated.dispose();
    plain.dispose();
  }
});

test('ventilation can be disabled without changing the legacy two-part mould workflow', async () => {
  const runtime = await loadManifoldRuntime();
  const p = project();
  const result = buildMouldSet(runtime, p, { ventilationEnabled: false });
  try {
    assert.equal(result.metadata.vacuumVentilation.ventCount, 0);
    assert.equal(result.metadata.vacuumVentilation.channelCount, 0);
    assert.equal(result.metadata.vacuumVentilation.port, null);
    assert.equal(result.male.summary.status, 'NoError');
    assert.equal(result.female.summary.status, 'NoError');
  } finally { result.dispose(); }
});


test('vacuum channels and side port can be disabled independently while retaining safe vent bores', async () => {
  const runtime = await loadManifoldRuntime();
  const p = createProject({
    plate: { width: 80, depth: 60, thickness: 1.6 },
    regions: [{ id: 'zone', color: '#6f9b89', channel: 0, height: 2.4, contour: [[-32,-22],[32,-22],[32,22],[-32,22]] }],
    tooling: { ventilationEnabled: true, vacuumChannelsEnabled: false },
  });
  const result = buildMouldSet(runtime, p);
  try {
    assert.ok(result.metadata.vacuumVentilation.ventCount > 0);
    assert.equal(result.metadata.vacuumVentilation.channelCount, 0);
    assert.equal(result.metadata.vacuumVentilation.port, null);
    assert.equal(result.female.solid.status(), 'NoError');
  } finally { result.dispose(); }
});


test('skips vent drilling for a self-touching raster region without aborting the tooling workflow', async () => {
  const rawProject = createProject({
    plate: { width: 80, depth: 60, thickness: 1.6 },
    regions: [{
      id: 'diagonal-pinch', name: 'Pinched raster region', color: '#6f9b89', channel: 0, height: 2.4,
      contour: [[-10,-10],[0,-10],[0,0],[10,0],[10,10],[0,10],[0,0],[-10,0]],
    }],
    tooling: { ventilationEnabled: true, vacuumChannelsEnabled: true },
    metadata: { rasterLabelPartition: true },
  });
  const layout = planVacuumVentilation(rawProject);
  assert.equal(layout.stats.skippedInvalidRegionCount, 1);
  assert.ok(layout.warnings.some((warning) => warning.code === 'VENT_REGIONS_SKIPPED_INVALID_CONTOUR'));
  assert.equal(layout.vents.length, 0);
  const runtime = await loadManifoldRuntime();
  const result = buildMouldSet(runtime, rawProject);
  try {
    assert.equal(result.male.solid.status(), 'NoError');
    assert.equal(result.female.solid.status(), 'NoError');
    assert.ok(result.male.solid.volume() > 0);
    assert.ok(result.female.solid.volume() > 0);
    assert.equal(result.metadata.vacuumVentilation.skippedInvalidRegionCount, 1);
  } finally { result.dispose(); }
});


test('self-crossing inner contours are repaired for mould geometry while uncertain vent paths are skipped', async () => {
  const runtime = await loadManifoldRuntime();
  const star = Array.from({ length: 5 }, (_, index) => {
    const vertex = [0, 2, 4, 1, 3][index];
    const angle = -Math.PI / 2 + (2 * Math.PI * vertex / 5);
    return [6 * Math.cos(angle), 6 * Math.sin(angle)];
  }).reverse();
  const p = createProject({
    plate: { width: 80, depth: 60, thickness: 1.6 },
    regions: [{ id: 'star-hole', name: 'Star cut-out', color: '#6f9b89', channel: 0, height: 2.4,
      contour: [[-20,-15],[20,-15],[20,15],[-20,15]], holes: [star] }],
    tooling: { ventilationEnabled: true, vacuumChannelsEnabled: true },
  });
  const result = buildMouldSet(runtime, p);
  try {
    assert.equal(result.male.solid.status(), 'NoError');
    assert.equal(result.female.solid.status(), 'NoError');
    assert.ok(result.male.solid.volume() > 0 && result.female.solid.volume() > 0);
    assert.equal(result.metadata.vacuumVentilation.skippedInvalidRegionCount, 1);
  } finally { result.dispose(); }
});

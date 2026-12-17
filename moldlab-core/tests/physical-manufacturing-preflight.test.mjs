import test from 'node:test';
import assert from 'node:assert/strict';
import { loadManifoldRuntime } from '../src/geometry/manifold-runtime.mjs';
import { inspectPhysicalManufacturingPreflight } from '../src/validation/physical-manufacturing-preflight.mjs';

let runtime;
const getRuntime = async () => (runtime ??= await loadManifoldRuntime());
const cubeOnBed = (size, x = 0, y = 0, z = 0) => runtime.Manifold.cube(size, true).translate([x, y, z + size[2] / 2]);
function workflow({ formed = [], male = null, female = null, frame = null, components = [], loosePins = null, project = null } = {}) {
  return {
    pullAxisOrientation: { applied: true, sourceAxis: 'x+', targetAxis: 'z+' },
    formedModel: { bodies: formed },
    male: { solid: male },
    female: { solid: female },
    maleFrame: frame ? { solid: frame, name: 'Backing frame with fasteners' } : null,
    multicolorComponents: components,
    loosePinsSolid: loosePins,
    project,
  };
}
function releaseAll(items) {
  for (const solid of items) try { solid?.delete?.(); } catch { /* best effort */ }
}

test('oriented solids pass mesh, bed-contact, printability and actual profile checks', async () => {
  await getRuntime();
  const formed = cubeOnBed([20, 15, 4]);
  const male = cubeOnBed([25, 20, 12]);
  const female = cubeOnBed([25, 20, 10]);
  try {
    const result = inspectPhysicalManufacturingPreflight(runtime, workflow({ formed: [{ id: 'a', name: 'A', solid: formed }], male, female }), {
      bedProfile: { ok: true, printer: 'Test printer', width: 220, depth: 220, printableHeight: 250 },
    });
    assert.equal(result.ok, true, JSON.stringify(result.errors));
    assert.equal(result.status, 'ready');
    assert.equal(result.generatedAfterPhysicalOrientation, true);
    assert.equal(result.parts.length, 3);
    assert.equal(result.bed.checked, true);
    assert.ok(result.parts.every((part) => part.manifoldStatus === 'NoError' && part.meshAudit.ok));
    assert.ok(result.parts.every((part) => Math.abs(part.printability.bedMinZ) < 0.001));
    assert.equal(result.summary.collisionCount, 0);
  } finally { releaseAll([formed, male, female]); }
});

test('printer maximum Z is a blocking constraint after physical orientation', async () => {
  await getRuntime();
  const formed = cubeOnBed([20, 15, 4]);
  const male = cubeOnBed([25, 20, 18]);
  const female = cubeOnBed([25, 20, 10]);
  try {
    const result = inspectPhysicalManufacturingPreflight(runtime, workflow({ formed: [{ id: 'a', name: 'A', solid: formed }], male, female }), {
      bedProfile: { ok: true, printer: 'Low-Z printer', width: 220, depth: 220, printableHeight: 15 },
    });
    assert.equal(result.ok, false);
    assert.ok(result.errors.some((issue) => issue.code === 'PRINT_PART_EXCEEDS_BED_HEIGHT' && issue.partId === 'positive-mould'));
  } finally { releaseAll([formed, male, female]); }
});

test('printer XY envelope is checked and a missing machine height is not guessed', async () => {
  await getRuntime();
  const formed = cubeOnBed([50, 15, 4]);
  const male = cubeOnBed([25, 20, 12]);
  const female = cubeOnBed([25, 20, 10]);
  try {
    const result = inspectPhysicalManufacturingPreflight(runtime, workflow({ formed: [{ id: 'a', name: 'A', solid: formed }], male, female }), {
      bedProfile: { ok: true, printer: 'Unknown-Z printer', width: 60, depth: 60 },
    });
    assert.equal(result.ok, false);
    assert.ok(result.errors.some((issue) => issue.code === 'PRINT_PART_EXCEEDS_BED_XY' && issue.partId === 'formed-part'));
    assert.ok(result.warnings.some((issue) => issue.code === 'BED_PRINTABLE_HEIGHT_UNKNOWN'));
    assert.equal(result.bed.printableHeightMm, null);
  } finally { releaseAll([formed, male, female]); }
});

test('true volumetric intersections between separately-coloured formed regions are detected', async () => {
  await getRuntime();
  const left = cubeOnBed([10, 10, 5], 0, 0, 0);
  const right = cubeOnBed([10, 10, 5], 5, 0, 0);
  const male = cubeOnBed([25, 20, 12]);
  const female = cubeOnBed([25, 20, 10]);
  try {
    const result = inspectPhysicalManufacturingPreflight(runtime, workflow({
      formed: [{ id: 'left', name: 'Left colour', solid: left }, { id: 'right', name: 'Right colour', solid: right }],
      male, female,
    }));
    assert.equal(result.ok, false);
    assert.equal(result.collisionAnalysis.collisions.length, 1);
    assert.ok(result.errors.some((issue) => issue.code === 'PRINT_PARTS_VOLUME_INTERSECTION'));
    assert.ok(result.collisionAnalysis.collisions[0].overlapVolumeMm3 > 100);
  } finally { releaseAll([left, right, male, female]); }
});

test('mere face contact between formed colour regions is not classified as a collision', async () => {
  await getRuntime();
  const left = cubeOnBed([10, 10, 5], 0, 0, 0);
  const right = cubeOnBed([10, 10, 5], 10, 0, 0);
  const male = cubeOnBed([25, 20, 12]);
  const female = cubeOnBed([25, 20, 10]);
  try {
    const result = inspectPhysicalManufacturingPreflight(runtime, workflow({
      formed: [{ id: 'left', name: 'Left colour', solid: left }, { id: 'right', name: 'Right colour', solid: right }],
      male, female,
    }));
    assert.equal(result.collisionAnalysis.candidatePairs, 0);
    assert.equal(result.collisionAnalysis.collisions.length, 0);
  } finally { releaseAll([left, right, male, female]); }
});

test('a solid floating above the build plate requires review instead of being called bed-supported', async () => {
  await getRuntime();
  const formed = cubeOnBed([20, 15, 4], 0, 0, 1.5);
  const male = cubeOnBed([25, 20, 12]);
  const female = cubeOnBed([25, 20, 10]);
  try {
    const result = inspectPhysicalManufacturingPreflight(runtime, workflow({ formed: [{ id: 'a', name: 'Floating', solid: formed }], male, female }));
    assert.equal(result.ok, true);
    assert.equal(result.status, 'review');
    assert.ok(result.warnings.some((issue) => issue.code === 'PRINT_PART_NOT_RESTING_ON_BUILD_PLATE'));
  } finally { releaseAll([formed, male, female]); }
});


test('export bed preflight checks only the parts included in the selected export', async () => {
  await getRuntime();
  const formed = cubeOnBed([20, 15, 4]);
  const male = cubeOnBed([25, 20, 12]);
  const female = cubeOnBed([25, 20, 10]);
  try {
    const base = workflow({ formed: [{ id: 'a', name: 'A', solid: formed }], male, female });
    const profile = { ok: true, printer: 'Test printer', width: 220, depth: 220, printableHeight: 250 };
    const formedOnly = inspectPhysicalManufacturingPreflight(runtime, base, { bedProfile: profile, exportKind: '3mf' });
    assert.deepEqual(formedOnly.bed.parts.map((part) => part.partId), ['formed-part']);
    const tooling = inspectPhysicalManufacturingPreflight(runtime, base, { bedProfile: profile, exportKind: 'matrices-3mf' });
    assert.deepEqual(tooling.bed.parts.map((part) => part.partId), ['positive-mould', 'negative-mould']);
    const maleOnly = inspectPhysicalManufacturingPreflight(runtime, base, { bedProfile: profile, exportKind: 'macho' });
    assert.deepEqual(maleOnly.bed.parts.map((part) => part.partId), ['positive-mould']);
  } finally { releaseAll([formed, male, female]); }
});

test('a project cannot pass manufacturing preflight before a physical pull axis has been applied', async () => {
  await getRuntime();
  const formed = cubeOnBed([20, 15, 4]);
  const male = cubeOnBed([25, 20, 12]);
  const female = cubeOnBed([25, 20, 10]);
  try {
    const candidate = workflow({ formed: [{ id: 'a', name: 'A', solid: formed }], male, female });
    candidate.pullAxisOrientation = null;
    const result = inspectPhysicalManufacturingPreflight(runtime, candidate);
    assert.equal(result.ok, false);
    assert.ok(result.errors.some((issue) => issue.code === 'PULL_AXIS_NOT_PHYSICALLY_APPLIED'));
  } finally { releaseAll([formed, male, female]); }
});

test('matrices preflight inspects the actual segmented solids placed on build plates, not oversized reference originals', async () => {
  await getRuntime();
  const formed = cubeOnBed([20, 15, 4]);
  const male = cubeOnBed([500, 500, 20]);
  const female = cubeOnBed([500, 500, 20]);
  const maleSegment = cubeOnBed([30, 25, 10]);
  const femaleSegment = cubeOnBed([28, 24, 9]);
  const colourSegment = cubeOnBed([12, 12, 4], 35, 0, 0);
  try {
    const candidate = workflow({ formed: [{ id: 'a', name: 'A', solid: formed }], male, female });
    candidate.segmentation = {
      enabled: true,
      male: { parts: [{ id: 'm1', index: 1, solid: maleSegment }] },
      female: { parts: [{ id: 'f1', index: 1, solid: femaleSegment }] },
      colourComponents: [{ id: 'red', name: 'Red', segmentation: { parts: [{ id: 'r1', index: 1, solid: colourSegment }] } }],
    };
    const result = inspectPhysicalManufacturingPreflight(runtime, candidate, {
      bedProfile: { ok: true, printer: 'Small printer', width: 80, depth: 80, printableHeight: 100 },
      exportKind: 'matrices-3mf',
    });
    assert.equal(result.ok, true, JSON.stringify(result.errors));
    assert.deepEqual(result.bed.parts.map((part) => part.partId), ['seg-positive-m1', 'seg-negative-f1', 'seg-colour-red-r1']);
    assert.ok(result.bed.parts.every((part) => part.fitsXY && part.fitsZ));
  } finally { releaseAll([formed, male, female, maleSegment, femaleSegment, colourSegment]); }
});

test('positive frame and colour relief are checked for real volumetric intersections', async () => {
  await getRuntime();
  const formed = cubeOnBed([20, 15, 4]);
  const male = cubeOnBed([25, 20, 12]);
  const female = cubeOnBed([25, 20, 10]);
  const frame = cubeOnBed([20, 20, 5]);
  const relief = cubeOnBed([8, 8, 5], 5, 5, 0);
  try {
    const result = inspectPhysicalManufacturingPreflight(runtime, workflow({
      formed: [{ id: 'a', name: 'A', solid: formed }], male, female, frame,
      components: [{ id: 'red', name: 'Relieve rojo', solid: relief }],
    }));
    assert.equal(result.ok, false);
    assert.ok(result.errors.some((issue) => issue.code === 'PRINT_PARTS_VOLUME_INTERSECTION' && issue.group === 'positive-tooling-components'));
  } finally { releaseAll([formed, male, female, frame, relief]); }
});


test('exclusive raster partitions skip only proven region pairs and keep backing-frame collision checks', async () => {
  await getRuntime();
  const frontA = cubeOnBed([8, 8, 2], -5, 0, 0);
  const frontB = cubeOnBed([8, 8, 2], 5, 0, 0);
  const frame = cubeOnBed([24, 20, 2], 0, 0, 0);
  const componentA = cubeOnBed([8, 8, 2], -5, 0, 2);
  const componentB = cubeOnBed([8, 8, 2], 5, 0, 2);
  const male = cubeOnBed([30, 26, 10], 100, 0, 0);
  const female = cubeOnBed([30, 26, 10], 150, 0, 0);
  const project = {
    metadata: { rasterLabelPartition: true, regionsAreAreaDisjoint: true },
    regions: [{ id: 'a', profile: 'flat', topScale: 1 }, { id: 'b', profile: 'draft-in', topScale: 0.92 }],
  };
  try {
    const result = inspectPhysicalManufacturingPreflight(runtime, workflow({
      formed: [{ id: 'a', name: 'A', solid: frontA }, { id: 'b', name: 'B', solid: frontB }],
      male, female, frame,
      components: [{ id: 'a', name: 'A', solid: componentA }, { id: 'b', name: 'B', solid: componentB }],
      project,
    }));
    assert.equal(result.ok, true, JSON.stringify(result.errors));
    assert.equal(result.collisionAnalysis.skippedPairsByConstruction, 2);
    assert.deepEqual(result.collisionAnalysis.skippedGroups.map((group) => group.id), ['formed-colour-regions', 'positive-colour-partition']);
    assert.equal(result.collisionAnalysis.truncated, false);
    assert.equal(result.collisionAnalysis.collisions.length, 0);
  } finally { releaseAll([frontA, frontB, frame, componentA, componentB, male, female]); }
});

test('outward-draft raster geometry retains exact collision checking', async () => {
  await getRuntime();
  const first = cubeOnBed([8, 8, 4], -5, 0, 0);
  const second = cubeOnBed([8, 8, 4], 5, 0, 0);
  const male = cubeOnBed([30, 26, 10], 100, 0, 0);
  const female = cubeOnBed([30, 26, 10], 150, 0, 0);
  const project = {
    metadata: { rasterLabelPartition: true, regionsAreAreaDisjoint: true },
    regions: [{ id: 'a', profile: 'draft-out', topScale: 1.08 }, { id: 'b', profile: 'flat', topScale: 1 }],
  };
  try {
    const result = inspectPhysicalManufacturingPreflight(runtime, workflow({
      formed: [{ id: 'a', name: 'A', solid: first }, { id: 'b', name: 'B', solid: second }], male, female, project,
    }));
    assert.equal(result.collisionAnalysis.skippedPairsByConstruction, 0);
    assert.equal(result.collisionAnalysis.skippedGroups.length, 0);
    assert.equal(result.collisionAnalysis.truncated, false);
  } finally { releaseAll([first, second, male, female]); }
});


test('separate registration-pin plate is not collision-tested against the frame at assembly coordinates', async () => {
  await getRuntime();
  const formed = cubeOnBed([20, 15, 4]);
  const male = cubeOnBed([25, 20, 12]);
  const female = cubeOnBed([25, 20, 10]);
  const frame = cubeOnBed([12, 12, 5]);
  const pins = cubeOnBed([4, 4, 4], 2, 2, 0); // Deliberately overlaps the frame in assembly coordinates.
  const colourBody = cubeOnBed([5, 5, 3], 15, 0, 0);
  try {
    const result = inspectPhysicalManufacturingPreflight(runtime, workflow({
      formed: [{ id: 'a', name: 'Pressed part', solid: formed }], male, female, frame,
      components: [{ id: 'colour', name: 'Colour region', solid: colourBody }], loosePins: pins,
      project: { metadata: { rasterLabelPartition: true, regionsAreAreaDisjoint: true }, regions: [{ profile: 'flat' }] },
    }), {
      bedProfile: { ok: true, printer: 'Test printer', width: 220, depth: 220, printableHeight: 250 },
      exportKind: 'project-3mf',
    });
    assert.equal(result.ok, true, JSON.stringify(result.errors));
    assert.ok(result.parts.some((part) => part.id === 'registration-pins-print-part'));
    assert.ok(result.bed.plates.some((plate) => plate.group === 'matriz-macho'));
    assert.ok(result.bed.plates.some((plate) => plate.group === 'piezas-sueltas'));
    assert.equal(result.collisionAnalysis.collisions.length, 0);
  } finally { releaseAll([formed, male, female, frame, pins, colourBody]); }
});

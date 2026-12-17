import test from 'node:test';
import assert from 'node:assert/strict';
import { createProject, validateProject, normaliseChannelCount } from '../src/domain/project-schema.mjs';

const region = (id, x1, y1, x2, y2, channel = 0, color = '#5f927f') => ({
  id, name: id, color, channel, height: 2,
  contour: [[x1, y1], [x2, y1], [x2, y2], [x1, y2]],
});

test('supports monocolor and up to eight independent channels', () => {
  const project = createProject({ printMode: 'multicolor', channelCount: 8, regions: [region('a', -20, -10, 0, 10, 0), region('b', 0, -10, 20, 10, 7, '#b76554')] });
  assert.equal(validateProject(project).ok, true);
  assert.equal(normaliseChannelCount('monocolor', 8), 1);
  assert.equal(normaliseChannelCount('multicolor', 12), 8);
});

test('rejects regions with duplicated identifiers and invalid channels', () => {
  const project = createProject({ channelCount: 2, regions: [region('same', -20, -10, -5, 10), region('same', 5, -10, 20, 10, 4)] });
  const validation = validateProject(project);
  assert.equal(validation.ok, false);
  assert.ok(validation.errors.some((entry) => entry.code === 'REGION_ID_MISSING_OR_DUPLICATE'));
  assert.ok(validation.errors.some((entry) => entry.code === 'REGION_CHANNEL_OUT_OF_RANGE'));
});

test('rejects unsupported print modes and out-of-range plate dimensions', () => {
  const project = createProject({ printMode: 'unsupported', plate: { width: 5 } });
  const validation = validateProject(project);
  assert.equal(validation.ok, false);
  assert.ok(validation.errors.some((entry) => entry.code === 'INVALID_PRINT_MODE'));
  assert.ok(validation.errors.some((entry) => entry.code === 'PLATE_DIMENSION_OUT_OF_RANGE'));
});


test('validates the configured radial clearance for threaded bosses', () => {
  const project = createProject({ tooling: { screwThreadClearance: 0.18 } });
  assert.equal(validateProject(project).ok, true);
  project.tooling.screwThreadClearance = 0.31;
  assert.ok(validateProject(project).errors.some((entry) => entry.path === 'tooling.screwThreadClearance'));
  project.tooling.screwThreadClearance = -0.01;
  assert.ok(validateProject(project).errors.some((entry) => entry.path === 'tooling.screwThreadClearance'));
});

test('rejects a thread depth that leaves an unsafe thin core after clearance is applied', () => {
  const project = createProject({ tooling: { screwThreadDepth: 1.2, screwThreadClearance: 0 } });
  assert.ok(validateProject(project).errors.some((entry) => entry.code === 'TOOLING_THREAD_CORE_TOO_THIN'));
});

test('rejects non-finite and out-of-range outer contour coordinates at schema boundary', async () => {
  const project = createProject({ regions: [region('bad-point', -10, -10, 10, 10)] });
  project.regions[0].contour[1][0] = Number.NaN;
  const validation = validateProject(project);
  assert.ok(validation.errors.some((entry) => entry.code === 'REGION_CONTOUR_POINT_INVALID'));

  project.regions[0].contour[1][0] = 10001;
  assert.ok(validateProject(project).errors.some((entry) => entry.code === 'REGION_COORDINATE_OUT_OF_RANGE'));
});

test('rejects malformed hole points and excessive region/contour collections before deep traversal', async () => {
  const project = createProject({ regions: [region('with-hole', -10, -10, 10, 10)] });
  project.regions[0].holes = [[[1, 1], [2, Number.POSITIVE_INFINITY], [3, 3]]];
  assert.ok(validateProject(project).errors.some((entry) => entry.code === 'REGION_HOLE_POINT_INVALID'));

  const tooManyRegions = createProject({ regions: new Array(100_001).fill(null) });
  assert.ok(validateProject(tooManyRegions).errors.some((entry) => entry.code === 'PROJECT_REGION_COUNT_TOO_LARGE'));

  const tooManyPoints = createProject({ regions: [{ ...region('large', 0, 0, 1, 1), contour: new Array(1_000_001).fill([0, 0]) }] });
  assert.ok(validateProject(tooManyPoints).errors.some((entry) => entry.code === 'REGION_CONTOUR_TOO_LARGE'));
});

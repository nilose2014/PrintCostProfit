import test from 'node:test';
import assert from 'node:assert/strict';
import { createProject } from '../src/domain/project-schema.mjs';
import { inspectManufacturingReadiness } from '../src/validation/manufacturing-checks.mjs';

const makeProject = (overrides = {}) => createProject({
  plate: { width: 60, depth: 40, thickness: 1.6 },
  regions: [{ id: 'main', name: 'Main', color: '#6f9b89', channel: 0, height: 2, contour: [[-20, -12], [20, -12], [20, 12], [-20, 12]] }],
  ...overrides,
});

test('manufacturing summary reports active colour channels and print mode', () => {
  const project = makeProject({
    channelCount: 8,
    regions: [
      { id: 'one', color: '#6f9b89', channel: 0, height: 1, contour: [[-20, -12], [-2, -12], [-2, 12], [-20, 12]] },
      { id: 'eight', color: '#9f5952', channel: 7, height: 2, contour: [[2, -12], [20, -12], [20, 12], [2, 12]] },
    ],
  });
  const result = inspectManufacturingReadiness(project);
  assert.equal(result.ok, true);
  assert.equal(result.summary.printMode, 'multicolor');
  assert.deepEqual(result.summary.channelsUsed, [1, 8]);
});

test('warns about unusually low release clearance', () => {
  const result = inspectManufacturingReadiness(makeProject({ tooling: { clearance: 0.08 } }));
  assert.equal(result.ok, true);
  assert.ok(result.warnings.some((item) => item.code === 'LOW_RELEASE_CLEARANCE'));
});

test('rejects a region whose hole leaves the plate contour', () => {
  const project = makeProject({ regions: [{
    id: 'frame', color: '#6f9b89', channel: 0, height: 2,
    contour: [[-20, -12], [20, -12], [20, 12], [-20, 12]],
    holes: [[[17, -3], [25, -3], [25, 3], [17, 3]]],
  }] });
  const result = inspectManufacturingReadiness(project);
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((item) => item.code === 'REGION_CONTOURS_INVALID' || item.code === 'REGION_CONTOUR_OUTSIDE_PLATE'));
});
test('raster pinch contour remains export-ready after EvenOdd reconstruction while reporting a warning', () => {
  const project = createProject({
    plate: { width: 60, depth: 40, thickness: 1.6 },
    metadata: { rasterLabelPartition: true },
    regions: [{
      id: 'raster-pinch', name: 'Raster pinch', color: '#6f9b89', channel: 0, height: 2,
      contour: [[-10,-10],[10,10],[-10,10],[10,-10]],
    }],
  });
  const result = inspectManufacturingReadiness(project);
  assert.equal(result.ok, true);
  assert.ok(result.warnings.some((item) => item.code === 'REGION_SELF_INTERSECTION' && item.repair === 'manifold-even-odd'));
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { inspectManufacturingIntegrity } from '../src/automatic/manufacturing-integrity.mjs';
const goodProject={plate:{width:50,depth:40,thickness:1.6},regions:[{id:'a',contour:[[0,0],[20,0],[20,10],[0,10]],height:2.4,topScale:1,holes:[]}]};
test('integrity report accepts basic valid region and plate',()=>{const r=inspectManufacturingIntegrity(goodProject);assert.equal(r.ok,true);assert.equal(r.readyForExport,true);assert.equal(r.summary.regionCount,1);});
test('integrity detects duplicate ids and invalid outer contour',()=>{const p={...goodProject,regions:[{id:'x',contour:[[0,0],[0,0]],height:1,topScale:1},{id:'x',contour:[[0,0],[1,0],[0,1]],height:1,topScale:1}]};const r=inspectManufacturingIntegrity(p);assert.equal(r.ok,false);assert.ok(r.errors.some(x=>x.code==='DUPLICATE_REGION_ID'));assert.ok(r.errors.some(x=>x.code==='RING_TOO_FEW_POINTS'));});
test('integrity reports small features and low relief as warnings',()=>{const p={...goodProject,regions:[{id:'tiny',contour:[[0,0],[0.5,0],[0.5,0.5],[0,0.5]],height:0.2,topScale:1}]};const r=inspectManufacturingIntegrity(p,{minimumWallMm:2,minimumReliefMm:0.8});assert.ok(r.warnings.some(x=>x.code==='REGION_FEATURE_BELOW_MINIMUM'));assert.ok(r.warnings.some(x=>x.code==='RELIEF_BELOW_MINIMUM'));});
test('integrity rejects non-positive plate dimensions',()=>{const r=inspectManufacturingIntegrity({...goodProject,plate:{width:0,depth:40,thickness:1}});assert.ok(r.errors.some(x=>x.code==='PLATE_DIMENSIONS_INVALID'));});
test('integrity detects a self-intersecting outer contour as a blocking topology error', () => {
  const project = { ...goodProject, regions: [{ id: 'bowtie', contour: [[-5,-5],[5,5],[-5,5],[5,-5]], height: 2.4, topScale: 1 }] };
  const report = inspectManufacturingIntegrity(project);
  assert.equal(report.ok, false);
  assert.ok(report.errors.some((issue) => issue.code === 'RING_SELF_INTERSECTION'));
  assert.equal(report.topology.selfIntersections, 1);
});
test('integrity blocks holes outside the parent contour', () => {
  const project = { ...goodProject, regions: [{ id: 'with-hole', contour: [[-5,-5],[5,-5],[5,5],[-5,5]], holes: [[[8,8],[9,8],[9,9],[8,9]]], height: 2.4, topScale: 1 }] };
  const report = inspectManufacturingIntegrity(project);
  assert.ok(report.errors.some((issue) => issue.code === 'HOLE_OUTSIDE_OUTER_CONTOUR'));
  assert.equal(report.topology.holesOutside, 1);
});
test('integrity warns about overlapping colour bodies but accepts shared boundaries', () => {
  const overlapping = { ...goodProject, regions: [
    { id: 'a', contour: [[-10,-5],[2,-5],[2,5],[-10,5]], height: 2.4, topScale: 1 },
    { id: 'b', contour: [[0,-5],[10,-5],[10,5],[0,5]], height: 2.4, topScale: 1 },
  ] };
  const report = inspectManufacturingIntegrity(overlapping);
  assert.ok(report.warnings.some((issue) => issue.code === 'REGIONS_OVERLAP'));
  assert.equal(report.topology.overlappingRegionPairs, 1);
  const adjacent = { ...goodProject, regions: [
    { id: 'left', contour: [[-10,-5],[0,-5],[0,5],[-10,5]], height: 2.4, topScale: 1 },
    { id: 'right', contour: [[0,-5],[10,-5],[10,5],[0,5]], height: 2.4, topScale: 1 },
  ] };
  assert.equal(inspectManufacturingIntegrity(adjacent).topology.overlappingRegionPairs, 0);
});
test('integrity blocks regions outside the manufacturing plate', () => {
  const project = { ...goodProject, regions: [{ id: 'outside', contour: [[-30,-5],[-20,-5],[-20,5],[-30,5]], height: 2.4, topScale: 1 }] };
  const report = inspectManufacturingIntegrity(project);
  assert.ok(report.errors.some((issue) => issue.code === 'REGION_OUTSIDE_PLATE'));
  assert.equal(report.topology.regionsOutsidePlate, 1);
});
test('integrity incorporates approximate release warnings without falsely blocking export', () => {
  const releaseAnalysis = {
    summary: { recommendedAxis: '+Z', confidence: 'medium', undercutAreaPercent: 2.5, lowDraftAreaPercent: 8.2, undercutFaces: 3, lowDraftFaces: 12 },
    warnings: [{ code: 'TOOL_RELEASE_UNDERCUT', level: 'error', count: 3, areaPercent: 2.5 }],
  };
  const report = inspectManufacturingIntegrity(goodProject, { releaseAnalysis });
  assert.equal(report.ok, true);
  assert.equal(report.release.recommendedAxis, '+Z');
  assert.ok(report.warnings.some((issue) => issue.code === 'TOOL_RELEASE_UNDERCUT'));
});
test('raster self-intersections repaired by Manifold EvenOdd remain visible warnings instead of blocking export', () => {
  const project = {
    ...goodProject,
    metadata: { rasterLabelPartition: true },
    regions: [{ id: 'raster-pinch', contour: [[-5,-5],[5,5],[-5,5],[5,-5]], height: 2.4, topScale: 1, holes: [] }],
  };
  const report = inspectManufacturingIntegrity(project);
  assert.equal(report.ok, true);
  assert.equal(report.readyForExport, true);
  assert.equal(report.topology.selfIntersections, 1);
  assert.ok(report.warnings.some((issue) => issue.code === 'RING_SELF_INTERSECTION' && issue.repair === 'manifold-even-odd'));
});


test('manufacturing integrity spatially filters hundreds of disjoint raster cut-outs', () => {
  const holes = Array.from({ length: 250 }, (_, index) => {
    const x = -490 + (index % 25) * 40;
    const y = -490 + Math.floor(index / 25) * 40;
    return [[x, y], [x + 2, y], [x + 2, y + 2], [x, y + 2]];
  });
  const report = inspectManufacturingIntegrity({
    plate: { width: 1200, depth: 1200, thickness: 4 },
    metadata: { rasterLabelPartition: true },
    regions: [{ id: 'many-holes', contour: [[-500,-500],[500,-500],[500,500],[-500,500]], holes, height: 2.4, topScale: 0.96 }],
  });
  assert.equal(report.readyForExport, true);
  assert.equal(report.topology.overlappingHolePairs, 0);
});

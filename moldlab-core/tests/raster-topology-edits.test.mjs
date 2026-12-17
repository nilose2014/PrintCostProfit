import test from 'node:test';
import assert from 'node:assert/strict';
import { loadManifoldRuntime } from '../src/geometry/manifold-runtime.mjs';
import { applyRasterTopologyEdit } from '../src/automatic/raster-topology-edits.mjs';

let runtime;
async function wasm() { return runtime ??= await loadManifoldRuntime(); }
const rect = (x0, y0, x1, y1) => [[x0,y0],[x1,y0],[x1,y1],[x0,y1]];
const ringArea = (ring) => ring.reduce((sum, point, index) => {
  const next = ring[(index + 1) % ring.length];
  return sum + point[0] * next[1] - next[0] * point[1];
}, 0) / 2;
function makeAnalysis(regions, width = 40, height = 30) {
  return {
    schema: 'pcp-moldlab-image-analysis-2.5.1', width, height,
    palette: [{ index: 0, color: '#CC3300', rgb: [204,51,0], pixels: 500, percent: 100 }],
    regions: regions.map((contoursPixel, index) => ({
      id: `region-${index + 1}`, paletteIndex: 0, color: '#CC3300',
      areaPixels: 100, areaPercent: 10, perimeterPixels: 40,
      bounds: { x: 0, y: 0, width: 10, height: 10 }, centroid: { x: 5, y: 5 }, contoursPixel,
    })),
    summary: { validPixels: 1000, regionCount: regions.length, colorCount: 1, coveredPercent: 10 },
  };
}

test('split divides a raster region into real independent Manifold contours and preserves its area', async () => {
  const analysis = makeAnalysis([[rect(0,0,20,20)]]);
  const result = applyRasterTopologyEdit(await wasm(), analysis, { type: 'split', regionId: 'region-1', axis: 'vertical', ratio: 0.5 });
  assert.equal(result.analysis.regions.length, 2);
  assert.notEqual(result.analysis.regions[0].id, result.analysis.regions[1].id);
  assert.equal(result.operation.createdRegionIds.length, 2);
  const areas = result.analysis.regions.map((region) => region.contoursPixel.reduce((sum, ring) => sum + ringArea(ring), 0));
  assert.ok(Math.abs(areas.reduce((sum, value) => sum + value, 0) - 400) < 1e-4);
  assert.equal(result.analysis.summary.regionCount, 2);
  assert.ok(result.analysis.regions.every((region) => result.sourceMap[region.id] === 'region-1'));
});

test('split preserves holes and splits filled area rather than the contour bounding rectangle', async () => {
  const analysis = makeAnalysis([[rect(0,0,20,20), rect(5,5,15,15)]]);
  const result = applyRasterTopologyEdit(await wasm(), analysis, { type: 'split', regionId: 'region-1', axis: 'vertical', ratio: 0.5 });
  assert.equal(result.analysis.regions.length, 2);
  const areas = result.analysis.regions.map((region) => region.contoursPixel.reduce((sum, ring) => sum + ringArea(ring), 0));
  assert.ok(Math.abs(areas.reduce((sum, value) => sum + value, 0) - 300) < 1e-4);
  assert.ok(result.analysis.regions.every((region) => region.contoursPixel.length >= 1));
});

test('merge unions touching regions into one region and preserves union area', async () => {
  const analysis = makeAnalysis([ [rect(0,0,10,10)], [rect(10,0,20,10)] ]);
  const result = applyRasterTopologyEdit(await wasm(), analysis, { type: 'merge', regionIds: ['region-1','region-2'] });
  assert.equal(result.analysis.regions.length, 1);
  const area = result.analysis.regions[0].contoursPixel.reduce((sum, ring) => sum + ringArea(ring), 0);
  assert.ok(Math.abs(area - 200) < 1e-4);
  assert.equal(result.operation.sourceRegionIds.length, 2);
});

test('merge rejects disconnected regions rather than falsely reporting one connected region', async () => {
  const analysis = makeAnalysis([ [rect(0,0,10,10)], [rect(20,0,30,10)] ]);
  assert.throws(() => applyRasterTopologyEdit(runtime, analysis, { type: 'merge', regionIds: ['region-1','region-2'] }), /única superficie conectada/);
});

test('topology edit validates operation, source region and split ratio', async () => {
  const analysis = makeAnalysis([[rect(0,0,20,20)]]);
  const manifold = await wasm();
  assert.throws(() => applyRasterTopologyEdit(manifold, analysis, { type: 'scale' }), /no admitida/);
  assert.throws(() => applyRasterTopologyEdit(manifold, analysis, { type: 'split', regionId: 'missing', ratio: 0.5 }), /No existe la región/);
  assert.throws(() => applyRasterTopologyEdit(manifold, analysis, { type: 'split', regionId: 'region-1', ratio: 1.2 }), /entre 0,1 y 0,9/);
});

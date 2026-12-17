import test from 'node:test';
import assert from 'node:assert/strict';
import { applyRasterRegionEdits } from '../src/automatic/raster-region-edits.mjs';

const ring = [[0, 0], [8, 0], [8, 8], [0, 8]];
const analysis = {
  schema: 'pcp-moldlab-image-analysis-2.5.1', width: 20, height: 10,
  palette: [
    { index: 0, color: '#D02020', rgb: [208, 32, 32], pixels: 64 },
    { index: 1, color: '#2040D0', rgb: [32, 64, 208], pixels: 64 },
  ],
  regions: [
    { id: 'r1', paletteIndex: 0, color: '#D02020', areaPixels: 64, contoursPixel: [ring] },
    { id: 'r2', paletteIndex: 1, color: '#2040D0', areaPixels: 64, contoursPixel: [ring] },
  ],
  summary: { regionCount: 2, colorCount: 2 },
};

test('manual region edits assign independent heights, names and detected palette colours without mutating source analysis', () => {
  const result = applyRasterRegionEdits(analysis, {
    r1: { enabled: true, heightMm: 1.1, name: 'Lower detail', paletteIndex: 1 },
    r2: { enabled: true, heightMm: 4.7, name: 'Upper detail', paletteIndex: 0 },
  });
  assert.deepEqual(result.regionHeightMm, { r1: 1.1, r2: 4.7 });
  assert.equal(result.analysis.regions[0].name, 'Lower detail');
  assert.equal(result.analysis.regions[0].color, '#2040D0');
  assert.equal(result.analysis.regions[0].paletteIndex, 1);
  assert.equal(result.analysis.regions[1].name, 'Upper detail');
  assert.equal(result.analysis.regions[1].color, '#D02020');
  assert.equal(result.summary.regionCount, 2);
  assert.equal(analysis.regions[0].name, undefined);
  assert.equal(analysis.regions[0].paletteIndex, 0);
});

test('excluded regions are removed from fabrication but remain in original analysis for later re-enabling', () => {
  const result = applyRasterRegionEdits(analysis, { r2: { enabled: false } });
  assert.deepEqual(result.analysis.regions.map((region) => region.id), ['r1']);
  assert.equal(result.summary.excludedRegionCount, 1);
  assert.equal(analysis.regions.length, 2);
});

test('region editing rejects empty projects, unknown ids, invalid heights, colours and malformed flags', () => {
  assert.throws(() => applyRasterRegionEdits(analysis, { r1: { enabled: false }, r2: { enabled: false } }), /At least one printable region/);
  assert.throws(() => applyRasterRegionEdits(analysis, { unknown: { heightMm: 2 } }), /Unknown raster region/);
  assert.throws(() => applyRasterRegionEdits(analysis, { r1: { heightMm: 0.2 } }), /between 0.4 and 60/);
  assert.throws(() => applyRasterRegionEdits(analysis, { r1: { paletteIndex: 4 } }), /does not exist/);
  assert.throws(() => applyRasterRegionEdits(analysis, { r1: { enabled: 'false' } }), /must be boolean/);
  assert.throws(() => applyRasterRegionEdits(analysis, { r1: { name: 'x'.repeat(81) } }), /at most 80 characters/);
});


test('manual region edits accept a validated custom HEX colour and add it to the active palette', () => {
  const result = applyRasterRegionEdits(analysis, { r1: { customColor: '#12ab34' } });
  assert.equal(result.analysis.regions[0].color, '#12AB34');
  assert.equal(result.analysis.palette[result.analysis.regions[0].paletteIndex].color, '#12AB34');
  assert.deepEqual(result.analysis.palette[result.analysis.regions[0].paletteIndex].rgb, [18, 171, 52]);
  assert.throws(() => applyRasterRegionEdits(analysis, { r1: { customColor: 'red' } }), /hexadecimal de seis dígitos/);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { inspectRasterManufacturingQuality } from '../src/automatic/raster-quality-report.mjs';

test('raster quality report identifies micro features and over-limit source palette', () => {
  const analysis = {
    width: 100, height: 100,
    palette: [{ color: '#111111' }, { color: '#eeeeee' }, { color: '#ff0000' }, { color: '#00ff00' }, { color: '#0000ff' }],
    regions: [
      { id: 'normal', color: '#111111', areaPixels: 3000, bounds: { width: 50, height: 50 } },
      { id: 'micro', color: '#ff0000', areaPixels: 3, bounds: { width: 2, height: 2 } },
    ],
    summary: { coveredPercent: 85, discardedRegions: 2 },
  };
  const report = inspectRasterManufacturingQuality(analysis, { printMode: 'multicolor', channelCount: 2, regions: [{ id: 'normal' }, { id: 'micro' }] }, { mmPerPixel: 0.5, nozzleWidthMm: 0.4, maxColorChannels: 4 });
  const codes = new Set(report.warnings.map((warning) => warning.code));
  assert.equal(report.ok, true);
  assert.ok(codes.has('RASTER_DETAILS_BELOW_NOZZLE'));
  assert.ok(codes.has('RASTER_COMPONENTS_DISCARDED'));
  assert.ok(codes.has('RASTER_PALETTE_MERGED_TO_CHANNELS'));
  const invalidReport = inspectRasterManufacturingQuality(analysis, { printMode: 'multicolor', channelCount: 5, regions: [{ id: 'normal' }] }, { mmPerPixel: 0.5, nozzleWidthMm: 0.4, maxColorChannels: 4 });
  assert.ok(invalidReport.warnings.some((warning) => warning.code === 'RASTER_CHANNEL_LIMIT_EXCEEDED' && warning.level === 'error'));
});

test('raster quality report blocks a project without printable regions', () => {
  const report = inspectRasterManufacturingQuality({ width: 10, height: 10, palette: [], regions: [], summary: {} }, { printMode: 'monocolor', regions: [] });
  assert.equal(report.ok, false);
  assert.ok(report.errors.some((error) => error.code === 'RASTER_NO_PRINTABLE_REGIONS'));
});

test('raster quality report catches slender regions missed by bounding-box-only checks', () => {
  const analysis = {
    width: 120, height: 20,
    palette: [{ color: '#123456' }],
    regions: [{ id: 'strap', color: '#123456', areaPixels: 100, perimeterPixels: 250, bounds: { width: 100, height: 10 } }],
    summary: { coveredPercent: 100, discardedRegions: 0 },
  };
  const report = inspectRasterManufacturingQuality(analysis, { printMode: 'monocolor', channelCount: 1, regions: [{ id: 'strap' }] }, { mmPerPixel: 1, nozzleWidthMm: 0.4 });
  const detail = report.details[0];
  assert.equal(detail.perimeterMm, 250);
  assert.equal(detail.equivalentWidthMm, 0.8);
  assert.equal(detail.compactness, +(4 * Math.PI * 100 / 62500).toFixed(4));
  assert.equal(report.summary.narrowFeaturesToInspect, 1);
  assert.ok(report.warnings.some((warning) => warning.code === 'RASTER_NARROW_FEATURES'));
});

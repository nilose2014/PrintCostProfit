import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeRasterImage } from '../src/automatic/image-analysis.mjs';

function raster(width, height, pixelAt) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) data.set(pixelAt(x, y), (y * width + x) * 4);
  return data;
}

test('detects separate flat-colour regions and reports palette coverage', () => {
  const data = raster(8, 4, (x) => x < 4 ? [255, 0, 0, 255] : [0, 0, 255, 255]);
  const result = analyzeRasterImage({ data, width: 8, height: 4, maxColors: 4, minRegionPixels: 1 });
  assert.equal(result.summary.colorCount, 2);
  assert.equal(result.summary.regionCount, 2);
  assert.deepEqual(result.regions.map(x => x.areaPixels), [16, 16]);
  assert.deepEqual(result.regions[0].bounds, { x: 0, y: 0, width: 4, height: 4 });
});

test('merges sub-threshold disconnected islands into their surrounding transparency', () => {
  const data = raster(5, 3, (x, y) => (y === 1 && (x === 0 || x === 4)) ? [255, 0, 0, 255] : [0, 0, 0, 0]);
  const result = analyzeRasterImage({ data, width: 5, height: 3, maxColors: 1, minRegionPixels: 2 });
  assert.equal(result.summary.regionCount, 0);
  assert.equal(result.summary.discardedRegions, 0);
});

test('ignores transparent pixels and validates input dimensions', () => {
  const data = raster(2, 2, (x, y) => (x === 0 && y === 0) ? [10, 20, 30, 255] : [250, 0, 0, 0]);
  const result = analyzeRasterImage({ data, width: 2, height: 2, maxColors: 2, minRegionPixels: 1 });
  assert.equal(result.summary.validPixels, 1);
  assert.equal(result.summary.transparentPixels, 3);
  assert.throws(() => analyzeRasterImage({ data, width: 2, height: 3 }), /exactly width/);
  assert.throws(() => analyzeRasterImage({ data: new Uint8Array(4), width: 2, height: 2 }), /exactly width/);
});


test('removes border-connected white halo but keeps isolated white details inside the figure', () => {
  const data = raster(9, 9, (x, y) => {
    if (x === 0 || y === 0 || x === 8 || y === 8) return [255, 255, 255, 255];
    if (x >= 2 && x <= 6 && y >= 2 && y <= 6) {
      if (x === 4 && y === 4) return [255, 255, 255, 255]; // interior white detail
      return [120, 45, 20, 255];
    }
    return [0, 0, 0, 0];
  });
  const original = new Uint8ClampedArray(data);
  const result = analyzeRasterImage({ data, width: 9, height: 9, maxColors: 3, minRegionPixels: 1 });
  assert.equal(result.summary.removedWhiteBorderPixels, 32);
  assert.equal(result.summary.transparentPixels, 32 + 24);
  assert.ok(result.palette.some((entry) => entry.color === '#FFFFFF'));
  assert.deepEqual(data, original, 'analysis must not mutate the caller source bytes');
});

test('white border removal can be explicitly disabled for faithful raster analysis', () => {
  const data = raster(3, 3, () => [255, 255, 255, 255]);
  const result = analyzeRasterImage({ data, width: 3, height: 3, maxColors: 1, minRegionPixels: 1, removeWhiteBorder: false });
  assert.equal(result.summary.removedWhiteBorderPixels, 0);
  assert.equal(result.summary.validPixels, 9);
});

test('removes a detached thick white outline around a figure while keeping a small white detail', () => {
  const data = raster(15, 15, (x, y) => {
    if (x >= 3 && x <= 11 && y >= 3 && y <= 11 && (x === 3 || x === 11 || y === 3 || y === 11)) return [250, 250, 250, 255];
    if (x >= 4 && x <= 10 && y >= 4 && y <= 10) {
      if (x === 7 && y === 7) return [255, 255, 255, 255]; // tiny interior highlight
      return [120, 45, 20, 255];
    }
    return [0, 0, 0, 0];
  });
  const result = analyzeRasterImage({ data, width: 15, height: 15, maxColors: 4, minRegionPixels: 1 });
  assert.ok(result.summary.removedWhiteBorderPixels >= 32, 'detached white outline should be removed');
  assert.ok(result.palette.some((entry) => entry.color === '#FFFFFF'), 'small interior white detail should be retained');
});

test('removes a fine detached halo below the former size threshold without removing a solid ivory garment', () => {
  const data = raster(512, 512, (x, y) => {
    if (x >= 210 && x <= 289 && y >= 210 && y <= 289 && (x === 210 || x === 289 || y === 210 || y === 289)) return [250, 250, 250, 255];
    if (x >= 215 && x <= 284 && y >= 215 && y <= 284) {
      if (x >= 240 && x <= 255 && y >= 238 && y <= 270) return [255, 255, 255, 255];
      return [112, 43, 22, 255];
    }
    return [0, 0, 0, 0];
  });
  const result = analyzeRasterImage({ data, width: 512, height: 512, maxColors: 3, minRegionPixels: 1 });
  assert.equal(result.summary.removedWhiteBorderPixels, 316, 'the thin outline should be removed even though it is below 0.2% of the canvas');
  assert.ok(result.palette.some((entry) => entry.color === '#FFFFFF'), 'solid internal ivory details must remain in the palette');
  assert.ok(result.regions.some((region) => region.color === '#FFFFFF'), 'the ivory garment must still form a region');
});


test('automatic worker defaults to retaining one-pixel micro-regions', async () => {
  const fs = await import('node:fs/promises');
  const worker = await fs.readFile(new URL('../src/automatic/automatic-thermoform.worker.mjs', import.meta.url), 'utf8');
  assert.match(worker, /minRegionPixels: payload\.minRegionPixels \?\? 1/);
  assert.match(worker, /minStripWidthPixels: payload\.minStripWidthPixels \?\? 0/);
  const workspace = await fs.readFile(new URL('../../moldlab-workspace/thermoform-workspace.mjs', import.meta.url), 'utf8');
  assert.ok(workspace.includes('Math.min(6, Math.sqrt(MAX_PIXELS / (bitmap.width * bitmap.height)), MAX_IMAGE_SIDE / Math.max(bitmap.width, bitmap.height))'));
  assert.ok(workspace.includes('analysisFactor: Math.max(1, Number(analysisFactor) || 1)'));
  assert.ok(workspace.includes('const minRegionPixels = Math.max(1, Math.round(4 / (mmPerPixel * mmPerPixel)))'));
  assert.ok(workspace.includes('const minStripWidthPixels = 1.3 * Math.max(1, source.analysisFactor || 1)'));
});

test('small raster speckles are merged into their most common neighbouring colour', () => {
  const width = 9, height = 9;
  const data = new Uint8ClampedArray(width * height * 4);
  for (let index = 0; index < width * height; index += 1) data.set([220, 30, 30, 255], index * 4);
  data.set([20, 40, 220, 255], (4 * width + 4) * 4);
  const result = analyzeRasterImage({ data, width, height, maxColors: 2, minRegionPixels: 12, removeWhiteBorder: false });
  assert.equal(result.summary.regionCount, 1);
  assert.equal(result.regions[0].color, '#DC1E1E');
});


test('MoldLab 1 mm² speck cleanup merges a new-image micro-island', () => {
  const width = 300, height = 300;
  const data = raster(width, height, (x, y) => {
    if (x >= 145 && x < 150 && y >= 145 && y < 150) return [20, 40, 220, 255];
    return [220, 30, 30, 255];
  });
  const result = analyzeRasterImage({
    data, width, height, maxColors: 2, minRegionPixels: 56,
    minStripWidthPixels: 0.8, removeWhiteBorder: false,
  });
  assert.equal(result.summary.regionCount, 1);
  assert.equal(result.regions[0].color, '#DC1E1E');
});

test('removes narrow transition strips using the source-image width criterion', () => {
  const width = 80, height = 60;
  const data = raster(width, height, (x) => x === 39
    ? [80, 80, 80, 255] : x < 39 ? [220, 30, 30, 255] : [20, 40, 220, 255]);
  const result = analyzeRasterImage({
    data, width, height, maxColors: 3, minRegionPixels: 1,
    minStripWidthPixels: 1.3, removeWhiteBorder: false,
  });
  assert.equal(result.summary.regionCount, 2);
  assert.ok(result.regions.every((region) => region.color !== '#505050'));
});


test('strong automatic mould cleanup removes tiny islands and sub-1.3-pixel strips while preserving broad contours', () => {
  const width = 120, height = 100;
  const data = raster(width, height, (x, y) => {
    if (x >= 38 && x < 82 && y >= 28 && y < 72) return [20, 40, 220, 255]; // broad intentional detail
    if (x >= 12 && x < 13 && y >= 15 && y < 85) return [20, 40, 220, 255]; // one-pixel scratch
    if (x >= 95 && x < 98 && y >= 45 && y < 48) return [20, 40, 220, 255]; // tiny speck
    return [220, 30, 30, 255];
  });
  const result = analyzeRasterImage({
    data, width, height, maxColors: 2, minRegionPixels: 40,
    minStripWidthPixels: 1.3, removeWhiteBorder: false,
  });
  assert.equal(result.summary.regionCount, 2);
  const intentional = result.regions.filter((region) => region.color === '#1428DC');
  assert.equal(intentional.length, 1);
  assert.ok(intentional[0].areaPixels > 1500, 'the large intentional contour must remain');
});

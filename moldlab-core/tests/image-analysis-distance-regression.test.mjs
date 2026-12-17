import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeRasterImage } from '../src/automatic/image-analysis.mjs';

test('raster analysis uses the shared squared RGB metric for palette assignment and island cleanup', () => {
  const width = 8;
  const height = 4;
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const red = x < 4;
      data.set(red ? [255, 0, 0, 255] : [0, 0, 255, 255], (y * width + x) * 4);
    }
  }

  const result = analyzeRasterImage({
    data,
    width,
    height,
    maxColors: 4,
    minRegionPixels: 1,
    removeWhiteBorder: false,
  });

  assert.equal(result.summary.colorCount, 2);
  assert.equal(result.summary.regionCount, 2);
  assert.deepEqual(result.regions.map((region) => region.areaPixels), [16, 16]);
  assert.deepEqual(result.regions[0].bounds, { x: 0, y: 0, width: 4, height: 4 });
});

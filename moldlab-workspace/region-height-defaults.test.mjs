import test from 'node:test';
import assert from 'node:assert/strict';
import { buildClassicRegionHeightMap } from './region-height-defaults.mjs';

test('classic height hints rank combined visible area, not palette order', () => {
  const regions = [
    { id: 'a', paletteIndex: 0, areaPixels: 40 },
    { id: 'b', paletteIndex: 1, areaPixels: 120 },
    { id: 'c', paletteIndex: 0, areaPixels: 60 },
    { id: 'd', paletteIndex: 2, areaPixels: 20 },
  ];
  const heights = buildClassicRegionHeightMap({ regions, palette: [{ color: '#AA0000' }, { color: '#00AA00' }, { color: '#0000AA' }], reliefMinHeightMm: 1, reliefMaxHeightMm: 3, fallbackHeightMm: 2.4 });
  assert.equal(heights.a, 2);
  assert.equal(heights.c, 2);
  assert.equal(heights.b, 1);
  assert.equal(heights.d, 3);
});

test('classic heights respect region recolouring, custom colours and excluded regions', () => {
  const regions = [
    { id: 'a', paletteIndex: 0, areaPixels: 100 },
    { id: 'b', paletteIndex: 1, areaPixels: 80 },
    { id: 'c', paletteIndex: 1, areaPixels: 50 },
    { id: 'd', paletteIndex: 2, areaPixels: 1000 },
  ];
  const edits = {
    a: { paletteIndex: 1 },
    b: { customColor: '#112233' },
    c: { paletteIndex: 0 },
    d: { enabled: false },
  };
  const heights = buildClassicRegionHeightMap({
    regions,
    palette: [{ color: '#AA0000' }, { color: '#00AA00' }, { color: '#0000AA' }],
    edits,
    reliefMinHeightMm: 1.2,
    reliefMaxHeightMm: 3.2,
    fallbackHeightMm: 2.4,
  });
  assert.equal(heights.a, 1.2);
  assert.equal(heights.b, 2.2);
  assert.equal(heights.c, 3.2);
  assert.equal(Object.hasOwn(heights, 'd'), false);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { imageDataToDesignElements } from '../src/editor/design-image-import.mjs';
import { normaliseDesignElements } from '../src/editor/design-document.mjs';
import { disenoASVG } from '../src/editor/design-svg.mjs';
import { resizeDesignElement } from '../src/editor/design-editor-geometry.mjs';

function sampleImage(width = 48, height = 32) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const index = (y * width + x) * 4;
    const quadrant = (x < width / 2 ? 0 : 1) + (y < height / 2 ? 0 : 2);
    const colours = [[238, 70, 50], [30, 115, 190], [245, 190, 45], [38, 145, 95]];
    const pixel = colours[quadrant];
    data[index] = pixel[0]; data[index + 1] = pixel[1]; data[index + 2] = pixel[2];
    data[index + 3] = (x < 3 && y < 3) ? 0 : 255;
  }
  return { width, height, data };
}

test('local raster becomes editable same-colour vector layers with physical dimensions', () => {
  const result = imageDataToDesignElements(sampleImage(), { colours: 4, widthMm: 40, maxHeightMm: 80, x: 7, y: -4 });
  assert.ok(result.elements.length >= 3);
  assert.ok(result.elements.every((element) => element.tipo === 'trazo' && element.anillos.length > 0));
  assert.ok(result.elements.every((element) => element.x === 7 && element.y === -4));
  assert.ok(result.widthMm <= 40.001 && result.heightMm <= 80.001);
  assert.ok(new Set(result.elements.map((element) => element.color)).size >= 3);
  const normalised = normaliseDesignElements(result.elements);
  assert.equal(normalised.length, result.elements.length);
  const svg = disenoASVG(normalised);
  assert.ok(svg.texto && svg.elementos >= 3);
});

test('portrait image is reduced to the requested maximum physical height without distorting its aspect ratio', () => {
  const result = imageDataToDesignElements(sampleImage(20, 60), { colours: 4, widthMm: 80, maxHeightMm: 30 });
  assert.ok(result.heightMm <= 30.001);
  assert.ok(result.widthMm < 80);
  assert.ok(Math.abs(result.widthMm / result.heightMm - 1 / 3) < 0.02);
});

test('vector image layers retain editable compound contours when resized', () => {
  const result = imageDataToDesignElements(sampleImage(), { colours: 4, widthMm: 40, maxHeightMm: 80 });
  const element = structuredClone(result.elements[0]);
  const original = structuredClone(element);
  const allPoints = original.anillos.flat();
  const width = Math.max(...allPoints.map((point) => point[0])) - Math.min(...allPoints.map((point) => point[0]));
  const height = Math.max(...allPoints.map((point) => point[1])) - Math.min(...allPoints.map((point) => point[1]));
  const firstPoint = original.anillos[0][0];
  resizeDesignElement(element, original, { w: width, h: height }, { sx: 1, sy: 1 }, width, height, false);
  assert.equal(element.anillos.reduce((count, ring) => count + ring.length, 0), original.anillos.reduce((count, ring) => count + ring.length, 0));
  assert.deepEqual(element.anillos[0][0], [Math.round(firstPoint[0] * 1.5 * 100) / 100, Math.round(firstPoint[1] * 1.5 * 100) / 100]);
  assert.ok(element.x !== original.x || element.y !== original.y, 'resize keeps the opposite anchor fixed');
});

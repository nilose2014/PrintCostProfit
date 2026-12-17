import test from 'node:test';
import assert from 'node:assert/strict';
import { loadManifoldRuntime } from '../src/geometry/manifold-runtime.mjs';
import { buildThermoformRasterEditorMap, rebuildThermoformRasterEditorMap } from '../src/integration/thermoform-raster-editor-bridge.mjs';

let runtimePromise;
const runtime = () => (runtimePromise ??= loadManifoldRuntime());

function labelMap(width, height, fn, colourCount = 2) {
  const n = width * height, etq = new Int16Array(n), par = new Int16Array(n).fill(-2), fr = new Float32Array(n);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) etq[y * width + x] = fn(x, y);
  return { etq, par, fr, w: width, h: height, ancho: width, nivel: 4, colores: Array.from({ length: colourCount }, (_, i) => ['#ff0000', '#0000ff', '#00aa00', '#ffaa00'][i]) };
}

test('Thermoform raster image map now uses native MoldLab contours and shared edges', async () => {
  const input = labelMap(20, 10, (x) => x < 10 ? 0 : 1);
  const result = await buildThermoformRasterEditorMap(await runtime(), input);
  assert.equal(result.motor.id, 'moldlab-core');
  assert.equal(result.motor.version, '2.63.0');
  assert.equal(result.motor.input, 'thermoform-raster-editor-map');
  assert.equal(result.map.engine, 'moldlab-core');
  assert.equal(result.regions.length, 2);
  assert.deepEqual(result.regions.map((region) => Math.round(region.area)), [100, 100]);
  assert.equal(result.motor.metadata.topologyInconsistencies, 0);
  assert.ok(result.motor.metadata.sharedEdges >= 1);
});

test('Native raster map preserves transparent interior cut-outs and disconnected same-colour islands', async () => {
  const input = labelMap(20, 20, (x, y) => {
    if (x >= 6 && x < 14 && y >= 6 && y < 14) return -1;
    if (x < 3 && y < 3) return 1;
    return 0;
  });
  const result = await buildThermoformRasterEditorMap(await runtime(), input);
  assert.equal(result.supported, true);
  assert.equal(result.motor.id, 'moldlab-core');
  assert.ok(result.regions[0].poligonos.length >= 2, 'outer colour ring plus inner cut-out should be retained');
  assert.ok(result.regions[1].poligonos.length >= 1, 'second colour island should be kept');
  assert.equal(result.motor.metadata.topologyInconsistencies, 0);
});

test('Native raster editing supports target channels, stretching and borders', async () => {
  const base = await buildThermoformRasterEditorMap(await runtime(), labelMap(12, 8, (x) => x < 6 ? 0 : 1));
  assert.equal(base.supported, true);
  const edit = rebuildThermoformRasterEditorMap(await runtime(), base.map, {
    colourMap: [0, 2], colours: ['#00aa88', '#777777', '#ffcc00'], scaleY: 1.5,
    border: { width: 0.5, colourIndex: 0, direction: 'outside', holes: null },
  });
  assert.equal(edit.supported, true);
  assert.equal(edit.motor.input, 'thermoform-raster-editor-edit');
  assert.deepEqual(edit.regions.map((region) => region.color), ['#00aa88', '#777777', '#ffcc00']);
  assert.equal(edit.motor.metadata.targetChannels, 3);
  assert.equal(edit.motor.metadata.activeChannels, 2);
  assert.equal(edit.motor.metadata.scaleY, 1.5);
});

test('Raster bridge explicitly rejects unsafe dimensions and unsupported colour counts', async () => {
  assert.equal((await buildThermoformRasterEditorMap(await runtime(), { w: 0, h: 10, etq: [] })).reason, 'invalid-raster-dimensions');
  assert.equal((await buildThermoformRasterEditorMap(await runtime(), labelMap(5, 5, () => 0, 17))).reason, 'raster-colour-limit');
});

test('Native editor-map removes the detached near-white perimeter halo but preserves interior white clothing', async () => {
  const width = 512, height = 512;
  const etq = new Int16Array(width * height).fill(-1), par = new Int16Array(width * height).fill(-2), fr = new Float32Array(width * height);
  const set = (x, y, value) => { etq[y * width + x] = value; };
  // Thin detached white outline, intentionally smaller than the old 0.2% area threshold.
  for (let x = 210; x <= 289; x++) { set(x, 210, 0); set(x, 289, 0); }
  for (let y = 211; y < 289; y++) { set(210, y, 0); set(289, y, 0); }
  for (let y = 215; y <= 284; y++) for (let x = 215; x <= 284; x++) set(x, y, 1);
  // A solid white garment inside the brown figure must not be treated as a halo.
  for (let y = 238; y <= 270; y++) for (let x = 240; x <= 255; x++) set(x, y, 0);
  const result = await buildThermoformRasterEditorMap(await runtime(), {
    etq, par, fr, w: width, h: height, ancho: width, nivel: 0,
    colores: ['#FAFAFA', '#702B16'],
  });
  assert.equal(result.supported, true);
  assert.equal(result.motor.metadata.removedDetachedHaloPixels, 316);
  assert.ok(result.regions[0].area > 400, 'internal ivory garment remains a valid region');
  assert.ok(result.regions[1].area > result.regions[0].area, 'the brown subject remains the dominant body');
});

test('Native editor-map can preserve source-white borders when explicitly requested', async () => {
  const width = 64, height = 64;
  const etq = new Int16Array(width * height).fill(-1), par = new Int16Array(width * height).fill(-2), fr = new Float32Array(width * height);
  for (let x = 20; x <= 43; x++) { etq[20 * width + x] = 0; etq[43 * width + x] = 0; }
  for (let y = 21; y < 43; y++) { etq[y * width + 20] = 0; etq[y * width + 43] = 0; }
  for (let y = 23; y <= 40; y++) for (let x = 23; x <= 40; x++) etq[y * width + x] = 1;
  const result = await buildThermoformRasterEditorMap(await runtime(), {
    etq, par, fr, w: width, h: height, ancho: width, nivel: 0,
    colores: ['#FFFFFF', '#702B16'], removeWhiteHalo: false,
  });
  assert.equal(result.supported, true);
  assert.equal(result.motor.metadata.removedWhiteHaloPixels, 0);
  assert.ok(result.regions[0].area > 0);
});

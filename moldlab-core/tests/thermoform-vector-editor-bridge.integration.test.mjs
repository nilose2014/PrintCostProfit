import test from 'node:test';
import assert from 'node:assert/strict';
import { loadManifoldRuntime } from '../src/geometry/manifold-runtime.mjs';
import { buildThermoformSvgEditorMap, rebuildThermoformSvgEditorMap } from '../src/integration/thermoform-vector-editor-bridge.mjs';
import { readThermoformSvg } from '../src/vector/svg-import.mjs';

let runtimePromise;
const runtime = () => (runtimePromise ??= loadManifoldRuntime());

const twoColourSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="20mm" height="10mm" viewBox="0 0 20 10"><rect x="0" y="0" width="10" height="10" fill="#ff0000"/><rect x="10" y="0" width="10" height="10" fill="#0000ff"/></svg>`;
const nestedSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="20mm" height="20mm" viewBox="0 0 20 20"><rect x="0" y="0" width="20" height="20" fill="#ff0000"/><rect x="5" y="5" width="10" height="10" fill="#0000ff"/></svg>`;

test('Thermoform SVG import creates a native shared-boundary map with painted colour order', async () => {
  const rt = await runtime();
  const result = buildThermoformSvgEditorMap(rt, readThermoformSvg(twoColourSvg).formas);
  assert.equal(result.motor.id, 'moldlab-core');
  assert.equal(result.motor.version, '2.63.0');
  assert.equal(result.map.engine, 'moldlab-core');
  assert.equal(result.regions.length, 2);
  assert.deepEqual(result.regions.map((region) => region.color), ['#ff0000', '#0000ff']);
  assert.deepEqual(result.regions.map((region) => Math.round(region.area)), [100, 100]);
  assert.equal(result.motor.metadata.topologyInconsistencies, 0);
  assert.equal(result.motor.metadata.edgeConflicts, 0);
  assert.ok(result.motor.metadata.sharedEdges >= 1);
});

test('Native SVG editor keeps empty target channels and channel order after colour reassignment and stretch', async () => {
  const rt = await runtime();
  const base = buildThermoformSvgEditorMap(rt, readThermoformSvg(twoColourSvg).formas);
  const edited = rebuildThermoformSvgEditorMap(rt, base.map, {
    colourMap: [2, 0],
    colours: ['#00ff00', '#777777', '#ffcc00'],
    border: null,
    scaleY: 2,
  });
  assert.equal(edited.motor.id, 'moldlab-core');
  assert.equal(edited.motor.input, 'thermoform-svg-editor-edit');
  assert.deepEqual(edited.regions.map((region) => region.color), ['#00ff00', '#777777', '#ffcc00']);
  assert.deepEqual(edited.regions.map((region) => Math.round(region.area)), [200, 0, 200]);
  assert.deepEqual(edited.map.colores, ['__moldlab_channel_0__', '__moldlab_channel_1__', '__moldlab_channel_2__']);
  assert.equal(edited.motor.metadata.targetChannels, 3);
  assert.equal(edited.motor.metadata.activeChannels, 2);
});

test('Native SVG editor applies a uniform border while preserving a large interior cut-out', async () => {
  const rt = await runtime();
  const base = buildThermoformSvgEditorMap(rt, readThermoformSvg(nestedSvg).formas);
  assert.equal(base.motor.id, 'moldlab-core');
  assert.equal(base.regions.length, 2);
  const edited = rebuildThermoformSvgEditorMap(rt, base.map, {
    colourMap: [0, -1],
    colours: ['#00aa88'],
    border: { width: 1, colourIndex: 0, direction: 'outside', holes: { active: true, minimum: 2 } },
    scaleY: 1,
  });
  assert.equal(edited.motor.id, 'moldlab-core');
  assert.equal(edited.motor.metadata.borderWidth, 1);
  assert.ok(edited.regions[0].area > 400);
  assert.ok(edited.regions[0].poligonos.length >= 2, 'outer contour and inner opening should remain represented');
  assert.ok(Array.isArray(edited.dibujo) && edited.dibujo.length >= 2);
  assert.equal(edited.motor.metadata.topologyInconsistencies, 0);
});

test('Native SVG map bridge rejects empty and legacy input explicitly', async () => {
  const rt = await runtime();
  assert.deepEqual(buildThermoformSvgEditorMap(rt, []), { supported: false, reason: 'empty-svg-shapes' });
  assert.deepEqual(rebuildThermoformSvgEditorMap(rt, { nodos: [], fronteras: [], colores: [] }, { colourMap: [], colours: ['#fff'] }), { supported: false, reason: 'non-native-svg-map' });
});

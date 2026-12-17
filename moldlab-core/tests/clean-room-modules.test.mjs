import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  filamentColourSequence,
  collectPaletteFamilyCandidates,
  restorePaletteGroupSources,
} from '../src/editor/palette-operations.mjs';
import { publishDesignEditorMutation } from '../src/editor/design-editor-refresh.mjs';
import { euclideanDistance2D, distanceToSegment2D, midpoint2D, centerOfBounds2D } from '../src/analysis/point-metrics.mjs';
import {
  createViewerPresentationState,
  createAccessoryAnchorMarker,
  createAccessoryRotationControl,
  createDirectionalHandle,
  createThermoformSheetSurfaceMaterial,
  activateFinishedPartPreview,
} from '../src/viewer/interaction-primitives.mjs';

test('filament order contains only active root colour slots', () => {
  const palette = [
    { color: '#112233' },
    { color: '#445566', juntadoEn: 0 },
    { color: '#778899', quitado: true },
    { color: '#aabbcc', grupo: 'height-1' },
    { color: '#ddeeff' },
  ];
  assert.deepEqual(filamentColourSequence(palette), ['#112233', '#ddeeff']);
});

test('family candidates preserve source slots and reserve the border independently', () => {
  const palette = [{ color: '#111111' }, { color: '#222222' }, { color: '#333333', quitado: true }];
  const result = collectPaletteFamilyCandidates(palette, [{ parte: 12 }, { parte: 8 }], 1);
  assert.deepEqual(result.all, [
    { color: '#111111', area: 12, index: 0 },
    { color: '#222222', area: 8, index: 1 },
  ]);
  assert.deepEqual(result.excludingBorder, [{ color: '#111111', area: 12, index: 0 }]);
});

test('restoring a merged group restores both palette slots and raster overrides', () => {
  const palette = [{ color: '#111111' }, { color: '#111111', de: 0, juntadoEn: 0 }];
  const members = [{ c: palette[1], k: 1 }];
  const restored = restorePaletteGroupSources(palette, members, Int16Array.from([0, 1, 1, -1]));
  assert.equal(restored.palette[1].juntadoEn, 0);
  assert.deepEqual([...restored.overrides], [0, 0, 0, -1]);
  assert.notEqual(restored.palette, palette);
});

test('design editor mutation refreshes its flag, panel and canvas in order', () => {
  const calls = [];
  const editor = {
    cambiado: false,
    _pintarPanel() { calls.push('panel'); },
    pintar() { calls.push('canvas'); },
  };
  publishDesignEditorMutation(editor);
  assert.equal(editor.cambiado, true);
  assert.deepEqual(calls, ['panel', 'canvas']);
});

class MockVector3 { set(x, y, z) { Object.assign(this, { x, y, z }); } }
class MockGroup {
  constructor() { this.children = []; this.position = new MockVector3(); this.userData = {}; }
  add(...items) { this.children.push(...items); }
}
class MockGeometry { constructor(...args) { this.args = args; } }
class MockMaterial { constructor(options) { this.options = options; } }
class MockMesh {
  constructor(geometry, material) { this.geometry = geometry; this.material = material; this.position = new MockVector3(); this.rotation = {}; this.userData = {}; }
}
const THREE = {
  Group: MockGroup,
  Mesh: MockMesh,
  SphereGeometry: MockGeometry,
  CylinderGeometry: MockGeometry,
  ConeGeometry: MockGeometry,
  TorusGeometry: MockGeometry,
  MeshStandardMaterial: MockMaterial,
  DoubleSide: 'double-side',
};

test('viewer state and marker factories create independent editable objects', () => {
  const state = createViewerPresentationState();
  assert.equal(state.modo, 'prensada');
  assert.equal(state.flechas, false);
  const anchor = createAccessoryAnchorMarker(THREE, { x: 2, y: 3, z: 4, index: 7 });
  assert.deepEqual([anchor.position.x, anchor.position.y, anchor.position.z], [2, 3, 4]);
  assert.equal(anchor.userData.index, 7);
  const dial = createAccessoryRotationControl(THREE, {
    radius: 17, halfSweep: Math.PI / 4, origin: [4, 5], normal: [0, 1],
    angle: Math.PI / 6, index: 2, accessory: { tipo: 'rosca' }, height: 8,
  });
  assert.equal(dial.children.length, 2);
  assert.equal(dial.userData.role, 'accessory-rotation-control');
  const arrow = createDirectionalHandle(THREE, '#ff0000');
  assert.equal(arrow.children.length, 3);
  const sheetMaterial = createThermoformSheetSurfaceMaterial(THREE, 0.72);
  assert.equal(sheetMaterial.options.vertexColors, true);
  assert.equal(sheetMaterial.options.side, THREE.DoubleSide);
  assert.equal(sheetMaterial.options.roughness, 0.72);
});

test('finished preview activates manufacturing visibility before framing once', () => {
  const calls = [];
  const viewer = {
    _encuadrado: false,
    aplicarModo() { calls.push('mode'); },
    _asas() { calls.push('handles'); },
    encuadrar() { calls.push('frame'); },
  };
  activateFinishedPartPreview(viewer, 3, () => 2.5);
  assert.equal(viewer._piso, 2.45);
  assert.equal(viewer.liviano, false);
  assert.deepEqual(calls, ['mode', 'handles', 'frame']);
  activateFinishedPartPreview(viewer, 0, () => { throw new Error('must not inspect an empty scene'); });
  assert.equal(viewer._piso, 0);
  assert.deepEqual(calls, ['mode', 'handles', 'frame', 'mode', 'handles']);
});


test('MoldLab planar metrics handle distances, projections, degenerate segments and bounds', () => {
  assert.equal(euclideanDistance2D([0, 0], [3, 4]), 5);
  assert.equal(distanceToSegment2D([2, 3], [0, 0], [4, 0]), 3);
  assert.equal(distanceToSegment2D([7, 0], [0, 0], [4, 0]), 3);
  assert.ok(Math.abs(distanceToSegment2D([3, 4], [1, 1], [1, 1]) - Math.sqrt(13)) < 1e-12);
  assert.deepEqual(midpoint2D([-2, 4], [4, 8]), [1, 6]);
  assert.deepEqual(centerOfBounds2D({ min: [-2, 4], max: [4, 8] }), [1, 6]);
  assert.throws(() => centerOfBounds2D({ min: [0, NaN], max: [1, 2] }), /finitas/);
});


test('new planar validation messages are present in the eight-language translation catalogue', () => {
  const catalogue = readFileSync(new URL('../../js/traducciones.js', import.meta.url), 'utf8');
  const messages = [
    'El editor requiere una instancia válida.',
    'Los puntos 2D deben contener coordenadas finitas.',
    'La distancia al segmento requiere coordenadas 2D finitas.',
    'Los límites 2D deben proporcionar coordenadas mínimas y máximas finitas.',
  ];
  for (const message of messages) {
    const escaped = message.replaceAll('.', '\\.');
    const match = catalogue.match(new RegExp(`'${escaped}'\\s*:\\s*\\[([\\s\\S]*?)\\]`));
    assert.ok(match, `missing translation source key: ${message}`);
    const translations = match[1].match(/'[^']*'/g) ?? [];
    assert.equal(translations.length, 7, `expected seven translated locales for: ${message}`);
  }
});

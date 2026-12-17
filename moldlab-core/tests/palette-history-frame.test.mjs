import test from 'node:test';
import assert from 'node:assert/strict';
import { capturePaletteFrame, applyPaletteFrame } from '../src/editor/palette-history-frame.mjs';

test('capture copies editable rows and preserves copy-on-write buffer references', () => {
  const pixels = new Uint8Array([1, 2, 3]);
  const state = { colores: [{ color: '#112233' }], grupos: [{ id: 2 }], borde: { ancho: 4 }, e: { pixels }, asignacion: [0], fondo: { pixels }, regionesSVG: [{ id: 1 }], _gid: 3, nivel: 5, cantidad: 1, _rSVG: 1.2, dibujoSVG: { path: 'M0 0' } };
  const frame = capturePaletteFrame(state);
  assert.notEqual(frame.colores, state.colores);
  assert.notEqual(frame.colores[0], state.colores[0]);
  assert.notEqual(frame.grupos[0], state.grupos[0]);
  assert.equal(frame.e, state.e);
  assert.equal(frame.e.pixels, pixels);
  assert.equal(frame.fondo, state.fondo);
});

test('apply preserves current border width for non-dimensional undo', () => {
  const state = { colores: [], borde: { ancho: 9 }, sel: 4, _gid: 0, nivel: 1 };
  const frame = { colores: [{ color: '#abcdef' }], borde: { ancho: 2, activo: true }, grupos: [], cantidad: 1, nivel: 4, gid: 7, tipo: 'color' };
  const result = applyPaletteFrame(state, frame);
  assert.equal(state.borde.ancho, 9);
  assert.equal(state.borde.activo, true);
  assert.equal(state.sel, null);
  assert.equal(state._gid, 7);
  assert.equal(result.dimensionEdit, false);
});

test('apply restores dimensional border width and requested dimensions', () => {
  let dimensions = null;
  const state = { colores: [], borde: { ancho: 9 }, ponerTamano(value) { dimensions = value; } };
  const frame = { colores: [], borde: { ancho: 2 }, grupos: [], tipo: 'medida', tam: { w: 40, h: 20 }, rSVG: 1.5, dibujoSVG: null };
  const result = applyPaletteFrame(state, frame);
  assert.equal(state.borde.ancho, 2);
  assert.deepEqual(dimensions, { w: 40, h: 20 });
  assert.equal(state._rSVG, 1.5);
  assert.equal(state.dibujoSVG, null);
  assert.equal(result.dimensionEdit, true);
});

test('rejects malformed frames instead of partially mutating state', () => {
  const state = { colores: [{ color: '#000000' }], borde: { ancho: 1 } };
  assert.throws(() => applyPaletteFrame(state, { colores: [], grupos: [] }), /Invalid palette history frame/);
  assert.equal(state.colores[0].color, '#000000');
});

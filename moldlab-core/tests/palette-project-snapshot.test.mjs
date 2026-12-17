import test from 'node:test';
import assert from 'node:assert/strict';
import { encodeRasterPaletteProject } from '../src/editor/palette-project-snapshot.mjs';

test('encodes a stable image project payload with independent arrays', () => {
  const palette = new Uint32Array([0x112233, 0x445566]);
  const groups = new Int16Array([0, 1, 1]);
  const overrides = new Int16Array([-1, 0, 1]);
  let received = null;
  const editor = { e: { paleta: palette, ancho: undefined, grupo: groups, over: overrides }, anchoPieza: () => 42 };
  const payload = encodeRasterPaletteProject(editor, (value) => { received = value; return [2, 4]; });
  assert.deepEqual(payload, { paleta: [0x112233, 0x445566], ancho: 42, grupo: [0, 1, 1], over: [2, 4] });
  assert.equal(received, overrides);
  assert.notEqual(payload.paleta, palette);
  assert.notEqual(payload.grupo, groups);
});

test('uses the stored physical width when it is valid', () => {
  const payload = encodeRasterPaletteProject({ e: { paleta: [], ancho: 17, grupo: [], over: null }, anchoPieza: () => 99 }, () => []);
  assert.equal(payload.ancho, 17);
});

test('rejects missing state and invalid encoders', () => {
  assert.throws(() => encodeRasterPaletteProject({}, () => []), /image palette state/);
  assert.throws(() => encodeRasterPaletteProject({ e: {} }, null), /pixel-run encoder/);
});

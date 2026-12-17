import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createPaletteEntries,
  resolvePaletteIndex,
  visiblePaletteEntries,
  recolorPaletteEntry,
  mergePaletteEntries,
  setPaletteEntryDisabled,
} from '../src/editor/palette-state.mjs?test=palette-state-586';

const sourcePalette = () => [
  { color: '#ff0000', sugerido: '#ff0000', quitado: false, juntadoEn: null, extra: false },
  { color: '#0000ff', sugerido: '#0000ff', quitado: false, juntadoEn: null, extra: false },
  { color: '#ff0000', sugerido: '#ff0000', quitado: false, juntadoEn: null, extra: 'borde' },
  { color: '#ff0000', sugerido: '#ff0000', quitado: false, juntadoEn: null, grupo: 7, de: 0 },
];

test('palette construction creates independent slots and keeps their input order', () => {
  const palette = createPaletteEntries(['#ff0000', '#0000ff']);
  assert.deepEqual(palette.map((entry) => entry.color), ['#ff0000', '#0000ff']);
  assert.ok(palette.every((entry) => entry.juntadoEn === null && entry.quitado === false));
});

test('palette index resolution follows merge chains and rejects cycles', () => {
  const palette = sourcePalette();
  palette[0].juntadoEn = 1;
  palette[2].juntadoEn = 0;
  assert.equal(resolvePaletteIndex(palette, 2), 1);
  palette[1].juntadoEn = 2;
  assert.equal(resolvePaletteIndex(palette, 2), null);
  assert.equal(resolvePaletteIndex(palette, -1), -1);
});

test('visible palette projection excludes disabled, merged and height-derived entries', () => {
  const palette = sourcePalette();
  palette[1].quitado = true;
  assert.deepEqual(visiblePaletteEntries(palette).map((entry) => entry.k), [0, 2]);
});

test('recolouring a source swatch updates its height derivatives without mutating history state', () => {
  const before = sourcePalette();
  const after = recolorPaletteEntry(before, 0, '#12ab34');
  assert.equal(before[0].color, '#ff0000');
  assert.equal(after[0].color, '#12ab34');
  assert.equal(after[3].color, '#12ab34');
  assert.equal(after[3].sugerido, '#12ab34');
  assert.equal(after[1].color, '#0000ff');
});

test('merging palette slots moves pixel remaps, manual overrides, derivatives and border ownership', () => {
  const before = sourcePalette();
  const group = Int16Array.from([0, 1, 0, -1]);
  const overrides = Int16Array.from([-2, 0, 1, -2]);
  const result = mergePaletteEntries({
    colores: before,
    grupo: group,
    over: overrides,
    colorBorde: 0,
    origen: 0,
    destino: 1,
  });
  assert.equal(result.colores[0].juntadoEn, 1);
  assert.equal(result.colores[3].de, 1);
  assert.equal(result.colores[3].color, '#0000ff');
  assert.deepEqual([...result.grupo], [1, 1, 1, -1]);
  assert.deepEqual([...result.over], [-2, 1, 1, -2]);
  assert.equal(result.colorBorde, 1);
  assert.deepEqual([...group], [0, 1, 0, -1]);
  assert.deepEqual([...overrides], [-2, 0, 1, -2]);
});

test('merge follows an already merged destination and prevents cyclic references', () => {
  const palette = sourcePalette();
  palette[0].juntadoEn = 1;
  palette[1].juntadoEn = 2;
  const result = mergePaletteEntries({ colores: palette, origen: 0, destino: 1 });
  assert.equal(result.destino, 2);
  assert.equal(result.colores[0].juntadoEn, 2);
  assert.throws(() => mergePaletteEntries({ colores: palette, origen: 2, destino: 0 }), /circular/);
});

test('disabling a source swatch also disables its height derivatives only', () => {
  const before = sourcePalette();
  const off = setPaletteEntryDisabled(before, 0, true);
  assert.equal(off[0].quitado, true);
  assert.equal(off[3].quitado, true);
  assert.equal(off[1].quitado, false);
  assert.equal(before[0].quitado, false);
});

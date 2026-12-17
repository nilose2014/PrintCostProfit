import test from 'node:test';
import assert from 'node:assert/strict';
import { ColoresTermo } from '../src/editor/color-palette-controller.mjs?test=palette-core';
import { createPaletteListUI } from '../src/editor/palette-list-ui.mjs?test=palette-core';
import { contarColores, estadoNuevo, etiquetasDe, zonaEn } from '../src/editor/palette-raster.mjs?test=palette-core';
import { sugerirPaleta, etiquetar } from '../src/editor/palette-image.mjs?test=palette-core';
import { lab, nombreColor, familiasDeColores } from '../src/vector/color-regions.mjs?test=palette-core';
import { areaAnillo } from '../src/vector/raster-vectorizer.mjs?test=palette-core';
import { enTramos, deTramos, enRangos, deRangos } from '../src/workflow/thermoform-project-serialization.mjs?test=palette-core';

class FakeElement {
  constructor(tag) {
    this.tagName = tag;
    this.children = [];
    this.attributes = {};
    this.style = {};
    this.listeners = {};
    this.className = '';
    this.classList = { add: (...names) => { this.classes = [...(this.classes || []), ...names]; } };
  }
  append(...items) { this.children.push(...items); }
  setAttribute(name, value) { this.attributes[name] = String(value); }
  addEventListener(name, callback) { this.listeners[name] = callback; }
}

test('palette controller is imported from Core and is constructible as a module', () => {
  assert.equal(typeof ColoresTermo, 'function');
});

test('palette list UI uses the injected translator and exposes accessible controls', () => {
  const previous = globalThis.document;
  globalThis.document = {
    createElement: (tag) => new FakeElement(tag),
    createTextNode: (text) => ({ nodeType: 3, textContent: String(text) }),
  };
  try {
    const translated = [];
    const ui = createPaletteListUI((key) => { translated.push(key); return `TR:${key}`; });
    let changed;
    const row = ui.renglon({ color: '#1f9b51', nombre: 'Verde', editarColor: (value) => { changed = value; } });
    assert.equal(row.tagName, 'li');
    assert.ok(translated.includes('tf.l.cambiar-color'));
    const switchRow = ui.renglon({ color: '#000000', nombre: 'Negro', interruptor: (value) => { changed = value; } });
    assert.equal(switchRow.children[0].attributes.role, 'switch');
    switchRow.children[0].listeners.click();
    assert.equal(changed, false);
    const group = ui.renglonGrupo({ nombre: 'Grupo', tonos: ['#ff0000'], zonas: [{ color: '#ff0000', nombre: 'Rojo' }], abierto: true });
    assert.equal(group.tagName, 'li');
    assert.ok(translated.includes('tf.l.grupo-ayuda'));
  } finally {
    if (previous === undefined) delete globalThis.document;
    else globalThis.document = previous;
  }
});

test('raster palette state preserves manual labels and connected zones', () => {
  const state = estadoNuevo(Int16Array.from([0, 0, 1, 1, 0, 0]), 3, 2, 2);
  const labels = etiquetasDe(state, [{}, {}]);
  assert.deepEqual([...labels], [0, 0, 1, 1, 0, 0]);
  assert.deepEqual(zonaEn(labels, 3, 2, 0), [0, 1, 4, 5]);
  assert.deepEqual(zonaEn(labels, 3, 2, 2), [2]);
});

test('image palette detection and pixel labelling work through the Core pipeline', () => {
  const width = 16, height = 8;
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const p = (y * width + x) * 4;
      data[p] = x < width / 2 ? 235 : 25;
      data[p + 1] = x < width / 2 ? 35 : 55;
      data[p + 2] = x < width / 2 ? 35 : 210;
      data[p + 3] = 255;
    }
  }
  const image = { width, height, data };
  const palette = sugerirPaleta(image, 2);
  assert.equal(palette.length, 2);
  const labels = etiquetar(image, palette);
  assert.equal(labels.length, width * height);
  assert.ok([...labels].every((v) => v >= 0 && v < palette.length));
  const summary = contarColores(image, { maximo: 4, minimo: 0.01, cobertura: 0.8 });
  assert.ok(summary.cuantos >= 1);
});

test('colour science and family grouping run in Core', () => {
  assert.ok(Math.abs(lab('#000000')[0]) < 0.01);
  assert.equal(nombreColor('#000000'), 'Negro carbón');
  const grouped = familiasDeColores([
    { color: '#e71d24', area: 80 },
    { color: '#d9272e', area: 50 },
    { color: '#2346ab', area: 40 },
  ], 2);
  assert.ok(grouped.length <= 2);
});

test('Core raster vectorizer and project pixel serialization are available', () => {
  const area = areaAnillo([[0, 0], [1, 0], [1, 1], [0, 1]]);
  assert.equal(Math.abs(area), 1);
  const source = Int16Array.from([-2, -2, 0, 0, 0, 1, 1, -2]);
  const runs = enTramos(source);
  assert.deepEqual([...deTramos(runs, Int16Array, source.length)], [...source]);
  const ranges = enRangos([8, 2, 3, 4, 8, 12]);
  assert.deepEqual([...deRangos(ranges)], [2, 3, 4, 8, 12]);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { renderPalettePanel, renderPaletteList, openPaletteColorMenu } from '../src/editor/palette-renderer.mjs';

class FakeElement {
  constructor(tag = 'div', id = '') {
    this.tagName = tag; this.id = id; this.children = []; this.attributes = {}; this.style = {};
    this.dataset = {}; this.listeners = {}; this.className = ''; this.disabled = false; this.hidden = false;
    this.value = ''; this.textContent = ''; this.options = [];
    this.classList = { add: (...items) => { this.classes = [...(this.classes || []), ...items]; }, toggle: (name, value) => { this.classes ||= []; this.classes = value ? [...new Set([...this.classes, name])] : this.classes.filter((item) => item !== name); } };
  }
  append(...items) { this.children.push(...items); if (this.tagName === 'select') this.options = this.children; }
  prepend(...items) { this.children.unshift(...items); }
  replaceChildren(...items) { this.children = []; this.options = []; this.append(...items); }
  setAttribute(name, value) { this.attributes[name] = String(value); }
  addEventListener(type, fn) { this.listeners[type] = fn; }
  closest() { return null; }
}

function setup() {
  const nodes = new Map();
  for (const id of ['tf-quitar-fondo','tf-devolver-fondo','tf-fondo-estado','tf-borde-activo','tf-borde-color','tf-borde-hacia','tf-borde-muestra','tf-alisado','tf-alisado-valor','tf-suavizado','tf-chips','tf-2d-pregunta','tf-juntar-parecidos','tf-2d-clase','tf-sugerir','tf-grupos','tf-grupos-nota','tf-2d-colores','tf-2d-nota-impresora','tf-ir-3d','tf-falta','tf-2d-menu-color']) nodes.set(id, new FakeElement('div', id));
  const previous = globalThis.document;
  globalThis.document = { getElementById: (id) => nodes.get(id) || null, createElement: (tag) => new FakeElement(tag) };
  return { nodes, restore: () => { if (previous === undefined) delete globalThis.document; else globalThis.document = previous; } };
}

function controller() {
  const entries = [
    { color: '#ff0000', nombre: 'Rojo', quitado: false, juntadoEn: null },
    { color: '#00ff00', nombre: 'Verde', quitado: true, juntadoEn: null },
  ];
  const translations = (key, vars = {}) => `${key}${vars.n == null ? '' : `:${vars.n}`}`;
  return {
    fuente: { tipo: 'imagen', pocos: false }, colores: entries, cantidad: 2, nivel: 5, alisadoPredeterminado: 5,
    borde: { activo: true, hacia: 'afuera' }, fondo: { pix: null }, grupos: [], res: [{ zonas: 2, parte: 65 }, { zonas: 0, parte: 0 }],
    sel: null, t: translations, renglon: ({ nombre, color, info }) => { const row = new FakeElement('li'); row.dataset.name = nombre; row.dataset.colorHex = color; row.textContent = info; return row; },
    _visibles: () => [{ c: entries[0], k: 0 }], _idBorde: () => 0, _maxCantidad: () => 6, _miembros: () => [],
    _usado: (k) => k === 0, listo: () => true, elegirCantidad() {}, quitar() {}, cambiarColor() {}, juntar() {}, agrupar() {},
    renombrarGrupo() {}, borrarGrupo() {}, _pintarLienzo() {},
  };
}

test('palette renderer projects controller state into existing controls without owning state', () => {
  const env = setup();
  try {
    const c = controller();
    renderPalettePanel(c);
    assert.equal(env.nodes.get('tf-quitar-fondo').disabled, false);
    assert.equal(env.nodes.get('tf-borde-activo').checked, true);
    assert.equal(env.nodes.get('tf-borde-color').children.length, 2);
    assert.equal(env.nodes.get('tf-chips').children.length, 6);
    assert.equal(env.nodes.get('tf-2d-colores').children.length, 2);
    assert.equal(env.nodes.get('tf-ir-3d').disabled, false);
    assert.equal(env.nodes.get('tf-falta').hidden, true);
    assert.equal(c.cantidad, 2);
    assert.equal(c.colores[0].color, '#ff0000');
  } finally { env.restore(); }
});

test('colour list retains disabled swatches at the end and marks their state', () => {
  const env = setup();
  try {
    const c = controller();
    renderPaletteList(c);
    const rows = env.nodes.get('tf-2d-colores').children;
    assert.deepEqual(rows.map((row) => row.dataset.color), ['0', '1']);
    assert.equal(rows[1].dataset.name, 'Verde');
    assert.match(rows[1].textContent, /apagado/);
  } finally { env.restore(); }
});

test('palette colour menu is rebuilt safely for disabled and active swatches', () => {
  const env = setup();
  try {
    const c = controller();
    c._menuColorEl = env.nodes.get('tf-2d-menu-color');
    const anchor = new FakeElement('button');
    openPaletteColorMenu(c, anchor, 0);
    assert.equal(c._menuColorEl.hidden, false);
    assert.equal(c._menuColorEl.children.length, 1);
    assert.equal(c._menuColorEl.dataset.color, '0');
  } finally { env.restore(); }
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { installPaletteEvents } from '../src/editor/palette-events.mjs';

class Target {
  constructor(id = '') { this.id = id; this.dataset = {}; this.listeners = new Map(); this.hidden = true; this.value = ''; }
  addEventListener(type, fn) { const list = this.listeners.get(type) || []; list.push(fn); this.listeners.set(type, list); }
  removeEventListener(type, fn) { this.listeners.set(type, (this.listeners.get(type) || []).filter((x) => x !== fn)); }
  fire(type, event = {}) { for (const fn of [...(this.listeners.get(type) || [])]) fn({ target: this, preventDefault() {}, ...event }); }
  getBoundingClientRect() { return { left: 10, top: 0, width: 200, height: 100 }; }
  setPointerCapture() {}
  closest() { return null; }
}

function environment() {
  const nodes = new Map();
  const make = (id) => { const node = new Target(id); nodes.set(id, node); return node; };
  const tools = [new Target('tool-zone'), new Target('tool-gotas')];
  const families = [new Target('family-join')];
  const backgrounds = [new Target('background-keep')];
  const document = {
    getElementById: (id) => nodes.get(id) || null,
    querySelectorAll: (selector) => selector === '[data-tf-herramienta]' ? tools : selector === '[data-tf-familias]' ? families : selector === '[data-tf-fondo]' ? backgrounds : [],
    addEventListener: Target.prototype.addEventListener,
    removeEventListener: Target.prototype.removeEventListener,
    listeners: new Map(),
  };
  const win = new Target('window');
  for (const id of ['tf-2d-lienzo','tf-2d-scroll','tf-2d-cuadros-btn','tf-2d-ab','tf-2d-mas','tf-2d-menos','tf-2d-zoom','tf-quitar-fondo','tf-juntar-parecidos','tf-devolver-fondo','tf-borde-activo','tf-borde-color','tf-borde-otro','tf-borde-hacia','tf-sugerir','tf-alisado','tf-ir-3d','tf-2d-menu-color','tf-familias']) make(id);
  const previous = { document: globalThis.document, window: globalThis.window, ResizeObserver: globalThis.ResizeObserver };
  globalThis.document = document;
  globalThis.window = win;
  globalThis.ResizeObserver = undefined;
  return { nodes, tools, families, backgrounds, document, win, restore: () => { for (const key of Object.keys(previous)) { if (previous[key] === undefined) delete globalThis[key]; else globalThis[key] = previous[key]; } } };
}

test('palette event adapter wires compare drag and removes all listeners on cleanup', () => {
  const env = environment();
  try {
    let painted = 0, clicked = 0, zoom = 0;
    const controller = {
      ver: 'comparar', corte: 0.5, zoom: 1, cuadros: false,
      _pintarLienzo: () => painted++, _clic: () => clicked++, _pintarLista() {},
      ponerCuadros() {}, _cerrarMenuZona() {}, ponerHerramienta() {}, cambiarVer() {}, ponerZoom(v) { zoom = v; },
      quitarFondo() {}, proponerFamilias: () => true, avisar() {}, elegirFamilias() {}, elegirFondo() {}, devolverFondo() {},
      ponerBorde() {}, _pintarBorde() {}, sugerirDeNuevo() {}, ponerNivel() {}, listo: () => false,
    };
    const cleanup = installPaletteEvents(controller);
    env.nodes.get('tf-2d-lienzo').fire('pointerdown', { clientX: 110, pointerId: 1 });
    env.nodes.get('tf-2d-lienzo').fire('pointermove', { clientX: 160, pointerId: 1 });
    env.nodes.get('tf-2d-lienzo').fire('pointerup', { clientX: 160, pointerId: 1 });
    assert.equal(controller.corte, 0.75);
    assert.ok(painted >= 1);
    env.nodes.get('tf-2d-mas').fire('click');
    assert.equal(zoom, 1.25);
    env.nodes.get('tf-2d-lienzo').fire('pointerup', { clientX: 60, pointerId: 2 });
    assert.equal(clicked, 1);
    cleanup();
    assert.equal(env.nodes.get('tf-2d-mas').listeners.get('click').length, 0);
    assert.equal(controller._eventCleanup, null);
  } finally { env.restore(); }
});

test('reinstalling palette events cleans the previous listener set instead of duplicating it', () => {
  const env = environment();
  try {
    let count = 0;
    const c = { ver: 'original', zoom: 1, corte: 0.5, cuadros: true, ponerCuadros() { count++; },
      _pintarLienzo() {}, _clic() {}, _pintarLista() {}, _cerrarMenuZona() {}, ponerHerramienta() {}, cambiarVer() {}, ponerZoom() {},
      quitarFondo() {}, proponerFamilias: () => true, avisar() {}, elegirFamilias() {}, elegirFondo() {}, devolverFondo() {}, ponerBorde() {}, _pintarBorde() {}, sugerirDeNuevo() {}, ponerNivel() {}, listo: () => false };
    installPaletteEvents(c);
    installPaletteEvents(c);
    env.nodes.get('tf-2d-cuadros-btn').fire('click');
    assert.equal(count, 1);
    c._eventCleanup();
  } finally { env.restore(); }
});

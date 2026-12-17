import test from 'node:test';
import assert from 'node:assert/strict';
import { createPaletteListUI } from '../src/editor/palette-list-ui.mjs?test=palette-list-2.0.607';

class FakeElement {
  constructor(tagName) {
    this.tagName = tagName;
    this.children = [];
    this.attributes = {};
    this.style = {};
    this.listeners = {};
    this.className = '';
    this.classList = { add: (...names) => { this.classes = [...(this.classes ?? []), ...names]; } };
  }
  append(...children) { this.children.push(...children); }
  setAttribute(name, value) { this.attributes[name] = String(value); }
  addEventListener(name, callback) { this.listeners[name] = callback; }
}

function withDocument(run) {
  const previous = globalThis.document;
  globalThis.document = {
    createElement: (tag) => new FakeElement(tag),
    createTextNode: (text) => ({ nodeType: 3, textContent: String(text) }),
  };
  try { return run(); }
  finally {
    if (previous === undefined) delete globalThis.document;
    else globalThis.document = previous;
  }
}

test('palette row renderer builds accessible DOM from safe descriptors', () => withDocument(() => {
  const translated = [];
  const ui = createPaletteListUI((key, values) => {
    translated.push([key, values]);
    return `translated:${key}`;
  });
  const field = new FakeElement('input');
  const row = ui.renglon({
    color: '#1f9b51', nombre: '<Verde>', info: 'muestra', campos: [field],
    ayudaMuestra: 'Preview',
  });

  assert.equal(row.tagName, 'li');
  assert.equal(row.className, 'tf-renglon');
  assert.deepEqual(row.children.map((child) => child.tagName ?? 'text'), ['span', 'div', 'input']);
  assert.equal(row.children[0].style.backgroundColor, '#1f9b51');
  assert.equal(row.children[1].children[0].textContent, '<Verde>');
  assert.equal(row.children[1].children[1].textContent, 'muestra');
  assert.equal(row.children[2], field);
  assert.equal(row.children[0].attributes['aria-hidden'], 'true');
  assert.ok(translated.length === 0, 'static row should not request unrelated translations');
}));

test('switch, colour input and menu callbacks preserve the controller contract', () => withDocument(() => {
  const ui = createPaletteListUI((key) => `T:${key}`);
  let switchState;
  let selectedColour;
  let menuAnchor;
  let propagationStopped = false;

  const row = ui.renglon({
    color: 'not-a-colour', nombre: 'Verde', activo: true,
    interruptor: (value) => { switchState = value; },
    editarColor: (value) => { selectedColour = value; },
    menu: (anchor) => { menuAnchor = anchor; },
  });
  const [toggle, picker, , menu] = row.children;

  assert.equal(toggle.attributes.role, 'switch');
  assert.equal(toggle.attributes['aria-checked'], 'true');
  toggle.listeners.click();
  assert.equal(switchState, false);
  assert.equal(picker.tagName, 'input');
  assert.equal(picker.value, '#000000');
  assert.ok(picker.attributes['aria-label'].startsWith('T:'));
  picker.listeners.change({ currentTarget: { value: '#abcdef' } });
  assert.equal(selectedColour, '#abcdef');
  menu.listeners.click({ currentTarget: menu, stopPropagation() { propagationStopped = true; } });
  assert.equal(menuAnchor, menu);
  assert.equal(propagationStopped, true);

  const invalid = ui.renglon({ color: 'url(javascript:alert(1))', nombre: 'Invalid' });
  assert.equal(invalid.children[0].style.backgroundColor, 'transparent');
}));

test('group renderer links its disclosure control to a stable list and supports collapsed state', () => withDocument(() => {
  const translated = [];
  const ui = createPaletteListUI((key, values) => {
    translated.push({ key, values });
    return key;
  });
  let nextOpen;
  const group = ui.renglonGrupo({
    nombre: 'Rojo', tonos: ['#ff0000', '#cc0000', 'unsafe'],
    zonas: [{ color: '#ff0000', nombre: 'Zona A' }, { color: '#cc0000', nombre: 'Zona B' }],
    abierto: true, alAlternar: (value) => { nextOpen = value; },
  });
  const [toggle, swatch, name, zones] = group.children;
  assert.equal(toggle.attributes['aria-expanded'], 'true');
  assert.equal(toggle.attributes['aria-controls'], zones.id);
  assert.equal(swatch.style.background.startsWith('linear-gradient(135deg, #ff0000'), true);
  assert.equal(name.children[0].textContent, 'Rojo');
  assert.equal(name.children[1].textContent, 'tf.l.grupo-n');
  assert.equal(zones.hidden, false);
  assert.equal(zones.children.length, 2);
  assert.equal(zones.children[0].children[1].textContent, 'Zona A');
  toggle.listeners.click();
  assert.equal(nextOpen, false);
  assert.ok(translated.some((item) => item.key === 'tf.l.grupo-ayuda'));

  const collapsed = ui.renglonGrupo({ nombre: 'Vacío', zonas: [], abierto: false });
  const collapsedToggle = collapsed.children[0];
  const collapsedList = collapsed.children.at(-1);
  assert.equal(collapsedToggle.properties, undefined);
  assert.equal(collapsedToggle.attributes['aria-expanded'], 'false');
  assert.equal(collapsedList.hidden, true);
  assert.equal(collapsedList.children.length, 0);
  assert.equal(collapsedToggle.attributes.disabled, undefined);
  assert.equal(collapsedToggle.disabled, true);
}));

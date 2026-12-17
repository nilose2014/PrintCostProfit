import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { AccessoryPanelController } from '../src/hardware/accessory-panel-controller.mjs';
import { addThermoformAccessory } from '../src/hardware/accessory-config.mjs';

class FakeElement {
  constructor(tagName, ownerDocument) {
    this.tagName = tagName.toUpperCase();
    this.ownerDocument = ownerDocument;
    this.children = [];
    this.dataset = {};
    this.listeners = new Map();
    this.attributes = new Map();
    this.hidden = false;
    this.value = '';
    this.checked = false;
    this.open = false;
    this.textContent = '';
    this.className = '';
  }
  append(...items) { this.children.push(...items); }
  replaceChildren(...items) { this.children = [...items]; }
  addEventListener(name, callback) {
    const list = this.listeners.get(name) || [];
    list.push(callback);
    this.listeners.set(name, list);
  }
  setAttribute(name, value) { this.attributes.set(name, String(value)); }
  fire(name) { for (const callback of this.listeners.get(name) || []) callback({ target: this }); }
}

const fakeDocument = {
  createElement(tagName) { return new FakeElement(tagName, fakeDocument); },
};

function findAll(root, predicate, result = []) {
  for (const item of root.children || []) {
    if (predicate(item)) result.push(item);
    findAll(item, predicate, result);
  }
  return result;
}

test('Core accessory panel renders every configured hardware kind and translated controls', () => {
  let items = [];
  for (const type of ['argolla', 'arito', 'rosca', 'gancho', 'cuello', 'bisagra', 'grapa', 'saliente']) {
    const addition = addThermoformAccessory(items, type);
    if (addition.ok) items = addition.items;
  }
  const root = new FakeElement('ul', fakeDocument);
  const note = { hidden: true };
  const translations = [];
  const panel = new AccessoryPanelController({
    root,
    note,
    getItems: () => items,
    translate: (key, params) => { translations.push({ key, params }); return key; },
    putSlider: (input) => { input.dataset.sliderAttached = 'true'; },
  });

  const rendered = panel.render();
  assert.equal(rendered, items.length);
  assert.equal(root.children.length, items.length);
  assert.equal(note.hidden, false);
  assert.ok(findAll(root, (element) => element.className.includes('tf-acc-eliminar')).length >= 8);
  assert.ok(findAll(root, (element) => element.className.includes('tf-acc-lugar')).length >= 8);
  assert.ok(findAll(root, (element) => element.className === 'tf-acc-mas').length >= 3);
  assert.ok(findAll(root, (element) => element.tagName === 'INPUT' && element.dataset.sliderAttached === 'true').length > 0);
  assert.ok(translations.some((entry) => entry.key === 'tf.e.asa-reforzado'));
  assert.ok(translations.some((entry) => entry.key === 'tf.e.bisagra-medida'));
});

test('Core accessory panel forwards save, remove and schedule actions', () => {
  const items = addThermoformAccessory([], 'bisagra').items;
  const root = new FakeElement('ul', fakeDocument);
  let saved = 0, scheduled = 0, removed = -1;
  const panel = new AccessoryPanelController({
    root,
    getItems: () => items,
    onSave: () => { saved += 1; },
    onSchedule: () => { scheduled += 1; },
    onRemove: (index) => { removed = index; },
  });
  panel.render();

  const pin = findAll(root, (element) => element.className === 'tf-acc-medida')[0];
  pin.value = '3';
  pin.fire('change');
  assert.equal(items[0].pasador, 3);
  assert.equal(saved, 1);
  assert.equal(scheduled, 1);

  const remove = findAll(root, (element) => element.className.includes('tf-acc-eliminar'))[0];
  remove.fire('click');
  assert.equal(removed, 0);
});

test('active independent workspace delegates accessory UI and collection rules to MoldLab Core', async () => {
  const source = await readFile(new URL('../../moldlab-workspace/thermoform-workspace.mjs', import.meta.url), 'utf8');
  assert.match(source, /AccessoryPanelController/);
  assert.match(source, /addThermoformAccessory/);
  assert.match(source, /removeThermoformAccessory/);
  assert.match(source, /accessoryPanel\.render\(\)/);
  assert.match(source, /accessories/);
});

test('hardware configuration and geometry ownership remain inside MoldLab Core, without legacy engine files', async () => {
  const config = await readFile(new URL('../src/hardware/accessory-config.mjs', import.meta.url), 'utf8');
  const panel = await readFile(new URL('../src/hardware/accessory-panel-controller.mjs', import.meta.url), 'utf8');
  assert.match(config, /addThermoformAccessory/);
  assert.match(config, /removeThermoformAccessory/);
  assert.match(panel, /class AccessoryPanelController/);
  assert.doesNotMatch(config, /thermoform-engine/i);
  assert.doesNotMatch(panel, /thermoform-engine/i);
});

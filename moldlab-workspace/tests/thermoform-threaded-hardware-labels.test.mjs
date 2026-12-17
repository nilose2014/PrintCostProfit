import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
const workspace = await readFile(new URL('../thermoform-workspace.mjs', import.meta.url), 'utf8');
const neck = await readFile(new URL('../../moldlab-core/src/hardware/thermoform-neck.mjs', import.meta.url), 'utf8');
const core = await readFile(new URL('../../moldlab-core/src/hardware/thermoform-accessory-builder.mjs', import.meta.url), 'utf8');
const translations = await readFile(new URL('../../js/traducciones.js', import.meta.url), 'utf8');

test('M3 screw tower and two-sided threaded connector are named as different fittings', () => {
  assert.match(html, /thermoform-add-rosca[^>]*data-ml="Rosca"/);
  assert.match(html, /thermoform-add-cuello[^>]*data-ml="Tornillo M3"/);
  assert.match(html, /conector roscado de dos mitades con su tapa/);
  assert.match(workspace, /accessoryButtonTypes = Object\.freeze\(\{[^}]*rosca: 'cuello'[^}]*cuello: 'rosca'/);
  assert.match(html, /Complemento del conector roscado/);
  assert.match(workspace, /'tf\.e\.acc\.rosca':'Torre roscada M3'/);
  assert.match(workspace, /'tf\.e\.acc\.cuello':'Conector roscado'/);
});

test('the actual threaded connector keeps dedicated split male/female neck and threaded cap generation', () => {
  assert.match(core, /accessory\.tipo === 'cuello'[\s\S]*?buildThermoformNeck/);
  assert.match(neck, /makeHalf\(runtime, full, o, m, true/);
  assert.match(neck, /makeHalf\(runtime, full, o, m, false/);
  assert.match(neck, /threaded-cap/);
  assert.match(neck, /helical-trapezoid-female/);
});


test('new Rosca and M3 labels and helper descriptions have seven-language translations', () => {
  const phrases = [
    'Rosca',
    'Tornillo M3',
    'Añade el conector roscado de dos mitades con su tapa. Puedes elegir grapa o bisagra como complemento.',
    'Añade una torre con rosca hembra M3 para fijar la pieza con un tornillo independiente.',
    'Coloca la rosca en la punta. Puedes dejar el conector independiente o combinarlo con una grapa o una bisagra; la vista final y las descargas estarán en el paso siguiente.'
  ];
  assert.ok(translations.includes('PCP 2.0.493'), 'current release translation block exists');
  for (const phrase of phrases) {
    const keyStart = translations.indexOf(`${JSON.stringify(phrase)}:`);
    assert.ok(keyStart >= 0, `missing translation for ${phrase}`);
    const arrayStart = translations.indexOf('[', keyStart);
    const arrayEnd = translations.indexOf(']', arrayStart);
    assert.ok(arrayEnd > arrayStart);
    assert.equal((translations.slice(arrayStart, arrayEnd).match(/"/g) || []).length / 2, 7, `translation count for ${phrase}`);
  }
});


test('the detachable grapa rail and clip labels have seven-language translations', () => {
  for (const phrase of ['Labio de retención de la lámina', 'Grapa doble en U desmontable']) {
    const keyStart = translations.indexOf(`${JSON.stringify(phrase)}:`);
    assert.ok(keyStart >= 0, `missing translation for ${phrase}`);
    const arrayStart = translations.indexOf('[', keyStart);
    const arrayEnd = translations.indexOf(']', arrayStart);
    assert.ok(arrayEnd > arrayStart);
    assert.equal((translations.slice(arrayStart, arrayEnd).match(/"/g) || []).length / 2, 7);
  }
});

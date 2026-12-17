import test from 'node:test';
import assert from 'node:assert/strict';
import { addThermoformAccessory, updateThermoformConnectorClosure } from '../src/hardware/accessory-config.mjs';

test('selecting grapa adopts an existing manual grapa as the connector companion', () => {
  const original = [
    { id: 'neck-1', tipo: 'cuello', dir: 90 },
    { id: 'grapa-manual', tipo: 'grapa', dir: 0 },
    { id: 'argolla-1', tipo: 'argolla', dir: 180 },
  ];
  const result = updateThermoformConnectorClosure(original, 'grapa');
  assert.equal(result.ok, true);
  assert.equal(result.items.filter((item) => item.tipo === 'grapa').length, 1);
  const clip = result.items.find((item) => item.tipo === 'grapa');
  assert.equal(clip.id, 'grapa-manual');
  assert.equal(clip.connectorClosureFor, 'cuello');
  assert.notEqual(clip.dir, 0, 'the adopted clip is repositioned for the connector closure');
  assert.equal(result.items.find((item) => item.tipo === 'cuello').connectorComplemento, 'grapa');
});

test('switching connector companion removes the old managed clip and adds a hinge', () => {
  const original = [
    { id: 'neck-1', tipo: 'cuello', dir: 90 },
    { id: 'clip-1', tipo: 'grapa', dir: 270, connectorClosureFor: 'cuello' },
  ];
  const result = updateThermoformConnectorClosure(original, 'bisagra');
  assert.equal(result.ok, true);
  assert.equal(result.items.some((item) => item.tipo === 'grapa'), false);
  assert.equal(result.items.filter((item) => item.tipo === 'bisagra').length, 1);
  assert.equal(result.items.find((item) => item.tipo === 'bisagra').connectorClosureFor, 'cuello');
});

test('the connector complement selector listens to user changes and starts a full rebuild', async () => {
  const { readFile } = await import('node:fs/promises');
  const source = await readFile(new URL('../../moldlab-workspace/thermoform-workspace.mjs', import.meta.url), 'utf8');
  assert.match(source, /addEventListener\('input', handleConnectorClosureChange\)/);
  assert.match(source, /addEventListener\('change', handleConnectorClosureChange\)/);
  assert.match(source, /void generate\(workflow \? 'hardware' : 'initial'\)/);
});

test('the new connector selector warning is translated into all seven supported languages', async () => {
  const { readFile } = await import('node:fs/promises');
  const translations = await readFile(new URL('../../js/traducciones.js', import.meta.url), 'utf8');
  const phraseStart = translations.indexOf('Añade primero un conector roscado para configurar su complemento.');
  assert.ok(phraseStart >= 0, 'the warning must have a central translation entry');
  const arrayStart = translations.indexOf('[', phraseStart);
  const arrayEnd = translations.indexOf(']', arrayStart);
  assert.equal(JSON.parse(translations.slice(arrayStart, arrayEnd + 1)).length, 7);
});



test("the dropdown companion choices create the connector and selected hardware in one action", () => {
  for (const closure of ['grapa', 'bisagra']) {
    const result = addThermoformAccessory([], 'cuello', { connectorClosure: closure });
    assert.equal(result.ok, true);
    assert.deepEqual(result.items.map((item) => item.tipo).sort(), ['cuello', closure].sort());
    assert.equal(result.items.find((item) => item.tipo === 'cuello').connectorComplemento, closure);
    assert.equal(result.items.find((item) => item.tipo === closure).connectorClosureFor, 'cuello');
  }
  const standalone = addThermoformAccessory([], 'cuello', { connectorClosure: 'none' });
  assert.deepEqual(standalone.items.map((item) => item.tipo), ['cuello']);
});

test('choosing a closure in the dropdown creates the threaded connector and companion without a prior Rosca click', async () => {
  const { readFile } = await import('node:fs/promises');
  const workspace = await readFile(new URL('../../moldlab-workspace/thermoform-workspace.mjs', import.meta.url), 'utf8');
  const html = await readFile(new URL('../../moldlab-workspace/index.html', import.meta.url), 'utf8');
  const handlerStart = workspace.indexOf('const handleConnectorClosureChange =');
  const handlerEnd = workspace.indexOf('function getPlacementData', handlerStart);
  const handler = workspace.slice(handlerStart, handlerEnd);
  assert.match(handler, /if \(!neck\) \{[\s\S]*?addThermoformAccessory\(accessories, 'cuello', \{ connectorClosure: selectedClosure \}\)/);
  assert.match(handler, /void generate\(workflow \? 'hardware' : 'initial'\)/);
  assert.match(html, /<option value="" selected disabled data-ml="Selecciona una configuración">/);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('Step 2 exposes the eight MoldLab Core hardware choices', async () => {
  const html = await readFile(new URL('../../moldlab-workspace/index.html', import.meta.url), 'utf8');
  for (const type of ['argolla','arito','rosca','gancho','cuello','bisagra','grapa','saliente']) {
    assert.match(html, new RegExp(`id="thermoform-add-${type}"`));
  }
  assert.match(html, /id="thermoform-accessory-list"/);
  assert.match(html, /id="thermoform-regenerate"[^>]*data-ml="Regenerar pieza con herrajes"/);
});

test('active thermoform Workspace delegates accessory configuration to MoldLab Core', async () => {
  const source = await readFile(new URL('../../moldlab-workspace/thermoform-workspace.mjs', import.meta.url), 'utf8');
  assert.match(source, /AccessoryPanelController/);
  assert.match(source, /addThermoformAccessory/);
  assert.match(source, /removeThermoformAccessory/);
  assert.match(source, /settings: \{ \.\.\.currentSettings\(\), accessories: configuredAccessories \}/);
  assert.match(source, /accessories = Array\.isArray\(saved\.accessories\)/);
  assert.match(source, /thermoform-regenerate.*addEventListener\('click', \(\) => \{ if \(workflowStaleKind === 'hardware'\) void refreshHardwarePreview\(\); else void generate\('hardware'\); \}\)/);
  assert.match(source, /onSchedule:\s*\(\)\s*=> queueHardwareRegeneration\(\)/);
  assert.match(source, /regenerate\) regenerate\.disabled = !activeRegions \|\| !workflow \|\| !workflowStale \|\| operationBusy/);
  assert.match(source, /setWorkflowStatus\(operationMessage, 'info'\)/);
  assert.match(source, /setWorkflowStatus\(message, 'info'\)/);
  assert.match(source, /setWorkflowStatus\(message, 'error'\)/);
  assert.match(source, /const configuredAccessories = structuredClone\(accessories\)/);
});

test('new hardware labels and field help are present in the central translation dictionary', async () => {
  const translations = await readFile(new URL('../../js/traducciones.js', import.meta.url), 'utf8');
  for (const phrase of ['Herrajes de la pieza','Argolla','Cuello roscado','Diámetro exterior del herraje.','La configuración de herrajes ha cambiado. Genera de nuevo para actualizar la geometría.']) {
    assert.ok(translations.includes(phrase), `missing translation source: ${phrase}`);
  }
  assert.match(translations, /Quincaillerie de la pièce/);
  assert.match(translations, /零件五金件/);
  assert.match(translations, /Herrajes configurados: \{count\}/);
  assert.match(translations, /Regenerar pieza con herrajes/);
});

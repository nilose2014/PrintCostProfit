'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

test('phase 9 captures active machine/process, nozzle, layer height and filament temperatures', () => {
  const profile = read('moldlab-core/src/foldable/foldable-calibration-profile.mjs');
  const workspace = read('moldlab-workspace/foldable-workspace.mjs');
  const ui = read('moldlab-workspace/index.html');
  assert.match(profile, /FOLDABLE_CALIBRATION_PROFILE_SCHEMA_VERSION = 2/);
  assert.match(profile, /compareFoldableCalibrationContext/);
  for (const token of ['printerProfileName', 'processProfileName', 'nozzleDiameterMm', 'layerHeightMm', 'nozzleTemperatureC', 'bedTemperatureC']) {
    assert.ok(profile.includes(token), `missing process field ${token}`);
    assert.ok(workspace.includes(token), `workspace does not capture ${token}`);
  }
  assert.match(workspace, /printConditions: activeFoldablePrintConditions\(\)/);
  assert.match(workspace, /window\.confirm\(prompt\)/);
  assert.match(workspace, /window\.confirm\(translate\('No se puede comprobar que la calibración guardada corresponda al perfil activo\./);
  assert.match(ui, /Antes de generar la probeta, comprueba los perfiles de impresión/);
});

test('phase 9 warnings and process labels are translated into all seven secondary languages', () => {
  const dictionary = read('js/traducciones.js');
  const phrases = [
    'EN MIGRACIÓN · FASE 9', 'Abrir módulo (fase 9)', 'Motor propio MoldLab Core · Fase 9',
    'Perfil de máquina', 'Perfil de proceso', 'Boquilla', 'Altura de capa',
    'Temperatura de boquilla', 'Temperatura de cama',
    'La calibración guardada se obtuvo con condiciones de impresión diferentes ({details}). ¿Quieres aplicarla de todos modos?',
    'No se puede comprobar que la calibración guardada corresponda al perfil activo. ¿Quieres aplicarla igualmente?',
    'Calibración no aplicada porque se canceló la confirmación.',
    'Antes de generar la probeta, comprueba los perfiles de impresión. MoldLab guardará la boquilla, la altura de capa y las temperaturas disponibles, además de la impresora y el filamento. Imprime la probeta con el mismo perfil que utilizarás en el mecanismo. Los casquillos reproducen la orientación horizontal de las bisagras reales.',
  ];
  for (const phrase of phrases) {
    const quoted = JSON.stringify(phrase);
    const objectEntry = dictionary.indexOf(`${quoted}:[`);
    const assignedKey = `api.dictionary['${phrase}']=[`;
    const assignedEntry = dictionary.indexOf(assignedKey);
    assert.ok(objectEntry >= 0 || assignedEntry >= 0, `missing translation key ${phrase}`);
    const entryStart = objectEntry >= 0 ? objectEntry + quoted.length + 2 : assignedEntry + assignedKey.length;
    assert.ok(entryStart >= 0, `missing translation values ${phrase}`);
    const entryEnd = dictionary.indexOf(']', entryStart);
    assert.ok(entryEnd > entryStart, `incomplete translation values ${phrase}`);
    const values = dictionary.slice(entryStart, entryEnd).match(/"(?:[^"\\]|\\.)*"/g) || [];
    assert.equal(values.length, 7, `expected seven translated values for ${phrase}`);
  }
});

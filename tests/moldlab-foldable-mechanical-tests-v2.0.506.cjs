'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

const html = read('moldlab-workspace/index.html');
const workspace = read('moldlab-workspace/foldable-workspace.mjs');
const core = read('moldlab-core/src/foldable/foldable-mechanical-test.mjs');
const index = read('moldlab-core/src/foldable/index.mjs');
const translations = read('js/traducciones.js');

for (const id of [
  'foldable-test-calibration', 'foldable-test-date', 'foldable-test-movement',
  'foldable-test-retention', 'foldable-test-clearance', 'foldable-test-cycles',
  'foldable-test-wear', 'foldable-test-assessment', 'foldable-test-notes',
  'foldable-save-mechanical-test', 'foldable-mechanical-test-list',
]) assert.match(html, new RegExp(`id="${id}"`), `missing UI control ${id}`);

for (const token of [
  'createFoldableMechanicalTestReport', 'parseFoldableMechanicalTestReport',
  'saveMechanicalTestReport', 'refreshSavedMechanicalTests', 'toggleMechanicalTestDetails',
  "tool: 'disenos-plegables-mechanical-test'",
  "schema: 'moldlab-foldable-mechanical-test-record-1.0'",
  "requestDb('write'", "requestDb('read'", "requestDb('all'",
]) assert.ok(workspace.includes(token), `missing workflow connection ${token}`);

for (const token of [
  'FOLDABLE_MECHANICAL_TEST_SCHEMA', 'FOLDABLE_MECHANICAL_TEST_SCHEMA_VERSION',
  'calibrationId', 'articulationMovement', 'pinRetention', 'cyclesTested',
  'measuredRadialClearanceMm', 'wearLevel', 'manualAssessment',
  'automatedStrengthCertification: false',
]) assert.ok(core.includes(token), `missing report contract ${token}`);
assert.ok(index.includes('foldable-mechanical-test.mjs'));

const translatedKeys = [
  'Historial de pruebas mecánicas', 'Registra lo que has comprobado en el conjunto impreso. Cada informe queda vinculado a una calibración y conserva sus parámetros de origen.',
  'Calibración relacionada', 'Selecciona una calibración guardada', 'Fecha de prueba', 'Movimiento de la articulación',
  'Giro libre', 'Giro con resistencia', 'Bloqueado', 'Retención del pasador', 'Firme', 'Floja', 'No retiene',
  'Holgura radial medida (mm)', 'Ciclos de apertura/cierre probados', 'Desgaste observado', 'Sin desgaste visible',
  'Leve', 'Moderado', 'Severo', 'Valoración manual', 'Apto según comprobación manual', 'Requiere ajuste', 'No apto',
  'Observaciones', 'Guardar informe mecánico', 'El informe se ha guardado en SQLite.',
  'No se ha podido guardar el informe mecánico.', 'Todavía no hay pruebas mecánicas registradas.',
  'Ver informe', 'Ocultar informe', 'Informe mecánico', 'Este registro conserva observaciones introducidas por el usuario. No certifica resistencia, carga máxima ni vida útil.',
];
for (const phrase of translatedKeys) {
  const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = translations.match(new RegExp(`['\"]${escaped}['\"]\\s*:\\s*\\[([^\\]]+)\\]`));
  assert.ok(match, `missing translation key: ${phrase}`);
  const values = match[1].match(/'(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*"/g) || [];
  assert.equal(values.length, 7, `translation must include seven secondary languages: ${phrase}`);
}

assert.match(html, /No certifica resistencia, carga máxima ni vida útil/);
console.log('PASS PCP 2.0.506: mechanical test report UI, MoldLab contract, SQLite workflow and seven-language translations are connected.');

'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const html = read('moldlab-workspace/index.html');
const workspace = read('moldlab-workspace/foldable-workspace.mjs');
const core = read('moldlab-core/src/foldable/foldable-mechanical-report-tools.mjs');
const index = read('moldlab-core/src/foldable/index.mjs');
const translations = read('js/traducciones.js');

for (const id of ['foldable-mechanical-report-file', 'foldable-import-mechanical-report', 'foldable-export-mechanical-reports', 'foldable-report-profile-summary', 'foldable-report-test-matrix']) {
  assert.match(html, new RegExp(`id="${id}"`), `missing phase 13 control ${id}`);
}
assert.match(html, /id="foldable-mechanical-report-file"[^>]*multiple/);
for (const token of [
  'createFoldableMechanicalTestBatchExport', 'parseFoldableMechanicalTestBatchExport',
  'summarizeFoldableMechanicalTestsByProfile', 'buildFoldableMechanicalTestMatrix',
  'function importMechanicalTestReports', 'function exportMechanicalTestBatch',
  'function renderMechanicalProfileSummary', 'function renderMechanicalProtocolMatrix',
  'batchImportId', 'batchFileName', "requestDb('write'", 'parsedCount > 500',
]) assert.ok(workspace.includes(token), `missing UI workflow contract ${token}`);
for (const token of [
  'FOLDABLE_MECHANICAL_TEST_BATCH_EXPORT_SCHEMA', 'createFoldableMechanicalTestBatchExport',
  'parseFoldableMechanicalTestBatchExport', 'summarizeFoldableMechanicalTestsByProfile',
  'buildFoldableMechanicalTestMatrix', 'unverifiedFields', 'protocolVariantCount',
]) assert.ok(core.includes(token), `missing core contract ${token}`);
for (const token of ['createFoldableMechanicalTestBatchExport', 'parseFoldableMechanicalTestBatchExport', 'summarizeFoldableMechanicalTestsByProfile', 'buildFoldableMechanicalTestMatrix']) {
  assert.ok(index.includes(token), `missing public export ${token}`);
}
const keys = [
  'EN MIGRACIÓN · FASE 14', 'Abrir módulo (fase 14)', 'Motor propio MoldLab Core · Fase 14',
  'Importar conjunto JSON', 'Exportar conjunto JSON', 'Seleccionar uno o varios informes JSON de MoldLab.',
  'Importa informes individuales o un conjunto exportado por MoldLab. Se omiten duplicados y se informa de los archivos no válidos.',
  'Resumen por configuración de impresión', 'Matriz de protocolos registrados',
  'Resumen descriptivo; los valores agregados no certifican resistencia ni vida útil.',
  'La matriz refleja únicamente protocolos realmente registrados; no propone cargas ni declara resultados aptos.',
  'Importación finalizada: {imported} importados, {duplicates} duplicados, {failed} archivos con errores.',
  'El conjunto supera el tamaño máximo permitido de 20 MB.', 'Límite de 50 archivos por importación.',
];
for (const phrase of keys) {
  assert.ok(translations.includes(phrase), `missing translation key: ${phrase}`);
  const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = translations.match(new RegExp(`[\\'"]${escaped}[\\'"]:\\[([^\\]]+)\\]`));
  assert.ok(match, `missing translation array: ${phrase}`);
  const values = match[1].match(/[\\'"](?:[^\\'"\\\\]|\\\\.)*[\\'"]/g) || [];
  assert.equal(values.length, 7, `translation must include seven secondary languages: ${phrase}`);
}
assert.doesNotMatch(workspace, /retired-external-app\.app/i);
console.log('PASS PCP 2.0.512: batch report transfer, profile summaries, protocol matrix, SQLite persistence and seven-language translations.');

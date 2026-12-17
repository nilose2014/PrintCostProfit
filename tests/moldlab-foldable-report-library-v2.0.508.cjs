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

for (const id of [
  'foldable-mechanical-report-file', 'foldable-import-mechanical-report',
  'foldable-report-filter-printer', 'foldable-report-filter-material',
  'foldable-report-filter-profile', 'foldable-report-filter-calibration',
  'foldable-report-filter-clear', 'foldable-report-compare-left',
  'foldable-report-compare-right', 'foldable-report-compare',
  'foldable-report-comparison-result', 'foldable-report-tools-status',
]) assert.match(html, new RegExp(`id="${id}"`), `missing UI control ${id}`);

for (const token of [
  'parseFoldableMechanicalTestExport', 'fingerprintFoldableMechanicalTestReport',
  'getFoldableMechanicalTestContext', 'filterFoldableMechanicalTestEntries',
  'compareFoldableMechanicalTestReports', 'function importMechanicalTestReports',
  'function renderSavedMechanicalReportList', 'function renderMechanicalComparison',
  'sourceRecordId: data.importInfo?.sourceRecordId || id', 'exportedFromRecordId: id', '2 * 1024 * 1024', 'No se ha creado un duplicado',
  "requestDb('write'", "requestDb('read'", "requestDb('all'",
]) assert.ok(workspace.includes(token), `missing workflow feature ${token}`);

for (const token of [
  'parseFoldableMechanicalTestExport', 'fingerprintFoldableMechanicalTestReport',
  'getFoldableMechanicalTestContext', 'filterFoldableMechanicalTestEntries',
  'compareFoldableMechanicalTestReports', 'contextStatus', 'interpretation', 'protocol',
]) assert.ok(core.includes(token), `missing core contract ${token}`);
assert.ok(index.includes('foldable-mechanical-report-tools.mjs'));

const keys = [
  'EN MIGRACIÓN · FASE 14', 'Abrir módulo (fase 14)', 'Motor propio MoldLab Core · Fase 14',
  'La fase 14 permite seleccionar subconjuntos de informes y generar paquetes JSON y reportes HTML imprimibles; los resultados siguen siendo descriptivos y no certifican resistencia ni vida útil.',
  'Importar informe mecánico', 'Importa un JSON exportado por MoldLab. Los duplicados se detectan y no se vuelven a guardar.',
  'Archivo de informe JSON', 'Importar informe', 'Filtrar historial', 'Todos', 'Perfil de impresión',
  'Calibración', 'Limpiar filtros', 'Comparar dos informes', 'Primer informe', 'Segundo informe',
  'Selecciona un informe', 'Comparar informes', 'Comparación descriptiva', 'Dato',
  'Mismo contexto de impresión y calibración.',
  'Los contextos de impresión o calibración son distintos; compara con cautela.',
  'Hay datos de contexto sin registrar; la comparación no puede considerarse equivalente.',
  'No se han seleccionado dos informes diferentes.', 'Selecciona un archivo JSON de informe mecánico.',
  'El archivo supera el tamaño máximo permitido de 2 MB.', 'El informe JSON no es compatible o está incompleto.',
  'Este informe ya está guardado. No se ha creado un duplicado.', 'Informe mecánico importado en SQLite.',
  'No se ha podido importar el informe mecánico.', 'No hay informes que coincidan con los filtros.',
  'Diferente', 'Igual', 'No se ha podido comparar los informes.', 'Registro importado',
  'Contexto de fabricación', 'Protocolo de ensayo', 'Observaciones registradas', 'Holgura diametral de calibración (mm)', 'Condición de montaje', 'Descripción del soporte', 'Carga aplicada (N)', 'Dirección de carga', 'Método de ciclos', 'Filamento',
  'Comparación descriptiva de datos registrados. Las diferencias no demuestran causalidad, resistencia ni vida útil.',
  'Comparación descriptiva generada.',
];
for (const phrase of keys) {
  assert.ok(translations.includes(phrase), `missing translation key: ${phrase}`);
  const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = translations.match(new RegExp(`['\"]${escaped}['\"]:\\[([^\\]]+)\\]`));
  assert.ok(match, `missing translation array: ${phrase}`);
  const values = match[1].match(/['\"](?:[^'\"\\]|\\.)*['\"]/g) || [];
  assert.equal(values.length, 7, `translation must include seven secondary languages: ${phrase}`);
}

console.log('PASS PCP 2.0.512: phase 12 report import, duplicate protection, manufacturing filters, descriptive comparison, SQLite and seven-language translations are connected.');

'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const html = read('moldlab-workspace/index.html');
const workspace = read('moldlab-workspace/foldable-workspace.mjs');
const css = read('moldlab-workspace/workspace.css');
const translations = read('js/traducciones.js');

for (const id of [
  'foldable-report-selection-count', 'foldable-select-visible-mechanical-reports',
  'foldable-clear-mechanical-report-selection', 'foldable-export-selected-mechanical-reports',
  'foldable-export-mechanical-report-html', 'foldable-mechanical-test-list',
]) assert.ok(html.includes(`id="${id}"`), `missing current foldable control ${id}`);
for (const token of [
  'selectedMechanicalReportIds', 'getVisibleMechanicalReportEntries', 'getSelectedMechanicalReportEntries',
  'updateMechanicalSelectionControls', 'selectVisibleMechanicalReports', 'clearMechanicalReportSelection',
  'function exportSelectedMechanicalTestBatch', 'function exportSelectedMechanicalTestHtmlReport',
  'escapeMechanicalReportHtml', 'createFoldableMechanicalTestBatchExport',
  'summarizeFoldableMechanicalTestsByProfile', 'buildFoldableMechanicalTestMatrix',
  "downloadBlob(blob, `informes-mecanicos-seleccion-", "downloadBlob(blob, `informe-mecanico-moldlab-",
  "addEventListener('change'", "addEventListener('click', selectVisibleMechanicalReports)",
]) assert.ok(workspace.includes(token), `missing phase 14 workflow token ${token}`);
assert.match(css, /foldable-report-selection/);
assert.match(css, /foldable-report-select-label/);
assert.match(html, /Selecciona los registros del historial que quieres incluir/);
assert.match(html, /El Acordeón lateral PRO utiliza un bastidor de escalera con base ampliada y cuatro brazos estabilizadores desmontables/);
assert.match(html, /tapas articuladas con pasador pasante y cierre frontal/);
assert.match(html, /No levantes el conjunto por el asa con bandejas abiertas o cargadas/);

const phrases = [
  'RECONSTRUCCIÓN DE CAJONES', 'Abrir módulo de cajones', 'Motor propio MoldLab Core · Geometría funcional', 'Organizador plegable de cajones', 'Número de cajones por piso', 'Espesor de las paredes de los cajones',
  'Selección de informes', 'Seleccionar para exportar', 'Seleccionar informes visibles', 'Limpiar selección',
  'Exportar selección JSON', 'Generar informe HTML', 'Informes seleccionados: {count}',
  'No hay informes seleccionados para exportar.', 'Informe mecánico de MoldLab', 'Resumen de fabricación',
  'Matriz de protocolos', 'Detalle de informes', 'El informe HTML se ha generado. Ábrelo en el navegador y usa Imprimir para guardarlo como PDF.',
  'Este documento es descriptivo y reproduce únicamente datos registrados; no certifica resistencia, carga máxima ni vida útil.',
  'Selecciona los registros del historial que quieres incluir. El informe HTML se puede imprimir o guardar como PDF desde el navegador.',
  'El conjunto seleccionado supera el tamaño máximo permitido de 20 MB.',
];
for (const phrase of phrases) {
  assert.ok(translations.includes(phrase), `missing translation key: ${phrase}`);
  const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = translations.match(new RegExp(`[\\'"]${escaped}[\\'"]:\\[([^\\]]+)\\]`));
  assert.ok(match, `missing translation array: ${phrase}`);
  const values = match[1].match(/[\\'"](?:[^\\'"\\\\]|\\\\.)*[\\'"]/g) || [];
  assert.equal(values.length, 7, `translation must include seven secondary languages: ${phrase}`);
}
assert.doesNotMatch(workspace, /retired-external-app\.app/i);
console.log('PASS PCP 2.0.512: compartment rebuild label and phase 14 report-selection functionality remain translated and available.');

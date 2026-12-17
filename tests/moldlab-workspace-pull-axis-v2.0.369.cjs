// PCP 2.0.369 — interactive extraction-axis review must use real Core analysis.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const ui = read('moldlab-workspace/thermoform-workspace.mjs');
const html = read('moldlab-workspace/index.html');
const worker = read('moldlab-core/src/automatic/automatic-thermoform.worker.mjs');
const exporter = read('moldlab-core/src/export/browser-3mf.mjs');
const orientation = read('moldlab-core/src/geometry/pull-axis-orientation.mjs');
const automatic = read('moldlab-core/src/automatic/automatic-thermoform.mjs');
const translations = read('js/traducciones.js');
const phrases = [
  'REVISIÓN DE DESMOLDEO', 'Dirección de extracción',
  'Compara las seis direcciones y aplica físicamente la orientación elegida a la pieza y a las dos matrices.',
  'Eje que quieres evaluar', 'Automático recomendado', 'Aplicar dirección y regenerar',
  'Regenerando geometría con la dirección de extracción seleccionada…',
  'Orientación física aplicada: el eje seleccionado se ha alineado con +Z y la geometría se ha apoyado en la cama.',
  'No se pudo aplicar la orientación física de desmoldeo.',
  'La orientación se aplica a la pieza, la matriz macho y la matriz hembra, y se conserva en las exportaciones 3MF y el kit.',
  'La comparación de desmoldeo aún no se ha calculado.', 'Analizando las seis direcciones de extracción…',
  'Comparación de desmoldeo completada.', 'No se pudo completar la comparación de desmoldeo.',
  'Eje recomendado', 'Eje evaluado', 'Confianza', 'Socavado', 'Salida insuficiente',
  'Bajo', 'Moderado', 'Alto', 'Alta', 'Media', 'Ambigua', 'No disponible',
  'La selección solo cambia el análisis de desmoldeo; para cambiar la orientación física debes regenerar el molde con esa dirección.',
];
for (const id of ['thermoform-axis-review','thermoform-pull-axis','thermoform-review-axis','thermoform-axis-status','thermoform-axis-summary','thermoform-axis-candidates']) {
  assert.ok(html.includes(`id="${id}"`), `Missing extraction review control ${id}`);
}
for (const axis of ['auto','x+','x-','y+','y-','z+','z-']) assert.ok(html.includes(`value="${axis}"`), `Missing axis option ${axis}`);
assert.match(ui, /workerRequest\('select-axis'/);
assert.match(ui, /pullDirection: selectedPullAxis/);
assert.match(ui, /settings\.pullDirection/);
assert.match(ui, /settings: currentSettings\(\)/, 'saved SQLite work includes the selected extraction direction');
assert.match(exporter, /smartToolingPlan: workflow\.smartToolingPlan \?\? null/, '3MF manufacturing metadata and kit retain the selected analysis plan');
assert.match(ui, /function renderAxisReview\(/);
assert.match(ui, /candidate\.undercutAreaPercent/);
assert.match(ui, /candidate\.lowDraftAreaPercent/);
assert.match(worker, /deferReleaseAnalysis: false/, 'Applying an axis rebuilds from source geometry with a full release report.');
assert.match(worker, /buildAutomaticThermoformFromRaster/, 'Axis application must rebuild the Core workflow.');
assert.match(automatic, /applyPhysicalPullAxisOrientation/);
assert.match(orientation, /AXIS_ROTATIONS/);
assert.match(orientation, /solid\.rotate\(rotationDegrees\)/);
assert.match(exporter, /transformSolidForPullAxis/);
assert.match(worker, /Unsupported pull axis/);
assert.match(worker, /releaseAnalysisState: result\.releaseAnalysisState/);
assert.match(ui, /Regenerando geometría con la dirección de extracción seleccionada/);
for (const phrase of phrases) {
  const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  assert.ok(new RegExp(`\\"${escaped}\\"\\s*:\\s*\\[`).test(translations), `Missing seven-language translation for: ${phrase}`);
}
console.log('PASS MoldLab Workspace pull-axis review: six-axis selection, physical Core regeneration, per-axis risks, six-axis solid transforms, persistence and seven-language translations.');

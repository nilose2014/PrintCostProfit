const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

test('phase 9 core profile contract, UI and SQLite workflow are connected', () => {
  const core = read('moldlab-core/src/foldable/foldable-calibration-profile.mjs');
  const index = read('moldlab-core/src/foldable/index.mjs');
  const workspace = read('moldlab-workspace/foldable-workspace.mjs');
  const html = read('moldlab-workspace/index.html');
  const phrases = read('js/traducciones.js');
  for (const token of ['FOLDABLE_CALIBRATION_PROFILE_SCHEMA', 'createFoldableCalibrationProfile', 'parseFoldableCalibrationProfile', 'compareFoldableCalibrationContext', 'applyFoldableCalibrationProfile']) assert.ok(core.includes(token), token);
  for (const token of ['foldable-calibration-profile.mjs', 'createFoldableCalibrationProfile', 'applyFoldableCalibrationProfile']) assert.ok(index.includes(token), token);
  for (const id of ['foldable-calibration-sample', 'foldable-calibration-printer', 'foldable-calibration-material', 'foldable-save-calibration', 'foldable-calibration-saved-list']) assert.ok(html.includes(`id="${id}"`), id);
  for (const token of ['refreshSavedCalibrations', 'saveCalibrationProfile', 'applySavedCalibration', 'activeFoldablePrintConditions', 'disenos-plegables-calibration', 'moldlab-foldable-calibration-record-1.0']) assert.ok(workspace.includes(token), token);
  for (const phrase of ['Guardar calibración', 'Calibración guardada en SQLite.', 'Aplicar al diseño', 'Resultados de calibración guardados', 'Perfil de máquina', 'Perfil de proceso', 'Boquilla', 'Altura de capa']) assert.ok(phrases.includes(phrase), phrase);
});

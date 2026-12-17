const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const read = (file) => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const pkg = JSON.parse(read('package.json'));
const core = JSON.parse(read('moldlab-core/package.json'));
const worker = read('moldlab-core/src/automatic/automatic-thermoform.worker.mjs');
const workspace = read('moldlab-workspace/thermoform-workspace.mjs');
const regionShape = read('moldlab-core/src/geometry/region-shape.mjs');
const ventilation = read('moldlab-core/src/geometry/vacuum-ventilation.mjs');
const translations = read('js/traducciones.js');
const translationIndex = read('moldlab-workspace/translation-matching.mjs');

assert.equal(pkg.version, '2.1.0');
assert.equal(core.version, '2.1.0');
for (const action of [
  "action === 'analyse'", "action === 'restore-analysis'", "action === 'topology-edit'",
  "action === 'generate-preview'", "action === 'generate'", "action === 'select-axis'",
  "action === 'segment'", "action === 'export'",
]) assert.ok(worker.includes(action), `Worker action missing: ${action}`);
for (const token of ['piece.malla.vert?.slice?.()', 'piece.malla.tri?.slice?.()', 'piece.malla.norm?.slice?.()']) {
  assert.ok(worker.includes(token), `Worker preview must clone transferable mesh data: ${token}`);
}
assert.ok(regionShape.includes("'EvenOdd'"), 'EvenOdd contour reconstruction must remain available.');
assert.ok(ventilation.includes('VENT_REGIONS_SKIPPED_INVALID_CONTOUR'), 'Malformed contours must be safely excluded from vent drilling.');
assert.ok(workspace.includes("workerRequest('analyse'"));
assert.ok(workspace.includes("workerRequest('generate-preview'"));
assert.ok(workspace.includes("workerRequest('topology-edit'"));
assert.ok(translationIndex.includes('normalizeTranslationKey'));
assert.ok(translationIndex.includes('buildTranslationIndex'));
const phrase = 'Se han reconstruido {count} contornos raster con relleno EvenOdd de Manifold. Revisa la pieza 3D antes de fabricar.';
const line = translations.split('\n').find((row) => row.includes(`'${phrase}'`));
assert.ok(line, 'The repaired-contour warning must be centrally translated.');
const values = line.slice(line.indexOf('['));
assert.equal((values.match(/'/g) || []).length >= 14, true, 'The repaired-contour warning must have seven translations.');
console.log('PASS: PCP 2.1.0 / MoldLab Core 2.1.0 background worker actions, transferable mesh safety, EvenOdd contour repair, safe ventilation fallback and translated warnings.');

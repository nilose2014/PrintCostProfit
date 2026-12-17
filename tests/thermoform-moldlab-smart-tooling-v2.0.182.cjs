const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const read = (file) => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const pkg = JSON.parse(read('package.json'));
const lock = JSON.parse(read('package-lock.json'));
const core = JSON.parse(read('moldlab-core/package.json'));
const bridge = read('moldlab-core/pcp-bridge.mjs');
const plan = read('moldlab-core/src/analysis/smart-tooling-plan.mjs');
const integrity = read('moldlab-core/src/automatic/manufacturing-integrity.mjs');
const automatic = read('moldlab-core/src/automatic/automatic-thermoform.mjs');
const workspace = read('moldlab-workspace/thermoform-workspace.mjs');
const worker = read('moldlab-core/src/automatic/automatic-thermoform.worker.mjs');
const translations = read('js/traducciones.js');

assert.equal(pkg.version, '2.1.0');
assert.equal(lock.version, '2.1.0');
assert.equal(lock.packages[''].version, '2.1.0');
assert.equal(core.version, '2.1.0');
assert.equal(lock.packages['moldlab-core'].version, '2.1.0');
assert.equal(read('VERSION').trim(), '2.1.0');
assert.equal(read('BUILD_ID').trim(), '2.1.0');
assert.ok(bridge.includes("PCP_MOLDLAB_CORE_VERSION = '2.1.0'"));
assert.ok(bridge.includes("PCP_MOLDLAB_INTEGRATION_VERSION = '2.1.0'"));
assert.ok(plan.includes('export function buildSmartToolingPlan'));
assert.ok(plan.includes('function riskOf(candidate)'));
assert.ok(plan.includes('CONSIDER_BETTER_PULL_AXIS'));
for (const axis of ["'z+'", "'z-'", "'x+'", "'x-'", "'y+'", "'y-'"]) {
  assert.ok(plan.includes(axis), `Smart tooling must evaluate axis ${axis}`);
}
for (const code of ['RING_SELF_INTERSECTION', 'HOLE_OUTSIDE_OUTER_CONTOUR', 'REGIONS_OVERLAP', 'REGION_OUTSIDE_PLATE']) {
  assert.ok(integrity.includes(code), `Missing manufacturing-integrity rule ${code}`);
}
for (const token of ['buildSmartToolingPlan', 'smartToolingPlanSummary', 'manufacturingIntegrity', 'readyForExport']) {
  assert.ok(automatic.includes(token), `Automatic thermoform flow is missing ${token}`);
}
assert.ok(workspace.includes('function renderAxisReview('));
assert.ok(workspace.includes('function renderManufacturingPreflight('));
assert.ok(workspace.includes('renderAxisReview(result.smartToolingPlan)'));
assert.ok(workspace.includes('renderManufacturingPreflight(result.physicalManufacturingPreflight, errors)'));
assert.ok(workspace.includes("workerRequest('select-axis'"));
for (const action of ["action === 'analyse'", "action === 'generate-preview'", "action === 'generate'", "action === 'select-axis'", "action === 'segment'", "action === 'export'"]) {
  assert.ok(worker.includes(action), `Background worker action missing: ${action}`);
}
for (const phrase of [
  'Comparador inteligente de desmoldeo',
  'Se han comparado {count} direcciones. Mejor resultado: {axis}. Confianza: {confidence}.',
  'Índice {score}',
  'Socavado {undercut}% · salida baja {draft}%',
  'Seleccionar un eje vuelve a evaluar el desmoldeo. No gira ni reconstruye las matrices: la orientación física debe aplicarse en el laminador o en el diseño de fabricación. Confirma siempre el resultado con una prueba real.',
  'No se puede exportar: la revisión detectó {errors} errores bloqueantes. Corrige la geometría y vuelve a generar.',
]) {
  const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  assert.equal((translations.match(new RegExp(escaped, 'g')) || []).length, 1, `Expected one central translation for ${phrase}`);
  const line = translations.split('\n').find((row) => row.includes(phrase));
  assert.ok(line, `Missing translation row ${phrase}`);
  const arrayPart = line.slice(line.indexOf('['));
  assert.equal(((arrayPart.match(/'/g) || []).length + (arrayPart.match(/\"/g) || []).length) >= 14, true, `Expected seven translated values for ${phrase}`);
}
assert.ok(translations.includes('拓扑检查：'));
assert.ok(translations.includes('建议脱模方向：'));
console.log('PASS: PCP 2.1.0 / MoldLab Core 2.1.0 smart six-axis tooling, manufacturing integrity, background workflow, UI review panels and 8-language translations.');

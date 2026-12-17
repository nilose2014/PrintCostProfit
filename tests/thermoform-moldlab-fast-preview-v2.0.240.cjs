const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');

const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const pkg = JSON.parse(read('package.json'));
const lock = JSON.parse(read('package-lock.json'));
const worker = read('moldlab-core/src/automatic/automatic-thermoform.worker.mjs');
const ui = read('moldlab-workspace/termoformado/facil/facil.js');
const translations = read('js/traducciones.js');
const fallback = read('moldlab-workspace/editor/idioma-map.js');
const html = read('Print_Cost_Profit.html');

for (const [label, value] of [
  ['package.json', pkg.version],
  ['package-lock.json', lock.version],
  ['package-lock root', lock.packages[''].version],
  ['VERSION', read('VERSION').trim()],
  ['BUILD_ID', read('BUILD_ID').trim()],
]) assert.equal(value, '2.0.317', `${label} must match PCP 2.0.317`);
assert.ok(read('desktop/electron/main.cjs').includes("const PUBLIC_VERSION = '2.0.317';"));
assert.ok(html.includes('v2.0.317') && html.includes('2.0.317</strong>'));
assert.ok(html.includes('js/traducciones.js?b=20261128-249'));

const generateStart = worker.indexOf("if (action === 'generate') {");
const axisStart = worker.indexOf("if (action === 'select-axis') {");
assert.ok(generateStart >= 0 && axisStart > generateStart, 'worker generate action must exist');
const generateBlock = worker.slice(generateStart, axisStart);
assert.ok(generateBlock.includes('buildAutomaticThermoformFromRaster'), 'initial geometry must still be built');
assert.ok(generateBlock.includes('postSnapshot(id)'), 'worker must publish a preview snapshot in initial generation');
assert.ok(!generateBlock.includes('segmentRasterMouldSet'), 'bed segmentation must not run in the initial generation action');
assert.ok(!generateBlock.includes("stage: 'segmenting'"), 'initial generation must not wait for bed segmentation');
const segmentStart = worker.indexOf("if (action === 'segment') {");
const exportStart = worker.indexOf("if (action === 'export') {");
assert.ok(segmentStart >= 0 && exportStart > segmentStart);
const segmentBlock = worker.slice(segmentStart, exportStart);
assert.ok(segmentBlock.includes('segmentRasterMouldSet'), 'bed segmentation must remain available through its independent worker action');

assert.ok(ui.includes('segmentandoMatricesImagen'), 'segmentation must have its own UI state');
assert.ok(ui.includes("this._programarSegmentacionMatricesImagen(220)"), 'segmentation must start only after the initial result has been painted');
assert.ok(ui.includes("_solicitarMoldLab('segment'"), 'the UI must use the independent segmentation worker action');
assert.ok(ui.includes("tr('tf.w.image-mould.segment-pending')"));
assert.ok(ui.includes("tr('tf.w.image-mould.segmenting')"));

for (const key of ['tf.w.image-mould.segment-pending', 'tf.w.image-mould.segmenting']) {
  const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const line = translations.match(new RegExp(`^[ \\t]*"${escaped}":[ \\t]*\\[([^\\n]+)\\]`, 'm'));
  assert.ok(line, `central translation ${key} must exist`);
  const values = [...line[1].matchAll(/"((?:[^"\\]|\\.)*)"/g)];
  assert.equal(values.length, 7, `${key} must have all seven translated languages`);
  assert.ok(fallback.includes(`FALLBACK['${key}']`), `${key} must have a Spanish embedded fallback`);
}

console.log('PASS: PCP 2.0.317 publishes MoldLab matrices and preview before printer-bed segmentation; segmentation remains available as a separate task; version/cache and seven-language translations are synchronized.');

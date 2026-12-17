'use strict';
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
const pkg = JSON.parse(read('package.json'));
const lock = JSON.parse(read('package-lock.json'));
const core = JSON.parse(read('moldlab-core/package.json'));
const version = pkg.version;
const workspaceHtml = read('moldlab-workspace/index.html');
const workspace = read('moldlab-workspace/workspace.mjs');
const thermoformUi = read('moldlab-workspace/thermoform-workspace.mjs');
const viewer = read('moldlab-workspace/thermoform-webgl-viewer.mjs');
const worker = read('moldlab-core/src/automatic/automatic-thermoform.worker.mjs');
const auto = read('moldlab-core/src/automatic/automatic-thermoform.mjs');
const exporter = read('moldlab-core/src/export/browser-3mf.mjs');

assert.equal(pkg.version, version);
assert.equal(lock.version, version);
assert.equal(lock.packages[''].version, version);
assert.equal(lock.packages['moldlab-core'].version, core.version);
assert.match(core.version, /^\d+\.\d+\.\d+$/);
assert.equal(read('VERSION').trim(), version);
assert.equal(read('BUILD_ID').trim(), version);
assert.ok(read('Print_Cost_Profit.html').includes(`v${version}`));
assert.ok(workspaceHtml.includes(`workspace.mjs?build=${version}`));
assert.ok(workspace.includes(`thermoform-workspace.mjs?build=${version}`));
assert.ok(workspace.includes('createThermoformWorkspace'));
assert.ok(thermoformUi.includes(`automatic-thermoform.worker.mjs?build=${version}`));
assert.ok(thermoformUi.includes("workerRequest('generate-preview'"));
assert.ok(thermoformUi.includes("workerRequest('complete-tooling'"));
assert.ok(thermoformUi.includes("generate('hardware')"));
assert.ok(thermoformUi.includes('viewer.setObjects('));
assert.ok(thermoformUi.includes('createTwoSidedThermoformPreviewObjects'));
assert.ok(viewer.includes("canvas.getContext('webgl2'"));
assert.ok(viewer.includes('gl.drawElements(gl.TRIANGLES'));
assert.ok(worker.includes(`automatic-thermoform.mjs?build=${version}`));
assert.ok(worker.includes('buildAutomaticThermoformFromRaster(await runtime(), edits.analysis, {'));
assert.ok(worker.includes("if (action === 'generate-preview')"));
assert.ok(worker.includes("if (action === 'complete-tooling')"));
assert.ok(worker.includes('exportAutomaticThermoform3mfBrowser'));
assert.ok(worker.includes('exportAutomaticThermoformKitBrowser'));
assert.ok(auto.includes("engineVersion: '2.63.0'"));
assert.ok(auto.includes('buildThermoformPrintedSheet(runtime, nativeDesign)'), 'automatic raster path must build the native formed sheet');
assert.ok(auto.includes('createProductionFormedModel(runtime, nativeSheet, converted.project)'), 'automatic raster path must build the production geometry');
assert.ok(auto.includes('installNativeProductionTooling(runtime, mould, nativeDesign, nativeSheet)'), 'automatic raster path must install native positive/negative moulds');
assert.ok(!/id="thermoform-fasteners" type="checkbox" checked/.test(workspaceHtml), 'automatic mould screw bosses must be off by default in the UI');
assert.ok(thermoformUi.includes("fastenersEnabled: booleanInput(root, 'thermoform-fasteners', false)"), 'missing fastener setting must default to off');
assert.ok(auto.includes('tornillos: options.fastenersEnabled === true'), 'automatic vector bridge must enable screws only by explicit opt-in');
const rasterMould = read('moldlab-core/src/automatic/raster-mould.mjs');
assert.ok(rasterMould.includes('fastenersEnabled: options.fastenersEnabled === true'), 'automatic raster project must keep screw bosses disabled unless explicitly enabled');
assert.ok(auto.includes('export function completeAutomaticThermoformTooling(result, options = {})'), 'deferred tooling must be completed from the cached preview result');
assert.ok(auto.includes('estimateSolidEquivalentMaterial'));
assert.ok(auto.includes('inspectRasterManufacturingQuality'));
assert.ok(auto.includes('inspectManufacturingIntegrity'));
assert.ok(auto.includes('manufacturingIntegrityStatus'));
assert.ok(exporter.includes('exportAutomaticThermoform3mfBrowser'));
assert.ok(exporter.includes('exportAutomaticThermoformKitBrowser'));
assert.ok(exporter.includes('manufacturingIntegrity: workflow.manufacturingIntegrity ?? null'));

const translations = read('js/traducciones.js');
const phrases = [
  'Ver pieza prensada 3D',
  'Descargar kit automático completo',
  'Descargar conjunto de inspección 3MF',
  'Pieza prensada generada automáticamente: {n} cuerpos · {r} regiones · MoldLab {version}.',
  'No se pudo abrir la vista previa 3D de la pieza automática.',
];
for (const phrase of phrases) assert.ok(translations.includes(phrase), `Missing central translation ${phrase}`);
const marker = '/* v2.0.177 — vista previa de pieza prensada';
const start = translations.indexOf(marker);
assert.ok(start >= 0, 'Missing current automatic-workflow translation block');
const sandbox = { window: { PCP_I18N: { dictionary: {}, refresh() {} } } };
vm.runInNewContext(translations.slice(start), sandbox, { timeout: 1000 });
for (const phrase of phrases) {
  const values = sandbox.window.PCP_I18N.dictionary[phrase];
  assert.ok(Array.isArray(values), `Missing phrase dictionary entry ${phrase}`);
  assert.equal(values.length, 7, `Expected seven translations for ${phrase}`);
}
console.log(`PASS PCP ${version}: active independent workspace, automatic raster generation, offline WebGL2 preview, two-sided view, MoldLab Core and 3MF/ZIP exports with synchronized versions and translations.`);

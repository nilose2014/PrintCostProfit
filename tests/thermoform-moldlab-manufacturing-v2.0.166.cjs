// Regression contract migrated to the current MoldLab workspace/Core layout.
// This intentionally replaces references to the retired `termoformado/facil`
// runtime with the modules that now own the same workflow.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '..');
const read = relative => fs.readFileSync(path.join(root, relative), 'utf8');

const pkg = JSON.parse(read('package.json'));
const lock = JSON.parse(read('package-lock.json'));
assert.match(pkg.version, /^\d+\.\d+\.\d+$/);
assert.equal(lock.version, pkg.version);
assert.equal(lock.packages[''].version, pkg.version);
assert.equal(read('VERSION').trim(), pkg.version);
assert.equal(read('BUILD_ID').trim(), pkg.version);

const workspace = read('moldlab-workspace/thermoform-workspace.mjs');
const workspaceHtml = read('moldlab-workspace/index.html');
const worker = read('moldlab-core/src/automatic/automatic-thermoform.worker.mjs');
const rasterMould = read('moldlab-core/src/automatic/raster-mould.mjs');
const automatic = read('moldlab-core/src/automatic/automatic-thermoform.mjs');
const mouldBuilder = read('moldlab-core/src/geometry/build-mould-set.mjs');
const vacuum = read('moldlab-core/src/geometry/vacuum-ventilation.mjs');
const exporter = read('moldlab-core/src/export/browser-3mf.mjs');
const index = read('moldlab-core/src/index.mjs');
const translations = read('js/traducciones.js');

for (const token of [
  'machineMode: $(\'thermoform-machine-mode\', root).value',
  'machineModeExplicit: machineModeTouched',
  'inferMachineModeFromPalette(analysis.palette)',
  'data-machine-mode-choice',
  'vacuumChannelsEnabled: booleanInput(root, \'thermoform-vacuum\', true)',
]) assert.ok(workspace.includes(token), `Workspace is missing ${token}`);
for (const token of ['id="thermoform-machine-mode"', 'data-machine-mode-choice="monocolor"', 'data-machine-mode-choice="multicolor"', 'id="thermoform-vacuum"']) {
  assert.ok(workspaceHtml.includes(token), `Workspace markup is missing ${token}`);
}
assert.ok(worker.includes('buildAutomaticThermoformFromRaster'), 'Background worker is missing the current raster production pipeline');
for (const token of [
  "machineMode === 'auto' ? (paletteCount > 1 ? 'multicolor' : 'monocolor') : machineMode",
  "recommendedExport: printMode === 'multicolor' ? '3MF' : 'STL'",
  'vacuumPortDiameter: options.vacuumPortDiameterMm ?? 4.0',
]) assert.ok(rasterMould.includes(token), `Raster manufacturing path is missing ${token}`);
assert.ok(automatic.includes('multicolorComponents'), 'Automatic thermoform does not retain colour-separated components');
for (const token of ['multicolorComponents.map', 'machineProfile', "recommendedExport: '3MF'", "recommendedExport: 'STL'"]) {
  assert.ok(exporter.includes(token), `3MF/STL exporter is missing ${token}`);
}
for (const token of ['vacuumPortDiameter', 'planVacuumVentilation', 'vacuumPortDiameterMm']) {
  assert.ok(vacuum.includes(token) || mouldBuilder.includes(token), `Vacuum tooling is missing ${token}`);
}
assert.ok(index.includes("export { planVacuumVentilation }"), 'Vacuum planner must be exported by MoldLab Core');

// Verify that every original visible manufacturing label still has all seven
// non-Spanish translations in the central dictionary.
const marker = '/* v2.0.129 — PCP MoldLab: identidad de interfaz y flujo guiado propio. */';
assert.ok(translations.includes('/* v2.0.166 — controles de fabricación MoldLab'), 'Missing manufacturing translation additions');
const start = translations.indexOf(marker);
assert.ok(start >= 0, 'Missing central translation dictionary block');
const sandbox = { window: { PCP_I18N: { dictionary: {}, refresh() {} } } };
vm.runInNewContext(translations.slice(start), sandbox, { timeout: 1000 });
const dictionary = sandbox.window.PCP_I18N.dictionary;
for (const phrase of [
  'Tipo de impresora', 'Automático según los colores',
  'Monocolor · exportar STL', 'Multicolor · exportar 3MF',
  'Monocolor', 'Multicolor', 'Diámetro de toma de vacío (mm)', 'Toma lateral de vacío'
]) {
  assert.ok(Array.isArray(dictionary[phrase]), `Missing 8-language translation: ${phrase}`);
  assert.equal(dictionary[phrase].length, 7, `Expected seven translations for ${phrase}`);
}

console.log(`PASS PCP ${pkg.version}: current MoldLab machine-mode selection, raster manufacturing, multicolour 3MF / monocolour STL, vacuum tooling and 8-language translation coverage.`);

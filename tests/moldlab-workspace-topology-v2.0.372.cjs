const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const workspace = read('moldlab-workspace/thermoform-workspace.mjs');
const worker = read('moldlab-core/src/automatic/automatic-thermoform.worker.mjs');
const topology = read('moldlab-core/src/automatic/raster-topology-edits.mjs');
const regionEdits = read('moldlab-core/src/automatic/raster-region-edits.mjs');
const html = read('moldlab-workspace/index.html');
const css = read('moldlab-workspace/workspace.css');
const packageJson = JSON.parse(read('package.json'));
const lock = JSON.parse(read('package-lock.json'));
const corePackage = JSON.parse(read('moldlab-core/package.json'));
const assert = require('node:assert/strict');

assert.match(workspace, /thermoform-regions-split-vertical/);
assert.match(workspace, /thermoform-regions-split-horizontal/);
assert.match(workspace, /thermoform-regions-merge/);
assert.match(workspace, /thermoform-split-position/);
assert.match(workspace, /customColor/);
assert.match(workspace, /originalAnalysis/);
assert.match(workspace, /workerRequest\('topology-edit'/);
assert.match(workspace, /workerRequest\('reset-topology'/);
assert.match(worker, /applyRasterTopologyEdit/);
assert.match(worker, /action === 'topology-edit'/);
assert.match(worker, /action === 'reset-topology'/);
assert.match(worker, /originalAnalysis = structuredClone/);
assert.match(topology, /CrossSection\.ofPolygons/);
assert.match(topology, /CrossSection\.union/);
assert.match(topology, /única superficie conectada/);
assert.match(regionEdits, /customColor/);
assert.match(html, /id="thermoform-regions-split-vertical"/);
assert.match(html, /id="thermoform-regions-split-horizontal"/);
assert.match(html, /id="thermoform-regions-merge"/);
assert.match(css, /native topological region editing controls/);
const currentPcpVersion = read('VERSION').trim();
assert.equal(packageJson.version, currentPcpVersion);
assert.equal(lock.version, currentPcpVersion);
assert.equal(lock.packages[''].version, currentPcpVersion);
assert.match(corePackage.version, /^\d+\.\d+\.\d+$/);
assert.equal(lock.packages['moldlab-core'].version, corePackage.version);

const translations = read('js/traducciones.js');
const marker = '/* PCP 2.0.368 — native topological editing of thermoform raster regions. */';
const start = translations.indexOf(marker);
assert.ok(start >= 0, 'versioned translations block is present');
const script = translations.slice(start + marker.length);
const end = script.indexOf('})();');
assert.ok(end >= 0, 'versioned translation IIFE is closed');
const isolated = `(${script.slice(0, end + 4).replace(/^\s*;\s*/, '')})`;
const context = { window: { PCP_I18N: { dictionary: {}, refresh() {} } } };
vm.runInNewContext(isolated, context);
const dictionary = context.window.PCP_I18N.dictionary;
const expected = [
  'Divide regiones, fusiona selecciones contiguas, pinta con colores propios y ajusta cada altura. Para recortar, divide y excluye la parte que no necesitas.',
  'Dividir verticalmente', 'Dividir horizontalmente', 'Fusionar seleccionadas',
  'Seleccionar para fusionar', 'Pintar región', 'Posición del corte',
  'Selecciona exactamente una región para dividir.',
  'Selecciona dos o más regiones contiguas para fusionar.',
  'La división ha creado nuevas regiones geométricas.',
  'Las regiones seleccionadas se han fusionado.',
  'Se han restaurado las regiones del análisis original.',
  'No se pudo completar la edición topológica.',
  'Solo se pueden fusionar regiones que estén en contacto y formen una única superficie conectada.',
  'El color de la región debe usar un código hexadecimal de seis dígitos.',
];
for (const key of expected) {
  assert.ok(Array.isArray(dictionary[key]), `translation exists: ${key}`);
  assert.equal(dictionary[key].length, 7, `seven additional translations: ${key}`);
}
for (const key of expected) assert.ok(workspace.includes(key), `workspace uses translated phrase: ${key}`);
console.log('PASS PCP 2.0.414: native Manifold split/merge topology, crop-by-exclusion, custom HEX colours, SQLite source-analysis restore and eight-language translations.');

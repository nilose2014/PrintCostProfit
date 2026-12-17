const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');
const facil = read('moldlab-workspace/termoformado/facil/facil.js');
const worker = read('moldlab-core/src/automatic/automatic-thermoform.worker.mjs');
const map = read('moldlab-workspace/editor/idioma-map.js');
const translations = read('js/traducciones.js');
const html = read('moldlab-workspace/index.html');
const coreIndex = read('moldlab-core/src/index.mjs');
const version = '2.0.317';
const phrases = [
  'FABRICACIÓN AUTOMÁTICA',
  'Generación automática de matrices 3D',
  'Al cargar la imagen, MoldLab construye automáticamente la matriz positiva y la cavidad negativa. Si falla, puedes volver a intentarlo.',
  'Generar matrices 3D', 'Construyendo geometría 3D…', 'GEOMETRÍA GENERADA',
  'Regiones incorporadas', 'Tamaño del diseño', 'Matrices generadas',
  'Descargar conjunto 3MF', 'Descargar macho STL', 'Descargar hembra STL',
  'La imagen no contiene información de profundidad. Se aplica un relieve inicial de 2,4 mm por región. Revisa holguras, material y ventilación antes de fabricar.',
  'No se pudieron generar las matrices 3D: {error}', 'No se pudo preparar la descarga:'
];
assert.equal(read('VERSION').trim(), version);
assert.equal(read('BUILD_ID').trim(), version);
assert.equal(JSON.parse(read('package.json')).version, version);
assert.match(read('Print_Cost_Profit.html'), /v2\.0\.317/);
assert.match(read('desktop/electron/main.cjs'), /2\.0\.317/);
for (const token of ['_generarMatricesDesdeImagen', '_verPiezaPrensadaImagen', '_descargarMatricesImagen']) assert.ok(facil.includes(token), `Missing UI integration ${token}`);
for (const token of ['buildAutomaticThermoformFromRaster', 'loadManifoldRuntime', 'exportBinaryStlBrowser', 'exportAutomaticThermoform3mfBrowser', 'exportAutomaticThermoformKitBrowser']) assert.ok(worker.includes(token), `Missing background worker integration ${token}`);
assert.match(facil, /await this\._preparar\(\);\s*\/\/ En imágenes raster[\s\S]*?await this\._generarMatricesDesdeImagen\(\)/, 'Image upload must automatically build the mould set after analysis');
for (const token of ['createRasterMouldProject', 'buildRasterMouldSet']) assert.ok(coreIndex.includes(token), `Missing core export ${token}`);
assert.ok(html.includes('pcp-moldlab-raster-mould-162'));
for (const phrase of phrases) {
  assert.ok(map.includes(phrase), `Missing fallback: ${phrase}`);
  const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const found = translations.match(new RegExp(`'${escaped}'\\s*:\\s*\\[([^\\]]+)\\]`));
  assert.ok(found, `Missing translations.js: ${phrase}`);
  assert.equal((found[1].match(/'/g) || []).length / 2, 7, `Expected seven translated languages: ${phrase}`);
  assert.equal((found[1].match(/'/g) || []).length % 2, 0, `Malformed translations: ${phrase}`);
}
const block = translations.split('/* v2.0.163 — matrices 3D reales')[1] || '';
for (const phrase of phrases) assert.ok(block.includes(phrase), `Phrase absent from v2.0.317 translation block: ${phrase}`);
console.log(`PASS: PCP ${version} raster-to-real-mould UI wiring, STL/3MF download actions and ${phrases.length} translated strings.`);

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
const packageJson = JSON.parse(read('package.json'));
const lock = JSON.parse(read('package-lock.json'));
const VERSION = '2.0.325';
function arrayItems(source) {
  let quote = null, escaped = false, commas = 0;
  for (const char of source) {
    if (escaped) { escaped = false; continue; }
    if (char === '\\') { escaped = true; continue; }
    if (quote) { if (char === quote) quote = null; continue; }
    if (char === "'" || char === '"') quote = char;
    else if (char === ',') commas++;
  }
  return commas + 1;
}
const required = [
  'Análisis automático activado',
  'Al cargar una imagen, MoldLab detecta su paleta y separa las regiones conectadas para preparar el relieve.',
  'AUTOMÁTICO', 'ANÁLISIS MOLDLAB', 'Análisis de imagen completado',
  'El motor independiente ha identificado los colores y las zonas conectadas del dibujo.',
  'ANALIZADO', 'Colores detectados', 'Zonas conectadas', 'Superficie analizada',
  'Se muestran {n} de {total} zonas principales. Revisa el mapa de regiones antes de ajustar el relieve.',
  'No se pudo completar el análisis automático',
  'La imagen se ha cargado con el sistema habitual, pero el análisis independiente no ha podido terminar.'
];
assert.equal(read('VERSION').trim(), VERSION);
assert.equal(read('BUILD_ID').trim(), VERSION);
assert.equal(packageJson.version, VERSION);
assert.equal(lock.version, VERSION);
assert.equal(lock.packages[''].version, VERSION);
assert.match(read('Print_Cost_Profit.html'), /v2\.0\.323/);
assert.match(read('Print_Cost_Profit.html'), /Versión<\/span> 2\.0\.323/);
assert.match(read('Print_Cost_Profit.html'), /traducciones\.js\?b=20261201-325/);
assert.match(worker, /analyzeRasterImage/);
assert.match(worker, /action === 'analyse'/);
assert.match(facil, /await this\._analizarImagenOrigen\(\)/);
assert.match(facil, /_panelAnalisisImagen\(\)/);
assert.match(facil, /tf-facil-auto-banner/);
assert.match(facil, /tf-facil-analysis-metrics/);
assert.match(html, /pcp-moldlab-image-analysis-v162/);
assert.ok(html.indexOf('pcp-moldlab-image-analysis-v162') < html.indexOf('</body>'));
for (const phrase of required) {
  assert.ok(map.includes(phrase), `Missing idioma-map phrase: ${phrase}`);
  const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const found = translations.match(new RegExp(`'${escaped}'\\s*:\\s*\\[([^\\]]+)\\]`));
  assert.ok(found, `Missing translations.js entry: ${phrase}`);
  assert.equal((found[1].match(/'/g) || []).length % 2, 0, `Malformed translation array: ${phrase}`);
  assert.equal(arrayItems(found[1]), 7, `Expected seven translated languages: ${phrase}`);
}
assert.match(read('moldlab-workspace/editor/idioma.js'), /actual==='ar'\?'rtl'/);
console.log(`PASS: PCP ${VERSION} visible MoldLab raster-analysis integration, cache/version synchronization and ${required.length} eight-language strings.`);

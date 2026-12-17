const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');
const pkg = JSON.parse(read('package.json'));
const lock = JSON.parse(read('package-lock.json'));
const core = JSON.parse(read('moldlab-core/package.json'));
const worker = read('moldlab-workspace/termoformado/calculo.js');
const environment = read('moldlab-workspace/termoformado/entorno.js');
const production = read('moldlab-core/src/integration/thermoform-production-bridge.mjs');
const translations = read('js/traducciones.js');
const fallback = read('moldlab-workspace/editor/idioma-map.js');
assert.equal(pkg.version, '2.0.361');
assert.equal(lock.version, '2.0.361');
assert.equal(lock.packages[''].version, '2.0.361');
assert.equal(read('VERSION').trim(), '2.0.361');
assert.equal(read('BUILD_ID').trim(), '2.0.361');
assert.equal(core.version, '2.128.0');
assert.ok(worker.includes("buildThermoformPressedPart(wasm, datos.diseno)"));
assert.ok(worker.includes("buildThermoformPrintedSheet(wasm, design)"));
assert.ok(worker.includes("buildThermoformRearPressedPart(wasm, datos.diseno, datos.atras)"));
assert.ok(!worker.includes("id: 'legacy-thermoform'"), 'legacy geometry fallback must be removed');
assert.ok(production.includes("supported: true"), 'native sheet result must be accepted by the worker route');
assert.ok(worker.includes("thermoform-production-bridge.mjs?build=2.0.361"), 'the active production bridge import must bust the previous module cache');
assert.ok(read('moldlab-workspace/termoformado/entorno.js').includes('design-editor-controller.mjs?build=2.0.356'), 'the active Design 2D controller import must load the fixed clone implementation');
assert.ok(read('moldlab-workspace/index.html').includes('app.js?build=2.0.361'), 'the MoldLab entry page must load the refreshed app module');
assert.ok(read('moldlab-workspace/app.js').includes('entorno.js?build=2.0.361'), 'the refreshed app module must load the current thermoform environment');
assert.ok(environment.includes("production-pressed-active"));
assert.ok(environment.includes("production-sheet-active"));
assert.ok(environment.includes("production-rear-active"));
assert.ok(!worker.includes('MOLDLAB_REAR_FALLBACK'));
assert.ok(read('Print_Cost_Profit.html').includes('v2.0.361'));
assert.ok(read('desktop/electron/main.cjs').includes("PUBLIC_VERSION = '2.0.361'"));
for (const key of [
  'tf.w.moldlab.production-pressed-active', 'tf.w.moldlab.production-sheet-active', 'tf.w.moldlab.production-rear-active',
  'tf.w.moldlab.production-fallback', 'tf.w.moldlab.profile-approximation', 'tf.w.moldlab.smoothing-approximation',
  'tf.w.moldlab.rear-rounded-approximation', 'tf.w.moldlab.rear-axis-missing', 'tf.w.moldlab.reason-rear-mode',
]) assert.ok(fallback.includes(`FALLBACK['${key}']`), `Missing language fallback: ${key}`);
for (const phrase of [
  'MoldLab ha generado la pieza prensada desde {n} regiones en {ms} ms (MoldLab {version}).',
  'MoldLab ha generado la lámina desde {n} regiones en {ms} ms (MoldLab {version}).',
  'MoldLab ha generado la cara posterior en {ms} ms (MoldLab {version}).',
  'Este paso mantiene el motor de compatibilidad porque esta función aún no está migrada: {reason}.',
  'El perfil de borde se aproxima mediante una extrusión escalada; revisa las transiciones antes de fabricar.',
  'El suavizado del campo de vista es aproximado; la malla exportada conserva los contornos vectoriales.',
  'La cara posterior redondeada utiliza una corona escalada aproximada; revisa el desmoldeo antes de fabricar.',
]) assert.ok(translations.includes(phrase), `Missing central 8-language translation: ${phrase}`);
const cacheVersions = new Map([
  ['moldlab-workspace/app.js', '2.0.361'],
  ['moldlab-workspace/editor/idioma.js', '2.0.346'],
  ['moldlab-workspace/termoformado/entorno.js', '2.0.361'],
  ['moldlab-workspace/termoformado/calculo.js', '2.0.361'],
  ['moldlab-workspace/termoformado/trabajador.js', '2.0.361'],
  ['moldlab-workspace/termoformado/facil/facil.js', '2.0.361'],
]);
for (const [rel, expected] of cacheVersions) {
  assert.ok(read(rel).includes(`build=${expected}`), `Unexpected cache-bust version in ${rel}`);
}
console.log('PASS: PCP 2.0.361 routes pressed part, printable sheet and rear face through MoldLab Core without legacy geometry fallback.');

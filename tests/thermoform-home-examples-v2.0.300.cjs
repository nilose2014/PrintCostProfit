'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ROOT = path.resolve(__dirname, '..');
const read = p => fs.readFileSync(path.join(ROOT, p), 'utf8');

const version = read('VERSION').trim();
const pkg = JSON.parse(read('package.json'));
const lock = JSON.parse(read('package-lock.json'));
assert.equal(version, '2.0.361');
assert.equal(read('BUILD_ID').trim(), version);
assert.equal(pkg.version, version);
assert.equal(lock.version, version);
assert.equal(lock.packages[''].version, version);

const index = read('moldlab-workspace/index.html');
const homeInit = read('moldlab-workspace/inicio/inicio.js');
const host = read('Print_Cost_Profit.html');
const environment = read('moldlab-workspace/termoformado/entorno.js');
const samples = read('moldlab-workspace/termoformado/ejemplos.js');
const fallback = read('moldlab-workspace/editor/idioma-map.js');
const translations = read('js/traducciones.js');

// The always-visible in-app Home control must no longer be hidden in PCP iframe mode.
assert.match(index, /<button[^>]*data-ir-inicio[^>]*data-t="tf\.p\.inicio"/);
assert.doesNotMatch(index, /#entorno-termoformado\s+\[data-ir-inicio\][^{]*\{[^}]*display\s*:\s*none/i);
assert.match(homeInit, /new URLSearchParams\(location\.search\)\.get\('pcpEmbed'\)\s*===\s*'1'/);
assert.match(homeInit, /postMessage\(\{\s*type:\s*'pcp-moldlab-go-home'/);
assert.match(homeInit, /else\s+irA\('inicio'\)/);
// Parent only acts on messages from its MoldLab iframe and routes to PCP's real Home tab.
assert.match(host, /event\.source!==frame\.contentWindow/);
assert.match(host, /data\.type==='pcp-moldlab-go-home'[\s\S]{0,260}homeTabBtn'\)\?\.click\(\)/);
assert.match(host, /pcpEmbed=1&build=2\.0\.317/);

// Three proprietary Mesa de trabajo examples replace the single legacy paw card.
const exampleBlock = samples.match(/export const EJEMPLOS_MESA\s*=\s*\[([\s\S]*?)\n\];/);
assert.ok(exampleBlock, 'EJEMPLOS_MESA declaration missing');
const ids = [...exampleBlock[1].matchAll(/id:\s*'([^']+)'/g)].map(x => x[1]);
assert.deepEqual(ids, ['placa-tecnica', 'disco-calibracion', 'panel-conexiones']);
assert.equal(new Set(ids).size, 3);
for (const key of [
  'tf.example.industrial', 'tf.example.industrial.desc',
  'tf.example.calibration', 'tf.example.calibration.desc',
  'tf.example.connections', 'tf.example.connections.desc'
]) assert.ok(exampleBlock[1].includes(key), `sample missing translation key ${key}`);
assert.equal((exampleBlock[1].match(/<svg\b/g) || []).length, 3, 'each sample must contain an SVG preview');
assert.match(index, /id="tf-vacio-ejemplos-list"/);
assert.doesNotMatch(index, /data-tf-ejemplo="patita"|Abrir un ejemplo[\s\S]{0,120}patita/i);
assert.match(environment, /import\s*\{\s*EJEMPLOS_MESA\s*\}\s*from\s*['"]\.\/ejemplos\.js['"]/);
assert.match(environment, /_pintarEjemplosMesa\(\)/);
assert.match(environment, /this\.cargarSVG\(ejemplo\.svg,\s*t\(ejemplo\.clave\),\s*ejemplo\.alturas\)/);
assert.match(environment, /data-tf-ejemplo/);
assert.match(environment, /idioma-cambiado/);

// New UI copy exists in the source fallback map and in the 8-language dictionary.
const translationPairs = [
  ['tf.w.start.examples.title', 'Abrir un ejemplo de PCP'],
  ['tf.w.start.examples.help', 'Elige uno de estos tres diseños originales para probar la mesa de trabajo.'],
  ['tf.example.industrial', 'Placa técnica'],
  ['tf.example.industrial.desc', 'Identificador rectangular con zonas y detalles en relieve.'],
  ['tf.example.calibration', 'Disco de calibración'],
  ['tf.example.calibration.desc', 'Pieza circular por capas para probar anillos y cavidades.'],
  ['tf.example.connections', 'Panel de conexiones'],
  ['tf.example.connections.desc', 'Módulos geométricos unidos por una pista central.']
];
for (const [key, value] of translationPairs) {
  assert.ok(fallback.includes(`FALLBACK['${key}'] = '${value}'`), `fallback missing ${key}`);
  assert.ok(translations.includes(`'${value}':[`), `8-language dictionary missing ${value}`);
}
const translationStart = translations.lastIndexOf('/* PCP 2.0.317 — Home integrado y ejemplos originales de Mesa de trabajo. */');
assert.ok(translationStart >= 0, 'release translations block missing');
const dictionary = {};
vm.runInNewContext(translations.slice(translationStart), {window:{PCP_I18N:{dictionary,refresh(){}}}});
for (const [, value] of translationPairs) assert.equal(dictionary[value]?.length, 7, `translation must contain EN/FR/DE/IT/PL/AR/ZH-CN for ${value}`);
assert.equal(dictionary['Volver a la pantalla de inicio (tu trabajo queda como está)']?.length, 7, 'Home tooltip must have seven translations');

// Preserve saved-work architecture: SQLite bridge and existing saved-work controls remain present.
const jobs = read('moldlab-workspace/editor/trabajos.js');
assert.match(jobs, /return embebidoEnPCP \? almacenSQLitePCP\(\) : almacenIndexedDB\(\)/);
assert.match(host, /pcp-moldlab-db-request/);
assert.match(index, /tf-start-saved-list/);
assert.match(index, /data-tf-abrir-biblioteca|library/i);

// Active module URLs must use the current build cache token.
for (const root of ['Print_Cost_Profit.html', 'moldlab-workspace', 'moldlab-core']) {
  const abs = path.join(ROOT, root);
  const files = [];
  const walk = p => {
    const st = fs.statSync(p);
    if (st.isFile()) { if (/\.(?:html|js|mjs|cjs)$/.test(p)) files.push(p); return; }
    for (const entry of fs.readdirSync(p, {withFileTypes:true})) {
      if (entry.isDirectory()) walk(path.join(p, entry.name));
      else if (/\.(?:html|js|mjs|cjs)$/.test(entry.name)) files.push(path.join(p, entry.name));
    }
  };
  walk(abs);
  for (const file of files) {
    const content = fs.readFileSync(file, 'utf8');
    assert.doesNotMatch(content, /\?build=2\.0\.317/, `stale cache key in ${path.relative(ROOT, file)}`);
  }
}

console.log('PCP 2.0.317 MoldLab Home route + 3 original workspace examples: PASS');

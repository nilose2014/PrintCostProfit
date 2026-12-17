'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..');
const read = p => fs.readFileSync(path.join(root, p), 'utf8');
const checks = [];
function check(name, fn) { fn(); checks.push(name); console.log(`OK  ${name}`); }

check('El constructor no usa el selector inexistente .tf-paso-n', () => {
  const env = read('moldlab-workspace/termoformado/entorno.js');
  const html = read('moldlab-workspace/index.html');
  assert.match(html, /data-tf-vista="moldes"[\s\S]*?class="pcp-stage-number"/);
  assert.match(env, /b\.querySelector\('\.pcp-stage-number'\)/);
  assert.match(env, /_pintarDosCaras\(\)[\s\S]*?_actualizarNavegacion\(\);/);
  assert.doesNotMatch(env, /querySelector\('\[data-tf-vista="moldes"\] \.tf-paso-n'\)/);
});

check('El SVG de cuenta contiene datos de ruta válidos, no espacios codificados', () => {
  const cuenta = read('moldlab-workspace/editor/cuenta.js');
  assert.match(cuenta, /M11\.7 28\.2c/);
  assert.doesNotMatch(cuenta, /M11\.7%2028\.2|C2\.9%2017\.1/);
});

check('El modo IPC de escritorio se comunica al iframe y omite /api/yo', () => {
  const host = read('Print_Cost_Profit.html');
  const cuenta = read('moldlab-workspace/editor/cuenta.js');
  assert.match(host, /window\.PCP_DESKTOP_DIRECT\?'&pcpDesktopDirect=1'/);
  assert.match(host, /pcpEmbed=1&build=2\.0\.317'\+desktopMode/);
  assert.match(cuenta, /get\('pcpDesktopDirect'\) === '1'/);
  const guard = cuenta.indexOf('if (escritorioDirecto())');
  const request = cuenta.indexOf("fetch('/api/yo'");
  assert.ok(guard >= 0 && request > guard, 'La consulta web debe quedar después de la salida temprana IPC');
});

check('El editor y el generador usan el TTF local no vacío', () => {
  const editor = read('moldlab-core/src/editor/design-editor-controller.mjs');
  const generator = read('moldlab-core/src/editor/pattern-generator-ui.mjs');
  const text = read('moldlab-core/src/editor/design-text.mjs');
  assert.match(editor, /assets\/fonts\/DejaVuSans\.ttf/);
  assert.match(generator, /assets\/fonts\/DejaVuSans\.ttf/);
  assert.match(text, /nombre: 'DejaVu Sans'/);
  const font = fs.readFileSync(path.join(root, 'assets/fonts/DejaVuSans.ttf'));
  assert.ok(font.length > 100000, 'El TTF local no debe estar vacío ni truncado');
  assert.equal(font.readUInt32BE(0), 0x00010000, 'El archivo debe tener firma sfnt TTF');
});

check('El observador de tamaño difiere el cambio para evitar realimentación síncrona', () => {
  const host = read('Print_Cost_Profit.html');
  assert.match(host, /function scheduleThermoformSize\(\)/);
  assert.match(host, /requestAnimationFrame\(\(\)=>\{resizePending=false;sizeThermoform\(\);\}\)/);
  assert.match(host, /if\(section\.style\.height!==value\)/);
  assert.match(host, /if\(frame\.style\.height!==value\)/);
});

check('Versiones de lanzamiento sincronizadas', () => {
  const v = '2.0.317';
  assert.equal(read('VERSION').trim(), v);
  assert.equal(read('BUILD_ID').trim(), v);
  assert.equal(JSON.parse(read('package.json')).version, v);
  const lock = JSON.parse(read('package-lock.json'));
  assert.equal(lock.version, v);
  assert.equal(lock.packages[''].version, v);
  assert.match(read('desktop/electron/main.cjs'), /PUBLIC_VERSION = '2\.0\.317'/);
  assert.match(read('Print_Cost_Profit.html'), /id="pcpHeaderVersion">v2\.0\.317/);
  assert.match(read('Print_Cost_Profit.html'), /Versión<\/span> 2\.0\.317/);
  assert.match(read('Print_Cost_Profit.html'), /id="pcpInstalledVersion">2\.0\.317<\/strong>/);
});

(async () => {
  const fontBytes = fs.readFileSync(path.join(root, 'assets/fonts/DejaVuSans.ttf'));
  const opentype = (await import(path.join(root, 'moldlab-core/vendor/opentype.module.js'))).default;
  const ab = fontBytes.buffer.slice(fontBytes.byteOffset, fontBytes.byteOffset + fontBytes.byteLength);
  const font = opentype.parse(ab);
  assert.ok(font.charToGlyph('Ñ').index > 0, 'La fuente debe incluir caracteres españoles');
  console.log('OK  OpenType puede analizar la fuente local y resolver Ñ');
  console.log(`\n${checks.length + 1}/${checks.length + 1} comprobaciones de errores de ejecución superadas.`);
})().catch(error => { console.error(error); process.exitCode = 1; });

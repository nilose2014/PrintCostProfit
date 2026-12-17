'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'Print_Cost_Profit.html'), 'utf8');
const packageJson = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const buildSuffix = packageJson.version.replace(/\D/g, '');
const cacheKeyPattern = `\\d{8}-${buildSuffix}`;
const monitor = fs.readFileSync(path.join(root, 'js/monitor-u1-interfaz.js'), 'utf8');
const escapedVersion = packageJson.version.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const cssHref = html.match(new RegExp(`href=\"(css/app-33-monitor-refresh-animation-v${escapedVersion}\\.css)\\?b=${cacheKeyPattern}\"`));
assert.ok(cssHref, 'HTML must load the current monitor refresh stylesheet with the current cache key');
const cssPath = path.join(root, cssHref[1]);
assert.ok(fs.existsSync(cssPath), `linked monitor stylesheet must exist: ${cssHref[1]}`);
const css = fs.readFileSync(cssPath, 'utf8');
const translations = fs.readFileSync(path.join(root, 'js/traducciones.js'), 'utf8');
assert.match(html, /id="u1-refresh-status"[^>]*aria-live="polite"[^>]*aria-busy="false"/);
assert.match(html, /id="u1-refresh-bar"/);
assert.match(html, new RegExp(`app-33-monitor-refresh-animation-v${packageJson.version.replaceAll('.', '\\.')}\.css\\?b=${cacheKeyPattern}`));
assert.match(monitor, /function u1RenderRefreshProgress\(/);
assert.match(monitor, /async function u1BackgroundPollAll\(forceRefresh=false,onProgress=null,options=\{\}\)/);
assert.match(monitor, /await u1BackgroundPollPrinter\(ip,forceRefresh\|\|u1BackgroundForceRequested\)/);
assert.match(monitor, /options\.skipSelectedIp\?ip!==selectedIp/);
assert.match(monitor, /u1BackgroundQueuedOptions=\{\.\.\.u1BackgroundQueuedOptions,\.\.\.options\}/);
assert.match(monitor, /const rerunOptions=\{\.\.\.options,\.\.\.u1BackgroundQueuedOptions\}/);
assert.match(monitor, /await poll\(true\);selectedDone=1/);
assert.match(monitor, /track\.setAttribute\('aria-label',window\.PCP_I18N\?\.t\('Progreso de actualización'\)/);
assert.match(monitor, /u1BackgroundPollAll\(true,detail=>[\s\S]*?\{skipSelectedIp:true\}\)/);
assert.match(monitor, /u1RenderRefreshProgress\(\{active:false,phase:'done'/);
assert.match(monitor, /u1RenderRefreshProgress\(\{active:false,phase:'error'/);
assert.match(css, /@keyframes u1-refresh-spin/);
assert.match(css, /@keyframes u1-refresh-sweep/);
assert.match(css, /prefers-reduced-motion:reduce/);
const required = [
  'Preparando actualización…','Consultando impresoras configuradas…','Actualizando lista de impresoras…',
  'Consultando impresora seleccionada…','Consultando impresoras…','Actualización completada',
  'No se pudo completar la actualización','Buscando las impresoras guardadas y actualizando la lista…',
  'Todas las impresoras configuradas han respondido a la consulta.','No hay otras impresoras configuradas.',
  'Preparando consultas de impresoras secundarias…','Consulta de impresoras secundarias completada.',
  'Revisa la conexión con el puente local y las impresoras.', 'Consultando {printer}…',
  'Consulta recibida de {printer}.','Consultadas {count} impresoras configuradas.',
  'No hay una impresora principal seleccionada; se consultarán las guardadas.','Progreso de actualización'
];
for (const key of required) {
  const pos = translations.lastIndexOf(`'${key}':[`);
  assert.ok(pos >= 0, `missing translation key: ${key}`);
  const end = translations.indexOf(']', pos);
  assert.ok(end > pos, `missing translation array: ${key}`);
  const values = translations.slice(pos, end).match(/'[^']*'/g) || [];
  assert.equal(values.length - 1, 7, `expected seven translated values: ${key}`);
}
console.log('PASS: monitor refresh progress UI, linked stylesheet, animation, accessibility and seven-language translations');

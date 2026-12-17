const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'Print_Cost_Profit.html'), 'utf8');
const nav = fs.readFileSync(path.join(root, 'js/navegacion-defensiva.js'), 'utf8');
const css = html.match(/<style id="pcp-thermoform-rebuild-v128">([\s\S]*?)<\/style>/)?.[1] || '';
assert.match(css, /#thermoformKitView\{display:none!important/,
  'MoldLab debe permanecer oculto por defecto');
assert.match(css, /#thermoformKitView\.active\{display:block!important/,
  'MoldLab solo debe mostrarse cuando su pestaña esté activa');
assert.match(css, /pcp-moldlab-open #u1-monitor-panel[^}]*display:none!important/,
  'El monitor flotante debe ocultarse al entrar en MoldLab');
assert.match(css, /pcp-moldlab-open #u1-restore-floating[^}]*display:none!important/,
  'El botón para restaurar el monitor también debe ocultarse en MoldLab');
assert.match(nav, /syncMoldLabContext\(\)/,
  'La navegación debe sincronizar el contexto MoldLab');
assert.match(nav, /MutationObserver/,
  'Los cambios de pestaña realizados por módulos legacy deben sincronizarse');
assert.match(nav, /classList\.toggle\('pcp-moldlab-open',active\)/,
  'La clase de contexto debe aplicarse al body y al documentElement');
const version = fs.readFileSync(path.join(root, 'VERSION'), 'utf8').trim();
assert.equal(version, '2.0.361');
console.log('PASS: MoldLab solo aparece en su pestaña y el monitor (incluido el botón flotante) queda oculto dentro de MoldLab.');

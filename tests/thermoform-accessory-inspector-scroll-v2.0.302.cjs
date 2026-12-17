'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = p => fs.readFileSync(path.join(root, p), 'utf8');
const version = read('VERSION').trim();
const html = read('moldlab-workspace/index.html');
const env = read('moldlab-workspace/termoformado/entorno.js');
const packageJson = JSON.parse(read('package.json'));

assert.equal(version, '2.0.361');
assert.equal(packageJson.version, version);
assert.equal(read('BUILD_ID').trim(), version);

const styleStart = html.indexOf('<style id="pcp-moldlab-accessory-inspector-scroll-v302">');
assert.ok(styleStart >= 0, 'Debe existir el override de scroll del inspector v2.0.325');
const styleEnd = html.indexOf('</style>', styleStart);
assert.ok(styleEnd > styleStart, 'El override de scroll debe estar cerrado');
const css = html.slice(styleStart, styleEnd);
assert.match(css, /#tf-panel>#tf-con-diseno:not\(\[hidden\]\)\{[\s\S]*?flex:0 0 auto!important/,
  'El contenedor del diseño no debe encogerse dentro del inspector');
assert.match(css, /#tf-con-diseno:not\(\[hidden\]\)>\.tf-paso:not\(\[hidden\]\)\{[\s\S]*?flex:0 0 auto!important/,
  'El paso visible debe crecer con todos sus controles');
assert.match(css, /#tf-panel \[data-tf-sec="p2-uniones"\]/,
  'Los herrajes deben conservar el bloque nativo p2-uniones en el inspector derecho');
assert.match(css, /\.tf-accesorios>li\.tf-acc-item\{[\s\S]*?min-height:max-content!important/,
  'Cada tarjeta de accesorio debe aportar toda su altura al scroll');
assert.match(css, /padding-bottom:clamp\(42px,7vh,76px\)!important/,
  'El final de la última tarjeta debe dejar separación para el pie fijo');
assert.doesNotMatch(css, /#tf-panel>#tf-con-diseno(?:\s|\{)[^}]*display:flex!important/,
  'No debe forzar visible el contenedor cuando está hidden');
assert.match(html, /\.tf-panel #tf-con-diseno\[hidden\]\s*\{\s*display:\s*none\s*;/,
  'La regla base hidden del contenedor debe permanecer intacta');
assert.doesNotMatch(css, /tf-accesorios-botones[^}]*grid-template-columns|tf-accesorios-botones>\.btn[^}]*min-height/,
  'El aspecto de los botones debe seguir heredándose del modo Normal');

const col = env.match(/_colocarHerrajesPanelDerecho\(\)\s*\{([\s\S]*?)\n  \}/);
assert.ok(col, 'Debe existir el método que coloca los herrajes en el inspector derecho');
assert.match(col[1], /#tf-panel \[data-tf-paso=/);
assert.match(col[1], /destino\.append\(uniones\)/);
assert.match(col[1], /classList\.remove\('tf-izq-tarjeta', 'tf-izq-uniones'\)/);
assert.doesNotMatch(col[1], /tf-izq\.append|vista\.append/);

assert.match(html, /<details class="tf-sec" data-tf-sec="p2-uniones" open>/,
  'Se reutiliza el componente details que se emplea en modo Normal');
assert.match(html, /<div class="tf-accesorios-botones">[\s\S]*?data-tf-accesorio="argolla"[\s\S]*?data-tf-accesorio="saliente"/,
  'Se mantienen los botones originales de herrajes');
assert.match(html, /<ul class="tf-accesorios" id="tf-accesorios"><\/ul>/,
  'Se mantiene la lista original de accesorios configurados');

console.log('PCP 2.0.325 accessory inspector: PASS (21 assertions)');

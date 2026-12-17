'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = p => fs.readFileSync(path.join(root, p), 'utf8');
const version = read('VERSION').trim();
const html = read('moldlab-workspace/index.html');
const start = read('moldlab-workspace/inicio/inicio.js');
const app = read('moldlab-workspace/app.js');
const env = read('moldlab-workspace/termoformado/entorno.js');
const facil = read('moldlab-workspace/termoformado/facil/facil.js');

assert.equal(version, '2.0.361');
assert.equal(JSON.parse(read('package.json')).version, version);
assert.equal(read('BUILD_ID').trim(), version);

// Only the Termoformado header gets the internal Start action.
assert.match(html, /<section id="entorno-termoformado"[\s\S]{0,400}<header class="barra">[\s\S]{0,500}data-ir-inicio data-tf-ir-inicio/);
assert.match(start, /hasAttribute\('data-tf-ir-inicio'\)[\s\S]{0,180}pcp-moldlab-return-start/);
assert.match(start, /postMessage\(\{ type: 'pcp-moldlab-go-home' \}/, 'Other MoldLab tools retain the existing PCP-home bridge');
assert.match(app, /from '\.\/inicio\/inicio\.js\?build=2\.0\.325'/);
assert.match(app, /from '\.\/termoformado\/entorno\.js\?build=2\.0\.325'/);

// Returning home shows the MoldLab selector while retaining the current loaded source.
assert.match(env, /pcp-moldlab-return-start/);
assert.match(env, /volverInicioMoldLab\(\)[\s\S]*?_pantallaAntesInicioMoldLab\s*=\s*\{\s*pantalla:\s*this\.pantalla,\s*vista:\s*this\.vista\s*\}/);
assert.match(env, /volverInicioMoldLab\(\)[\s\S]*?_elegirModo\(true\)[\s\S]*?_pintarTodo\(\)/);
assert.match(env, /const dos = p === '2d', hay = !!this\.fuente, inicio = this\._mostrarInicioMoldLab === true/);
assert.match(env, /\$\('tf-vacio'\)\.hidden = !!this\.fuente && !inicio/);
assert.match(env, /\$\('tf-con-diseno'\)\.hidden = dos \|\| !hay \|\| inicio/);
assert.match(env, /salirInicioMoldLab\(\)[\s\S]*?_pantallaAntesInicioMoldLab\s*=\s*null[\s\S]*?_pintarTodo\(\)/);
assert.ok(env.includes("for (const b of document.querySelectorAll('[data-tf-modo-elegir]')) b.addEventListener('click', () => { if (b.dataset.tfModoElegir === 'facil') this.facil.abrir(); else this.salirInicioMoldLab(); });"));
assert.match(facil, /abrir\(\)\s*\{\s*this\.t\._mostrarInicioMoldLab = false/);

// Accessories are moved into the active right inspector step, never into the left floating overlay.
const col = env.match(/_colocarHerrajesPanelDerecho\(\)\s*\{([\s\S]*?)\n  \}/);
assert.ok(col, '_colocarHerrajesPanelDerecho method missing');
assert.match(col[1], /document\.querySelector\(`#tf-panel \[data-tf-paso=/);
assert.match(col[1], /destino\.append\(uniones\)/);
assert.match(col[1], /classList\.remove\('tf-izq-tarjeta', 'tf-izq-uniones'\)/);
assert.doesNotMatch(col[1], /col\.append\(uniones\)|vista\.append\(col\)/);
assert.match(html, /<aside class="tf-panel" id="tf-panel"[\s\S]*?data-tf-paso="prensada"[\s\S]*?data-tf-sec="p2-uniones"/);

console.log('PCP 2.0.325 MoldLab internal start + right-side accessory inspector: PASS (24 assertions)');

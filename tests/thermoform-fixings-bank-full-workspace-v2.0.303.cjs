'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const version = read('VERSION').trim();
const pkg = JSON.parse(read('package.json'));
const moldPkg = JSON.parse(read('moldlab-core/package.json'));
const facil = read('moldlab-workspace/termoformado/facil/facil.js');
const env = read('moldlab-workspace/termoformado/entorno.js');
const html = read('moldlab-workspace/index.html');
const translations = read('js/traducciones.js');

assert.equal(version, '2.0.361');
assert.equal(pkg.version, version);
assert.equal(read('BUILD_ID').trim(), version);
assert.equal(moldPkg.version, '2.104.0');

// The full workspace must build the same visual catalog as the guided workflow.
assert.match(facil, /_panelFijaciones\(\{\s*controlesAvanzados\s*=\s*false\s*\}\s*=\s*\{\}\)/);
assert.match(facil, /data-pcp-advanced-bank/);
assert.match(facil, /data-pcp-fixings-advanced-list/);
assert.match(facil, /data-pcp-fixings-fields/);
assert.match(facil, /t\.quitarAccesorio\(indice\)/);
assert.match(facil, /montarBancoAvanzado\(host\)/);
assert.match(facil, /_actualizarBancoAvanzado\(banco = null\)/);
assert.match(facil, /if \(this\.activo\) this\.pintar\(\);\s*else this\._actualizarBancoAvanzado\(\)/);

// The existing editable controls (dimensions, orientation, angle and height) are moved into the bank's tray,
// not replaced by a lossy simplified list.
assert.match(facil, /el\('div', \{ clase: 'pcp-fixings-advanced-fields'[^\n]*\}, ul, nota\)/);
assert.match(env, /this\.facil\?\._actualizarBancoAvanzado\?\.\(\)/);
assert.match(env, /summary\.dataset\.t = 'tf\.w\.guide\.connectors-title'/);
assert.match(env, /this\.facil\?\.montarBancoAvanzado\?\.\(cuerpo\)/);
assert.match(env, /const cuerpo = uniones\.querySelector\(':scope > \.tf-sec-cuerpo'\)/);

// The same styling is shared between guided and complete modes and the right inspector is responsive.
assert.match(html, /#entorno-termoformado \.pcp-fixings-studio\{/);
assert.doesNotMatch(html, /#entorno-termoformado\[data-tf-facil="3"\] \.pcp-fixings-studio/);
assert.match(html, /\.pcp-fixings-advanced-fields \.tf-accesorios>li\.tf-acc-item/);
assert.match(html, /pcp-moldlab-full-fixings-layout-v303-final/);
assert.match(html, /@media \(min-width:681px\) and \(max-width:920px\)/);
assert.match(html, /body\.pcp-embed #entorno-termoformado \.pcp-fixings-grid\{grid-template-columns:repeat\(4,minmax\(0,1fr\)\)!important/);
assert.match(html, /grid-template-columns:minmax\(0,1fr\) minmax\(350px,44vw\)!important/);
const finalStyleStart = html.indexOf('pcp-moldlab-full-fixings-layout-v303-final');
const finalStyleEnd = html.indexOf('</style>', finalStyleStart);
const stageOneStyleStart = html.indexOf('pcp-moldlab-stage1-layout-v2306-final');
const editorExclusiveStyleStart = html.indexOf('pcp-moldlab-editor-exclusive-v2308');
const editorExclusiveStyleEnd = html.indexOf('</style>', editorExclusiveStyleStart);
const bodyEnd = html.indexOf('</body>', editorExclusiveStyleEnd);
assert.ok(finalStyleStart >= 0 && finalStyleEnd > finalStyleStart, 'Debe existir el override compartido de herrajes');
assert.ok(stageOneStyleStart > finalStyleEnd, 'El layout de inicio debe sobrescribir el layout general de herrajes');
assert.ok(editorExclusiveStyleStart > stageOneStyleStart && editorExclusiveStyleEnd > editorExclusiveStyleStart, 'El editor 2D debe tener la última prioridad sobre el estado de inicio');
assert.ok(bodyEnd > editorExclusiveStyleEnd && !html.slice(editorExclusiveStyleEnd, bodyEnd).includes('<style'), 'No debe haber reglas posteriores que vuelvan a pisar el estado exclusivo del editor');
assert.match(html, /body\.pcp-embed #entorno-termoformado>\.barra\{\s*display:flex!important;flex-wrap:wrap!important/);
assert.match(html, /html:has\(body\.pcp-embed\)\{\s*width:100%!important;max-width:100%!important;min-width:0!important;overflow-x:hidden!important;?\}/);
assert.match(html, /body\.pcp-embed #entorno-termoformado>\.tf-cuerpo\{\s*display:grid!important;grid-template-columns:minmax\(0,1fr\) minmax\(320px,clamp\(320px,28vw,390px\)\)!important/);

// Existing eight-language entries are reused; no untranslated labels are introduced.
for (const phrase of [
  'Conexiones y herrajes opcionales',
  'BANCO DE HERRAJES',
  'Banco de fijaciones',
  'Elige los elementos de montaje que necesita tu pieza. Podrás recolocarlos en el visor 3D.',
  'Elementos colocados',
  'Aún no has añadido fijaciones. Elige una herramienta del banco.'
]) {
  const line = translations.split(/\r?\n/).find((row) => row.includes(`'${phrase}'`));
  assert.ok(line, `Falta traducción para: ${phrase}`);
  const match = line.match(/:\s*\[(.*)\]/);
  assert.ok(match, `Formato de traducción inválido para: ${phrase}`);
  assert.equal((match[1].match(/,/g) || []).length + 1, 7, `Se esperan 7 traducciones adicionales para: ${phrase}`);
}

console.log('PCP 2.0.322 shared fixing bank in Guided + Complete, preserved advanced controls and responsive embed layout: PASS (31 assertions)');

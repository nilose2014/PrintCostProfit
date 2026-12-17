'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

const pkg = JSON.parse(read('package.json'));
const core = JSON.parse(read('moldlab-core/package.json'));
const lock = JSON.parse(read('package-lock.json'));
const version = pkg.version;
assert.match(version, /^\d+\.\d+\.\d+$/);
assert.equal(lock.version, version);
assert.equal(read('VERSION').trim(), version);
assert.equal(read('BUILD_ID').trim(), version);
assert.equal(core.version, version, 'MoldLab Core version must match the PCP release');
assert.equal(lock.packages?.['moldlab-core']?.version, core.version);

const shell = read('moldlab-core/src/editor/design-editor-shell.mjs');
const workspaceCss = read('moldlab-workspace/workspace.css');
const workspace = read('moldlab-workspace/workspace.mjs');
const translations = read('js/traducciones.js');

assert.match(shell, /grid-template-columns:144px minmax\(0,1fr\) minmax\(250px,280px\)/, 'left tools must use a compact grouped palette, not a long single-icon rail');
assert.match(shell, /grid-template-rows:minmax\(0,1fr\);height:100%;min-height:0/, 'the editor grid must be constrained to its parent height');
assert.match(shell, /overflow-y:auto;overflow-x:hidden/, 'the grouped tool rail may scroll internally without enlarging the canvas');
assert.match(shell, /\.tf-d2-toolgrid\{display:grid;grid-template-columns:repeat\(3,minmax\(0,1fr\)\)/, 'shape controls must be arranged in a compact three-column grid');
for (const label of ['Formas básicas', 'Polígonos', 'Símbolos y decoración', 'Texto y edición']) {
  assert.ok(shell.includes(`title: '${label}'`) || shell.includes(`appendToolGroup('${label}'`), `missing grouped tool section ${label}`);
}
assert.match(shell, /el\('details', \{ class: 'tf-d2-seccion', open: true \}/, 'product/work area sections must use collapsible groups');
assert.match(shell, /el\('summary', \{ class: 'tf-d2-tit', text: 'Crear producto imprimible' \}\)/);
assert.match(shell, /el\('summary', \{ class: 'tf-d2-tit', text: 'Área de trabajo \(mm\)' \}\)/);
assert.match(shell, /\.tf-d2-panel\{[^}]*min-height:0[^}]*overflow-y:auto/s, 'right inspector must scroll inside the fixed viewport');
assert.match(shell, /\.tf-d2-zona\{[^}]*height:100%[^}]*overflow:hidden/s, 'drawing grid must stay inside the available height');

assert.match(workspaceCss, /\.workspace-main\.workspace-main-design\{display:flex;flex-direction:column;overflow:hidden/);
assert.match(workspaceCss, /\.workspace-main\.workspace-main-design \.editor-host\{[^}]*min-height:0[^}]*flex:1 1 0/s);
assert.match(workspaceCss, /\.workspace-main\.workspace-main-design #tf-diseno2d\{[^}]*max-height:100%/s);
assert.match(workspace, /classList\.toggle\('workspace-main-design', name === 'design'\)/, 'viewport mode must be activated only while the 2D editor is visible');

for (const phrase of ['Formas básicas', 'Polígonos', 'Símbolos y decoración', 'Otras formas', 'Texto y edición']) {
  const encoded = JSON.stringify(phrase).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = translations.match(new RegExp(`^\\s*${encoded}: \\[([^\\]]+)\\],?$`, 'm'));
  assert.ok(match, `missing translation key: ${phrase}`);
  const values = JSON.parse(`[${match[1]}]`);
  assert.equal(values.length, 7, `${phrase} must be translated into all seven non-Spanish languages`);
  assert.ok(values.every((value) => typeof value === 'string' && value.trim()), `${phrase} has an empty translation`);
}

console.log(`PASS PCP ${version}: viewport-locked 2D canvas, grouped left tool palette, collapsible inspector sections and 8-language labels.`);

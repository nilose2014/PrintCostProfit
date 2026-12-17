'use strict';
const fs = require('node:fs');
const path = require('node:path');
const cp = require('node:child_process');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const html = read('moldlab-workspace/index.html');
const css = read('moldlab-workspace/workspace.css');
const translations = path.join(root, 'js/traducciones.js');

const syntax = cp.spawnSync(process.execPath, ['--check', translations], { encoding: 'utf8' });
assert.equal(syntax.status, 0, `traducciones.js debe ser JavaScript válido: ${syntax.stderr || syntax.stdout}`);
assert.match(html, /data-ml="Espacio de trabajo MoldLab"/);
assert.match(html, /data-ml="Diseño 2D"/);
assert.match(html, /data-ml="Termoformado"/);
assert.match(html, /data-ml="Estudio de moldes"/);
assert.match(html, /data-ml="Diseños plegables"/);
assert.match(css, /\.tool-grid/);
assert.match(css, /\.tool-card/);

// New translations introduced by this repair must have seven target languages;
// Spanish is the source phrase, making eight supported languages in total.
const source = read('js/traducciones.js');
for (const phrase of ['Beige']) {
  const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  assert.match(source, new RegExp(`"${escaped}"\\s*:\\s*\\[\\s*"Beige"[^\\]]*"米色"\\s*\\]`));
}
console.log('PASS MoldLab UI: HTML/CSS vigentes y traducciones.js sintácticamente válidos.');

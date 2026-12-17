'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const exists = (file) => fs.existsSync(path.join(root, file));

const required = [
  'moldlab-workspace/index.html',
  'moldlab-workspace/workspace.mjs',
  'moldlab-workspace/workspace.css',
  'moldlab-workspace/thermoform-workspace.mjs',
  'moldlab-workspace/mold-studio-workspace.mjs',
  'moldlab-workspace/foldable-workspace.mjs',
  'moldlab-core/src/geometry/manifold-runtime.mjs',
  'moldlab-core/vendor/manifold.js',
  'moldlab-core/vendor/manifold.wasm',
  'moldlab-core/src/editor/design-editor-controller.mjs',
];
for (const file of required) assert.ok(exists(file), `Falta recurso vigente de MoldLab: ${file}`);

const html = read('moldlab-workspace/index.html');
const workspace = read('moldlab-workspace/workspace.mjs');
const pkg = JSON.parse(read('package.json'));
assert.match(html, /id="workspace-home"/);
assert.match(html, /id="open-thermoform"/);
assert.match(html, /id="open-mold-studio"/);
assert.match(workspace, /createThermoformWorkspace/);
assert.match(workspace, /createMoldStudioWorkspace/);
assert.match(workspace, /createFoldableWorkspace/);
assert.ok(pkg.build.extraResources.some((item) => item.from === 'moldlab-core' && item.to === 'pcp-app/moldlab-core'));
assert.ok(pkg.build.extraResources.some((item) => item.from === '.' && item.to === 'pcp-app' && item.filter.includes('moldlab-workspace/**/*')));

// The retired runtime folders and adapters must not be reintroduced by this workspace.
for (const retired of [
  'thermoform-engine',
  'moldlab-workspace/app.js',
  'moldlab-workspace/termoformado/entorno.js',
  'moldlab-workspace/termoformado/motor/exportar.js',
  'moldlab-workspace/editor/booleanas.js',
]) assert.equal(exists(retired), false, `No debe existir ruta retirada: ${retired}`);

// Validate relative imports in the current workspace entry points.
for (const [file, source] of [
  ['moldlab-workspace/workspace.mjs', workspace],
  ['moldlab-workspace/thermoform-workspace.mjs', read('moldlab-workspace/thermoform-workspace.mjs')],
  ['moldlab-workspace/mold-studio-workspace.mjs', read('moldlab-workspace/mold-studio-workspace.mjs')],
  ['moldlab-workspace/foldable-workspace.mjs', read('moldlab-workspace/foldable-workspace.mjs')],
]) {
  for (const match of source.matchAll(/(?:from\s*|import\s*\()(['"])(\.{1,2}\/[^'"]+)\1/g)) {
    const target = path.resolve(path.dirname(path.join(root, file)), match[2].split('?')[0]);
    assert.ok(fs.existsSync(target), `${file}: import local no resuelto ${match[2]}`);
  }
}
console.log('PASS MoldLab rebuild smoke: workspace actual, recursos Core, empaquetado e imports propios verificados.');

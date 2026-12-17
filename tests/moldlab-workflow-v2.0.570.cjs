'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const html = read('moldlab-workspace/index.html');
const workspace = read('moldlab-workspace/workspace.mjs');
const thermoform = read('moldlab-workspace/thermoform-workspace.mjs');
const studio = read('moldlab-workspace/mold-studio-workspace.mjs');
const foldable = read('moldlab-workspace/foldable-workspace.mjs');

for (const [id, label] of [
  ['workspace-home', 'inicio del espacio'],
  ['workspace-design', 'editor 2D'],
  ['workspace-result', 'resultado de diseño'],
]) assert.match(html, new RegExp(`id="${id}"`), `Falta ${label}`);
for (const id of ['open-design', 'open-thermoform', 'open-mold-studio', 'open-foldable']) {
  assert.match(html, new RegExp(`id="${id}"`), `Falta acceso ${id}`);
}
for (const token of ['activeWorkspaceView', 'createThermoformWorkspace', 'createMoldStudioWorkspace', 'createFoldableWorkspace']) {
  assert.ok(workspace.includes(token), `El workspace no gestiona ${token}`);
}
assert.match(thermoform, /export function createThermoformWorkspace/);
assert.match(studio, /export function createMoldStudioWorkspace/);
assert.match(foldable, /export function createFoldableWorkspace/);
assert.match(thermoform, /MoldLab Core/);
assert.match(studio, /MoldLab Core/);
assert.match(foldable, /MoldLab Core/);
console.log('PASS MoldLab workflow: navegación y módulos actuales integrados desde el Workspace propio.');

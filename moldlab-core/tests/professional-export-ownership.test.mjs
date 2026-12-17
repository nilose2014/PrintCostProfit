import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import * as professional3mf from '../src/export/professional-3mf.mjs';
import * as professionalPackage from '../src/export/professional-mould-package.mjs';
import * as stl from '../src/export/stl-mesh.mjs';
import * as zip from '../src/export/stored-zip.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (relative) => readFile(path.join(root, relative), 'utf8');

 test('professional MoldLab Core export modules are self-owned and contain no inherited runtime references', async () => {
  const files = [
    'moldlab-core/src/export/professional-3mf.mjs',
    'moldlab-core/src/export/professional-mould-package.mjs',
    'moldlab-core/src/export/stl-mesh.mjs',
    'moldlab-core/src/export/stored-zip.mjs',
  ];
  for (const relative of files) {
    const source = await read(relative);
    assert.doesNotMatch(source, /thermoform-engine\.app/i, `${relative} must remain a Core-owned implementation`);
  }
});

test('current MoldLab Core directly exposes independently loadable 3MF, mould-package, STL and ZIP APIs', async () => {
  assert.equal(typeof professional3mf.writeProfessional3MF, 'function');
  assert.equal(typeof professional3mf.writeProfessionalProject3MF, 'function');
  assert.equal(typeof professional3mf.normalizarPerfilCama, 'function');
  assert.equal(typeof professionalPackage.createProfessionalMouldDeliveryPackage, 'function');
  assert.equal(typeof stl.meshToBinaryStl, 'function');
  assert.equal(typeof stl.placeMeshOnZ0, 'function');
  assert.equal(typeof zip.createStoredZip, 'function');
  for (const module of [professional3mf, professionalPackage, stl, zip]) assert.ok(module && typeof module === 'object');
});

test('MoldLab workspace consumes the Core-owned workflow and viewer modules', async () => {
  const workspace = await read('moldlab-workspace/thermoform-workspace.mjs');
  const viewer = await read('moldlab-workspace/thermoform-webgl-viewer.mjs');
  assert.match(workspace, /moldlab-core\/src\/hardware\/accessory-panel-controller\.mjs/);
  assert.match(workspace, /moldlab-core\/src\/hardware\/accessory-config\.mjs/);
  assert.match(workspace, /from ['"]\.\/thermoform-webgl-viewer\.mjs/);
  assert.match(viewer, /WebGL2/);
  assert.match(viewer, /THERMOFORM_WEBGL_VIEWER_CONTRACT/);
  assert.doesNotMatch(workspace, /thermoform-engine\.app/i);
  assert.doesNotMatch(viewer, /thermoform-engine\.app/i);
});

test('public MoldLab Core entrypoint exports the professional format APIs', async () => {
  const source = await read('moldlab-core/src/index.mjs');
  for (const name of [
    'writeProfessional3MF', 'writeProfessionalProject3MF', 'normalizarPerfilCama',
    'meshToBinaryStl', 'createStoredZip', 'createProfessionalMouldDeliveryPackage',
  ]) assert.match(source, new RegExp(`\\b${name}\\b`));
});

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const { prepareThreeRuntimeResource, REQUIRED_THREE_ASSETS } = require('../scripts/prepare-three-runtime-resource.cjs');
const { createMoldlabAssetServerHandler } = require('../desktop/electron/moldlab-assets-server.cjs');
const { resolveMoldlabWorkspaceAssetPath } = require('../desktop/electron/thermoform-asset-paths.cjs');

function writePackage(packageRoot) {
  for (const relative of REQUIRED_THREE_ASSETS) {
    const file = path.join(packageRoot, ...relative.split('/'));
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const content = relative === 'package.json'
      ? JSON.stringify({ name: 'three', version: '0.180.0', license: 'MIT' })
      : `Three.js fixture: ${relative}\n`;
    fs.writeFileSync(file, content);
  }
  // TransformControls and loaders rely on additional JSM modules; verify that
  // the staging step copies arbitrary package subtrees, not just a short list.
  const extra = path.join(packageRoot, 'examples/jsm/utils/BufferGeometryUtils.js');
  fs.mkdirSync(path.dirname(extra), { recursive: true });
  fs.writeFileSync(extra, 'export const fixture = true;');
}

function listen(server) {
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      server.removeListener('error', reject);
      resolve(`http://127.0.0.1:${server.address().port}`);
    });
  });
}

function close(server) {
  return new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
}

test('Three.js staging copies the real dependency out of a node_modules junction into the Electron resource tree', async (t) => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'pcp-three-stage-'));
  t.after(() => fs.rmSync(temp, { recursive: true, force: true }));
  const projectRoot = path.join(temp, 'source');
  const cacheRoot = path.join(temp, 'shared-cache');
  const packageRoot = path.join(cacheRoot, 'node_modules', 'three');
  fs.mkdirSync(packageRoot, { recursive: true });
  writePackage(packageRoot);
  fs.mkdirSync(projectRoot, { recursive: true });
  const nodeModules = path.join(projectRoot, 'node_modules');
  fs.symlinkSync(path.join(cacheRoot, 'node_modules'), nodeModules, 'junction');

  const prepared = prepareThreeRuntimeResource({ projectRoot });
  assert.equal(prepared.requiredAssets, REQUIRED_THREE_ASSETS.length);
  assert.equal(fs.realpathSync(prepared.destination), fs.realpathSync(path.join(projectRoot, 'build/three-runtime/three')));
  for (const relative of [...REQUIRED_THREE_ASSETS, 'examples/jsm/utils/BufferGeometryUtils.js']) {
    const expected = fs.readFileSync(path.join(packageRoot, relative));
    const actual = fs.readFileSync(path.join(prepared.destination, relative));
    assert.deepEqual(actual, expected, `${relative} must be copied byte-for-byte`);
  }
  assert.equal(fs.lstatSync(nodeModules).isSymbolicLink(), true, 'fixture should represent the shared node_modules junction');
});

test('the same static handler used by Electron serves every Three.js module from resources/pcp-app and returns no 404', async (t) => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'pcp-three-http-'));
  t.after(() => fs.rmSync(temp, { recursive: true, force: true }));
  const sourceRoot = path.join(temp, 'source');
  const packageRoot = path.join(sourceRoot, 'node_modules', 'three');
  fs.mkdirSync(packageRoot, { recursive: true });
  writePackage(packageRoot);
  const runtimeRoot = path.join(temp, 'resources', 'pcp-app');
  fs.mkdirSync(path.join(runtimeRoot, 'moldlab-workspace'), { recursive: true });
  fs.mkdirSync(path.join(runtimeRoot, 'moldlab-core'), { recursive: true });
  fs.mkdirSync(path.join(runtimeRoot, 'node_modules'), { recursive: true });
  fs.writeFileSync(path.join(runtimeRoot, 'moldlab-workspace/index.html'), '<!doctype html>');
  fs.writeFileSync(path.join(runtimeRoot, 'moldlab-core/index.mjs'), 'export {};');

  const staged = path.join(runtimeRoot, 'node_modules/three');
  fs.cpSync(packageRoot, staged, { recursive: true, dereference: true });
  const logs = [];
  const server = http.createServer(createMoldlabAssetServerHandler({ projectRoot: runtimeRoot, log: (line) => logs.push(line) }));
  const base = await listen(server);
  t.after(() => close(server));

  for (const relative of REQUIRED_THREE_ASSETS) {
    const response = await fetch(`${base}/node_modules/three/${relative}`);
    assert.equal(response.status, 200, `${relative} must be served from the packaged resource root`);
    assert.ok((await response.arrayBuffer()).byteLength > 0);
    if (relative.endsWith('.js')) assert.match(response.headers.get('content-type'), /javascript/);
  }
  const head = await fetch(`${base}/node_modules/three/build/three.module.js`, { method: 'HEAD' });
  assert.equal(head.status, 200);
  assert.equal((await head.text()).length, 0);

  const core = await fetch(`${base}/moldlab-core/index.mjs`);
  assert.equal(core.status, 200);
  const workspace = await fetch(`${base}/`);
  assert.equal(workspace.status, 200);
  assert.equal(resolveMoldlabWorkspaceAssetPath('/node_modules/three/../../../../package.json', runtimeRoot).status, 403);
  assert.deepEqual(logs, [], 'all expected static requests should be served without 404/rejection logs');
});

test('release packaging points at the physical stage instead of relying on electron-builder to traverse node_modules junctions', () => {
  const root = path.resolve(__dirname, '..');
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  const extra = pkg.build.extraResources;
  const stage = extra.find((entry) => entry.from === 'build/three-runtime/three' && entry.to === 'pcp-app/node_modules/three');
  assert.ok(stage, 'Electron extraResources must copy the physical Three.js stage into pcp-app/node_modules/three');
  const app = extra.find((entry) => entry.from === '.' && entry.to === 'pcp-app');
  assert.ok(app);
  assert.ok(!app.filter.includes('node_modules/three/**/*'), 'the node_modules junction must not be used as an extraResources glob');
  assert.ok(pkg.build.files.includes('desktop/electron/moldlab-assets-server.cjs'));
});

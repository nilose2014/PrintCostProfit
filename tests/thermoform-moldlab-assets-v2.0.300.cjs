'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { resolveThermoformAssetPath } = require('../desktop/electron/thermoform-asset-paths.cjs');

const root = path.resolve(__dirname, '..');
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');
const version = '2.0.317';

// Verify browser URL resolution from the actual nested ESM module locations.
const facilUrl = 'http://127.0.0.1:62250/termoformado/facil/facil.js?build=2.0.317';
assert.equal(new URL('../../../moldlab-core/src/automatic/image-analysis.mjs', facilUrl).pathname,
  '/moldlab-core/src/automatic/image-analysis.mjs');
const runtimeUrl = 'http://127.0.0.1:62250/moldlab-core/src/geometry/manifold-runtime.mjs';
assert.equal(new URL('../../vendor/manifold.wasm', runtimeUrl).pathname,
  '/moldlab-core/vendor/manifold.wasm');

// Exercise the routing helper against a miniature packaged resources directory.
const fixture = fs.mkdtempSync(path.join(os.tmpdir(), 'pcp-moldlab-assets-'));
try {
  fs.mkdirSync(path.join(fixture, 'moldlab-workspace'), { recursive: true });
  fs.mkdirSync(path.join(fixture, 'moldlab-core', 'src', 'automatic'), { recursive: true });
  fs.mkdirSync(path.join(fixture, 'moldlab-core', 'vendor'), { recursive: true });
  fs.writeFileSync(path.join(fixture, 'moldlab-workspace', 'index.html'), 'thermoform-ok');
  fs.writeFileSync(path.join(fixture, 'moldlab-core', 'src', 'automatic', 'image-analysis.mjs'), 'moldlab-ok');
  fs.writeFileSync(path.join(fixture, 'moldlab-core', 'vendor', 'manifold.wasm'), Buffer.from([0, 97, 115, 109]));

  const thermoform = resolveThermoformAssetPath('/', fixture);
  assert.equal(thermoform.status, 200);
  assert.equal(thermoform.namespace, 'moldlab-workspace');
  assert.equal(fs.readFileSync(thermoform.file, 'utf8'), 'thermoform-ok');

  const migrationPage = resolveThermoformAssetPath('/editor/trabajos-exportar-indexeddb.html', root);
assert.equal(migrationPage.status, 200);
assert.ok(fs.existsSync(migrationPage.file), 'legacy IndexedDB reader page must be packaged');

const moduleAsset = resolveThermoformAssetPath('/moldlab-core/src/automatic/image-analysis.mjs', fixture);
  assert.equal(moduleAsset.status, 200);
  assert.equal(moduleAsset.namespace, 'moldlab-core');
  assert.equal(fs.readFileSync(moduleAsset.file, 'utf8'), 'moldlab-ok');

  const wasmAsset = resolveThermoformAssetPath('/moldlab-core/vendor/manifold.wasm', fixture);
  assert.equal(wasmAsset.status, 200);
  assert.deepEqual(fs.readFileSync(wasmAsset.file), Buffer.from([0, 97, 115, 109]));

  const traversal = resolveThermoformAssetPath('/moldlab-core/../../secret.txt', fixture);
  assert.equal(traversal.status, 403, 'MoldLab route must reject path traversal');
  const invalid = resolveThermoformAssetPath('moldlab-core/src/file.mjs', fixture);
  assert.equal(invalid.status, 400, 'Resolver must reject non-rooted URL paths');
} finally {
  fs.rmSync(fixture, { recursive: true, force: true });
}

const main = read('desktop/electron/main.cjs');
const pkg = JSON.parse(read('package.json'));
const lock = JSON.parse(read('package-lock.json'));
assert.match(main, /resolveThermoformAssetPath\(pathname, appRoot\)/);
assert.match(main, /src\/automatic\/image-analysis\.mjs/);
assert.match(main, /vendor\/manifold\.wasm/);
assert.match(main, /'\.mjs':'text\/javascript; charset=utf-8'/);
assert.ok(main.includes('Servidor de recursos iniciado en ${thermoformAssetBaseUrl}'), 'resource server startup must log the persistent port for future recovery');
assert.match(main, /trabajos-exportar-indexeddb\.html/);
assert.match(main, /Cross-Origin-Resource-Policy/);
assert.ok(pkg.build.files.includes('desktop/electron/thermoform-asset-paths.cjs'), 'Electron must package the route helper');
assert.ok(pkg.build.extraResources.some(item => item.from === 'moldlab-core' && item.to === 'pcp-app/moldlab-core' && item.filter.includes('src/**/*') && item.filter.includes('vendor/**/*')), 'MoldLab source and WASM must be packaged as extraResources');
assert.equal(pkg.version, version);
assert.equal(lock.version, version);
assert.equal(lock.packages[''].version, version);
assert.equal(read('VERSION').trim(), version);
assert.equal(read('BUILD_ID').trim(), version);
for (const rel of [
  'moldlab-core/src/automatic/image-analysis.mjs',
  'moldlab-core/src/automatic/raster-mould.mjs',
  'moldlab-core/src/geometry/manifold-runtime.mjs',
  'moldlab-core/src/export/browser-3mf.mjs',
  'moldlab-core/vendor/manifold.js',
  'moldlab-core/vendor/manifold.wasm'
]) assert.ok(fs.existsSync(path.join(root, rel)), `Missing packaged MoldLab asset: ${rel}`);

console.log(`PASS: PCP ${version} resolves /moldlab-core/ ESM + WASM assets and blocks traversal.`);

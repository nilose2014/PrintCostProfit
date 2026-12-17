'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
const pkg = JSON.parse(read('package.json'));
const lock = JSON.parse(read('package-lock.json'));
const version = pkg.version;

assert.equal(pkg.version, version, 'package.json version must be current');
assert.equal(lock.version, version, 'package-lock version must be current');
assert.equal(lock.packages?.['']?.version, version, 'package-lock root package version must be current');
assert.equal(read('VERSION').trim(), version, 'VERSION must be current');
assert.match(read('BUILD_ID').trim(), /^(?:\d+\.\d+\.\d+|\d{8}-\d+)$/, 'BUILD_ID must use a supported build format');
assert.ok(read('desktop/electron/main.cjs').includes(`PUBLIC_VERSION = '${version}'`), 'Electron visible version must be current');

const entry = 'desktop/electron/main.cjs';
const source = read(entry);
const localRequires = [...source.matchAll(/require\(\s*['"](\.\.?\/[^'"]+)['"]\s*\)/g)]
  .map((match) => match[1]);
assert.ok(localRequires.length > 0, 'main.cjs must expose its local dependencies to this check');
const packaged = new Set(pkg.build?.files || []);
for (const request of localRequires) {
  const rel = path.posix.normalize(path.posix.join(path.posix.dirname(entry).replace(/\\/g, '/'), request.replace(/\\/g, '/')));
  assert.ok(!rel.startsWith('../'), `Local dependency escapes the application: ${request}`);
  assert.ok(fs.existsSync(path.join(root, rel)), `Local dependency is missing from source: ${rel}`);
  assert.ok(packaged.has(rel), `Electron app.asar allowlist omits ${rel}; runtime require() will fail after packaging`);
}

// A package whitelist is intentional: ensure every local entry is explicit and
// present, instead of relying on electron-builder's default file inclusion.
for (const rel of packaged) {
  if (rel.startsWith('desktop/electron/') && rel.endsWith('.cjs')) {
    assert.ok(fs.existsSync(path.join(root, rel)), `Stale Electron allowlist entry: ${rel}`);
  }
}

console.log(`PASS ${version}: all ${localRequires.length} local Electron main-process dependencies exist and are included in app.asar.`);

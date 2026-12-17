'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const exists = (file) => fs.existsSync(path.join(root, file));
const pkg = JSON.parse(read('package.json'));
const lock = JSON.parse(read('package-lock.json'));
const extra = pkg.build?.extraResources ?? [];
const appResources = extra.find((entry) => entry.from === '.' && entry.to === 'pcp-app');
const coreResources = extra.find((entry) => entry.from === 'moldlab-core' && entry.to === 'pcp-app/moldlab-core');
assert.ok(appResources, 'PCP application extraResources mapping must exist');
assert.ok(coreResources, 'MoldLab Core extraResources mapping must exist');
const threeRuntimeResource = extra.find((entry) => entry.from === 'build/three-runtime/three' && entry.to === 'pcp-app/node_modules/three');
assert.ok(threeRuntimeResource, 'The physical Three.js staging directory must be copied into pcp-app/node_modules/three.');
assert.deepEqual(threeRuntimeResource.filter, ['**/*'], 'The complete Three.js package, including addon dependencies and MIT licence, must be copied.');
assert.ok(!appResources.filter.includes('node_modules/three/**/*'), 'Do not rely on extraResources traversing the shared Windows node_modules junction.');
assert.ok(pkg.build.files.includes('desktop/electron/moldlab-assets-server.cjs'), 'The extracted static asset handler must be included in app.asar.');
assert.ok(pkg.scripts['test:desktop-runtime-three-assets']?.includes('three-runtime-resource-v2.0.650.test.cjs'));
const dependencyPreflight = read('scripts/check-build-dependencies.cjs');
assert.match(dependencyPreflight, /threeLicense/, 'Build dependency preflight must reject a missing Three.js licence source');
for (const item of ['LICENSE', 'licenses/**/*', 'THIRD_PARTY_NOTICES.md']) {
  assert.ok(appResources.filter.includes(item), `PCP resources must package ${item}`);
}
assert.ok(coreResources.filter.includes('LICENSE'), 'MoldLab Core GPL licence must be packaged');
assert.ok(coreResources.filter.includes('licenses/**/*'), 'MoldLab Core dependency license texts must be packaged');
assert.equal(pkg.build?.nsis?.license, 'LICENSE', 'NSIS installer must display the GPL licence');
assert.equal(pkg.license, 'GPL-3.0-only');
assert.equal(JSON.parse(read('moldlab-core/package.json')).license, 'GPL-3.0-only');
const rootLicense = fs.readFileSync(path.join(root, 'LICENSE'));
const coreLicense = fs.readFileSync(path.join(root, 'moldlab-core/LICENSE'));
assert.equal(crypto.createHash('sha256').update(rootLicense).digest('hex'), crypto.createHash('sha256').update(coreLicense).digest('hex'), 'Root and Core GPL texts must be byte-identical');
const required = [
  'THIRD_PARTY_NOTICES.md',
  'licenses/manifold-3d-LICENSE.txt',
  'licenses/DEJAVU-FONT-LICENSE.txt',
  'licenses/NotoSansArabic-OFL-1.1.txt',
  'licenses/NotoSansSC-OFL-1.1.txt',
  'moldlab-core/licenses/OPENTYPE-MIT-LICENSE.txt',
  'moldlab-core/licenses/TINY-INFLATE-MIT-LICENSE.txt',
  'moldlab-core/licenses/CODEPOINTAT-MIT-LICENSE.txt',
];
for (const file of required) {
  assert.ok(exists(file), `Required third-party license/notice file is missing: ${file}`);
  assert.ok(fs.statSync(path.join(root, file)).size > 200, `License/notice file looks unexpectedly short: ${file}`);
}
assert.equal(pkg.dependencies?.three, '0.180.0');
assert.equal(lock.packages?.['node_modules/three']?.version, '0.180.0');
assert.equal(lock.packages?.['node_modules/three']?.license, 'MIT');
const notices = read('THIRD_PARTY_NOTICES.md');
for (const term of ['Three.js 0.180.0', 'Manifold 3D', 'OpenType.js 1.3.4', 'tiny-inflate', 'codePointAt', 'DejaVu', 'Noto']) {
  assert.ok(notices.includes(term), `Third-party notices must identify ${term}`);
}
assert.ok(pkg.scripts['test:installed-third-party-licenses']?.includes('installed-third-party-licenses-v2.0.664.cjs'));
console.log(`PASS PCP ${pkg.version}: root/Core GPL, all dependency licence texts, Three.js lock metadata and both extraResources trees are present.`);

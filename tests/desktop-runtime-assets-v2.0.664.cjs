'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { resolveMoldlabWorkspaceAssetPath } = require('../desktop/electron/thermoform-asset-paths.cjs');

const root = path.resolve(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
const pkg = JSON.parse(read('package.json'));
const lock = JSON.parse(read('package-lock.json'));
const version = pkg.version;
assert.match(version, /^\d+\.\d+\.\d+$/);
assert.equal(lock.version, version);
assert.equal(lock.packages[''].version, version);
assert.equal(read('VERSION').trim(), version);
assert.equal(read('BUILD_ID').trim(), version);
assert.ok(read('desktop/electron/main.cjs').includes(`const PUBLIC_VERSION = '${version}';`));
assert.ok(read('Print_Cost_Profit.html').includes(`id="pcpHeaderVersion">v${version}`));
assert.ok(read('moldlab-workspace/index.html').includes(`workspace.mjs?build=${version}`));

const html = read('Print_Cost_Profit.html');
const linkPattern = /<link\b[^>]*\brel=["']stylesheet["'][^>]*>/gi;
const hrefPattern = /\bhref=["']([^"']+)["']/i;
const missingCss = [];
for (const match of html.matchAll(linkPattern)) {
  const href = match[0].match(hrefPattern)?.[1];
  if (!href || /^(?:https?:|data:|\/\/)/i.test(href)) continue;
  const rel = decodeURIComponent(href.split(/[?#]/, 1)[0]);
  if (rel.endsWith('.css') && !fs.existsSync(path.join(root, rel))) missingCss.push(rel);
}
assert.deepEqual(missingCss, [], `Missing local application CSS: ${missingCss.join(', ')}`);

const workspace = read('moldlab-workspace/workspace.mjs');
const coreEditor = read('moldlab-core/src/editor/design-editor-controller.mjs');
assert.ok(workspace.includes(`design-editor-controller.mjs?build=${version}`));
assert.match(coreEditor, /new URL\('\.\.\/\.\.\/\.\.\/assets\/fonts\/DejaVuSans\.ttf', import\.meta\.url\)/);
const editorUrl = 'http://127.0.0.1:64815/moldlab-core/src/editor/design-editor-controller.mjs';
const fontUrl = new URL('../../../assets/fonts/DejaVuSans.ttf', editorUrl);
assert.equal(fontUrl.pathname, '/assets/fonts/DejaVuSans.ttf');
const servedFont = resolveMoldlabWorkspaceAssetPath(fontUrl.pathname, root);
assert.equal(servedFont.status, 200);
assert.equal(servedFont.namespace, 'moldlab-workspace');
assert.ok(fs.statSync(servedFont.file).size > 500_000);
assert.deepEqual(fs.readFileSync(servedFont.file), fs.readFileSync(path.join(root, 'moldlab-workspace/assets/fonts/DejaVuSans.ttf')));

const main = read('desktop/electron/main.cjs');
const assetsServer = read('desktop/electron/moldlab-assets-server.cjs');
assert.match(assetsServer, /['\"]\.ttf['\"]\s*:\s*['\"]font\/ttf['\"]/);
assert.ok(main.includes('createMoldlabAssetServerHandler'), 'Electron main must use the shared local asset handler');
for (const rel of ['index.html', 'workspace.css', 'workspace.mjs', 'thermoform-workspace.mjs', 'mold-studio-workspace.mjs', 'assets/fonts/DejaVuSans.ttf']) {
  assert.ok(fs.existsSync(path.join(root, 'moldlab-workspace', rel)), `Missing packaged workspace asset ${rel}`);
}
const resources = pkg.build.extraResources.find((item) => item.from === '.' && item.to === 'pcp-app');
assert.ok(resources?.filter.includes('moldlab-workspace/**/*'));
assert.ok(!resources?.filter.some((item) => item.includes('thermoform-engine')));
assert.match(main, /path\.resolve\(appRoot, 'moldlab-workspace'\)/);
assert.match(assetsServer, /require\(['"]\.\/thermoform-asset-paths\.cjs['"]\)/, 'Shared asset handler must use the hardened workspace asset resolver');
assert.match(assetsServer, /resolveMoldlabWorkspaceAssetPath\(pathname, root\)/, 'Shared asset handler must resolve requests through the workspace asset resolver');
for (const rel of ['moldlab-workspace/index.html', 'moldlab-workspace/workspace.css', 'moldlab-workspace/workspace.mjs']) {
  assert.doesNotMatch(read(rel), /thermoform-engine/i);
}
console.log(`PASS PCP ${version}: local CSS, fonts, independent workspace routes and Electron package metadata are coherent.`);

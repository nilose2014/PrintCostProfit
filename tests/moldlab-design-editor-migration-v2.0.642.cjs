'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const pkg = JSON.parse(read('package.json'));
const lock = JSON.parse(read('package-lock.json'));
const core = JSON.parse(read('moldlab-core/package.json'));
const version = pkg.version;
assert.match(version, /^\d+\.\d+\.\d+$/);
assert.equal(lock.version, version);
assert.equal(lock.packages[''].version, version);
assert.equal(core.version, version, 'MoldLab Core version must match the PCP release');
assert.equal(lock.packages['moldlab-core'].version, core.version);
assert.equal(read('VERSION').trim(), version);
assert.equal(read('BUILD_ID').trim(), version);

const modules = [
  'design-editor-controller.mjs', 'design-editor-session.mjs', 'design-editor-geometry.mjs',
  'design-editor-gestures.mjs', 'design-editor-canvas.mjs', 'design-editor-panel.mjs',
  'design-editor-shell.mjs', 'design-editor-shared.mjs',
];
for (const name of modules) assert.ok(fs.existsSync(path.join(root, 'moldlab-core/src/editor', name)), `Missing ${name}`);
const controller = read('moldlab-core/src/editor/design-editor-controller.mjs');
for (const name of ['design-editor-session.mjs', 'design-editor-geometry.mjs', 'design-editor-gestures.mjs', 'design-editor-canvas.mjs', 'design-editor-panel.mjs', 'design-editor-shell.mjs']) {
  assert.ok(controller.includes(`${name}?build=${version}`), `Controller must use current ${name}`);
}
assert.match(controller, /new DesignEditorSession/);
assert.match(controller, /beginDesignGesture/);
assert.match(controller, /renderDesignCanvas/);
assert.match(controller, /renderDesignPanel/);
assert.match(controller, /cloneDesignElements\(elements\)/);
assert.match(controller, /cloneDesignElements\(\[e\]\)\[0\]/);
const workspace = read('moldlab-workspace/workspace.mjs');
assert.ok(workspace.includes(`design-editor-controller.mjs?build=${version}`));
const index = read('moldlab-core/src/index.mjs');
assert.ok(index.includes(`design-editor-controller.mjs?build=${version}`));
assert.ok(read('Print_Cost_Profit.html').includes(`id="pcpHeaderVersion">v${version}`));
assert.ok(read('desktop/electron/main.cjs').includes(`PUBLIC_VERSION = '${version}'`));
console.log(`PASS PCP ${version}: 2D editor split into session, geometry, gestures, renderer, panel and DOM modules.`);

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

const pkg = JSON.parse(read('package.json'));
const lock = JSON.parse(read('package-lock.json'));
const workspace = read('moldlab-workspace/thermoform-workspace.mjs');
const worker = read('moldlab-core/src/automatic/automatic-thermoform.worker.mjs');
const generator = read('moldlab-core/src/automatic/automatic-thermoform.mjs');
const runtime = read('moldlab-core/src/geometry/manifold-runtime.mjs');
const shell = read('moldlab-workspace/workspace.mjs');

assert.match(pkg.version, /^\d+\.\d+\.\d+$/);
assert.equal(lock.version, pkg.version);
assert.equal(lock.packages[''].version, pkg.version);
assert.match(workspace, /moldlab-core\/src\/hardware\/accessory-panel-controller\.mjs/);
assert.match(workspace, /moldlab-core\/src\/hardware\/accessory-config\.mjs/);
assert.match(workspace, /createFullThermoformProjectPreviewObjects/);
assert.match(worker, /buildAutomaticThermoformFromRaster/);
assert.match(worker, /completeAutomaticThermoformTooling/);
assert.match(worker, /loadManifoldRuntime/);
assert.match(worker, /exportAutomaticThermoformProject3mfBrowser/);
assert.match(generator, /export async function buildAutomaticThermoformFromRaster|export function buildAutomaticThermoformFromRaster/);
assert.match(runtime, /import Module from '\.\.\/\.\.\/vendor\/manifold\.js'/);
assert.match(shell, /createThermoformWorkspace/);
assert.doesNotMatch(workspace, /legacy-thermoform|from ['"]\.\/motor\//);
assert.doesNotMatch(worker, /legacy-thermoform|from ['"]\.\/motor\//);
assert.ok(!fs.existsSync(path.join(root, 'moldlab-workspace/termoformado')));
assert.ok(!fs.existsSync(path.join(root, 'moldlab-workspace/termoformado/motor/svg.js')));

console.log(`PASS PCP ${pkg.version}: current Thermoform workspace delegates to MoldLab Core, native Manifold and the dedicated generation worker; retired legacy folders are absent.`);

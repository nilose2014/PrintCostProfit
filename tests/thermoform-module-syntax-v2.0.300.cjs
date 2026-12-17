'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const workspaceRoot = path.join(root, 'moldlab-workspace');
const version = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version;
const moduleFiles = [];
function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full);
    else if (entry.isFile() && /\.(?:mjs|js)$/i.test(entry.name)) moduleFiles.push(full);
  }
}
walk(workspaceRoot);
assert.ok(moduleFiles.length >= 20,
  `Expected the migrated MoldLab Workspace modules; found ${moduleFiles.length}`);

function assertModuleSyntax(file, label = path.relative(root, file)) {
  const source = fs.readFileSync(file, 'utf8');
  const result = spawnSync(process.execPath, ['--input-type=module', '--check'], {
    input: source,
    encoding: 'utf8',
    maxBuffer: 8 * 1024 * 1024,
  });
  assert.equal(result.status, 0,
    `ES module syntax error in ${label}:\n${result.stderr || result.stdout}`);
}
for (const file of moduleFiles) assertModuleSyntax(file);

const coreModules = [
  'moldlab-core/src/viewer/thermoform-viewer.mjs',
  'moldlab-core/src/viewer/accessory-placement.mjs',
  'moldlab-core/src/hardware/accessory-config.mjs',
  'moldlab-core/src/geometry/manifold-mesh.mjs',
  'moldlab-core/src/viewer/viewer-polygon-geometry.mjs',
  'moldlab-core/src/viewer/viewer-motion.mjs',
  'moldlab-core/src/viewer/viewer-quality-policy.mjs',
  'moldlab-core/src/viewer/viewer-mesh-geometry.mjs',
  'moldlab-core/src/viewer/viewer-resource-lifecycle.mjs',
];
for (const relative of coreModules) assertModuleSyntax(path.join(root, relative), relative);

const workspaceEntry = fs.readFileSync(path.join(workspaceRoot, 'workspace.mjs'), 'utf8');
const thermoform = fs.readFileSync(path.join(workspaceRoot, 'thermoform-workspace.mjs'), 'utf8');
const preview = fs.readFileSync(path.join(workspaceRoot, 'thermoform-preview.mjs'), 'utf8');
const html = fs.readFileSync(path.join(workspaceRoot, 'index.html'), 'utf8');
assert.match(workspaceEntry, /createThermoformWorkspace/,
  'Workspace entry must mount the independent Termoformado module');
assert.ok(workspaceEntry.includes(`thermoform-workspace.mjs?build=${version}`),
  'Workspace entry must use the active cache key');
assert.match(thermoform, /addThermoformAccessory/,
  'Termoformado must add hardware through MoldLab Core');
assert.match(thermoform, /removeThermoformAccessory/,
  'Termoformado must remove hardware through MoldLab Core');
assert.ok(thermoform.includes(`automatic-thermoform.worker.mjs?build=${version}`),
  'Generation must use the MoldLab Core worker and current cache key');
assert.match(thermoform, /completeAndContinueOnce/,
  'The wizard must retain its guarded continue transition');
assert.match(thermoform, /async function exportFile/,
  'The workspace must expose the current export pipeline');
assert.match(preview, /reflectTriangleMesh/,
  'Preview reflection must use the shared MoldLab Core mesh helper');
assert.match(html, /id="thermoform-viewer"/,
  'Termoformado result view must expose the WebGL preview canvas');
assert.doesNotMatch(`${workspaceEntry}\n${thermoform}`, /termoformado\/facil\/facil\.js|termoformado\/entorno\.js/,
  'The independent Workspace must not load removed legacy modules');

console.log(`OK  ${moduleFiles.length} current Workspace JavaScript/ES modules parse as ES modules`);
console.log(`OK  ${coreModules.length} MoldLab Core modules parse and own viewer/hardware/mesh responsibilities`);
console.log('PASS: independent Workspace module syntax and current MoldLab action wiring checks.');

'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const unpacked = path.join(root, 'dist', 'win-unpacked');
const resources = path.join(unpacked, 'resources');
const pcp = path.join(resources, 'pcp-app');
const required = [
  'LICENSE.electron.txt',
  'LICENSES.chromium.html',
];
const walkHas = (base, target) => {
  if (!fs.existsSync(base)) return false;
  const stack = [base];
  while (stack.length) {
    const dir = stack.pop();
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) stack.push(full);
      else if (entry.name === target) return true;
    }
  }
  return false;
};
assert.ok(fs.existsSync(unpacked), 'Windows unpacked app is missing; build the NSIS target first.');
assert.ok(fs.existsSync(pcp), 'PCP extraResources folder is missing from dist/win-unpacked/resources.');
for (const name of required) {
  assert.ok(walkHas(unpacked, name), `Electron/Chromium runtime licence is missing from the installed tree: ${name}`);
}
const requiredRelative = [
  'LICENSE', 'THIRD_PARTY_NOTICES.md',
  'licenses/manifold-3d-LICENSE.txt', 'licenses/DEJAVU-FONT-LICENSE.txt',
  'licenses/NotoSansArabic-OFL-1.1.txt', 'licenses/NotoSansSC-OFL-1.1.txt',
  'moldlab-core/LICENSE',
  'node_modules/three/LICENSE',
  'node_modules/three/build/three.module.js',
  'node_modules/three/examples/jsm/controls/OrbitControls.js',
  'node_modules/three/examples/jsm/controls/TransformControls.js',
  'node_modules/three/examples/jsm/loaders/STLLoader.js',
  'node_modules/three/examples/jsm/loaders/3MFLoader.js',
  'node_modules/three/examples/jsm/loaders/OBJLoader.js',
  'node_modules/three/examples/jsm/loaders/SVGLoader.js',
  'node_modules/three/examples/jsm/exporters/STLExporter.js',
  'node_modules/three/examples/jsm/exporters/GLTFExporter.js',
  'node_modules/three/examples/jsm/loaders/GLTFLoader.js',
  'moldlab-core/licenses/OPENTYPE-MIT-LICENSE.txt',
  'moldlab-core/licenses/TINY-INFLATE-MIT-LICENSE.txt',
  'moldlab-core/licenses/CODEPOINTAT-MIT-LICENSE.txt',
];
for (const rel of requiredRelative) {
  const target = path.join(pcp, ...rel.split('/'));
  assert.ok(fs.existsSync(target), `Installed PCP resource is missing: ${rel}`);
  const minimumSize = rel.startsWith('node_modules/three/') && !rel.endsWith('/LICENSE') ? 100 : 200;
  assert.ok(fs.statSync(target).size > minimumSize, `Installed resource is unexpectedly short: ${rel}`);
}
console.log('PASS Windows installed tree: Three.js core/addons and MIT licence, Electron/Chromium, GPL, Manifold, fonts, OpenType and component notices are present.');

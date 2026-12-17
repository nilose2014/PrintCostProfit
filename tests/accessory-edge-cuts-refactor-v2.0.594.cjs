const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

(async () => {
  const version = read('VERSION').trim();
  const implementation = read('moldlab-core/src/hardware/accessory-edge-reinforcement.mjs');
  const facade = read('moldlab-core/src/hardware/accessory-edge-composition.mjs');
  const index = read('moldlab-core/src/index.mjs');
  assert.match(implementation, /export function applyThermoformEdgeAttachmentCuts\(/);
  assert.match(implementation, /export function subtractThermoformReinforcementCuts\(/);
  assert.match(implementation, /for \(const \[key, section\] of colorSections\)/);
  assert.match(implementation, /colorSections\.set\(key, cut\)/);
  assert.doesNotMatch(implementation, /colorSections\.delete\(/);
  assert.doesNotMatch(implementation, /document\.|window\.|localStorage|moldlab-workspace/);
  assert.match(facade, /applyThermoformEdgeAttachmentCuts/);
  assert.match(facade, /accessory-edge-reinforcement\.mjs/);
  assert.match(index, new RegExp(`accessory-edge-composition\\.mjs\\?build=${version.replaceAll('.', '\\.')}`));

  const url = `${pathToFileURL(path.join(root, 'moldlab-core/src/hardware/accessory-edge-reinforcement.mjs')).href}?build=${version}`;
  const api = await import(url);
  assert.equal(typeof api.applyThermoformEdgeAttachmentCuts, 'function');
  assert.equal(typeof api.subtractThermoformReinforcementCuts, 'function');
  console.log(`PASS PCP ${version}: edge cuts and reinforcement subtraction are implemented in a UI-independent Core module.`);
})().catch((error) => { console.error(error); process.exitCode = 1; });

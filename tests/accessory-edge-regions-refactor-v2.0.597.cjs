const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

(async () => {
  const version = read('VERSION').trim();
  const core = read('moldlab-core/src/hardware/accessory-edge-regions.mjs');
  const geometry = read('moldlab-core/src/hardware/accessory-edge-geometry.mjs');
  const index = read('moldlab-core/src/index.mjs');
  assert.match(core, /export function analyzeThermoformEdgeRegions\(/);
  assert.match(core, /filledSilhouette\.subtract\(colourUnion\)/);
  assert.match(core, /candidate\.offset\(-minHole \/ 2, 'Round'\)/);
  assert.match(core, /section\.intersect\(boundaryRing\)/);
  assert.match(core, /boundaryAreaByColor/);
  assert.match(core, /Strict > keeps ties deterministic/);
  assert.match(geometry, /export function areaAnillo\(/);
  assert.match(index, new RegExp(`accessory-edge-regions\\.mjs\\?build=${version.replaceAll('.', '\\.')}`));
  assert.doesNotMatch(core, /moldlab-workspace|termoformado\/motor/);

  const url = `${pathToFileURL(path.join(root, 'moldlab-core/src/hardware/accessory-edge-regions.mjs')).href}?build=${version}`;
  const api = await import(url);
  assert.equal(typeof api.analyzeThermoformEdgeRegions, 'function');
  console.log(`PASS PCP ${version}: edge-region classification, hole analysis and boundary-colour selection are Core-owned.`);
})().catch((error) => { console.error(error); process.exitCode = 1; });

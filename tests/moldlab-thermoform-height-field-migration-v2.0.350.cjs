const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

(async () => {
  const moduleSource = read('moldlab-core/src/fabrication/thermoform-height-field.mjs');
  assert.match(moduleSource, /export function buildThermoformHeightField\(/);
  assert.doesNotMatch(moduleSource, /from ['"].*moldlab-workspace/);
  assert.doesNotMatch(moduleSource, /document\.|window\.|localStorage/);

  const bridge = read('moldlab-core/src/integration/thermoform-production-bridge.mjs');
  assert.match(bridge, /buildThermoformHeightField\(ctx,\s*design\)/);
  assert.doesNotMatch(bridge, /function buildField\(/);
  assert.match(bridge, /thermoform-height-field\.mjs\?build=2\.0\.350/);
  assert.match(bridge, /buildThermoformHeightField\(ctx, design\)\.campo/);

  const index = read('moldlab-core/src/index.mjs');
  assert.match(index, /buildThermoformHeightField[\s\S]*thermoform-height-field\.mjs\?build=2\.0\.350/);
  const pkg = JSON.parse(read('package.json'));
  const lock = JSON.parse(read('package-lock.json'));
  const corePkg = JSON.parse(read('moldlab-core/package.json'));
  assert.equal(pkg.version, '2.0.361');
  assert.equal(lock.version, '2.0.361');
  assert.equal(lock.packages[''].version, '2.0.361');
  assert.equal(read('VERSION').trim(), '2.0.361');
  assert.equal(read('BUILD_ID').trim(), '2.0.361');
  assert.equal(corePkg.version, '2.128.0');
  assert.match(read('desktop/electron/main.cjs'), /PUBLIC_VERSION\s*=\s*'2\.0\.361'/);
  assert.match(read('Print_Cost_Profit.html'), /pcpHeaderVersion[\s\S]*?v2\.0\.361/);

  const module = await import('../moldlab-core/src/fabrication/thermoform-height-field.mjs?build=2.0.350');
  assert.equal(typeof module.buildThermoformHeightField, 'function');
  console.log('PASS PCP 2.0.350: signed thermoform relief field rasterisation is owned by MoldLab Core.');
})().catch((error) => { console.error(error); process.exitCode = 1; });

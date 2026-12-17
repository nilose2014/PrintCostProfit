const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

(async () => {
  const moduleSource = read('moldlab-core/src/fabrication/grid-mould-details.mjs');
  assert.match(moduleSource, /export function applyThermoformGridMouldDetails\(/);
  assert.match(moduleSource, /export function findThermoformGridExtrema\(/);
  assert.doesNotMatch(moduleSource, /from ['"].*moldlab-workspace/);
  assert.doesNotMatch(moduleSource, /document\.|window\.|localStorage/);

  const bridge = read('moldlab-core/src/integration/thermoform-production-bridge.mjs');
  assert.match(bridge, /applyThermoformGridMouldDetails\(runtime,\s*\{/);
  assert.doesNotMatch(bridge, /function gridExtrema\(/);
  assert.doesNotMatch(bridge, /runtime\.Manifold\.cylinder\(pinHeight/);
  assert.doesNotMatch(bridge, /runtime\.Manifold\.cylinder\(toZ - fromZ/);
  assert.match(bridge, /gridDetails\.male/);
  assert.match(bridge, /gridDetails\.female/);

  const calc = read('moldlab-workspace/termoformado/calculo.js');
  assert.match(calc, /thermoform-production-bridge\.mjs\?build=2\.0\.361/);
  assert.match(calc, /trabajador\.js\?build=2\.0\.361/);
  const worker = read('moldlab-workspace/termoformado/trabajador.js');
  assert.match(worker, /calculo\.js\?build=2\.0\.361/);
  const index = read('moldlab-core/src/index.mjs');
  assert.match(index, /applyThermoformGridMouldDetails[\s\S]*grid-mould-details\.mjs\?build=2\.0\.350/);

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

  const module = await import('../moldlab-core/src/fabrication/grid-mould-details.mjs?build=2.0.350');
  assert.equal(typeof module.applyThermoformGridMouldDetails, 'function');
  assert.equal(typeof module.findThermoformGridExtrema, 'function');
  console.log('PASS PCP 2.0.350: grid-mould alignment pins, pin bores and vacuum vent booleans are owned by MoldLab Core.');
})().catch((error) => { console.error(error); process.exitCode = 1; });

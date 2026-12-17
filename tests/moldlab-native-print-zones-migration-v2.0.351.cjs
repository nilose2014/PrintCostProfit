const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
(async () => {
  const activeVersion = read('VERSION').trim();
  const escapedVersion = activeVersion.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const moduleSource = read('moldlab-core/src/fabrication/native-print-zones.mjs');
  assert.match(moduleSource, /export function buildThermoformNativePrintZones\(/);
  assert.doesNotMatch(moduleSource, /from ['"].*moldlab-workspace/);
  assert.doesNotMatch(moduleSource, /document\.|window\.|localStorage/);
  const bridge = read('moldlab-core/src/integration/thermoform-production-bridge.mjs');
  assert.match(bridge, /buildThermoformNativePrintZones\(sheetCtx, design, thickness/);
  assert.doesNotMatch(bridge, /function buildNativePrintZones\(/);
  assert.match(bridge, new RegExp(`native-print-zones\\.mjs\\?build=${escapedVersion}`));
  const index = read('moldlab-core/src/index.mjs');
  assert.match(index, new RegExp(`buildThermoformNativePrintZones[\\s\\S]*native-print-zones\\.mjs\\?build=${escapedVersion}`));
  const pkg = JSON.parse(read('package.json'));
  const lock = JSON.parse(read('package-lock.json'));
  const corePkg = JSON.parse(read('moldlab-core/package.json'));
  // Migration assertions track the active package versions rather than the historical
  // release that originally introduced native print zones.
  assert.match(activeVersion, /^\d+\.\d+\.\d+$/);
  assert.equal(pkg.version, activeVersion);
  assert.equal(lock.version, activeVersion);
  assert.equal(lock.packages[''].version, activeVersion);
  assert.equal(read('BUILD_ID').trim(), activeVersion);
  assert.match(corePkg.version, /^\d+\.\d+\.\d+$/);
  assert.equal(lock.packages['moldlab-core'].version, corePkg.version);
  assert.match(read('desktop/electron/main.cjs'), new RegExp(`PUBLIC_VERSION\\s*=\\s*'${escapedVersion}'`));
  assert.match(read('Print_Cost_Profit.html'), new RegExp(`pcpHeaderVersion[\\s\\S]*?v${escapedVersion}`));
  const module = await import(`../moldlab-core/src/fabrication/native-print-zones.mjs?build=${activeVersion}`);
  assert.equal(typeof module.buildThermoformNativePrintZones, 'function');
  console.log('PASS active PCP/Core versions: native per-zone modifier mesh composition remains owned by MoldLab Core.');
})().catch((error) => { console.error(error); process.exitCode = 1; });

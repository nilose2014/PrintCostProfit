const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

(async () => {
  const corePath = 'moldlab-core/src/fabrication/thermoform-section-layout.mjs';
  const core = read(corePath);
  assert.match(core, /export function buildThermoformSectionLayout\(/);
  for (const token of [
    'createRegionCrossSection(runtime, region)',
    'rasterLabelPartition',
    'overlapping-regions',
    'outsideTolerance = Math.max(0.05, occupiedArea * 0.0001)',
    "design.borde?.hacia === 'afuera'",
    "design.borde?.hacia === 'adentro'",
    'scaleMmPerSourceUnit = Math.max(EPS, finite(converted.scaling?.scaleMmPerSourceUnit, 1))',
    "op.marco?.ancho",
    "op.pared?.ancho",
    "baseWithoutStructuralBands",
  ]) assert.ok(core.includes(token), `Core must retain section-layout behaviour: ${token}`);
  assert.doesNotMatch(core, /from ['"].*moldlab-workspace/);
  assert.doesNotMatch(core, /document\.|window\.|localStorage/);

  const bridge = read('moldlab-core/src/integration/thermoform-production-bridge.mjs');
  assert.match(bridge, /buildThermoformSectionLayout[\s\S]*thermoform-section-layout\.mjs\?build=2\.0\.355/);
  assert.match(bridge, /const layout = buildThermoformSectionLayout\(runtime, effectiveDesign, converted, arena\)/);
  assert.doesNotMatch(bridge, /function crossSectionFromDrawing\(/);
  assert.doesNotMatch(bridge, /const outsideTolerance = Math\.max\(0\.05, occupiedArea \* 0\.0001\)/);

  const index = read('moldlab-core/src/index.mjs');
  assert.match(index, /buildThermoformSectionLayout[\s\S]*thermoform-section-layout\.mjs\?build=2\.0\.356/);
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

  const module = await import('../moldlab-core/src/fabrication/thermoform-section-layout.mjs?build=2.0.356');
  assert.equal(typeof module.buildThermoformSectionLayout, 'function');
  console.log('PASS PCP 2.0.361: MoldLab Core owns the native 2D thermoform section layout used by pressed, rear and laminate production.');
})().catch((error) => { console.error(error); process.exitCode = 1; });

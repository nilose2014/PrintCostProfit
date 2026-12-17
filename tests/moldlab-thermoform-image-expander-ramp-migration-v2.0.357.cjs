const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

(async () => {
  const corePath = 'moldlab-core/src/fabrication/thermoform-image-expander-ramp.mjs';
  const core = read(corePath);
  assert.match(core, /export function buildThermoformImageExpanderRamp\(/);
  assert.match(core, /export function thermoformSignedFormedHeight\(/);
  for (const token of [
    "expanderCore.offset(-0.06, 'Round', 2, 32)",
    'section.intersect(expanderCore)',
    'inside.subtract(innerBoundary)',
    'Math.floor(height / 0.06)',
    'Math.ceil(width / 0.3)',
    "outer.subtract(inner).intersect(expanderBand)",
    "'image-expander-ramp'",
    "'image-expander-foot'",
    'extrudeSection(expanderBand, baseZ, 0)',
  ]) assert.ok(core.includes(token), `Core must preserve image-expander ramp behaviour: ${token}`);
  assert.doesNotMatch(core, /from ['"].*moldlab-workspace/);
  assert.doesNotMatch(core, /document\.|window\.|localStorage/);

  const bridge = read('moldlab-core/src/integration/thermoform-production-bridge.mjs');
  assert.match(bridge, /buildThermoformImageExpanderRamp[\s\S]*thermoform-image-expander-ramp\.mjs\?build=2\.0\.357/);
  assert.match(bridge, /buildThermoformImageExpanderRamp\(\{[\s\S]*extrudeSection: \(section, z0, z1\) => extrudeCrossSectionToTriangleMesh\(arena, section, z0, z1\)/);
  assert.match(bridge, /thermoformSignedFormedHeight\(design, region\.sourceColorIndex\)/);
  assert.doesNotMatch(bridge, /function appendImageExpanderRamp\(/);
  assert.doesNotMatch(bridge, /function signedFormedHeight\(/);

  const index = read('moldlab-core/src/index.mjs');
  assert.match(index, /buildThermoformImageExpanderRamp[\s\S]*thermoform-image-expander-ramp\.mjs\?build=2\.0\.357/);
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
  assert.match(read('moldlab-workspace/termoformado/calculo.js'), /thermoform-production-bridge\.mjs\?build=2\.0\.361/);
  assert.match(read('moldlab-workspace/termoformado/calculo.js'), /trabajador\.js\?build=2\.0\.361/);
  assert.match(read('moldlab-workspace/termoformado/trabajador.js'), /calculo\.js\?build=2\.0\.361/);
  assert.match(read('moldlab-workspace/termoformado/entorno.js'), /calculo\.js\?build=2\.0\.361/);
  assert.match(read('moldlab-workspace/app.js'), /entorno\.js\?build=2\.0\.361/);
  assert.match(read('moldlab-workspace/index.html'), /app\.js\?build=2\.0\.361/);
  assert.ok(pkg.scripts['test:moldlab-thermoform-image-expander-ramp']);
  assert.match(read('COMPILAR_ESCRITORIO_WINDOWS.ps1'), /test:moldlab-thermoform-image-expander-ramp/);

  const module = await import('../moldlab-core/src/fabrication/thermoform-image-expander-ramp.mjs?build=2.0.357');
  assert.equal(typeof module.buildThermoformImageExpanderRamp, 'function');
  assert.equal(typeof module.thermoformSignedFormedHeight, 'function');
  console.log('PASS PCP 2.0.361: image-expander ramp and annular support foot are Core-owned; production bridge injects only the Manifold extrusion adapter.');
})().catch((error) => { console.error(error); process.exitCode = 1; });

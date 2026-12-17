'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const exists = (file) => fs.existsSync(path.join(root, file));
const pkg = JSON.parse(read('package.json'));
const lock = JSON.parse(read('package-lock.json'));
const core = JSON.parse(read('moldlab-core/package.json'));
const version = pkg.version;
const coreVersion = core.version;
const index = read('moldlab-core/src/index.mjs');
const serialization = read('moldlab-core/src/workflow/thermoform-project-serialization.mjs');
const skin = read('moldlab-core/src/fabrication/thermoform-skin.mjs');
const levels = read('moldlab-core/src/fabrication/thermoform-level-geometry.mjs');

assert.match(version, /^\d+\.\d+\.\d+$/);
assert.equal(coreVersion, core.version);
assert.equal(read('VERSION').trim(), version);
assert.equal(read('BUILD_ID').trim(), version);
assert.equal(lock.version, version);
assert.equal(lock.packages[''].version, version);
assert.equal(lock.packages['moldlab-core'].version, coreVersion);
assert.equal(pkg.license, 'GPL-3.0-only');
assert.equal(core.license, pkg.license);

for (const name of ['enTramos', 'deTramos', 'enRangos', 'deRangos']) {
  assert.match(serialization, new RegExp(`export function ${name}\\(`));
}
assert.match(serialization, /Los tramos deben contener pares/);
assert.match(serialization, /Los rangos deben estar ordenados y no solaparse/);
assert.match(serialization, /MAX_SERIALIZED_PIXEL_ITEMS\s*=\s*100_000_000/);
assert.match(serialization, /createNumericTypedArray/);

for (const name of [
  'thermoform-skin-contours.mjs',
  'thermoform-skin-spatial-index.mjs',
  'thermoform-skin-mesh-writer.mjs',
]) {
  assert.ok(exists(`moldlab-core/src/fabrication/${name}`), `Missing skin subsystem ${name}`);
  assert.ok(skin.includes(`${name}?build=${version}`), `Skin coordinator must load ${name} with current cache key`);
}
assert.match(skin, /export class ThermoformSkinBuilder/);
assert.match(skin, /buildSkinSliceContour/);
assert.match(skin, /nearestSkinBoundary/);
assert.match(skin, /new ThermoformSkinMeshWriter/);
assert.doesNotMatch(skin, /document\.|window\.|localStorage/);

assert.ok(exists('moldlab-core/src/fabrication/thermoform-level-profiles.mjs'));
assert.ok(levels.includes(`thermoform-level-profiles.mjs?build=${version}`));
assert.match(levels, /export function buildThermoformLevelGeometry\(/);
assert.match(levels, /calculateThermoformStepRadii/);
assert.match(levels, /sampleThermoformLevelCuts/);
assert.doesNotMatch(levels, /document\.|window\.|localStorage/);

for (const moduleName of [
  'thermoform-project-serialization.mjs',
  'thermoform-skin.mjs',
  'thermoform-level-geometry.mjs',
  'thermoform-grapa-clip.mjs',
  'thermoform-grapa-hole-profile.mjs',
  'accessory-edge-solids.mjs',
]) assert.ok(index.includes(`${moduleName}?build=${version}`), `Core index cache must use ${version} for ${moduleName}`);

for (const testFile of [
  'moldlab-core/tests/thermoform-project-serialization.test.mjs',
  'moldlab-core/tests/thermoform-project-serialization-hardening.test.mjs',
  'moldlab-core/tests/thermoform-skin.test.mjs',
  'moldlab-core/tests/thermoform-skin-topology.test.mjs',
  'moldlab-core/tests/thermoform-level-geometry.test.mjs',
  'moldlab-core/tests/thermoform-level-profiles.test.mjs',
  'moldlab-core/tests/accessory-edge-solid-families.test.mjs',
]) assert.ok(exists(testFile), `Missing regression coverage: ${testFile}`);

for (const scriptName of [
  'test:thermoform-project-serialization',
  'test:thermoform-skin-reimplementation',
  'test:thermoform-level-geometry-reimplementation',
  'test:thermoform-geometry-reimplementation',
  'test:release-package-audit',
]) assert.ok(pkg.scripts[scriptName], `Missing npm script ${scriptName}`);

const html = read('Print_Cost_Profit.html');
const cssName = `css/app-33-monitor-refresh-animation-v${version}.css`;
assert.ok(exists(cssName));
const monitorHref = html.match(new RegExp(`${cssName.replaceAll('.', '\\.') }\\?b=([^\"]+)`));
assert.ok(monitorHref, 'Monitor stylesheet must use a cache key for this build.');
assert.ok(html.includes(`pcpHeaderVersion\">v${version}`));
assert.ok(read('moldlab-workspace/workspace.mjs').includes(`PCP ${version}`));

const clip = read('moldlab-core/src/hardware/thermoform-grapa-clip.mjs');
const fit = read('moldlab-core/src/hardware/accessory-edge-fit.mjs');
const catalogue = read('moldlab-core/src/hardware/accessory-catalogue-grapa.mjs');
const layout = read('moldlab-core/src/fabrication/thermoform-section-layout.mjs');
const edgeSolidFacade = read('moldlab-core/src/hardware/accessory-edge-solids.mjs');
for (const token of ['resolveThermoformGrapaClipDimensions', 'createThermoformGrapaClipProfile', 'pcp-adaptive-c-channel-v1']) assert.ok(clip.includes(token), `Missing PCP grapa geometry contract: ${token}`);
assert.match(fit, /openingMm: Number\(opening\.toFixed\(4\)\)/);
assert.match(fit, /halfOpeningMm: Number\(\(opening \/ 2\)\.toFixed\(4\)\)/);
assert.ok(catalogue.includes('pcp-authored-parametric-c-channel-v1'));
assert.match(edgeSolidFacade, /accessory-edge-solid-fixed-joint\.mjs/);
assert.match(edgeSolidFacade, /accessory-edge-solid-projecting-joint\.mjs/);
assert.match(edgeSolidFacade, /accessory-edge-solid-thread-tower\.mjs/);
assert.ok(!catalogue.includes('HINGE_PIN_REFERENCE_PROFILE'));
assert.ok(layout.includes('createThermoformGrapaHoleRing'));
for (const testFile of ['moldlab-core/tests/accessory-edge-fit.test.mjs', 'moldlab-core/tests/accessory-edge-solids.test.mjs', 'moldlab-core/tests/thermoform-grapa-clip.test.mjs', 'moldlab-core/tests/thermoform-grapa-hole-profile.test.mjs', 'moldlab-core/tests/thermoform-grapa-joint.integration.test.mjs']) assert.ok(exists(testFile), `Missing hardware regression: ${testFile}`);
assert.ok(read('js/traducciones.js').includes('Grapa de canal C adaptativa PCP'));

console.log(`PASS PCP ${version} / MoldLab Core ${coreVersion}: serial codecs, skin topology/meshing, stepped levels, adaptive hardware and cache contracts.`);

'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const exists = (file) => fs.existsSync(path.join(root, file));
const pkg = JSON.parse(read('package.json'));
const lock = JSON.parse(read('package-lock.json'));
const core = JSON.parse(read('moldlab-core/package.json'));
const version = pkg.version;

assert.match(version, /^\d+\.\d+\.\d+$/);
assert.equal(lock.version, version);
assert.equal(lock.packages[''].version, version);
assert.equal(read('VERSION').trim(), version);
assert.equal(read('BUILD_ID').trim(), version);
assert.equal(lock.packages['moldlab-core'].version, core.version);

const placement = read('moldlab-core/src/hardware/thermoform-accessory-placement.mjs');
assert.match(placement, /canonicalizeThermoformBoundaryRing.*accessory-boundary-frame/);
assert.match(placement, /projectThermoformPointerToBoundary.*accessory-pointer-projection/);
assert.match(placement, /resolveThermoformAccessoriesAndAxis.*accessory-axis-resolution/);
const boundary = read('moldlab-core/src/hardware/accessory-boundary-frame.mjs');
assert.match(boundary, /export function canonicalizeThermoformBoundaryRing\b/);
assert.match(boundary, /export function sampleThermoformBoundaryPoint\b/);
const projection = read('moldlab-core/src/hardware/accessory-pointer-projection.mjs');
assert.match(projection, /export function projectThermoformPointerToBoundary\b/);
const axisResolver = read('moldlab-core/src/hardware/accessory-axis-resolution.mjs');
for (const contract of [
  /const drawingBorderMm = diseno\.borde\?\.hacia === 'afuera'/,
  /const manufacturedOutsideOffsetMm = drawingBorderMm \+ frameOuterMm \+ wallOuterMm/,
  /for \(let index = 0; index < orderedOffsets\.length; index \+= 1\)/,
  /silhouette\.offset\(offsetMm, 'Round', 2, 24\)/,
  /axisSource: 'neck'/,
  /axisSource: 'hinge'/,
  /axisSource: 'inferred-longest-axis'/,
  /t: hinge\.frame\.n/,
  /t: neck\.frame\.n/,
  /const reflectionNormal = width >= height \? \[0, 1\] : \[1, 0\]/,
  /contourHeightMm: Number\(contourHeightMm\.toFixed\(4\)\)/,
]) assert.match(axisResolver, contract);

const bridge = read('moldlab-core/src/integration/thermoform-vector-bridge.mjs');
assert.ok(bridge.includes(`thermoform-accessory-placement.mjs?build=${version}`));
assert.match(bridge, /export \{ canonicalizeThermoformBoundaryRing, resolveThermoformAccessoriesAndAxis \}/);
assert.match(bridge, /resolveThermoformAccessoriesAndAxis\(/);
for (const oldImplementation of ['function sampleBoundaryPoint(', 'function distancePointToRing(', 'function contourHeightAtAccessory(', 'export function resolveThermoformAccessoriesAndAxis(']) {
  assert.equal(bridge.includes(oldImplementation), false, `${oldImplementation} must be Core-owned outside the integration bridge`);
}

const index = read('moldlab-core/src/index.mjs');
assert.ok(index.includes(`thermoform-accessory-placement.mjs?build=${version}`));
const hardware = read('moldlab-core/src/automatic/automatic-thermoform-hardware.mjs');
assert.ok(hardware.includes(`thermoform-vector-bridge.mjs?build=${version}`));
assert.match(hardware, /reflectTriangleMesh\(source, axisInfo\.axis\)/);
assert.match(read('moldlab-core/src/geometry/manifold-mesh.mjs'), /normal to the fold line/);

assert.ok(!exists('moldlab-workspace/termoformado/calculo.js'), 'legacy PCP geometry implementation must remain removed');
assert.ok(!exists('moldlab-workspace/termoformado/trabajador.js'), 'legacy PCP geometry worker must remain removed');
assert.match(read('Print_Cost_Profit.html'), new RegExp(`id="pcpHeaderVersion">v${version.replaceAll('.', '\\.')}<`));
assert.ok(read('Print_Cost_Profit.html').includes(`index.html?pcpEmbed=1&build=${version}`));
assert.match(read('desktop/electron/main.cjs'), new RegExp(`const PUBLIC_VERSION = '${version.replaceAll('.', '\\.')}'`));
const compatibilityCompiler = read('COMPILAR_ESCRITORIO_WINDOWS.ps1');
assert.ok(compatibilityCompiler.includes('COMPILAR_RAPIDO_WINDOWS.ps1'), 'the historical Windows build entry point delegates to the fast compiler');
const fastCompiler = read('COMPILAR_RAPIDO_WINDOWS.ps1');
assert.ok(fastCompiler.includes('PRINT COST & PROFIT $PcpVersion - COMPILACION RAPIDA WINDOWS x64'));
assert.ok(fastCompiler.includes("$PackageManifest = Get-Content"), 'the installer compiler reads the active package version rather than hard-coding it');
assert.ok(pkg.scripts['test:moldlab-thermoform-accessory-placement'].includes('thermoform-accessory-placement.test.mjs'));
console.log(`PASS PCP ${version}: Core-owned contour placement, explicit mirror normal, hinge/rear axis contract, cache keys and release versions are aligned.`);

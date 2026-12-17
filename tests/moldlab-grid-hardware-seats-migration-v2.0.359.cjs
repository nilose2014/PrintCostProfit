'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const pkg = JSON.parse(read('package.json'));
const lock = JSON.parse(read('package-lock.json'));
const core = JSON.parse(read('moldlab-core/package.json'));
const version = pkg.version;
assert.match(version, /^\d+\.\d+\.\d+$/);
assert.equal(lock.version, version);
assert.equal(lock.packages[''].version, version);
assert.equal(lock.packages['moldlab-core'].version, core.version);
assert.equal(read('VERSION').trim(), version);
assert.equal(read('BUILD_ID').trim(), version);

const geometryPath = 'moldlab-core/src/hardware/thermoform-grid-seat-geometry.mjs';
const geometry = read(geometryPath);
for (const name of ['THERMOFORM_FRONT_GRID_SEAT_ROLES', 'THERMOFORM_REAR_GRID_SEAT_ROLES', 'projectThermoformAccessoryFootprint', 'measureThermoformFemaleSurfaceRange']) {
  assert.match(geometry, new RegExp(`export const ${name}\\b|export function ${name}\\b`));
}
assert.match(geometry, /CrossSection\.ofPolygons\(polygons, 'Positive'\)/);
assert.match(geometry, /raw\.offset\(requestedClearance, 'Round', 2, 24\)/);
assert.match(geometry, /requestedClearance > epsilon/);
assert.match(geometry, /pointInRing\(\[px, py\], ring, \{ includeBoundary: true \}\)/);
assert.ok(geometry.includes(`?build=${version}`));

const index = read('moldlab-core/src/index.mjs');
assert.ok(index.includes(`thermoform-grid-seat-geometry.mjs?build=${version}`));
assert.match(index, /THERMOFORM_FRONT_GRID_SEAT_ROLES, THERMOFORM_REAR_GRID_SEAT_ROLES, projectThermoformAccessoryFootprint, measureThermoformFemaleSurfaceRange/);

const production = read('moldlab-core/src/integration/thermoform-production-bridge.mjs');
assert.ok(production.includes(`thermoform-grid-hardware-seat-cuts.mjs?build=${version}`));
assert.match(production, /cutThermoformFrontGridHardwareSeats\(/);
assert.equal(production.includes('projectThermoformAccessoryFootprint('), false);
assert.equal(production.includes('measureThermoformFemaleSurfaceRange('), false);
for (const old of ['function accessoryFootprint(', 'function femaleSurfaceRangeUnderFootprint(', 'const GRID_SEAT_ROLES = new Set(']) {
  assert.equal(production.includes(old), false, `production bridge still owns ${old}`);
}

const vector = read('moldlab-core/src/integration/thermoform-vector-bridge.mjs');
assert.ok(vector.includes(`thermoform-grid-hardware-seat-cuts.mjs?build=${version}`));
assert.match(vector, /cutThermoformRearGridHardwareSeats\(/);
assert.equal(vector.includes('projectThermoformAccessoryFootprint('), false);
for (const old of ['function rearAccessoryFootprint(', 'const REAR_GRID_SEAT_ROLES = new Set(']) {
  assert.equal(vector.includes(old), false, `vector bridge still owns ${old}`);
}

assert.ok(read('Print_Cost_Profit.html').includes(`index.html?pcpEmbed=1&build=${version}`));
assert.ok(read('moldlab-workspace/index.html').includes(`workspace.mjs?build=${version}`));
assert.ok(read('moldlab-workspace/workspace.mjs').includes(`PCP ${version}`));
assert.ok(read('desktop/electron/main.cjs').includes(`const PUBLIC_VERSION = '${version}'`));
assert.match(read('COMPILAR_ESCRITORIO_WINDOWS.bat'), /COMPILAR_RAPIDO_WINDOWS\.ps1/);
assert.match(pkg.scripts['test:moldlab-grid-hardware-seats'], /thermoform-grid-seat-geometry\.test\.mjs/);
assert.match(pkg.scripts['test:moldlab-grid-hardware-seats'], /thermoform-grid-hardware-seat-cuts\.test\.mjs/);
assert.match(pkg.scripts['test:moldlab-grid-hardware-seats'], /thermoform-production-bridge\.integration\.test\.mjs/);
console.log(`PASS PCP ${version}: grid-seat footprint analysis is Core-owned; production bridges delegate to the dedicated geometry module.`);

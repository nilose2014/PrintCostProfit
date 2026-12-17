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

const cuts = read('moldlab-core/src/hardware/thermoform-grid-hardware-seat-cuts.mjs');
for (const name of ['cutThermoformFrontGridHardwareSeats', 'cutThermoformRearGridHardwareSeats']) {
  assert.match(cuts, new RegExp(`export function ${name}\\b`));
}
assert.match(cuts, /THERMOFORM_FRONT_GRID_SEAT_ROLES\.includes\(item\.role\)/);
assert.match(cuts, /THERMOFORM_REAR_GRID_SEAT_ROLES\.includes\(item\.role\)/);
assert.match(cuts, /const FRONT_EPS = 1e-6/);
assert.match(cuts, /const REAR_EPS = 1e-7/);
assert.match(cuts, /Math\.max\(0\.1, cutTop - cutBottom\)/);
assert.match(cuts, /footprint\.extrude\(depth \+ 0\.16\)/);
assert.match(cuts, /bottomZ - 0\.04/);
assert.match(cuts, /REAR_GRID_HARDWARE_SEAT_BASE_TOO_THIN/);
assert.match(cuts, /GRID_HARDWARE_SEAT_BOOLEAN_FAILED/);
assert.match(cuts, /REAR_GRID_HARDWARE_SEAT_BOOLEAN_FAILED/);
assert.ok(cuts.includes(`?build=${version}`));

const production = read('moldlab-core/src/integration/thermoform-production-bridge.mjs');
assert.ok(production.includes(`thermoform-grid-hardware-seat-cuts.mjs?build=${version}`));
assert.match(production, /cutThermoformFrontGridHardwareSeats\(/);
assert.match(production, /function cutGridHardwareSeats\(runtime, design, female, femaleSurface, clearance, arena/);
assert.ok(production.includes('cutThermoformFrontGridHardwareSeats('),
  'the host bridge keeps only the orchestration wrapper and delegates the cut implementation to Core');
assert.equal(production.includes('const cutterDepthMm = Math.max(0.1, cutTop - cutBottom)'), false,
  'boolean cut implementation no longer lives in the production bridge');

const vector = read('moldlab-core/src/integration/thermoform-vector-bridge.mjs');
assert.ok(vector.includes(`thermoform-grid-hardware-seat-cuts.mjs?build=${version}`));
assert.match(vector, /cutThermoformRearGridHardwareSeats\(runtime, \{ female: rearBuilt\.female\.solid, accessories, clearance \}\)/);
assert.equal(vector.includes('function cutRearGridHardwareSeats('), false);
assert.equal(vector.includes('footprint.extrude(depth + 0.16)'), false);

const index = read('moldlab-core/src/index.mjs');
assert.ok(index.includes(`thermoform-grid-hardware-seat-cuts.mjs?build=${version}`));
assert.match(index, /cutThermoformFrontGridHardwareSeats, cutThermoformRearGridHardwareSeats/);
assert.match(read('COMPILAR_ESCRITORIO_WINDOWS.bat'), /COMPILAR_RAPIDO_WINDOWS\.ps1/);
assert.match(pkg.scripts['test:moldlab-grid-hardware-seats'], /thermoform-grid-seat-geometry\.test\.mjs/);
assert.match(pkg.scripts['test:moldlab-grid-hardware-seats'], /thermoform-grid-hardware-seat-cuts\.test\.mjs/);
assert.match(pkg.scripts['test:moldlab-grid-hardware-seats'], /thermoform-production-bridge\.integration\.test\.mjs/);
console.log(`PASS PCP ${version} / MoldLab Core ${core.version}: front/rear accessory-seat boolean cuts are Core-owned; PCP bridges orchestrate inputs and Manifold lifetimes.`);

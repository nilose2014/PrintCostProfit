'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

const solver = read('moldlab-core/src/fabrication/priority-zone-partitioner.mjs');
const planner = read('moldlab-core/src/fabrication/print-zones.mjs');
const native = read('moldlab-core/src/fabrication/native-print-zones.mjs');
const pkg = JSON.parse(read('package.json'));
const core = JSON.parse(read('moldlab-core/package.json'));
const index = read('moldlab-core/src/index.mjs');

assert.match(solver, /export function partitionByPriorityCuts\(/);
assert.match(solver, /acceptedHigherRegions/);
assert.match(solver, /region\.subtract\(acceptedHigherRegions\[priority\]\)/);
assert.doesNotMatch(solver, /\.add\(/, 'priority ownership must not construct cumulative union geometry');
assert.match(planner, /partitionByPriorityCuts/);
assert.match(planner, /minimumClaimArea: 0/);
assert.doesNotMatch(planner, /covered\.add\(region\)|section\.subtract\(covered\)/);
assert.match(native, /partitionByPriorityCuts/);
assert.match(native, /minimumClaimArea: 0\.05/);
assert.doesNotMatch(native, /assigned = assigned \? arena\.keep\(assigned\.add\(section\)\)/);
assert.ok(index.includes(`./fabrication/print-zones.mjs?build=${pkg.version}`), 'index must use the active PCP cache key');
assert.match(pkg.version, /^\d+\.\d+\.\d+$/);
assert.equal(core.version, pkg.version, 'MoldLab Core version must match the PCP release');
assert.ok(pkg.scripts['test:print-zone-priority-reimplementation']?.includes('priority-zone-partitioner.test.mjs'));
console.log(`PASS PCP ${pkg.version}: both print-zone paths use the original MoldLab priority-cut solver; legacy cumulative-union allocation has been removed.`);

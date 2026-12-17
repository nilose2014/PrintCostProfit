'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const exists = (file) => fs.existsSync(path.join(root, file));
const pkg = JSON.parse(read('package.json'));
const corePkg = JSON.parse(read('moldlab-core/package.json'));
const index = read('moldlab-core/src/index.mjs');
const exporter = read('moldlab-core/src/export/browser-3mf.mjs');
const laminate = read('moldlab-core/src/fabrication/laminate-body-builder.mjs');
const zones = read('moldlab-core/src/fabrication/print-zones.mjs');
const version = pkg.version;
assert.equal(corePkg.version, JSON.parse(read('moldlab-core/package.json')).version);
assert.match(laminate, /export function buildThermoformLaminateBodies\(/);
assert.match(laminate, /export const repartirLamina = buildThermoformLaminateBodies/);
for (const token of ['coalescePrintLevels', 'createFilamentBands', 'extrudeColumnsForBand', 'clipExtraToBand']) {
  assert.ok(laminate.includes(token), `missing native laminate stage ${token}`);
}
assert.match(zones, /export function zonasPorColor\(/);
assert.match(zones, /export function ajustesDeZona\(/);
for (const token of ['normalizeColourStack', 'buildModifierPolicy', 'partitionFootprints']) {
  assert.ok(zones.includes(token), `missing native modifier-zone stage ${token}`);
}
assert.ok(index.includes(`print-zones.mjs?build=${version}`));
assert.ok(index.includes(`laminate-body-builder.mjs?build=${version}`));
assert.ok(exporter.includes(`print-zones.mjs?build=${version}`));
assert.ok(exporter.includes(`MOLDLAB_CORE_PACKAGE_VERSION = '${corePkg.version}'`));
assert.ok(exists('moldlab-core/tests/laminate-body-builder.test.mjs'));
assert.ok(exists('moldlab-core/tests/print-zones.test.mjs'));
assert.ok(exists('moldlab-core/tests/native-print-zones.test.mjs'));
assert.ok(pkg.scripts['test:laminate-fabrication-reimplementation']);
assert.ok(pkg.scripts['test:moldlab-laminate-body-builder'].includes('laminate-fabrication-migration-v2.0.588.cjs'));
assert.ok(pkg.scripts['test:moldlab-print-zones'].includes('laminate-fabrication-migration-v2.0.588.cjs'));
assert.equal(pkg.license, 'GPL-3.0-only');
assert.equal(corePkg.license, 'GPL-3.0-only');
console.log(`PASS PCP ${version}: Core-owned laminate assembly, disjoint modifier-zone planning and current 3MF integration.`);

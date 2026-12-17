const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = relative => fs.readFileSync(path.join(root, relative), 'utf8');

const facil = read('moldlab-workspace/termoformado/facil/facil.js');
const worker = read('moldlab-core/src/automatic/automatic-thermoform.worker.mjs');
const segmenter = read('moldlab-core/src/fabrication/segmented-mould.mjs');
const connectorBuilder = read('moldlab-core/src/advanced/manufacturing-suite.mjs');
const mouldBuilder = read('moldlab-core/src/geometry/build-mould-set.mjs');
const concave = read('moldlab-core/src/fabrication/concave-footprint.mjs');
const translation = read('js/traducciones.js');
const fallback = read('moldlab-workspace/editor/idioma-map.js');
const coreIndex = read('moldlab-core/src/index.mjs');

for (const token of [
  "connectorProfile: 'hex'", 'reinforcementEnabled: true', 'footprintResolutionMm',
  "'tf.w.image-mould.connector-profile'", "'tf.w.image-mould.reinforcement-enabled'",
  'reinforcementRibHeightMm',
  'reinforcementSpacingMm', 'reinforcementEdgeInsetMm',
]) assert.ok(facil.includes(token), `Missing visible MoldLab control or integration: ${token}`);
assert.ok(worker.includes('connectorProfile: settings.connectorProfile'), 'Background worker does not forward connector profile to segmentation');
assert.ok(worker.includes('connectorProfile: settings.connectorProfile'), 'Worker must forward connector profile to segmentation');
for (const token of ["connectorProfile = 'round'", "connectorProfile === 'hex'", 'attachSplitRegistration', 'footprintResolutionMm', 'createSolidConcavePrintFootprint']) {
  assert.ok(segmenter.includes(token), `Missing segmented manufacturing support: ${token}`);
}
assert.ok(connectorBuilder.includes("c.profile === 'hex'"), 'Hexagonal connectors must be actual six-sided geometry.');
for (const token of ['planBackingRibs', 'buildBackingRibs', 'backingReinforcement']) assert.ok(mouldBuilder.includes(token));
for (const token of ['disconnectedIslandCount', 'conservative convex fallback', 'holesConservativelyFilled']) assert.ok(concave.includes(token));
for (const token of ['Perfil del pasador de unión', 'Hexagonal antirrotación', 'Añadir refuerzos inferiores al bastidor', 'Resolución del contorno de apoyo (mm)']) assert.ok(translation.includes(token));
for (const token of ['tf.w.image-mould.connector-hex', 'tf.w.image-mould.reinforcement-enabled', 'tf.w.image-mould.reinforcement-note']) assert.ok(fallback.includes(token));
assert.equal((coreIndex.match(/export \{ createSolidConcavePrintFootprint \}/g) || []).length, 1, 'Concave footprint must only be exported once.');
assert.equal(read('VERSION').trim(), '2.0.361');
assert.equal(JSON.parse(read('package.json')).version, '2.0.317');
assert.equal(JSON.parse(read('moldlab-core/package.json')).version, '2.102.0');
console.log('PASS: PCP 2.0.317 UI, concave safety fallback, hex registration geometry, structural ribs and translations are connected.');

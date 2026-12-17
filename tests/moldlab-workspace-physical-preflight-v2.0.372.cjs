// PCP 2.0.372 — post-orientation manufacturing preflight and export gating.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const core = read('moldlab-core/src/validation/physical-manufacturing-preflight.mjs');
const worker = read('moldlab-core/src/automatic/automatic-thermoform.worker.mjs');
const automatic = read('moldlab-core/src/automatic/automatic-thermoform.mjs');
const exporter = read('moldlab-core/src/export/browser-3mf.mjs');
const ui = read('moldlab-workspace/thermoform-workspace.mjs');
const html = read('moldlab-workspace/index.html');
const coreIndex = read('moldlab-core/src/index.mjs');
const translations = read('js/traducciones.js');
const pkg = JSON.parse(read('package.json'));
const lock = JSON.parse(read('package-lock.json'));
const corePkg = JSON.parse(read('moldlab-core/package.json'));

const currentPcpVersion = read('VERSION').trim();
assert.equal(pkg.version, currentPcpVersion);
assert.equal(lock.version, currentPcpVersion);
assert.equal(lock.packages[''].version, currentPcpVersion);
assert.match(corePkg.version, /^\d+\.\d+\.\d+$/);
assert.equal(lock.packages['moldlab-core'].version, corePkg.version);
assert.match(coreIndex, /inspectPhysicalManufacturingPreflight/);
assert.match(core, /inspectThermoformSolid/);
assert.match(core, /analyzePrintability/);
assert.match(core, /calculateSafePrintableRectangle/);
assert.match(core, /solid\.intersect\(b\.solid\)/);
assert.match(core, /PRINT_PART_EXCEEDS_BED_HEIGHT/);
assert.match(core, /PRINT_PLATE_EXCEEDS_BED_XY/);
assert.match(core, /PRINT_PLATE_EXCEEDS_BED_HEIGHT/);
assert.match(core, /PRINT_PART_EXCEEDS_BED_XY/);
assert.match(core, /PULL_AXIS_NOT_PHYSICALLY_APPLIED/);
assert.match(core, /MAX_COLLISION_PAIRS/);
assert.match(automatic, /inspectPhysicalManufacturingPreflight/);
assert.match(automatic, /physicalManufacturingPreflight/);
assert.match(worker, /action === 'manufacturing-preflight'/);
assert.match(worker, /inspectPhysicalManufacturingPreflight/);
assert.match(worker, /if \(!preflight\.ok\)/);
assert.match(worker, /exportKind: payload\.kind/);
assert.match(exporter, /Matriz macho/);
assert.match(exporter, /Matriz hembra/);
assert.match(exporter, /plateIndex: 1/);
assert.match(exporter, /plateIndex: 2/);
assert.match(html, /id="thermoform-fabrication-preflight"/);
assert.match(html, /id="thermoform-mesh-margin"/);
assert.match(ui, /frameWidthMm: finiteInput\(root, 'thermoform-mesh-margin', 4\)/);
assert.match(ui, /function renderManufacturingPreflight\(/);
assert.match(ui, /workerRequest\('manufacturing-preflight'/);
assert.match(ui, /preflightIssueText/);
assert.match(ui, /exportKind: kind/);
assert.match(ui, /Área imprimible segura/);
assert.match(ui, /Impresora activa/);
assert.match(ui, /PRINT_PLATE_EXCEEDS_BED_XY/);

// Every key in the Termoformado phrase catalogue must have seven translations.
const phraseBlock = ui.split('export const THERMOFORM_WORKSPACE_PHRASES = [', 2)[1]?.split('];', 1)[0] || '';
assert.ok(phraseBlock, 'Missing Termoformado translation phrase catalogue');
const phrases = [...phraseBlock.matchAll(/'((?:\\.|[^'\\])*)'/g)].map((m) => m[1].replaceAll("\\'", "'").replaceAll('\\\\', '\\'));
function assertSeven(phrase) {
  const key = JSON.stringify(phrase);
  const at = translations.indexOf(key);
  assert.ok(at >= 0, `Missing translation: ${phrase}`);
  const colon = translations.indexOf(':', at + key.length);
  const start = translations.indexOf('[', colon);
  assert.ok(start >= 0, `Missing translation array: ${phrase}`);
  let depth = 0, end = -1, quoted = false, escaped = false;
  for (let i = start; i < translations.length; i += 1) {
    const ch = translations[i];
    if (quoted) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') quoted = false;
      continue;
    }
    if (ch === '"') quoted = true;
    else if (ch === '[') depth += 1;
    else if (ch === ']' && --depth === 0) { end = i; break; }
  }
  assert.ok(end > start, `Malformed translation array: ${phrase}`);
  const values = translations.slice(start + 1, end).match(/"(?:\\.|[^"\\])*"/g) || [];
  assert.equal(values.length, 7, `Expected seven secondary translations: ${phrase}`);
}
for (const phrase of new Set(phrases)) assertSeven(phrase);

const dynamicTest = read('tests/moldlab-workspace-thermoform-worker-v2.0.369.mjs');
const unitTest = read('moldlab-core/tests/physical-manufacturing-preflight.test.mjs');
assert.match(dynamicTest, /manufacturing-preflight/);
assert.match(dynamicTest, /length, 2/);
assert.match(unitTest, /PRINT_PART_EXCEEDS_BED_HEIGHT/);
assert.match(unitTest, /intersections/);
assert.doesNotMatch(`${core}\n${worker}\n${automatic}\n${exporter}\n${ui}\n${html}`, /thermoform-engine/i);
console.log(`PASS PCP 2.0.414: physical manufacturing preflight, export blocking, split matrix plates, machine envelope and ${new Set(phrases).size} translation keys.`);

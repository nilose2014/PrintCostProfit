// PCP 2.0.472 — export panel keeps manufacturing errors visible alongside inspected parts.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const html = read('moldlab-workspace/index.html');
const css = read('moldlab-workspace/workspace.css');
const ui = read('moldlab-workspace/thermoform-workspace.mjs');
const translations = read('js/traducciones.js');
const packageJson = JSON.parse(read('package.json'));
const lock = JSON.parse(read('package-lock.json'));
const corePackage = JSON.parse(read('moldlab-core/package.json'));
const currentPcpVersion = read('VERSION').trim();
assert.equal(packageJson.version, currentPcpVersion);
assert.equal(lock.packages[''].version, currentPcpVersion);
assert.match(corePackage.version, /^\d+\.\d+\.\d+$/);
assert.equal(lock.packages['moldlab-core'].version, corePackage.version);

const exportAt = html.indexOf('id="thermoform-export-actions"');
const accessoryAt = html.indexOf('id="thermoform-accessory-panel"');
const preflightAt = html.indexOf('id="thermoform-fabrication-preflight"');
const hardwareStageAt = html.indexOf('id="workspace-thermoform-hardware"');
const resultStageAt = html.indexOf('id="workspace-thermoform-result"');
assert.ok(hardwareStageAt >= 0 && hardwareStageAt < accessoryAt && accessoryAt < resultStageAt, 'hardware controls must be in the separate step 2');
assert.ok(resultStageAt < exportAt && exportAt < preflightAt, 'step 3 must show export actions before manufacturing review');
assert.match(html, /id="thermoform-result-title"[^>]*Paso 4 · Diseños y descargas/);
assert.match(html, /id="thermoform-hardware-title"[^>]*Paso 3 · Herrajes/);
assert.match(html, /id="thermoform-machine-title"[^>]*Paso 2 · Máquina y color/);
assert.match(html, /data-form-mode-choice="plane"[^>]*aria-pressed="true"/);
assert.match(html, /id="thermoform-continue-result"/);
assert.doesNotMatch(html.slice(resultStageAt), /id="thermoform-accessory-panel"/, 'the final result view must not combine step 2 hardware controls');
assert.match(html, /<details id="thermoform-preflight-details"[^>]*hidden/);
assert.match(html, /<summary><span data-ml="Ver detalles de fabricación"/);
assert.match(html, /<ul id="thermoform-preflight-parts"/);
assert.ok(html.indexOf('<ul id="thermoform-preflight-parts"') > html.indexOf('<details id="thermoform-preflight-details"'), 'part list must be inside the collapsed disclosure');
assert.match(ui, /const detailTotal = issues\.length \+ inspectedParts\.length/);
assert.match(ui, /details\.hidden = detailTotal === 0/);
assert.match(ui, /detailCount\.textContent = String\(detailTotal\)/);
assert.match(ui, /details\.open = issues\.length > 0/);
assert.match(ui, /for \(const issue of issues\.slice\(0, 20\)\)/);
assert.match(ui, /item\.textContent = preflightIssueText\(issue\)/);
assert.match(ui, /function groupManufacturingIssues\(/);
assert.match(ui, /groupInfo\.count > 1/);
assert.match(ui, /preflightIssueText\(groupInfo\.issue\)/);
assert.doesNotMatch(ui, /issue\.message \|\| issue\.code \|\| String\(issue\)/, 'raw diagnostic codes must not be shown');
for (const code of ['RASTER_DETAILS_BELOW_NOZZLE','RASTER_NARROW_FEATURES','HOLES_OVERLAP','REGION_FEATURE_BELOW_MINIMUM']) assert.ok(ui.includes(`${code}:`), `missing explanation for ${code}`);
assert.match(css, /\.thermoform-preflight-details>summary[^\{]*\{[^}]*cursor:pointer/s);
assert.match(css, /\.thermoform-export-actions\{margin-top:0;\}/);

const newBlockStart = translations.indexOf('/* PCP 2.0.391 — hardware face placement and compact manufacturing review. */');
assert.ok(newBlockStart >= 0, 'versioned seven-language translation block exists');
const block = translations.slice(newBlockStart);
const isolated = block.slice(0, block.indexOf('})();') + 4).replace(/^\s*;\s*/, '');
const context = { window: { PCP_I18N: { dictionary: {}, refresh() {} } } };
vm.runInNewContext(isolated, context);
const dictionary = context.window.PCP_I18N.dictionary;
for (const key of [
  'Ver detalles de fabricación',
  'Avisos de fabricación: pulsa para ver las explicaciones.',
  'Veces detectado',
  'Algunos detalles de la imagen son más pequeños que el ancho de línea recomendado por la boquilla. Pueden perder definición o desaparecer al imprimir; aumenta esas zonas o revísalas en el laminador.',
  'Hay trazos demasiado estrechos para la boquilla configurada. Pueden quedar débiles o no imprimirse; aumenta su grosor.',
  'Se han detectado huecos interiores que se solapan. MoldLab los ha unido durante la reparación automática; revisa el resultado en el laminador.',
  'Una región contiene detalles más pequeños que el grosor mínimo recomendado. Esas zonas pueden quedar frágiles o desaparecer al imprimir.',
  'Comprobación realizada con el perfil de impresora',
]) {
  assert.ok(Array.isArray(dictionary[key]), `missing translation for ${key}`);
  assert.equal(dictionary[key].length, 7, `translation must have seven languages: ${key}`);
}
console.log('PASS PCP 2.0.472: four-stage separation, export priority, visible preflight errors and inspected parts, grouped manufacturing notices, and eight-language translations.');

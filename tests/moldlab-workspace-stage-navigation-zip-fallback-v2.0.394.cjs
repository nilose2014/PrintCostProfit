// PCP 2.0.414 — keep the four-stage machine/form/hardware/result workflow stable.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'moldlab-workspace/index.html'), 'utf8');
const router = fs.readFileSync(path.join(root, 'moldlab-workspace/workspace.mjs'), 'utf8');
const controller = fs.readFileSync(path.join(root, 'moldlab-workspace/thermoform-workspace.mjs'), 'utf8');
const translations = fs.readFileSync(path.join(root, 'js/traducciones.js'), 'utf8');
const machineStage = html.slice(html.indexOf('id="workspace-thermoform-machine"'), html.indexOf('id="workspace-thermoform-hardware"'));
const hardwareStage = html.slice(html.indexOf('id="workspace-thermoform-hardware"'), html.indexOf('id="workspace-thermoform-result"'));
const resultStage = html.slice(html.indexOf('id="workspace-thermoform-result"'));
assert.ok(machineStage.includes('Paso 2 · Máquina y color'));
assert.ok(machineStage.includes('data-form-mode-choice="plane"') && machineStage.includes('aria-pressed="true"'));
assert.ok(hardwareStage.includes('Paso 3 · Herrajes'));
assert.ok(hardwareStage.includes('id="thermoform-accessory-panel"'));
assert.ok(hardwareStage.includes('id="thermoform-hardware-viewer"'), 'Step 2 must show the live piece and hardware 3D viewport');
assert.ok(hardwareStage.includes('id="thermoform-regenerate"'));
assert.ok(hardwareStage.includes('id="thermoform-continue-result"'));
assert.ok(!resultStage.includes('id="thermoform-accessory-panel"'), 'hardware controls must not be mixed into final preview/download stage');
assert.ok(resultStage.includes('Paso 4 · Diseños y descargas'));
assert.ok(resultStage.includes('id="thermoform-back-hardware"'));
assert.ok(resultStage.includes('data-export="kit"'));
assert.ok(resultStage.includes('id="thermoform-viewer"'), 'Step 3 must show the finished geometry and its hardware in the viewer');
assert.ok(router.includes("$('workspace-thermoform-machine').hidden = name !== 'thermoform-machine'"));
assert.ok(router.includes("$('workspace-thermoform-hardware').hidden = name !== 'thermoform-hardware'"));
assert.ok(router.includes("$('workspace-thermoform-result').hidden = name !== 'thermoform-result'"));
const displayWorkflow = controller.slice(controller.indexOf('function displayWorkflow('), controller.indexOf('async function generate('));
assert.ok(!displayWorkflow.includes("showView('thermoform-hardware')"), 'refreshing a workflow must not force navigation back to Step 2');
const generate = controller.slice(controller.indexOf('async function generate('), controller.indexOf('async function exportFile('));
assert.ok(generate.includes('displayWorkflow(workflow);'));
assert.ok(generate.includes("showView('thermoform-hardware')"), 'successful initial/hardware generation must land in Step 2');
const axisReview = controller.slice(controller.indexOf('async function reviewPullAxis('), controller.indexOf('const compactViewerObjects'));
assert.ok(axisReview.includes('displayWorkflow(updated);'));
assert.ok(!axisReview.includes('showView('), 'axis revalidation from Step 3 must keep the active stage');
assert.match(controller, /const transferBytes = bytes instanceof Uint8Array[\s\S]*?bytes\.slice\(\)[\s\S]*?bytes\.slice\(0\)/);
assert.match(controller, /bytes: transferBytes/);
assert.match(controller, /postMessage\(payload, '\*', \[transferBytes\.buffer\]\)/);
assert.match(controller, /catch \(nativeSaveError\)[\s\S]*?falling back to browser download[\s\S]*?new Blob\(\[bytes\], \{ type: mime \}\)/,
  'native save failures must fall back to Blob download without using a detached buffer');
for (const label of [
  'Volver a diseños', 'Paso 2 · Máquina y color', 'Paso 3 · Herrajes', 'Configura los herrajes antes de revisar los diseños',
  'Ver diseños y descargas', 'Volver a herrajes', 'Paso 4 · Diseños y descargas',
  'Revisa las dos caras, las matrices y los archivos de fabricación.',
]) {
  const match = translations.match(new RegExp('"' + label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '":(\\[[^\\n]*\\])'));
  assert.ok(match, `missing translation entry for ${label}`);
  assert.equal(JSON.parse(match[1]).length, 7, `translation for ${label} must include all seven non-Spanish locales (eight languages total)`);
}
console.log('PASS PCP 2.0.414: stable Step 1/Step 2/Step 3/Step 4 navigation, front/rear designs preview, native-save error fallback and eight-language UI translations.');

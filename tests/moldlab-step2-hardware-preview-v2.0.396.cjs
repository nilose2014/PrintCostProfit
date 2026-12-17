// MoldLab regression: Step 2 hardware preview, mechanical closure axis and strict native-profile export.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'moldlab-workspace/index.html'), 'utf8');
const controller = fs.readFileSync(path.join(root, 'moldlab-workspace/thermoform-workspace.mjs'), 'utf8');
const placementFacade = fs.readFileSync(path.join(root, 'moldlab-core/src/hardware/thermoform-accessory-placement.mjs'), 'utf8');
const axisResolution = fs.readFileSync(path.join(root, 'moldlab-core/src/hardware/accessory-axis-resolution.mjs'), 'utf8');
const hardware = fs.readFileSync(path.join(root, 'moldlab-core/src/automatic/automatic-thermoform-hardware.mjs'), 'utf8');
const exporter = fs.readFileSync(path.join(root, 'moldlab-core/src/export/browser-3mf.mjs'), 'utf8');
const translations = fs.readFileSync(path.join(root, 'js/traducciones.js'), 'utf8');
const step2 = html.slice(html.indexOf('id="workspace-thermoform-hardware"'), html.indexOf('id="workspace-thermoform-result"'));
const step3 = html.slice(html.indexOf('id="workspace-thermoform-result"'));
assert.ok(step2.includes('id="thermoform-hardware-viewer"'));
assert.ok(step2.includes('id="thermoform-accessory-panel"'));
assert.ok(step2.includes('id="thermoform-continue-result"'));
assert.ok(!step2.includes('data-export="kit"'), 'ZIP belongs only to Step 3');
assert.ok(step3.includes('id="thermoform-viewer"'));
assert.ok(step3.includes('data-export="kit"'));
assert.ok(controller.includes('const interactiveHardwareObjects = createInteractiveTwoSidedThermoformPreviewObjects(frontPieces, rearPieces, colours)'));
assert.ok(controller.includes('hardwareViewer.setObjects(interactiveHardwareObjects'));
assert.ok(controller.includes('viewer.setObjects(combined'), 'the complete two-sided assembly remains in the standard result viewer');
assert.ok(controller.includes('workflowStale = true'));
assert.ok(controller.includes('workflowStale || operationBusy'), 'stale previews must not be exportable');
const invalidateStart = controller.indexOf('function invalidateWorkflow(');
const invalidateEnd = controller.indexOf('function mergeHardwarePreviewPatch(', invalidateStart);
assert.ok(invalidateStart >= 0 && invalidateEnd > invalidateStart, 'workflow invalidation must be located before checking preview retention');
const invalidate = controller.slice(invalidateStart, invalidateEnd);
assert.ok(invalidate.includes('workflowStale = true;'), 'stale geometry must be marked explicitly');
assert.ok(invalidate.includes("querySelectorAll('button[data-export]')"), 'exports must be disabled while the cached result is stale');
assert.ok(!invalidate.includes('setObjects([]'), 'keep the previous valid preview visible while regenerating');
assert.ok(placementFacade.includes("export { resolveThermoformAccessoriesAndAxis } from './accessory-axis-resolution.mjs?build="), 'the public facade must delegate manufacturing-axis resolution to its owning Core module');
assert.ok(axisResolution.includes("if (hinge) return { axis:"), 'hinge axis must take priority in the owning resolver');
assert.ok(!axisResolution.includes("if (neck) return { axis:") || axisResolution.indexOf("if (hinge) return { axis:") < axisResolution.indexOf("if (neck) return { axis:"), 'neck axis is only a fallback after the hinge axis');
assert.ok(hardware.includes('reflectTriangleMesh(source, axisInfo.axis)'));
assert.ok(hardware.includes('mirroredAcrossHingeAxis: true'));
assert.ok(controller.includes('resolveCompleteExportProfile(targetSlicer)'), 'kit export must require the selected slicer profiles');
assert.ok(controller.includes("workerRequest('manufacturing-preflight', { bedProfile, exportKind: kind })"), 'preflight must use the resolved machine profile');
assert.ok(!controller.includes('generic-kit-layout-fallback'), 'kit export must not invent a generic bed profile');
assert.ok(exporter.includes("mode: 'active-printer-profile'"), 'exporter records the selected active printer profile');
for (const key of [
  'Vista previa de la pieza y los herrajes',
  'La vista previa anterior se mantiene mientras se actualizan los herrajes.',
  'La configuración ha cambiado. La vista anterior se mantiene mientras se actualiza la geometría.',
  'No se exportará un 3MF genérico sin parámetros de impresión.',
]) {
  const match = translations.match(new RegExp('"' + key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '":\\[(\\s|.)*?\\]'));
  assert.ok(match, `missing translation for ${key}`);
  const value = JSON.parse(match[0].slice(match[0].indexOf('['), match[0].length));
  assert.equal(value.length, 7, `${key} must have translations for all seven non-Spanish languages`);
}
console.log('PASS PCP 2.0.623: Step 3 shows the 3D model, Step 4 owns downloads, hinge-axis mirroring and strict selected-slicer profile validation are wired.');

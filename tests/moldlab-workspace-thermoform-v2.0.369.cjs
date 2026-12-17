'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const ui = read('moldlab-workspace/thermoform-workspace.mjs');
const html = read('moldlab-workspace/index.html');
const worker = read('moldlab-core/src/automatic/automatic-thermoform.worker.mjs');
const parent = read('Print_Cost_Profit.html');

// A settings or hardware change marks the cached result stale but keeps the
// previous valid preview visible. Exports remain disabled until a successful
// refresh/regeneration replaces that cached result.
const invalidateStart = ui.indexOf('function invalidateWorkflow(');
const invalidateEnd = ui.indexOf('function mergeHardwarePreviewPatch(', invalidateStart);
assert.ok(invalidateStart >= 0 && invalidateEnd > invalidateStart, 'workflow invalidation must have a concrete implementation');
const invalidate = ui.slice(invalidateStart, invalidateEnd);
assert.match(invalidate, /workflowStale = true;/);
assert.match(invalidate, /workflowStaleKind/);
assert.match(invalidate, /setWorkflowStatus\('Hay cambios pendientes/);
assert.match(invalidate, /querySelectorAll\('button\[data-export\]'\)/);
assert.doesNotMatch(invalidate, /workflow = null;/, 'invalidating a cached result must not discard the current project');
assert.doesNotMatch(invalidate, /viewer\.setObjects\(\[\]/, 'keep the previous valid preview visible during regeneration');
assert.match(ui, /button\.disabled = workflow\?\.automaticWorkflow\?\.toolingReady !== true \|\| workflowStale \|\| operationBusy/);
assert.match(ui, /La vista previa anterior se mantiene mientras se actualizan los herrajes/);
// Readiness panel must include blocking errors and warnings from every manufacturing report.
for (const report of ['readiness', 'qualityReport', 'manufacturingIntegrity', 'previewParity']) {
  assert.match(ui, new RegExp(`result\\.${report}\\?\\.(?:errors|warnings)`));
}
assert.match(ui, /Hay errores que bloquean la fabricación/);
assert.match(ui, /Hay avisos de fabricación que debes revisar/);
// Project persistence uses the existing PCP SQLite bridge and validates restored analyses.
assert.match(ui, /pcp-moldlab-db-request/);
assert.match(ui, /store: 'lista'/);
assert.match(ui, /store: 'datos'/);
assert.match(ui, /schema: 'moldlab-workspace-thermoform-1\.0'/);
assert.match(ui, /regionEdits, accessories, designOffsetMm: \{ \.\.\.designOffsetMm \}, settings: currentSettings\(\)/, 'Saved workspace projects must persist region edits, hardware and the draggable design offset together.');
assert.match(ui, /saved\.regionEdits/);
assert.match(ui, /saved\.accessories/);
assert.match(ui, /accessoryPanel\?\.render\(\)/, 'Restored hardware must refresh the accessory panel.');
assert.match(ui, /renderRegionEditor\(\)/);
assert.match(worker, /action === 'restore-analysis'/);
// Bed profiles: 3MF/kit export must use a complete profile from the explicitly selected slicer; no generic fallback is allowed.
assert.match(ui, /pcp-thermoform-request-bed-profile/);
assert.match(ui, /detected\?\.desktopBridgeAvailable/, 'The active bed-profile bridge uses optional chaining and must expose desktopBridgeAvailable safely.');
assert.match(ui, /profile\?\.ok !== true/, 'A slicer profile is rejected unless the selected target resolves a valid machine.');
assert.match(ui, /profileSettingsComplete === true/, 'Machine, process and all selected filaments must resolve before export.');
assert.match(ui, /requestBedProfile\(targetSlicer,\s*selectionOverrides\)/, 'The UI must request the explicit destination slicer profile.');
assert.doesNotMatch(ui, /requestBedProfile\('auto'\)/, 'Export must not silently switch to the integrated slicer.');
assert.doesNotMatch(ui, /generic-kit-layout-fallback/, 'Kit export must not invent a generic printer bed.');
assert.match(html, /id="thermoform-export-slicer"/);
assert.match(html, /id="thermoform-check-export-profile"/);
assert.match(html, /value="bambu" data-ml="Bambu Studio"/);
assert.match(parent, /pcp-thermoform-request-bed-profile/);
assert.match(parent, /pcp-thermoform-bed-profile/);
// Three 3MF/kit routes require a bed profile; individual STL does not.
assert.match(ui, /kind === '3mf' \|\| kind === 'project-3mf' \|\| kind === 'matrices-3mf' \|\| kind === 'kit'/);
assert.match(worker, /exportAutomaticThermoform3mfBrowser\(currentResult, \{ title, bedProfile, targetSlicer \}\)/);
assert.match(worker, /exportRasterMould3mfBrowser\(currentResult, \{ title: `\$\{title\} · matrices`, bedProfile, targetSlicer \}\)/);
assert.match(worker, /exportAutomaticThermoformKitBrowser\(currentResult, \{ title, bedProfile, targetSlicer \}\)/);
assert.match(worker, /exportBinaryStlBrowser\(currentResult\.male\.solid/);
assert.match(worker, /exportBinaryStlBrowser\(currentResult\.female\.solid/);
// UI actions and actual DOM controls must remain in sync (including saved-work refresh).
for (const match of ui.matchAll(/\$\('([^']+)'/g)) {
  // Dynamic IDs are assembled from the accessory type; validate their concrete controls below.
  if (!match[1].endsWith('-')) assert.ok(html.includes(`id="${match[1]}"`), `Missing Termoformado control ${match[1]}`);
}
for (const type of ['argolla', 'arito', 'rosca', 'gancho', 'cuello', 'bisagra', 'grapa', 'saliente']) {
  assert.ok(html.includes(`id="thermoform-add-${type}"`), `Missing add-hardware control ${type}`);
}
assert.doesNotMatch(ui, /thermoform-open-saved/, 'No stale listener may target the removed saved-work button.');

// The two-sided neck flow exposes a separate rear viewer mode and rear export model.
assert.match(html, /option value="rear" data-ml="Lámina posterior"/);
assert.match(ui, /result\?\.preview\?\.posterior\?\.piezas/);
assert.match(ui, /createMirroredThermoformPreviewPieces\(result\?\.preview\?\.forma\?\.piezas \|\| \[\], rearFace\.axis\)/, 'the Step 3 preview mirrors the lower/rear face while tooling is deferred');
assert.match(ui, /mode === 'rear'/);
assert.match(ui, /const step = previewTriangleStep\(this\.totalPreviewTriangles, 3_500, !!this\.drag\)/);
assert.match(ui, /if \(this\.drag && this\.totalPreviewTriangles > triangles\.length\)/);
assert.match(ui, /stamps: new Uint32Array\(count\)/);
assert.match(read('moldlab-core/src/automatic/automatic-thermoform.mjs'), /buildMirroredRearFormedModel/);
assert.match(read('moldlab-core/src/automatic/preview-integrity.mjs'), /REAR_PREVIEW_BODY_COUNT_MISMATCH/);
assert.match(read('js/traducciones.js'), /"Lámina posterior":\["Rear sheet"/);

console.log('PASS MoldLab Workspace Termoformado: invalidation, manufacturing review, SQLite persistence, Orca bed-profile safety, two-sided neck, rear preview/export parity, performance cache, translations and DOM bindings.');

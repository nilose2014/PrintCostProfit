import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const workspace = await readFile(new URL('../thermoform-workspace.mjs', import.meta.url), 'utf8');
const hardwarePatch = await readFile(new URL('../hardware-preview-patch.mjs', import.meta.url), 'utf8');
const preview = await readFile(new URL('../thermoform-preview.mjs', import.meta.url), 'utf8');
const translations = await readFile(new URL('../../js/traducciones.js', import.meta.url), 'utf8');
const worker = await readFile(new URL('../../moldlab-core/src/automatic/automatic-thermoform.worker.mjs', import.meta.url), 'utf8');
const core = await readFile(new URL('../../moldlab-core/src/automatic/automatic-thermoform.mjs', import.meta.url), 'utf8');

test('the first hardware insertion automatically builds its first design preview', () => {
  assert.match(workspace, /Object\.entries\(accessoryButtonTypes\)\.forEach\(\(\[buttonId, type\]\) => \{[\s\S]*?\$\('thermoform-add-' \+ buttonId, root\)[\s\S]*?button\?\.addEventListener\('click',[\s\S]*?addAccessoryFromButton\(type\)/, 'each visible hardware control maps to its canonical accessory type and has a direct click listener');
  const addHandler = workspace.slice(workspace.indexOf('function addAccessoryFromButton(type)'), workspace.indexOf('function getPlacementData', workspace.indexOf('function addAccessoryFromButton(type)')));
  assert.match(addHandler, /addThermoformAccessory\(accessories, type,/);
  assert.match(addHandler, /connectorClosure:.*thermoform-neck-closure/s);
  assert.match(addHandler, /queueHardwareRegeneration\(\{ autoOnFirstPlacement: true, forceFull: \['cuello', 'bisagra'\]\.includes\(type\) \}\)/);
  assert.match(workspace, /if \(type === 'cuello'\) \{[\s\S]*?connectorComplemento[\s\S]*?Conector roscado añadido\./);
  assert.match(workspace, /neck-already-exists' && !workflowContainsConfiguredHardware\(workflow, accessories\)[\s\S]*?queueHardwareRegeneration\(\{ autoOnFirstPlacement: true, forceFull: true \}\)/, 'clicking the connector again after a failed or incomplete build must retry the paired geometry');
  assert.match(workspace, /queueHardwareRegeneration\(\{ autoOnFirstPlacement: true, forceFull: \['cuello', 'bisagra'\]\.includes\(type\) \}\)/, 'the threaded connector always uses full geometry; an optional hinge uses the same path');
  const queueStart = workspace.indexOf('function queueHardwareRegeneration');
  const queueEnd = workspace.indexOf('function ensureWorker', queueStart);
  const queue = workspace.slice(queueStart, queueEnd);
  assert.match(queue, /if \(!workflow\)[\s\S]*?autoOnFirstPlacement[\s\S]*?void generate\('initial'\)/);
  assert.match(queue, /else if \(generationBusy \|\| exportBusy \|\| previewBusy\) \{[\s\S]*?workflowStaleKind = 'geometry'[\s\S]*?hardwareRefreshQueued = true;[\s\S]*?\}/,
    'a connector added during the first build must preserve full-geometry invalidation and queue a second build');
  const generateStart = workspace.indexOf('async function generate(');
  const generateEnd = workspace.indexOf('async function completeAndContinueOnce', generateStart);
  const generate = workspace.slice(generateStart, generateEnd);
  assert.match(generate, /If the user changed the connector while this worker request was running,[\s\S]*?keep that newer request alive/);
  assert.match(generate, /if \(hardwareRefreshQueued && !workflow && analysis\?\.regions\?\.length && !exportBusy && !previewBusy\)[\s\S]*?hardwareRefreshQueued = false;[\s\S]*?setTimeout\(\(\) => \{ if \(!generationBusy && !workflow\) void generate\('initial'\); \}, 0\)/,
    'a connector change received during a failed initial build must trigger a new full build with the latest accessories');
  assert.match(generate, /const queuedHardwareKind = hardwareRefreshQueued \? \(workflowStaleKind \|\| 'geometry'\) : null;[\s\S]*?displayWorkflow\(workflow\);[\s\S]*?if \(hardwareRefreshQueued\)[\s\S]*?workflowStale = true;[\s\S]*?workflowStaleKind = queuedHardwareKind;/);
  assert.match(queue, /const pairedClosure = forceFull \|\| accessories\.some/);
  assert.match(queue, /invalidateWorkflow\(pairedClosure \? 'geometry' : 'hardware'\)/);
  assert.match(queue, /hardwareRefreshQueued = true/);
  assert.match(queue, /scheduleQueuedHardwareRefresh\(160\)/);
  assert.match(queue, /workflowStaleKind === 'geometry'[\s\S]*?hardwareRefreshQueued = true[\s\S]*?scheduleQueuedHardwareRefresh\(160\)/, 'connector insertion during pending geometry edits must be queued for the shared full-rebuild scheduler');
  assert.doesNotMatch(queue, /void generate\('hardware'\)/, 'the accessory handler must not start a competing full rebuild directly');
  const refreshStart = workspace.indexOf('function scheduleQueuedHardwareRefresh');
  const refreshEnd = workspace.indexOf('async function refreshHardwarePreview', refreshStart);
  assert.match(workspace.slice(refreshStart, refreshEnd), /workflowStaleKind === 'geometry'[\s\S]*?hardwareRefreshQueued = false[\s\S]*?void generate\('hardware'\)/);
  assert.match(workspace, /workerRequest\('update-hardware-preview'/);
  assert.match(worker, /refreshAutomaticThermoformHardwarePreview\(currentResult, payload\.accessories/);
});

test('all later accessory edits, removals and committed drags also update incrementally', () => {
  assert.match(workspace, /onSchedule: \(\) => queueHardwareRegeneration\(\)/);
  assert.match(workspace, /onRemove:[\s\S]*?queueHardwareRegeneration\(\)/);
  const queueStart = workspace.indexOf('function queueHardwareRegeneration');
  const queueEnd = workspace.indexOf('function ensureWorker', queueStart);
  const queue = workspace.slice(queueStart, queueEnd);
  assert.match(queue, /hardwareRefreshQueued = true/);
  assert.match(queue, /scheduleQueuedHardwareRefresh\(160\)/);
  assert.match(workspace, /finishHardwareAnchorDrag[\s\S]*?hardwareViewer\?\.commitAccessoryPreviewTransform[\s\S]*?queueHardwareRegeneration\(\)/);
  assert.match(workspace, /hardwareViewer\.setAccessoryPreviewTransform\(placementDrag\.index/);
  assert.match(workspace, /regenerate\.disabled = !activeRegions \|\| !workflow \|\| !workflowStale \|\| operationBusy/);
  assert.match(hardwarePatch, /hardwareAccessories: \{\s*front: Array\.isArray\(patch\.loosePieces\) \? patch\.loosePieces : \[\],\s*rear: Array\.isArray\(patch\.rearPieces\) \? patch\.rearPieces : \[\]/);
  assert.match(hardwarePatch, /const baseRearPieces = workflow\.preview\.posterior\?\.piezas \?\? \[\]/);
});

test('a successful first hardware build clears the stale flag and unlocks step 3 continuation', () => {
  const displayStart = workspace.indexOf('function displayWorkflow');
  const displayEnd = workspace.indexOf('const generationDialog', displayStart);
  const display = workspace.slice(displayStart, displayEnd);
  const buttonsStart = workspace.indexOf('function updateButtons');
  const buttonsEnd = workspace.indexOf('function defaultRegionHeight', buttonsStart);
  const buttons = workspace.slice(buttonsStart, buttonsEnd);
  assert.match(display, /workflowStale = false/);
  assert.match(buttons, /const canContinue = activeRegions > 0 && \(!workflow \|\| workflow\?\.automaticWorkflow\?\.previewReady === true \|\| workflow\?\.automaticWorkflow\?\.readyForExport === true\)/);
  assert.match(buttons, /continueResult\.disabled = !canContinue \|\| operationBusy/);
});

test('threaded neck requires both front and rear preview meshes before reporting a successful generation', () => {
  assert.match(workspace, /configuredTypes\.includes\('cuello'\) && !workflowContainsConfiguredHardware\(workflow, configuredAccessories\)/);
  assert.match(workspace, /workflowContainsConfiguredHardware\(workflow, accessories\)/);
});

test('the initial part preview shows the front and rear plates as a separated two-sided set', () => {
  assert.match(workspace, /createTwoSidedThermoformPreviewObjects\(frontPieces, rearPieces/);
  assert.match(workspace, /translate\('Láminas \(dos caras\)'\)/);
  assert.match(preview, /targetFrontCentre = -\(halfSpan \+ gap \/ 2\)/);
  assert.match(preview, /targetRearCentre = halfSpan \+ gap \/ 2/);
});

test('the new neck failure message is centrally translated to all seven supported languages', () => {
  const phrase = 'El conector roscado requiere las piezas delantera y posterior, pero MoldLab Core no ha generado ambas.';
  assert.ok(workspace.includes(phrase));
  assert.ok(translations.includes(JSON.stringify(phrase)));
  const entryStart = translations.lastIndexOf('PCP 2.0.447');
  const keyStart = translations.indexOf(`${JSON.stringify(phrase)}:`, entryStart);
  assert.ok(keyStart >= 0, 'translation entry must be present in the current-version block');
  const arrayStart = translations.indexOf('[', keyStart);
  const arrayEnd = translations.indexOf(']', arrayStart);
  assert.ok(arrayStart >= 0 && arrayEnd > arrayStart);
  assert.equal((translations.slice(arrayStart, arrayEnd).match(/"/g) || []).length / 2, 7);
});


test('hardware-only refresh keeps the original part and transfers only changed accessory meshes', () => {
  assert.match(worker, /action === 'update-hardware-preview'/);
  assert.match(worker, /schema: 'pcp-moldlab-hardware-preview-delta-1\.0'/);
  assert.match(worker, /const transfer = \[\]/);
  assert.match(worker, /const loosePieces = clonePreviewPieces\(delta\.loosePieces\)/);
  assert.match(worker, /const rearPieces = clonePreviewPieces\(delta\.rearPieces\)/);
  assert.match(worker, /\[\.\.\.pieces, \.\.\.loosePieces, \.\.\.rearPieces\]/);
  const snapshotStart = worker.indexOf('function snapshot(result)');
  const snapshotEnd = worker.indexOf('function previewTransferables', snapshotStart);
  const snapshot = worker.slice(snapshotStart, snapshotEnd);
  assert.match(snapshot, /hardwareAccessories: result\.preview\.hardwareAccessories/);
  assert.match(worker.slice(snapshotEnd), /value\?\.preview\?\.hardwareAccessories\?\.front/);
  assert.match(worker.slice(snapshotEnd), /value\?\.preview\?\.hardwareAccessories\?\.rear/);
  assert.match(hardwarePatch, /hardwareAccessories: \{\s*front: Array\.isArray\(patch\.loosePieces\) \? patch\.loosePieces : \[\],\s*rear: Array\.isArray\(patch\.rearPieces\) \? patch\.rearPieces : \[\]/);
  assert.doesNotMatch(worker.slice(worker.indexOf("if (action === 'update-hardware-preview')"), worker.indexOf("if (action === 'complete-tooling')")), /postSnapshot\(id\)/);
  assert.match(core, /const basePieces = \(result\.preview\?\.forma\?\.piezas \?\? \[\]\)\.filter\(\(piece\) => piece\.herraje !== true\)/);
  assert.match(core, /const attachedHardwarePieces = previewPiecesForModel\(\{ bodies: hardwareBodies \}, paletteIndex\)/);
  assert.match(core, /result\._ownershipState\.hardware = nextHardware/);
});

test('connector confirmation messages are registered in the current translation catalog', () => {
  const phrases = ['Conector roscado añadido.', 'Conector roscado con bisagra añadido.', 'Conector roscado con grapa añadido.'];
  const entryStart = translations.lastIndexOf('PCP 2.0.474');
  assert.ok(entryStart >= 0);
  for (const phrase of phrases) {
    assert.ok(workspace.includes(phrase));
    const keyStart = translations.indexOf(`${JSON.stringify(phrase)}:`, entryStart);
    assert.ok(keyStart >= 0, `missing translation for ${phrase}`);
    const arrayStart = translations.indexOf('[', keyStart);
    const arrayEnd = translations.indexOf(']', arrayStart);
    assert.equal((translations.slice(arrayStart, arrayEnd).match(/\"/g) || []).length / 2, 7);
  }
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
const workspace = await readFile(new URL('../thermoform-workspace.mjs', import.meta.url), 'utf8');
const css = await readFile(new URL('../workspace.css', import.meta.url), 'utf8');
const translations = await readFile(new URL('../../js/traducciones.js', import.meta.url), 'utf8');
const worker = await readFile(new URL('../../moldlab-core/src/automatic/automatic-thermoform.worker.mjs', import.meta.url), 'utf8');
const automatic = await readFile(new URL('../../moldlab-core/src/automatic/automatic-thermoform.mjs', import.meta.url), 'utf8');

test('generation and regeneration views expose accessible live operation indicators', () => {
  for (const id of ['thermoform-generation-indicator', 'thermoform-result-generation-indicator']) {
    assert.match(html, new RegExp(`id="${id}"`));
    const element = html.slice(html.indexOf(`id="${id}"`), html.indexOf('>', html.indexOf(`id="${id}"`)) + 1);
    assert.match(element, /role="status"/);
    assert.match(element, /aria-live="polite"/);
    assert.match(element, /aria-busy="false"/);
  }
  assert.match(html, /id="thermoform-machine-generate"[^>]*thermoform-operation-button|class="[^"]*thermoform-operation-button[^"]*" id="thermoform-machine-generate"/);
  assert.match(html, /id="thermoform-regenerate"[^>]*thermoform-operation-button|class="[^"]*thermoform-operation-button[^"]*" id="thermoform-regenerate"/);
});

test('Step 2 to Step 3 builds the base preview once before any hardware is selected', () => {
  const machineAt = workspace.indexOf("$('thermoform-machine-generate', root).addEventListener");
  const machineEnd = workspace.indexOf("$('thermoform-regenerate', root)", machineAt);
  const step2Handler = workspace.slice(machineAt, machineEnd);
  assert.match(step2Handler, /showView\('thermoform-hardware'\)/);
  assert.match(step2Handler, /void generate\('initial'\)/, 'entering Step 3 must create the formed part preview before an accessory is added');
  assert.doesNotMatch(step2Handler, /generate\('hardware'\)|complete-tooling/, 'the Step 2 transition must not fabricate final mould tooling');
  const accessoryAt = workspace.indexOf('const accessoryRoot');
  const firstAccessory = workspace.slice(accessoryAt, workspace.indexOf('function getPlacementData', accessoryAt));
  assert.match(firstAccessory, /connectorClosure: \$\('thermoform-neck-closure', root\)\?\.value \|\| 'none'/);
  assert.match(firstAccessory, /queueHardwareRegeneration\(\{ autoOnFirstPlacement: true, forceFull: \['cuello', 'bisagra'\]\.includes\(type\) \}\)/);
  const queueStart = workspace.indexOf('function queueHardwareRegeneration');
  const queueEnd = workspace.indexOf('function ensureWorker', queueStart);
  const queue = workspace.slice(queueStart, queueEnd);
  assert.match(queue, /autoOnFirstPlacement[\s\S]*?void generate\('initial'\)/);
  assert.match(workspace, /thermoform-regenerate'[^;]*addEventListener\('click', \(\) => \{\s*if \(workflowStaleKind === 'hardware'\) void refreshHardwarePreview\(\); else void generate\('hardware'\); \}\)/s);
  assert.match(workspace, /Actualizando la pieza y los herrajes…/);
  assert.match(workspace, /Preparando la pieza y los herrajes…/);
  assert.match(workspace, /workerRequest\('generate-preview'/);
  assert.match(workspace, /workerRequest\('complete-tooling'/);
});
test('generation, matrix preview and export always release their busy indicators', () => {
  assert.match(workspace, /generationBusy = true;[\s\S]*?finally \{[\s\S]*?generationBusy = false;[\s\S]*?setGenerationIndicator\(false\)/);
  assert.match(workspace, /previewBusy = true;[\s\S]*?finally \{[\s\S]*?previewBusy = false;[\s\S]*?setGenerationIndicator\(false\)/);
  assert.match(workspace, /exportBusy = true;[\s\S]*?finally \{[\s\S]*?exportBusy = false;[\s\S]*?setGenerationIndicator\(false\)/);
  assert.match(workspace, /generationBusy \|\| exportBusy \|\| previewBusy/);
  assert.match(workspace, /button\.disabled = workflow\?\.automaticWorkflow\?\.toolingReady !== true \|\| workflowStale \|\| operationBusy/);
  assert.match(workspace, /validated\.automaticWorkflow\?\.readyForExport !== true/);
});

test('spinner and indeterminate progress animation respect reduced-motion preferences', () => {
  assert.match(css, /@keyframes thermoform-operation-spin/);
  assert.match(css, /@keyframes thermoform-operation-progress/);
  assert.match(css, /prefers-reduced-motion:reduce/);
  assert.match(css, /\.thermoform-operation-indicator\[hidden\]\{display:none!important/);
});

test('all new operation messages have seven-language central translations', () => {
  const phrases = [
    'Generando pieza y matrices…',
    'Regenerando pieza con herrajes y dos caras…',
    'Validando la geometría y las matrices…',
    'Preparando matrices para exportar…',
    'Preparando el archivo para exportar…',
    'Preparando la vista de matrices…',
  ];
  for (const phrase of phrases) {
    assert.ok(workspace.includes(`'${phrase}'`), `workspace phrase missing: ${phrase}`);
    assert.ok(translations.includes(JSON.stringify(phrase)), `central translation key missing: ${phrase}`);
  }
  const appended = translations.slice(translations.lastIndexOf('PCP 2.0.386 — progress feedback'));
  for (const phrase of phrases) {
    const escaped = JSON.stringify(phrase).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const match = appended.match(new RegExp(`${escaped}:\\[([^\\]]+)\\]`));
    assert.ok(match, `translation array missing: ${phrase}`);
    assert.equal((match[1].match(/"/g) || []).length / 2, 7, `translation count must be seven: ${phrase}`);
  }
});


test('animated generation dialog reports the real manufacturing phases from the worker', () => {
  assert.match(html, /id="thermoform-generation-dialog"[^>]*role="dialog"[^>]*aria-modal="true"/);
  for (const stage of ['building', 'building-sheet', 'building-hardware', 'preview-ready', 'building-moulds', 'building-rear', 'validating']) {
    assert.match(html, new RegExp(`data-generation-stage="${stage}"`));
  }
  assert.match(worker, /onProgress: \(stage\) => self\.postMessage\(\{ id, progress: \{ stage \} \}\)/);
  for (const stage of ['building-sheet', 'building-moulds', 'building-hardware', 'building-rear', 'validating']) {
    assert.ok(automatic.includes(`options.onProgress?.('${stage}')`), `worker stage callback missing: ${stage}`);
  }
  assert.match(html, /data-generation-stage="export-preparing"/);
  assert.match(html, /data-generation-stage="export-saving"/);
  assert.match(worker, /action === 'export'[\s\S]*?progress: \{ stage: 'export-preparing' \}[\s\S]*?progress: \{ stage: 'export-saving' \}/);
  assert.match(workspace, /updateGenerationDialog\('export-preparing'\)[\s\S]*?workerRequest\('export'[\s\S]*?stage === 'export-saving'/);
  assert.match(workspace, /updateGenerationDialog\(stage\)/);
  assert.match(workspace, /hideGenerationDialog\(\)/);
  assert.match(css, /@keyframes thermoform-generation-spin/);
});

test('all new generation dialog messages have seven central locale translations', () => {
  const phrases = [
    'Preparando pieza y herrajes…',
    'Preparando la pieza y los herrajes…',
    'Actualizando la pieza y los herrajes…',
    'La vista previa está lista. Puedes continuar o seguir ajustando los herrajes.',
    'Finalizando matrices y validación…',
    'Preparando el diseño y sus regiones…',
    'Colocando y verificando los herrajes…',
    'Construyendo la pieza y sus superficies…',
    'Fabricando los moldes siguiendo el contorno…',
    'Colocando y verificando los herrajes…',
    'Preparando la cara posterior…',
    'Validando la geometría de fabricación…',
    'Preparando proyecto 3MF multicolor y cuatro placas…',
    'Guardando archivo de fabricación…',
    'Solo lámina 3MF (1 placa)',
  ];
  for (const phrase of phrases) {
    assert.ok(workspace.includes(`'${phrase}'`), `workspace phrase missing: ${phrase}`);
    const keyAt = translations.lastIndexOf(`${JSON.stringify(phrase)}:`);
    assert.ok(keyAt >= 0, `translation array missing: ${phrase}`);
    const arrayStart = translations.indexOf('[', keyAt);
    const arrayEnd = translations.indexOf(']', arrayStart);
    const value = translations.slice(arrayStart + 1, arrayEnd);
    assert.equal((value.match(/"/g) || []).length / 2, 7, `translation count must be seven: ${phrase}`);
  }
});

test('preview, mould tooling and rear face are generated in separate wizard phases', () => {
  assert.match(workspace, /workerRequest\('generate-preview'/);
  assert.match(workspace, /workerRequest\('complete-tooling'/);
  assert.match(workspace, /const canContinue = activeRegions > 0 && \(!workflow \|\| workflow\?\.automaticWorkflow\?\.previewReady === true \|\| workflow\?\.automaticWorkflow\?\.readyForExport === true\)/);
  const previewBuild = automatic.slice(
    automatic.indexOf('export function buildAutomaticThermoformFromRaster'),
    automatic.indexOf('/** Complete the expensive tooling and final validation'),
  );
  assert.match(previewBuild, /if \(!toolingDeferred\) \{[\s\S]*?installNativeProductionTooling/);
  assert.match(previewBuild, /if \(!toolingDeferred\) \{[\s\S]*?buildMirroredRearFormedModel/);
  assert.match(automatic, /export function completeAutomaticThermoformTooling/);
  assert.match(automatic, /completeAutomaticThermoformTooling[\s\S]*?installNativeProductionTooling[\s\S]*?buildMirroredRearFormedModel[\s\S]*?inspectPhysicalManufacturingPreflight/);
  assert.match(worker, /if \(action === 'generate-preview'\)[\s\S]*?deferTooling: true/);
  assert.match(worker, /if \(action === 'complete-tooling'\)[\s\S]*?completeAutomaticThermoformTooling/);
});

test('every hardware insertion, edit, removal and committed drag schedules an incremental preview refresh', () => {
  const queue = workspace.slice(workspace.indexOf('function queueHardwareRegeneration'), workspace.indexOf('function ensureWorker'));
  assert.ok(queue.length > 0);
  assert.match(workspace, /queueHardwareRegeneration\(\{ autoOnFirstPlacement: true, forceFull: \['cuello', 'bisagra'\]\.includes\(type\) \}\)/);
  assert.match(queue, /if \(!workflow\)[\s\S]*?autoOnFirstPlacement[\s\S]*?void generate\('initial'\)/);
  assert.match(queue, /invalidateWorkflow\(pairedClosure \? 'geometry' : 'hardware'\)/);
  assert.match(queue, /hardwareRefreshQueued = true/);
  assert.match(queue, /scheduleQueuedHardwareRefresh\(160\)/);
  assert.match(workspace, /function scheduleQueuedHardwareRefresh\(delay = 120\)/);
  assert.match(workspace, /onSchedule: \(\) => queueHardwareRegeneration\(\)/);
  assert.match(workspace, /onRemove:[\s\S]*?queueHardwareRegeneration\(\)/);
  assert.match(workspace, /finishHardwareAnchorDrag[\s\S]*?hardwareViewer\?\.commitAccessoryPreviewTransform[\s\S]*?queueHardwareRegeneration\(\)/);
  assert.match(workspace, /hardwareViewer\.setAccessoryPreviewTransform\(placementDrag\.index/);
  assert.match(workspace, /workerRequest\('update-hardware-preview'/);
  assert.match(queue, /if \(!workflow\)[\s\S]*?void generate\('initial'\)/, 'only the first hardware placement may build the initial formed preview');
  assert.doesNotMatch(queue, /void generate\('hardware'\)/, 'later accessory-only edits must use the incremental worker update');
});

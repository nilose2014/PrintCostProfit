import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
const workspace = await readFile(new URL('../thermoform-workspace.mjs', import.meta.url), 'utf8');
const parentWorkspace = await readFile(new URL('../workspace.mjs', import.meta.url), 'utf8');
const translations = await readFile(new URL('../../js/traducciones.js', import.meta.url), 'utf8');

const labels = [
  'Siguiente: Máquina y forma',
  'Siguiente: Herrajes',
  'Siguiente: Diseños y descargas',
  'Anterior: Diseño',
  'Anterior: Máquina y forma',
  'Anterior: Herrajes',
];

test('each forward and back control names the destination step', () => {
  const controls = [
    ['thermoform-generate', labels[0]],
    ['thermoform-machine-generate', labels[1]],
    ['thermoform-continue-result', labels[2]],
    ['thermoform-back-machine', labels[3]],
    ['thermoform-back-settings', labels[4]],
    ['thermoform-back-hardware', labels[5]],
  ];
  for (const [id, label] of controls) {
    const at = html.indexOf(`id="${id}"`);
    assert.ok(at >= 0, `missing control ${id}`);
    const tagStart = html.lastIndexOf('<button', at);
    const tagEnd = html.indexOf('</button>', at) + '</button>'.length;
    const button = html.slice(tagStart, tagEnd);
    assert.ok(button.includes(`data-ml="${label}"`), `${id} must identify ${label}`);
    assert.ok(button.includes(`>${label}</button>`), `${id} visible label must identify ${label}`);
  }
});

test('all new step labels are included in the parent translation bridge and seven locale dictionary', () => {
  const phraseListStart = workspace.indexOf('export const THERMOFORM_WORKSPACE_PHRASES');
  const phraseListEnd = workspace.indexOf('];', phraseListStart);
  const phraseList = workspace.slice(phraseListStart, phraseListEnd);
  for (const label of labels) {
    assert.ok(phraseList.includes(`'${label}'`), `translation bridge is missing ${label}`);
    const key = JSON.stringify(label);
    const at = translations.lastIndexOf(key);
    assert.ok(at >= 0, `dictionary is missing ${label}`);
    const arrayStart = translations.indexOf('[', at);
    const arrayEnd = translations.indexOf(']', arrayStart);
    const values = translations.slice(arrayStart + 1, arrayEnd);
    assert.equal((values.match(/"/g) || []).length / 2, 7, `${label} must have seven translations`);
  }
});

test('Next remains clickable with pending edits and performs one consolidated preview refresh before final tooling', () => {
  const buttonsStart = workspace.indexOf('function updateButtons');
  const buttonsEnd = workspace.indexOf('function defaultRegionHeight', buttonsStart);
  const buttons = workspace.slice(buttonsStart, buttonsEnd);
  assert.match(buttons, /continueResult\.disabled = !canContinue \|\| operationBusy/);
  assert.doesNotMatch(buttons, /continueResult\.disabled = !canContinue \|\| workflowStale/);

  const transitionStart = workspace.indexOf('async function completeAndContinueOnce()');
  const transitionEnd = workspace.indexOf('async function exportFile(kind)', transitionStart);
  const transition = workspace.slice(transitionStart, transitionEnd);
  assert.match(transition, /if \(workflowStale\)[\s\S]*?workerRequest\('update-hardware-preview'/);
  assert.doesNotMatch(transition, /await generate\('hardware'\)/, 'Next must not call the full preview generator for hardware-only edits');
  assert.match(transition, /const regenerated = await workerRequest\('generate-preview'/, 'geometry edits use exactly one full preview request');
  assert.match(transition, /function completeAndContinue\(\)[\s\S]*?if \(continuePromise\) return continuePromise/);
  assert.match(transition, /regenerated\?\.automaticWorkflow\?\.previewReady !== true/);
  assert.match(transition, /workerRequest\('complete-tooling'/);
  assert.match(transition, /completed\?\.automaticWorkflow\?\.toolingReady !== true/);
  assert.match(transition, /showView\('thermoform-result'\)/);
  assert.doesNotMatch(transition, /showView\('thermoform-hardware'\)/, 'the final transition cannot navigate back to Step 3');
});

test('the workspace exposes the final stage and animates it when Next completes', () => {
  assert.match(parentWorkspace, /const thermoformStepViews = new Set\(\['thermoform', 'thermoform-machine', 'thermoform-hardware', 'thermoform-result'\]\)/);
  assert.match(parentWorkspace, /\$\('workspace-thermoform-result'\)\.hidden = name !== 'thermoform-result'/);
  assert.match(parentWorkspace, /if \(name === 'thermoform-result'\) requestAnimationFrame/);
});


test('all new incremental-generation status messages have seven secondary-language translations', () => {
  const phrases = [
    'Hay cambios pendientes. Pulsa Siguiente para actualizar el diseño.',
    'Actualizando solo los herrajes; se conserva la geometría de la pieza…',
    'Vista previa de herrajes actualizada.',
    'Herrajes actualizados. La geometría de la pieza se ha reutilizado.',
    'No se han podido actualizar los herrajes.',
    'Preparando el diseño final…',
    'Actualizando solo los herrajes…',
    'Actualizando la pieza y sus regiones…',
    'Fabricando matrices y cara posterior…',
    'El diseño final no está terminado; no se puede abrir el último paso.',
  ];
  const phraseStart = workspace.indexOf('export const THERMOFORM_WORKSPACE_PHRASES');
  const phraseEnd = workspace.indexOf('];', phraseStart);
  const phraseList = workspace.slice(phraseStart, phraseEnd);
  for (const phrase of phrases) {
    assert.ok(phraseList.includes(`'${phrase}'`), `Workspace bridge missing ${phrase}`);
    const at = translations.lastIndexOf(JSON.stringify(phrase));
    assert.ok(at >= 0, `translations.js missing ${phrase}`);
    const arrayStart = translations.indexOf('[', at);
    const arrayEnd = translations.indexOf(']', arrayStart);
    assert.equal((translations.slice(arrayStart, arrayEnd).match(/"/g) || []).length / 2, 7, `${phrase} must have seven translations`);
  }
});

test('Step 2 to Step 3 creates the base preview once before any hardware is selected', () => {
  const start = workspace.indexOf("$('thermoform-machine-generate', root).addEventListener('click'");
  assert.ok(start >= 0, 'Step 2 Next handler exists');
  const handler = workspace.slice(start, workspace.indexOf("$('thermoform-regenerate'", start));
  assert.match(handler, /showView\('thermoform-hardware'\);\s*void generate\('initial'\)/,
    'entering the hardware step starts the base formed preview and does not wait for an accessory');
  assert.match(workspace, /machineModeExplicit: machineModeTouched/,
    'a manually selected mono/multicolour mode is persisted separately from the inferred default');
  assert.match(workspace, /settings\.machineModeExplicit === true/,
    'legacy saved defaults do not override automatic colour-mode inference');
});

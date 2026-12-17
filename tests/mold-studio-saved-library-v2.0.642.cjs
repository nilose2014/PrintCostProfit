'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const version = JSON.parse(read('package.json')).version;

(async () => {
  const html = read('moldlab-workspace/index.html');
  const workspace = read('moldlab-workspace/workspace.mjs');
  const studio = read('moldlab-workspace/mold-studio-workspace.mjs');
  const translations = read('js/traducciones.js');

  // The current Workspace owns Mold Studio and exposes its persistent SQLite library.
  assert.match(workspace, /createMoldStudioWorkspace/);
  for (const id of ['mold-studio-save', 'mold-studio-refresh-saved', 'mold-studio-saved-list', 'moldlab-home-library-refresh']) {
    assert.ok(html.includes(`id="${id}"`), `missing current Mold Studio library control: ${id}`);
  }
  for (const contract of [
    "requestDb('all', { store: 'lista' })",
    "item?.tool === 'estudio-moldes'",
    "requestDb('read', { store: 'datos', id: work.id })",
    "{ store: 'lista', id, value: JSON.stringify(metadata) }",
    "{ store: 'datos', id, value: JSON.stringify(data) }",
    "schema: 'moldlab-studio-workspace-1.0'",
    'async function loadSaved(id)',
    'function renderSavedWorkCard(work)',
  ]) assert.ok(studio.includes(contract), `Mold Studio saved-work contract missing: ${contract}`);

  const examplesUrl = pathToFileURL(path.join(root, 'moldlab-core/src/editor/design-svg.mjs')).href + `?build=${version}`;
  const { EJEMPLOS_DISENO, disenoASVG } = await import(examplesUrl);
  assert.ok(EJEMPLOS_DISENO.length >= 10, 'the current 2D sample catalogue must expose at least ten designs');
  const ids = EJEMPLOS_DISENO.map((item) => item.id);
  assert.equal(new Set(ids).size, ids.length, 'sample design IDs must be unique');
  for (const item of EJEMPLOS_DISENO) {
    const elements = item.elementos();
    assert.ok(elements.length >= 3, `${item.id} must contain editable elements`);
    const vector = disenoASVG(elements.filter((element) => element.tipo !== 'texto'), {}, { margen: 1 });
    assert.ok(vector.texto?.includes('<path'), `${item.id} must render a vector preview`);
  }

  const studioUrl = pathToFileURL(path.join(root, 'moldlab-workspace/mold-studio-workspace.mjs')).href + `?build=${version}`;
  const { MOLD_STUDIO_PARAMETRIC_PROFILES, getMoldStudioProfile } = await import(studioUrl);
  const profileIds = Object.keys(MOLD_STUDIO_PARAMETRIC_PROFILES);
  assert.equal(profileIds.length, 24, 'all twenty-four current parametric mould/box profiles must remain available');
  assert.equal(new Set(profileIds).size, profileIds.length);
  for (const id of profileIds) {
    const profile = getMoldStudioProfile(id);
    assert.ok(profile && profile.widthMm > 0 && profile.depthMm > 0 && profile.heightMm > 0, `${id} must have physical dimensions`);
    profile.widthMm = -1;
    assert.ok(getMoldStudioProfile(id).widthMm > 0, `${id} lookup must not mutate the frozen catalogue`);
  }

  for (const phrase of ['Mis trabajos de Estudio de moldes', 'Guardar trabajo', 'Actualizar trabajos', 'Todavía no hay trabajos de moldes guardados.']) {
    assert.ok(translations.includes(JSON.stringify(phrase)) || translations.includes(`'${phrase}'`), `missing central translation key: ${phrase}`);
  }
  console.log(`PASS PCP ${version}: current Mold Studio saved-work SQLite contract, 10+ editable 2D examples, 24 parametric profiles and central translation entries.`);
})().catch((error) => { console.error(error); process.exitCode = 1; });

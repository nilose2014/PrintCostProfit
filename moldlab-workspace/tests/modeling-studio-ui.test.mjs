import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = (file) => fs.readFileSync(new URL(file, import.meta.url), 'utf8');
const html = read('../index.html');
const workspace = read('../workspace.mjs');
const studio = read('../modeling-studio.mjs');
const core = read('../../moldlab-core/src/modeling/modeling-operations.mjs');
const translations = read('../../js/traducciones.js');
const packageJson = JSON.parse(read('../../package.json'));

test('workspace exposes the interactive 3D modelling controls and all transform axes', () => {
  for (const id of [
    'open-modeling', 'workspace-modeling', 'modeling-canvas-host', 'modeling-mode-translate',
    'modeling-mode-rotate', 'modeling-mode-scale', 'modeling-scale-mouse', 'modeling-pos-x', 'modeling-pos-y', 'modeling-pos-z',
    'modeling-rot-x', 'modeling-rot-y', 'modeling-rot-z', 'modeling-dim-x', 'modeling-dim-y', 'modeling-dim-z',
    'modeling-apply-dimensions', 'modeling-bed', 'modeling-boolean-union', 'modeling-boolean-subtract',
    'modeling-boolean-intersect', 'modeling-split', 'modeling-create-array', 'modeling-save-project',
  ]) assert.match(html, new RegExp(`id="${id}"`), `missing UI control ${id}`);
  assert.match(workspace, /createModelingStudio/);
  assert.match(workspace, /MODELING_STUDIO_PHRASES/);
  assert.match(studio, /new TransformControls/);
  assert.match(studio, /activeTransformMode = 'translate'/);
  assert.match(studio, /this\.transform\.setMode\(this\.activeTransformMode \|\| 'translate'\)/);
  assert.match(studio, /if \(this\.selected && this\.editMode === 'object'\) this\.transform\.attach\(this\.selected\)/);
  assert.match(studio, /this\.activeTransformMode = mode/);
  assert.match(studio, /modeling-scale-mouse/);
  assert.match(studio, /setMeshTransform/);
  assert.match(studio, /measureMeshDimensions/);
  assert.match(studio, /resizeMeshToDimensions/);
});

test('3D workspace offers adjustable primitives, parametric templates, import and editable GLB projects', () => {
  for (const kind of ['box', 'sphere', 'cylinder', 'cone', 'torus', 'keychain', 'nameplate', 'gear', 'washer', 'spacer', 'tray', 'open-box', 'l-bracket', 'compartment-box', 'stackable-tray', 'lidded-box', 'desk-gift-plaque']) {
    assert.ok(studio.includes(`'${kind}'`) || html.includes(`value="${kind}"`), `missing generator ${kind}`);
  }
  for (const id of ['modeling-primitive-x', 'modeling-primitive-y', 'modeling-primitive-z', 'modeling-template-width', 'modeling-template-depth', 'modeling-template-height', 'modeling-template-hole', 'modeling-template-wall', 'modeling-template-teeth', 'modeling-template-text', 'modeling-template-dividers-x', 'modeling-template-dividers-y']) {
    assert.match(html, new RegExp(`id="${id}"`));
  }
  assert.match(studio, /GLTFExporter/);
  assert.match(studio, /GLTFLoader/);
  assert.match(studio, /binary:\s*true/);
  assert.match(studio, /addGiftPlaqueInscription/);
  assert.match(studio, /giftPlaqueText: lines\.join/);
  assert.match(studio, /role: 'gift-plaque-inscription'/);
  assert.match(studio, /loadGiftPlaqueFont/);
  assert.match(studio, /La placa se ha creado sin inscripción/);
  assert.match(html, /Placa de sobremesa para regalo/);
  assert.match(html, /(?=[^>]*id="modeling-gift-plaque-text-wrap")(?=[^>]*\bhidden(?:="")?)[^>]*>/);
  assert.match(html, /maxlength="36"/);
  assert.match(studio, /this\.status\(inscriptionWarning \|\| 'Plantilla creada\.', inscriptionWarning \? 'warning' : 'success'\)/);
  assert.match(html, /(?=[^>]*id="modeling-template-compartments-wrap")(?=[^>]*class="modeling-param-grid")(?=[^>]*\bhidden(?:="")?)[^>]*>/);
  assert.match(studio, /const compartmentBox = kind === 'compartment-box'/);
  assert.match(studio, /dividersX: readDividerCount\('modeling-template-dividers-x', 2\)/);
  assert.match(studio, /dividersY: readDividerCount\('modeling-template-dividers-y', 1\)/);
  assert.match(studio, /\['gear', 'gear-rack'\]\.includes\(kind\)/);
  assert.match(studio, /this\.giftPlaqueFontPromise/);
  assert.match(studio, /new URL\('\.\.\/assets\/fonts\/DejaVuSans\.ttf', import\.meta\.url\)/);
  assert.match(studio, /\.glb/);
  assert.match(html, /\.glb/);
});

test('Manifold boolean, plane-split, and array-copy operations are wired to the visual editor', () => {
  assert.match(studio, /booleanMeshOperation\(runtime, THREE, this\.selection, operation\)/);
  assert.match(studio, /splitMeshByPlane\(runtime, THREE, this\.selected/);
  assert.match(studio, /duplicateMeshArray\(this\.selected/);
  assert.match(core, /Manifold\.union/);
  assert.match(core, /\.subtract\(/);
  assert.match(core, /\.intersect\(/);
  assert.match(core, /splitByPlane\(/);
});

test('every modelling phrase has all seven non-Spanish translations', () => {
  const phraseBlock = studio.match(/export const MODELING_STUDIO_PHRASES\s*=\s*\[([\s\S]*?)\n\];/)?.[1];
  assert.ok(phraseBlock, 'modelling phrase catalogue must exist');
  const phrases = [...phraseBlock.matchAll(/'((?:\\.|[^'\\])*)'/g)].map((match) => match[1].replace(/\\'/g, "'"));
  const htmlSection = html.match(/<section id="workspace-modeling"[\s\S]*?<section id="workspace-result"/)?.[0] || '';
  const visibleKeys = [...htmlSection.matchAll(/data-ml="([^"]+)"/g)].map((match) => match[1]);
  for (const key of [...visibleKeys, 'Vista 3D interactiva']) assert.ok(phrases.includes(key), `workspace must request translation for visible key: ${key}`);
  // Translation entries are appended in feature-scoped release blocks. Do not
  // assume every release has a duplicate block named after package.json: a
  // hotfix may only repair tests/build metadata while retaining the previous
  // feature block. Scan the complete central catalogue and let the last
  // definition win, matching PCP_I18N's runtime dictionary merge semantics.
  const entries = new Map();
  const translationEntry = /^\s*"((?:\\.|[^"\\])*)"\s*:\s*\[([\s\S]*?)\]/gm;
  for (const match of translations.matchAll(translationEntry)) {
    entries.set(match[1], [...match[2].matchAll(/"(?:\\.|[^"\\])*"/g)].length);
  }
  const missing = phrases.filter((phrase) => !entries.has(phrase) || entries.get(phrase) !== 7);
  assert.deepEqual(missing, [], 'each new UI/status phrase must have seven translations');
});

test('modelling work adds no third-party dependency and preserves Three.js version', () => {
  assert.equal(packageJson.dependencies.three, '0.180.0');
  assert.match(studio, /from 'three\/addons\//);
  assert.ok(packageJson.scripts['test:modeling-studio']);
});

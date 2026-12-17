import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { FOLDABLE_WORKSPACE_PHRASES } from '../foldable-workspace.mjs';

const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
const workspace = await readFile(new URL('../foldable-workspace.mjs', import.meta.url), 'utf8');
const workspaceShell = await readFile(new URL('../workspace.mjs', import.meta.url), 'utf8');
const coreExport = await readFile(new URL('../../moldlab-core/src/foldable/foldable-export.mjs', import.meta.url), 'utf8');
const translations = await readFile(new URL('../../js/traducciones.js', import.meta.url), 'utf8');

function assertTranslated(phrase) {
  assert.ok(FOLDABLE_WORKSPACE_PHRASES.includes(phrase), `workspace phrase missing: ${phrase}`);
  const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = translations.match(new RegExp(`['\"]${escaped}['\"]\\s*:\\s*\\[([^\\]]+)\\]`));
  const directAssignment = translations.includes(`api.dictionary['${phrase}']`);
  assert.ok(match || directAssignment, `translation entry missing: ${phrase}`);
  if (match) assert.equal((match[1].match(/['\"]/g) || []).length / 2, 7, `translation must have seven languages: ${phrase}`);
  else assert.match(translations, new RegExp(`api\\.dictionary\\['${escaped}'\\]\\s*=\\s*\\[([^\\]]+)\\]`));
}

test('Compacto and Antena are selectable and resolve to their own tower controls', () => {
  assert.ok(html.includes('<option value="compacto"'));
  assert.ok(html.includes('<option value="antena"'));
  assert.match(html, /id="foldable-architecture-eyebrow"/);
  assert.match(html, /id="foldable-mechanism-guide"/);
  assert.match(workspace, /return model === 'acordeon' \? ACCORDION_FIELDS : model === 'antena' \? ANTENNA_TOWER_FIELDS : model === 'compacto' \? COMPACT_TOWER_FIELDS : FOLDABLE_FIELDS/);
  assert.match(workspace, /buildFoldableCompactAssembly\(options/);
  assert.match(workspace, /buildFoldableAntennaAssembly\(options/);
});

test('both tower models hide Apilado-only lid, handle and hinge-calibration controls', () => {
  assert.match(workspace, /const towerCore = compact \|\| antenna/);
  assert.match(workspace, /if \(handle\) handle\.hidden = towerCore/);
  assert.match(workspace, /if \(calibrationButton\) \{ calibrationButton\.hidden = towerCore/);
  assert.match(workspace, /calibrationLibrary\.hidden = towerCore/);
  assert.match(workspace, /calibrationTests\.hidden = towerCore/);
  assert.match(workspace, /if \(\['compacto', 'antena'\]\.includes\(options\.model\)\) \{ status\(translate\(options\.model === 'antena'/);
  assert.match(workspace, /hideLabel\('foldable-size', towerCore\)/);
  assert.match(workspace, /hideLabel\('foldable-preset', towerCore\)/);
});

test('both tower models report their own accessible state and disable Apilado-only controls', () => {
  assert.match(workspace, /\['compacto', 'antena'\]\.includes\(options\.model\)[\s\S]*?Extensión del mástil Antena/);
  assert.match(workspace, /output\.setAttribute\('aria-label', `\$\{stateLabel\}\$\{closureLabel\}`\)/);
  assert.match(workspace, /function setHandleProgress\(progress\) \{\s*if \(\['compacto', 'antena', 'acordeon'\]\.includes\(options\.model\)\) return;/);
  assert.match(workspace, /foldable-export-calibration'\)\.disabled = \['compacto', 'antena', 'acordeon'\]\.includes\(options\.model\)/);
  assert.match(workspace, /if \(!\['compacto', 'antena', 'acordeon'\]\.includes\(options\.model\)\) \{\s*void refreshSavedCalibrations\(\);/);
});

test('each tower model routes to its own STL and profile-gated 3MF exporters', () => {
  for (const token of ['createFoldableCompactTowerStlKit(exportAssembly', 'createFoldableCompactTower3MF(exportAssembly', 'createFoldableAntennaTowerStlKit(exportAssembly', 'createFoldableAntennaTower3MF(exportAssembly']) {
    assert.ok(workspace.includes(token), token);
  }
  assert.match(coreExport, /if \(!isCompleteActiveProfile\(activeProfiles\)\)/);
  assert.match(workspace, /stopMechanismAnimation\(\)[\s\S]*?tubeSeatEngaged: false/);
  assert.match(workspaceShell, /\.\.\.FOLDABLE_WORKSPACE_PHRASES/);
});

test('every Compacto UI phrase has a seven-language translation entry', () => {
  const required = [
    'Compacto', 'NÚCLEO TELESCÓPICO', 'PARÁMETROS DEL NÚCLEO', 'Altura del tubo fijo', 'Altura del apoyo hexagonal',
    'Desplazamiento axial del pasador', 'Holgura tangencial de la ranura', 'Profundidad de la ranura',
    'Caída adicional del asiento', 'Lado de la base', 'Diámetro del taladro del pasador',
    'Diámetro de la perilla', 'Espesor de la perilla', 'Longitud del casquillo', 'Carrera telescópica por tubo',
    'Compacto utiliza únicamente un núcleo telescópico: no incluye cajones, pétalos, coronas, tapa ni asa.',
    'Compacto: Abrir eleva los tubos telescópicos por etapas, empezando por el tubo superior.',
    'Compacto: Trabar girando solo se permite cuando todos los tubos han completado su recorrido; los pasadores giran y descienden hasta sus asientos.',
    'Compacto: Destrabar libera primero los asientos y devuelve los pasadores a la entrada de las ranuras.',
    'Compacto: Cerrar recoge los tubos en orden inverso hasta la posición inicial.',
    'La torre Compacto se está elevando por etapas desde el tubo superior.',
    'La torre Compacto se está recogiendo en orden inverso.',
    'Compacto no se exportará a 3MF sin perfiles completos de máquina, proceso y filamento.',
    'El modelo ha cambiado. Genera la geometría para actualizar la vista y las exportaciones.',
    'Torre telescópica', 'Tubos telescópicos', 'Pasadores de bloqueo', 'Altura recogida', 'Altura extendida',
    'Carrera total', 'Diámetro exterior del tubo fijo',
  ];
  for (const phrase of required) assertTranslated(phrase);
});

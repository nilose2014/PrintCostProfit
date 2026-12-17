import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { FOLDABLE_WORKSPACE_PHRASES } from '../foldable-workspace.mjs';

const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
const workspace = await readFile(new URL('../foldable-workspace.mjs', import.meta.url), 'utf8');
const options = await readFile(new URL('../../moldlab-core/src/foldable/foldable-options.mjs', import.meta.url), 'utf8');
const geometry = await readFile(new URL('../../moldlab-core/src/foldable/foldable-geometry.mjs', import.meta.url), 'utf8');
const exporter = await readFile(new URL('../../moldlab-core/src/foldable/foldable-export.mjs', import.meta.url), 'utf8');
const translations = await readFile(new URL('../../js/traducciones.js', import.meta.url), 'utf8');

test('Antena is a selectable native model with dedicated dimensional fields', () => {
  assert.ok(html.includes('<option value="antena"'));
  assert.match(options, /export const ANTENNA_TOWER_FIELDS/);
  assert.match(workspace, /model === 'antena' \? ANTENNA_TOWER_FIELDS/);
  assert.match(workspace, /architectureEyebrow\.textContent = translate\([^;]*'PARÁMETROS DE ANTENA'/);
  assert.match(workspace, /Antena utiliza un tubo fijo exterior y tubos interiores telescópicos/);
  assert.match(workspace, /const antennaSteps = \[/);
});

test('Antena generation and STL/3MF exports call only its own MoldLab builders', () => {
  assert.match(workspace, /buildFoldableAntennaAssembly\(options, \{ manifoldRuntime: foldableManifoldRuntime \}\)/);
  assert.match(workspace, /createFoldableAntennaTowerStlKit\(exportAssembly/);
  assert.match(workspace, /createFoldableAntennaTower3MF\(exportAssembly/);
  assert.match(geometry, /export function buildFoldableAntennaTower/);
  assert.match(geometry, /model: 'antena', designFamily: dimensions\.designFamily/);
  assert.match(exporter, /export function createFoldableAntennaTowerStlKit/);
  assert.match(exporter, /export function createFoldableAntennaTower3MF/);
  assert.match(exporter, /architecture === 'antena'/);
});

test('Antena workspace hides Apilado-only components and calibration flow', () => {
  assert.match(workspace, /const towerCore = compact \|\| antenna/);
  assert.match(workspace, /calibrationButton\.hidden = towerCore/);
  assert.match(workspace, /if \(\['compacto', 'antena', 'acordeon'\]\.includes\(options\.model\)\) return;/);
  assert.match(workspace, /if \(!\['compacto', 'antena', 'acordeon'\]\.includes\(options\.model\)\) \{\s*void refreshSavedCalibrations\(\);/);
  assert.match(geometry, /drawerPetalsIncluded: false/);
});

test('all Antena-specific interface phrases are present and translated into seven secondary languages', () => {
  const required = [
    'Antena', 'PARÁMETROS DE ANTENA', 'Diámetro exterior del tubo interior más estrecho',
    'Altura del tubo fijo exterior', 'Altura del cabezal hexagonal superior', 'Grosor de la placa de base',
    'Antena utiliza un tubo fijo exterior y tubos interiores telescópicos; cada piso se aloja dentro del anterior y se bloquea con pasadores y ranuras en L.',
    'Antena: Abrir eleva primero el tubo interior más estrecho y continúa hacia los tubos exteriores.',
    'Antena: Trabar girando solo se permite al completar la elevación; los pasadores recorren las ranuras exteriores en L y bajan a su asiento.',
    'Antena: Destrabar levanta cada pasador de su asiento y gira los tubos en sentido contrario.',
    'Antena: Cerrar recoge primero los tubos interiores dentro de los exteriores.',
    'La torre Antena se está elevando por etapas desde el tubo interior más estrecho.',
    'La torre Antena se está recogiendo en orden inverso, desde el tubo interior.',
    'Extensión del mástil Antena', 'Antena no utiliza la probeta de bisagras de Apilado.',
    'Antena no se exportará a 3MF sin perfiles completos de máquina, proceso y filamento.',
    'El tubo fijo de Antena no deja margen suficiente dentro de la base.',
    'El tubo telescópico Antena {index} queda demasiado estrecho para un vástago resistente.',
  ];
  for (const phrase of required) {
    assert.ok(FOLDABLE_WORKSPACE_PHRASES.includes(phrase), `missing workspace phrase: ${phrase}`);
    const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const match = translations.match(new RegExp(`['\"]${escaped}['\"]\\s*:\\s*\\[([^\\]]+)\\]`));
    const direct = translations.includes(`api.dictionary['${phrase}']`);
    assert.ok(match || direct, `missing translation dictionary entry: ${phrase}`);
    if (match) assert.equal((match[1].match(/['\"]/g) || []).length / 2, 7, `translation must have seven languages: ${phrase}`);
    else assert.match(translations, new RegExp(`api\\.dictionary\\['${escaped}'\\]\\s*=\\s*\\[([^\\]]+)\\]`));
  }
});

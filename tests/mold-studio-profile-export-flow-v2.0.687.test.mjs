import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

test('Mold Studio export controls follow the host light/dark theme instead of forcing a dark panel', () => {
  const html = read('moldlab-workspace/index.html');
  const css = read('moldlab-workspace/workspace.css');
  assert.match(html, /<html lang="es" data-theme="light">/);
  assert.match(css, /\.mold-studio-native-export\{border-radius:12px;padding:12px;background:var\(--ml-panel-2\);color:var\(--ml-text\)\}/);
  assert.doesNotMatch(css, /\.mold-studio-native-export\{[^}]*color-mix\(in srgb,var\(--ml-panel-2\)[^}]*\}/);
  assert.match(css, /\.mold-studio-profile-picker\{[^}]*background:var\(--ml-surface\)/);
});

test('reading/applying slicer profiles never marks generated geometry dirty or requires regeneration', () => {
  const source = read('moldlab-workspace/mold-studio-workspace.mjs');
  assert.match(source, /const isExportProfileControl = input\.closest\('\.mold-studio-native-export'\);\s*if \(isExportProfileControl\) return;/);
  assert.match(source, /function acceptMoldStudioProfile\(profile, target\)[\s\S]*?active\.filaments\.length < 1/);
  assert.match(source, /function acceptMoldStudioProfile\(profile, target\)[\s\S]*?setBusy\(false\)/);
  assert.match(source, /queueMicrotask\(\(\) =>/);
});

test('Mold Studio shows the resolved real printer name in the export panel', () => {
  const html = read('moldlab-workspace/index.html');
  const workspace = read('moldlab-workspace/mold-studio-workspace.mjs');
  const css = read('moldlab-workspace/workspace.css');
  assert.match(html, /id="mold-studio-profile-machine-summary"/);
  assert.match(workspace, /profile\?\.activeProfiles\?\.machine\?\.name\s*\|\|\s*profile\?\.activeProfiles\?\.selected\?\.machine/);
  assert.match(css, /\.mold-studio-profile-machine-summary/);
});

test('real installed filament profiles can be reused for model colours without fictitious presets', () => {
  const exporter = read('moldlab-core/src/export/mold-studio-export-230.mjs');
  const workspace = read('moldlab-workspace/mold-studio-workspace.mjs');
  assert.match(exporter, /if \(slots\.length < colors\.length\)\s*\{\s*return colors\.map\(\(color\) => slots\.reduce/);
  assert.match(exporter, /reusesRealProfile/);
  assert.match(workspace, /selectedFilamentValues\[index\] \|\| firstFilament/);
  assert.match(workspace, /at least one|al menos un perfil de filamento real/i);
});

test('native 3MF export can place components on multiple build plates when they do not fit together', () => {
  const exporter = read('moldlab-core/src/export/mold-studio-export-230.mjs');
  assert.match(exporter, /plateIndex \+= 1; nextX = minX; nextY = minY/);
  assert.match(exporter, /slicerPlateVirtualOrigin\(entry\.plateIndex, plateCount/);
  assert.match(exporter, /const plateBlocks = \[\.\.\.plateInstances\.entries\(\)\]/);
  assert.match(exporter, /plateCount: Math\.max\(1, \.\.\.layout\.map/);
});

test('new printer and reusable-profile phrases have seven translations in the central catalogue', () => {
  const translations = read('js/traducciones.js');
  for (const phrase of [
    'Máquina seleccionada',
    'Si hay menos perfiles reales que colores en el modelo, se reutilizará el perfil seleccionado más adecuado. No se inventarán filamentos.',
    'Perfiles reales cargados. El proyecto está listo para exportar; los perfiles disponibles se reutilizan cuando faltan colores independientes.',
    'Selecciona un proceso y al menos un perfil de filamento real. El mismo perfil podrá asignarse a varios colores.',
  ]) {
    const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const match = translations.match(new RegExp(`'${escaped}'\\s*:\\s*(\\[[^\\]]+\\])`));
    assert.ok(match, `missing central translation entry: ${phrase}`);
    assert.equal(JSON.parse(match[1]).length, 7, `translation entry must include seven secondary languages: ${phrase}`);
  }
});

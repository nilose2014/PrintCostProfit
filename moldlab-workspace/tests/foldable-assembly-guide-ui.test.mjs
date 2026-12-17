import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const html = fs.readFileSync(path.join(root, 'moldlab-workspace/index.html'), 'utf8');
const workspace = fs.readFileSync(path.join(root, 'moldlab-workspace/foldable-workspace.mjs'), 'utf8');
const styles = fs.readFileSync(path.join(root, 'moldlab-workspace/workspace.css'), 'utf8');

test('foldable workspace exposes exploded view and part-linked assembly guide controls', () => {
  for (const id of ['foldable-assembly-guide-panel', 'foldable-assembly-step-title', 'foldable-assembly-step-description', 'foldable-assembly-step-progress', 'foldable-assembly-step-parts', 'foldable-assembly-previous', 'foldable-assembly-next', 'foldable-assembly-play', 'foldable-assembly-explode', 'foldable-assembly-home']) {
    assert.match(html, new RegExp(`id="${id}"`), `missing UI element ${id}`);
  }
  assert.match(html, /<option value="exploded" data-ml="Vista explosionada">/);
  assert.match(workspace, /buildFoldableAssemblyGuide\(assembly\)/);
  assert.match(workspace, /createFoldableAssemblyStepTransforms\(assembly, assemblyGuide, assemblyStepIndex\)/);
});

test('assembly sequence animation can be paused and disposed without leaving timers running', () => {
  assert.match(workspace, /function stopAssemblyGuideAnimation\(\)/);
  assert.match(workspace, /function toggleAssemblyGuideAnimation\(\)/);
  assert.match(workspace, /window\.clearTimeout\(assemblyGuideTimer\)/);
  assert.match(workspace, /stopAssemblyGuideAnimation\(\); viewer\?\.dispose/);
  assert.match(workspace, /window\.setTimeout\(advance, 1450\)/);
});

test('explosion is a view-only transformation and the assembly notice is visible', () => {
  assert.match(html, /Vista explosionada: los desplazamientos son solo de visualización/);
  assert.match(workspace, /displayMode === 'exploded'.*createFoldableAssemblyStepTransforms/s);
  assert.match(workspace, /displayMode === 'print'.*visiblePlacements/s);
  assert.match(styles, /\.foldable-assembly-guide-panel/);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { MOLD_STUDIO_WORKSPACE_PHRASES } from '../moldlab-workspace/mold-studio-workspace.mjs';
import { FOLDABLE_WORKSPACE_PHRASES } from '../moldlab-workspace/foldable-workspace.mjs';

const html = fs.readFileSync(new URL('../moldlab-workspace/index.html', import.meta.url), 'utf8');
const workspace = fs.readFileSync(new URL('../moldlab-workspace/workspace.mjs', import.meta.url), 'utf8');
const moduleSource = fs.readFileSync(new URL('../moldlab-workspace/mold-studio-workspace.mjs', import.meta.url), 'utf8');
const translations = fs.readFileSync(new URL('../js/traducciones.js', import.meta.url), 'utf8');
const source = fs.readFileSync(new URL('../moldlab-core/src/advanced/mold-studio-workspace-230.mjs', import.meta.url), 'utf8');

test('Mold Studio is enabled in the independent Workspace and shown as an independent view', () => {
  assert.match(html, /id="open-mold-studio"/);
  assert.match(html, /id="workspace-mold-studio"/);
  assert.match(html, /id="mold-studio-viewer"/);
  assert.match(html, /id="mold-studio-save"/);
  assert.match(html, /id="mold-studio-export-3mf"/);
  assert.match(workspace, /createMoldStudioWorkspace/);
  assert.match(workspace, /MOLD_STUDIO_WORKSPACE_PHRASES/);
  assert.match(workspace, /name !== 'mold-studio'/);
  assert.doesNotMatch(html, /thermoform-engine/i);
});

test('Mold Studio uses the Core worker and SQLite list/data stores, not browser-only persistence', () => {
  assert.match(moduleSource, /mold-studio-workspace\.worker\.mjs/);
  assert.match(moduleSource, /pcp-moldlab-db-request/);
  assert.match(moduleSource, /store: 'lista'/);
  assert.match(moduleSource, /store: 'datos'/);
  assert.match(moduleSource, /moldlab-studio-workspace-1\.0/);
  assert.match(moduleSource, /export-3mf/);
  assert.match(moduleSource, /export-stl-kit/);
  assert.match(source, /buildAutoThermoformingMold210/);
  assert.match(source, /buildScrewBoss/);
  assert.match(source, /buildHingeAssembly/);
});

function translationCount(phrase) {
  const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // The central dictionary historically contains both single- and double-quoted keys.
  const match = translations.match(new RegExp(`^[ \\t]*(?:"${escaped}"|'${escaped}')\\s*:\\s*\\[([^\\]]*)\\]`, 'm'));
  if (!match) return 0;
  return (match[1].match(/(?:^\s*|,\s*)(?:"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')(?=\s*(?:,|$))/g) || []).length;
}

test('all Mold Studio and foldable workspace phrases have seven locale translations', () => {
  const required = new Set([
    ...MOLD_STUDIO_WORKSPACE_PHRASES,
    ...FOLDABLE_WORKSPACE_PHRASES,
  ]);
  const missing = [...required]
    .filter((phrase) => translationCount(phrase) !== 7)
    .map((phrase) => `${phrase}: ${translationCount(phrase)} translations`);
  assert.deepEqual(missing, []);

  const domKeys = new Set([...html.matchAll(/data-ml="([^"]+)"/g)].map((match) => match[1]));
  const missingDom = [...domKeys]
    .filter((phrase) => translationCount(phrase) !== 7)
    .map((phrase) => `${phrase}: ${translationCount(phrase)} translations`);
  assert.deepEqual(missingDom, []);
});

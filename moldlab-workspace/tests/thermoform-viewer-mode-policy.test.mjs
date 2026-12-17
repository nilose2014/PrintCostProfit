import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolveThermoformViewerMode } from '../viewer-mode-policy.mjs';

const workspacePath = new URL('../thermoform-workspace.mjs', import.meta.url);
const source = await readFile(workspacePath, 'utf8');

test('Step 4 opens on the complete sheets, moulds and hardware view once tooling is ready', () => {
  assert.equal(resolveThermoformViewerMode({ toolingReady: true }), 'full');
});

test('Step 4 keeps the formed-part preview until tooling has actually completed', () => {
  assert.equal(resolveThermoformViewerMode({ toolingReady: false }), 'formed');
});

test('the viewer preserves a deliberate user selection across workflow refreshes', () => {
  for (const mode of ['full', 'formed', 'male', 'female', 'pair']) {
    assert.equal(resolveThermoformViewerMode({ toolingReady: true, preferredMode: mode }), mode);
  }
});

test('a stale rear-face selection falls back to the complete project view', () => {
  assert.equal(resolveThermoformViewerMode({ toolingReady: true, preferredMode: 'rear', hasRearFace: false }), 'full');
  assert.equal(resolveThermoformViewerMode({ toolingReady: true, preferredMode: 'rear', hasRearFace: true }), 'rear');
});

test('workspace remembers explicit viewer mode and loads the selected mould preview after refresh', () => {
  assert.match(source, /resolveThermoformViewerMode/);
  assert.match(source, /let preferredViewerMode = null;/);
  assert.match(source, /preferredViewerMode = mode;/);
  assert.match(source, /if \(generationBusy \|\| exportBusy \|\| previewBusy\) viewerModeRefreshQueued = true;/);
  assert.match(source, /function flushQueuedViewerMode\(\)/);
  assert.match(source, /generationBusy = false;[\s\S]{0,150}flushQueuedViewerMode\(\);/);
  assert.match(source, /if \(selectedMode !== 'formed'\) \{/);
  assert.match(source, /mode === 'pair' \|\| mode === 'full'/);
  assert.match(source, /createFullThermoformProjectPreviewObjects/);
  assert.doesNotMatch(source, /viewerMode\.value = 'formed';\s*viewerMode\.onchange/);
});

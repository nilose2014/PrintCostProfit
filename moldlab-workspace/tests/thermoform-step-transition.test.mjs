import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
const workspace = await readFile(new URL('../workspace.mjs', import.meta.url), 'utf8');
const css = await readFile(new URL('../workspace.css', import.meta.url), 'utf8');

test('every thermoform wizard stage has an explicit back action to its previous stage', () => {
  for (const id of ['thermoform-back', 'thermoform-back-machine', 'thermoform-back-settings', 'thermoform-back-hardware']) {
    const match = html.match(new RegExp(`<button[^>]*id="${id}"[^>]*>`));
    assert.ok(match, `missing previous-step button ${id}`);
    assert.match(match[0], /thermoform-step-back/);
  }
  assert.match(workspace, /thermoformStepViews = new Set\(\['thermoform', 'thermoform-machine', 'thermoform-hardware', 'thermoform-result'\]\)/);
  assert.match(workspace, /thermoform-step-entering-forward/);
  assert.match(workspace, /thermoform-step-entering-backward/);
  assert.match(workspace, /new Map\(\[\['thermoform', 0\], \['thermoform-machine', 1\]/);
  assert.match(css, /@keyframes thermoform-step-forward/);
  assert.match(css, /@keyframes thermoform-step-backward/);
  assert.match(css, /prefers-reduced-motion:reduce/);
});

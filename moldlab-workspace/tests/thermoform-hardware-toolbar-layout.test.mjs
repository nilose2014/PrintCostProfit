import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
const css = await readFile(new URL('../workspace.css', import.meta.url), 'utf8');

test('Step 3 places Continue beside Regenerate in the top toolbar', () => {
  const start = html.indexOf('<div class="thermoform-hardware-toolbar-actions">');
  const regenerate = html.indexOf('id="thermoform-regenerate"');
  const continueButton = html.indexOf('id="thermoform-continue-result"');
  assert.ok(start >= 0, 'hardware toolbar action group must exist');
  assert.ok(start < regenerate && regenerate < continueButton, 'both actions must live in the toolbar group in order');
  assert.doesNotMatch(html, /thermoform-hardware-step-actions/);
  assert.match(css, /\.design-toolbar>\.thermoform-hardware-toolbar-actions\{display:flex/);
});

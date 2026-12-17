import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
const css = await readFile(new URL('../workspace.css', import.meta.url), 'utf8');
const workspace = await readFile(new URL('../thermoform-workspace.mjs', import.meta.url), 'utf8');

test('new thermoform projects default to the requested fabrication settings', () => {
  assert.match(html, /id="thermoform-base"[^>]*value="3"/);
  assert.match(html, /id="thermoform-mesh-margin"[^>]*value="4"/);
  assert.match(html, /id="thermoform-draft"[\s\S]*?<option(?=[^>]*value="release-out")(?=[^>]*selected)[^>]*>/);
  assert.match(html, /id="thermoform-draft-angle"[^>]*value="5"/);
  assert.match(workspace, /draftAngleDegrees: finiteInput\(root, 'thermoform-draft-angle', 5\)/);
  assert.match(workspace, /baseMm: finiteInput\(root, 'thermoform-base', 3\)/);
});

test('region actions use horizontal captions and never reserve two narrow checkbox columns', () => {
  assert.match(workspace, /className = 'thermoform-region-actions'/);
  assert.match(workspace, /includeCaption\.textContent = translate\('Incluir región'\)/);
  assert.match(workspace, /mergeCaption\.textContent = translate\('Fusionar'\)/);
  assert.match(css, /\.thermoform-region-actions\{[\s\S]*?display:flex;[\s\S]*?flex-wrap:wrap/);
  assert.match(css, /\.thermoform-region-row\{[\s\S]*?grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
  assert.match(css, /\.thermoform-region-main\{grid-column:1\/-1;\}/);
  assert.doesNotMatch(css, /\.thermoform-region-row\{grid-template-columns:22px 22px/);
});

test('Step 4 defaults to the full project view and explains its contents', () => {
  assert.match(html, /option(?=[^>]*value="full")(?=[^>]*selected)[^>]*>Vista completa: láminas, matrices y herrajes/);
  assert.match(workspace, /createFullThermoformProjectPreviewObjects\(\{ sheets, male, female \}\)/);
});


test('manual thermoform does not create four detachable alignment blocks unless the user enables them', () => {
  assert.match(html, /id="thermoform-pins" type="checkbox"(?! checked)/);
  assert.match(workspace, /alignmentPins: booleanInput\(root, 'thermoform-pins', false\)/);
  assert.match(html, /Activa esta opción solo si necesitas pasadores desmontables/);
});

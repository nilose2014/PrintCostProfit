const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'moldlab-workspace/index.html'), 'utf8');
const workspace = fs.readFileSync(path.join(root, 'moldlab-workspace/workspace.mjs'), 'utf8');

test('foldable designs are disabled and clearly marked as under construction', () => {
  const card = html.match(/<article class="tool-card tool-card-pending">[\s\S]*?<\/article>/)?.[0] || '';
  assert.ok(card);
  assert.match(card, /Diseños plegables/);
  assert.match(card, /EN CONSTRUCCIÓN/);
  assert.match(card, /id="open-foldable"[^>]*disabled[^>]*aria-disabled="true"/);
  assert.doesNotMatch(card, /state-ready/);
  assert.doesNotMatch(workspace, /createFoldableWorkspace\(/);
  assert.match(workspace, /if \(name === 'foldable'\) name = 'home';/, 'legacy navigation requests must return to the home view while the tool is under construction');
});

test('2D home card describes printable product templates and custom designs', () => {
  assert.match(html, /Crea tus llaveros, marcapáginas, tarjetas, placas personalizadas/);
});

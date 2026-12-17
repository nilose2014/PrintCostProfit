import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const [html, workspace, moduleSource, css] = await Promise.all([
  readFile(new URL('../moldlab-workspace/index.html', import.meta.url), 'utf8'),
  readFile(new URL('../moldlab-workspace/workspace.mjs', import.meta.url), 'utf8'),
  readFile(new URL('../moldlab-workspace/mold-studio-workspace.mjs', import.meta.url), 'utf8'),
  readFile(new URL('../moldlab-workspace/workspace.css', import.meta.url), 'utf8'),
]);
test('MoldLab home exposes a model library and refreshes it when returning home', () => {
  assert.match(html, /id="moldlab-home-library-list"/);
  assert.match(html, /id="moldlab-home-thermoform-library-list"/);
  assert.match(html, /Biblioteca de modelos/);
  assert.match(workspace, /moldStudioWorkspace\?\.refreshSaved\('moldlab-home-library-list'\)/);
  assert.match(workspace, /moldlab-home-library-refresh/);
  assert.match(workspace, /refreshSavedWorks\('moldlab-home-thermoform-library-list'\)/);
});
test('Mold Studio library cards persist thumbnails and open saved projects', () => {
  assert.match(moduleSource, /function makeSavedWorkThumbnail/);
  assert.match(moduleSource, /renderSavedWorkThumbnailFromGeometry\(saved, translate\)/);
  assert.match(moduleSource, /function renderSavedWorkCard\(work\)/);
  assert.match(moduleSource, /thumbnailDataUrl/);
  assert.match(moduleSource, /open\.addEventListener\('click', \(\) => loadSaved\(work\.id\)\)/);
  assert.match(css, /\.mold-studio-home-library-list/);
});

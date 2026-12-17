import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const moduleSource = await readFile(path.join(root, 'moldlab-workspace/thermoform-workspace.mjs'), 'utf8');
const html = await readFile(path.join(root, 'moldlab-workspace/index.html'), 'utf8');
const css = await readFile(path.join(root, 'moldlab-workspace/workspace.css'), 'utf8');
const translations = await readFile(path.join(root, 'js/traducciones.js'), 'utf8');

test('thermoform library renders visual cards with thumbnails and model metadata', () => {
  assert.match(moduleSource, /function renderSavedWorkCard\(work\)/);
  assert.match(moduleSource, /thermoform-library-thumb/);
  assert.match(moduleSource, /work\.thumbnailDataUrl \|\| makeSavedWorkThumbnail/);
  assert.match(moduleSource, /Abrir modelo/);
  assert.match(html, /Biblioteca de modelos/);
  assert.match(css, /\.thermoform-library-card/);
});

test('new saved thermoform projects persist an image thumbnail in both library metadata and project data', () => {
  assert.match(moduleSource, /function makeSavedWorkThumbnail/);
  assert.match(moduleSource, /const thumbnailDataUrl = makeSavedWorkThumbnail\(analysis, source\)/);
  assert.match(moduleSource, /thumbnailDataUrl, analysis, originalAnalysis/);
  assert.match(moduleSource, /thumbnailDataUrl \}/);
});

test('older saved projects without thumbnails rebuild a preview from saved contours and palette', () => {
  assert.match(moduleSource, /savedAnalysis\?\.regions/);
  assert.match(moduleSource, /contoursPixel/);
  assert.match(moduleSource, /saved\?\.analysis/);
  assert.match(moduleSource, /store: 'lista', id: work\.id/);
  assert.match(moduleSource, /store: 'datos', id: work\.id/);
  assert.match(moduleSource, /upgradedProject = saved \? \{ \.\.\.saved, thumbnailDataUrl/);
});

test('all new library labels are included in translations', () => {
  for (const phrase of ['Biblioteca de modelos', 'Vista previa del modelo guardado', 'Actualizado', 'Regiones', 'Colores', 'Abrir modelo']) {
    assert.ok(moduleSource.includes(`'${phrase}'`), `missing phrase handshake: ${phrase}`);
    assert.ok(translations.includes(`"${phrase}"`), `missing dictionary entry: ${phrase}`);
  }
});

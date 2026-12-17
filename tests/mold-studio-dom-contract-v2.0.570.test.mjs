import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const moduleSource = await readFile(path.join(root, 'moldlab-workspace/mold-studio-workspace.mjs'), 'utf8');
const html = await readFile(path.join(root, 'moldlab-workspace/index.html'), 'utf8');
const translations = await readFile(path.join(root, 'js/traducciones.js'), 'utf8');

test('Mold Studio module only writes to DOM elements present in its workspace HTML', () => {
  const ids = [...moduleSource.matchAll(/\$\('([^']+)'/g)].map((match) => match[1]);
  const missing = [...new Set(ids)].filter((id) => !new RegExp(`\\bid=[\"']${id}[\"']`).test(html));
  assert.deepEqual(missing, [], `Missing Mold Studio DOM elements: ${missing.join(', ')}`);
});

test('Mold Studio preview and export state elements exist in the workspace HTML', () => {
  for (const id of ['mold-studio-project-description', 'mold-studio-export-state', 'mold-studio-fit-view']) assert.match(html, new RegExp(`\\bid=[\"']${id}[\"']`));
});

test('Mold Studio does not reference the removed part-count element', () => {
  assert.doesNotMatch(moduleSource, /mold-studio-part-count/);
});

test('new Mold Studio controls and status messages are included in the translation handshake and dictionary', () => {
  for (const phrase of ['Ajustar vista', 'Genera la geometría para identificar el proyecto.', 'Genera la geometría para habilitar las descargas.', 'Proyecto listo: puedes descargar el 3MF o el kit STL.', 'Has cambiado parámetros. Pulsa Regenerar proyecto antes de descargar.', 'Generando geometría…', 'La exportación no ha devuelto un archivo válido.']) {
    assert.ok(moduleSource.includes(`'${phrase}'`), `missing translation handshake phrase: ${phrase}`);
    assert.ok(translations.includes(`"${phrase}"`), `missing translated dictionary entry: ${phrase}`);
  }
});

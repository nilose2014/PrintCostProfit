import test from 'node:test';
import assert from 'node:assert/strict';
import { CONTROLES, FRASES_GENERADOR, VentanaGenerador, pintarCapas, svgDeGenerador, miniaturaGenerador, ponerEstilo } from '../src/editor/pattern-generator-ui.mjs?build=2.0.664';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

test('PCP pattern window exposes the stable UI contract without touching the DOM at import time', () => {
  assert.deepEqual(Object.keys(CONTROLES), ['figura', 'fondo', 'nombre', 'forma']);
  assert.equal(typeof VentanaGenerador, 'function');
  assert.equal(typeof pintarCapas, 'function');
  assert.equal(typeof svgDeGenerador, 'function');
  assert.equal(typeof miniaturaGenerador, 'function');
  assert.equal(typeof ponerEstilo, 'function');
});

test('pattern control definitions retain the visible parameter keys used by translations', () => {
  const keys = Object.values(CONTROLES).flat().map((entry) => entry.k);
  for (const required of ['gen', 'estilo', 'ramas', 'ramitas', 'largo', 'ang', 'anillos', 'fcant', 'famp', 'fpicos', 'gros', 'fondo', 'fesc', 'fgros', 'nombre', 'npos', 'ntam', 'nfondo', 'ncinta', 'tam', 'forma', 'modo', 'aro']) {
    assert.ok(keys.includes(required), `missing translated control ${required}`);
  }
});


test('all generator UI phrases are present in the central eight-language dictionary and requested by Workspace', async () => {
  const source = await readFile(path.join(root, 'js/traducciones.js'), 'utf8');
  const workspace = await readFile(path.join(root, 'moldlab-workspace/workspace.mjs'), 'utf8');
  assert.ok(workspace.includes('...FRASES_GENERADOR'), 'Workspace must request the generator phrases from the parent');
  for (const phrase of FRASES_GENERADOR) {
    const escaped = JSON.stringify(phrase).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const match = source.match(new RegExp(`^\\s*${escaped}: \\[([^\\]]+)\\],?$`, 'm'));
    assert.ok(match, `missing translation phrase: ${phrase}`);
    const locales = JSON.parse(`[${match[1]}]`);
    assert.equal(locales.length, 7, `phrase must have translations for all seven non-Spanish languages: ${phrase}`);
    assert.ok(locales.every((value) => typeof value === 'string' && value.trim()), `empty translation for: ${phrase}`);
  }
});

test('pattern UI sends Spanish phrases through the host translator and substitutes error values', () => {
  const ui = new VentanaGenerador({}, { translate: (phrase) => `localized:${phrase}` });
  assert.equal(ui.tr('titulo'), 'localized:Generador de patrones');
  assert.equal(ui.tr('error', { error: 'geometry failure' }), 'localized:No se pudo generar la vista previa: geometry failure');
});

test('pattern UI creates a valid SVG download model and cached thumbnail', () => {
  const settings = { gen: 'mandala', nombre: '', tam: 70 };
  const colours = { fondo: '#123456', figura: '#ffffff', patron: '#abcdef' };
  const { s, elementos, res } = svgDeGenerador(settings, colours);
  assert.ok(s.texto.startsWith('<?xml') || s.texto.startsWith('<svg'));
  assert.match(s.texto, /<svg[\s>]/);
  assert.ok(elementos.length > 0);
  assert.ok(res.capas.length > 0);
  const thumbnail = miniaturaGenerador('pattern-ui-2.0.583', settings, colours);
  assert.ok(thumbnail.startsWith('data:image/svg+xml;charset=utf-8,'));
  assert.ok(decodeURIComponent(thumbnail.split(',')[1]).includes('<svg'));
});

'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const calculation = read('moldlab-workspace/termoformado/calculo.js');
const parserPath = path.join(root, 'moldlab-core/src/vector/svg-import.mjs');
const parser = read('moldlab-core/src/vector/svg-import.mjs');
const translations = read('js/traducciones.js');
const childFallback = read('moldlab-workspace/editor/idioma-map.js');
assert.ok(fs.existsSync(parserPath));
assert.ok(calculation.includes("from '../../moldlab-core/src/vector/svg-import.mjs?build=2.0.322'"));
assert.ok(!calculation.includes("from './motor/svg.js'"));
assert.ok(!fs.existsSync(path.join(root, 'moldlab-workspace/termoformado/motor/svg.js')));
assert.ok(parser.includes('export function readThermoformSvg'));
for (const phrase of [
  'El SVG contiene texto editable; conviértelo a trazado antes de importarlo.',
  'El SVG contiene imágenes incrustadas; impórtalas como imagen independiente.',
  'El SVG contiene referencias <use>; convierte los clones en geometría antes de importarlo.',
  'Se han ignorado trazos sin relleno; conviértelos en formas rellenas antes de importar.',
  'El SVG utiliza degradados o patrones; se aplicará un color neutro que podrás ajustar después.',
  'Una polilínea abierta se ha cerrado para poder utilizarla como región.',
]) {
  assert.ok(translations.includes(JSON.stringify(phrase)), `Missing central translation: ${phrase}`);
  assert.ok(childFallback.includes(`FALLBACK['${phrase}']`), `Missing child fallback phrase: ${phrase}`);
}
assert.ok(read('VERSION').trim() === '2.0.322');
assert.ok(JSON.parse(read('package.json')).version === '2.0.322');
console.log('PASS: SVG parser is Core-owned, legacy parser removed from runtime, and all new messages are translated/registered.');

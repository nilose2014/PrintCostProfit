'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const motor = read('moldlab-workspace/termoformado/motor/facil.js');
const guide = read('moldlab-workspace/termoformado/facil/facil.js');
const editor = read('moldlab-core/src/editor/design-editor-controller.mjs');
const env = read('moldlab-workspace/termoformado/entorno.js');
const html = read('moldlab-workspace/index.html');
const map = read('moldlab-workspace/editor/idioma-map.js');
const dict = read('js/traducciones.js');
const exportCode = read('moldlab-core/src/export/professional-3mf.mjs');
const host = read('Print_Cost_Profit.html');
const pkg = JSON.parse(read('package.json'));

assert.match(motor, /export const MAX_FACIL\s*=\s*8\b/, 'El asistente debe admitir ocho canales de color');
assert.match(editor, /export const MAX_PRINCIPIANTE\s*=\s*8\b/, 'El editor 2D debe admitir ocho colores en guiado');
assert.match(editor, /tf\.d2\.colours\.limit/);
assert.match(editor, /tf\.d2\.colours\.complete/);
assert.match(editor, /this\.translate\('tf\.d2\.colours\.limit'/, 'Los avisos del editor deben solicitar claves traducibles al host');
assert.match(env, /new EditorDiseno2D\(this, \{ ponerDeslizador, translate: t \}\)/, 'PCP debe inyectar el sistema central de traducciones en el editor Core');

for (const action of [
  "t.op.modo = 'altura'", "t.op.apilado = 'filamento'", "t.op.apilado = 'multicolor'",
  "seleccionarMetodoMulticolor(modo)", "['plana'", "'altura'",
  "_cambiarOpcionLamina('grosor'", "_cambiarOpcionLamina('zonas'",
  "_cambiarColorBase", "_cambiarAlturaImpresion"
]) assert.ok(guide.includes(action), `Falta acción de impresión: ${action}`);

for (const key of [
  'tf.w.print.monochrome', 'tf.w.print.multicolor', 'tf.w.print.multicolor-method',
  'tf.w.print.colour-heights', 'tf.w.print.sheet-settings', 'tf.w.print.channels-used',
  'tf.d2.colours.limit', 'tf.d2.colours.complete'
]) assert.ok(map.includes(`FALLBACK['${key}']`), `Falta fallback de idioma: ${key}`);

for (const spanish of [
  'Impresora monocolor', 'Impresora multicolor',
  'Hasta 8 canales de filamento. Cada color se asigna a un canal independiente.',
  'Cada región conserva su color y se exporta como una parte asignada a un canal. El laminador gestiona los cambios sin pausas manuales.',
  'Canales necesarios: {n} de 8',
  'El asistente admite hasta {max} colores; ahora hay {n}.',
  'El diseño contiene {n} colores. Puedes ajustar su distribución en las opciones de impresión.'
]) {
  const marker = `'${spanish}':['`;
  assert.ok(dict.includes(marker), `Falta traducción central en ocho idiomas: ${spanish}`);
  const start = dict.indexOf(marker) + marker.length;
  const end = dict.indexOf(']', start);
  assert.ok(end > start, `Bloque de traducción incompleto: ${spanish}`);
  const values = [...dict.slice(start, end).matchAll(/','/g)];
  assert.equal(values.length + 1, 7, `Se esperan siete traducciones adicionales para: ${spanish}`);
}

assert.match(guide, /click: \(\) => this\.seleccionarImpresora\(tipo\)/, 'Las tarjetas de impresora deben llamar al selector real');
assert.match(guide, /tarjetaImpresora\('monocolor'/, 'Debe mostrarse la opción de impresora monocolor');
assert.match(guide, /tarjetaImpresora\('multicolor'/, 'Debe mostrarse la opción de impresora multicolor');
assert.match(guide, /seleccionarImpresora\(tipo\) \{[\s\S]*if \(tipo === 'monocolor'\)[\s\S]*t\.op\.apilado = 'filamento'[\s\S]*else \{[\s\S]*t\.op\.apilado = 'multicolor'/, 'Cada tipo de impresora debe configurar el modo del motor correspondiente');
assert.match(guide, /const PASOS = \(\) => \[.*tf\.w\.nav\.sheet.*\]/, 'El asistente debe exponer la etapa de impresión y lámina');
assert.match(guide, /else if \(n === 3\)[\s\S]*this\.ir\(4\)/, 'La etapa de relieve debe abrir la configuración de impresión');
assert.match(guide, /else if \(n === 4\)[\s\S]*this\.ir\(5\)/, 'La configuración de impresión debe preceder a matrices y entrega');
assert.match(env, /if \(etapa === 'sheet'\) return this\.facil\.ir\(4\)/, 'La fase de impresión debe ser accesible desde la navegación del anfitrión');
assert.match(exportCode, /metadata key="extruder" value="\$\{primaryFilament\}"/, 'Cada parte de color del 3MF debe asignarse a su extrusor');
assert.match(exportCode, /function filamentIndexMap\(/, 'El exportador Core debe construir un mapa de filamentos por color');
assert.match(exportCode, /indexFor\(part\.color\)/, 'La exportación multicolor debe conservar la asignación de color/canal');
assert.match(host, /traducciones\.js\?b=20261130-297/);
assert.equal(read('VERSION').trim(), '2.0.361');
assert.equal(read('BUILD_ID').trim(), '2.0.361');
assert.equal(pkg.version, '2.0.361');
assert.equal(JSON.parse(read('package-lock.json')).version, '2.0.317');
console.log('PASS: guided mono/multicolour printing stage, eight independent colour channels, 3MF extruder assignment and eight-language translations.');

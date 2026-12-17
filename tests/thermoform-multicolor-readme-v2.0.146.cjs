'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const source = read('moldlab-workspace/termoformado/entorno.js');

function extractFunction(name) {
  const start = source.indexOf(`function ${name}(`);
  assert.ok(start >= 0, `Missing ${name}()`);
  const end = source.indexOf('\n}\n', start);
  assert.ok(end > start, `Could not isolate ${name}()`);
  return source.slice(start, end + 2);
}

const requierePausasFilamento = new Function(
  `${extractFunction('requierePausasFilamento')}; return requierePausasFilamento;`
)();
const leeme = new Function(
  'requierePausasFilamento',
  `${extractFunction('leeme')}; return leeme;`
)(requierePausasFilamento);

assert.equal(requierePausasFilamento({ modo: 'altura', apilado: 'filamento' }), true,
  'Single-nozzle height mode must require filament changes');
assert.equal(requierePausasFilamento({ modo: 'altura', apilado: 'multicolor' }), false,
  'Multicolor height mode must not require pauses');
assert.equal(requierePausasFilamento({ modo: 'plana', apilado: 'filamento' }), false,
  'Flat multicolor mode must not require pauses');

function readme(mode, stack) {
  return leeme({
    op: {
      modo: mode,
      apilado: stack,
      grosor: 0.8,
      molde: { motor: 'rejilla', pines: 'ninguno', respiraderos: false },
      accesorios: [],
      atras: null,
    },
    fuente: { nombre: 'pieza-prueba' },
  }, {
    medidas: { ancho: 100, alto: 67 },
    comprobaciones: [],
    avisos: [],
  });
}

const singleNozzle = readme('altura', 'filamento');
const multicolorHeight = readme('altura', 'multicolor');
const flatMulticolor = readme('plana', 'filamento');
assert.match(singleNozzle, /Pausa y cambio/);
assert.match(singleNozzle, /cambios-de-filamento\.txt/);
assert.match(singleNozzle, /ya están programados en la placa/);
assert.match(multicolorHeight, /Impresora multicolor \+ alturas/);
assert.match(multicolorHeight, /No hacen falta pausas ni cambios manuales/);
assert.doesNotMatch(multicolorHeight, /cambios-de-filamento\.txt/);
assert.match(flatMulticolor, /Plana multicolor/);
assert.match(flatMulticolor, /No hacen falta pausas manuales/);
assert.doesNotMatch(flatMulticolor, /cambios-de-filamento\.txt/);

assert.match(source, /requierePausasFilamento\(this\.op\).*cambios-de-filamento\.txt/,
  'The filament-change guide must only be included for the pause-and-change mode');
assert.match(source, /requierePausasFilamento\(this\.op\).*cambios-de-filamento-atras\.txt/,
  'The rear guide must only be included for the pause-and-change mode');
assert.match(source, /function requierePausasFilamento\(op\)\s*\{\s*return op\?\.modo === 'altura' && op\?\.apilado !== 'multicolor';/);
console.log('PASS: LEEME and exported filament-change guides distinguish single-nozzle and multicolor modes.');

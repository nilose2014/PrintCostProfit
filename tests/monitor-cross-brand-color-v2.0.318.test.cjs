const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const utils = require('../js/monitor-u1-utils.js');

function loadColorUtils() {
  const sandbox = { window: {}, document: undefined, console };
  vm.runInNewContext(read('js/utilidades-color.js'), sandbox, { filename: 'utilidades-color.js' });
  return sandbox.window.PCPColorUtils;
}

test('una bobina PETG compatible de otra marca es válida para el material y color del canal', () => {
  const spools = [{ id: 'filamentor-petg', brand: 'Filamentor', material: 'PETG-HF', hex: '#FFFFFF', colorName: 'blanco', remaining: 600, initial: 1000, price: '21,50' }];
  const result = utils.resolveSpoolForCost({ material: 'Creality PETG HF', color: '#FFFFFF', grams: 42 }, spools);
  assert.equal(result.ready, true);
  assert.equal(result.autoAssigned, true);
  assert.equal(result.spool.id, 'filamentor-petg');
});

test('la asignación por canal guardada como pendiente se recupera con una única fila de consumo aunque no haya canal en G-code', () => {
  const spools = [{ id: 'chosen-other-brand', brand: 'Generic', material: 'PETG-HF', hex: '#FC9DA9', colorName: 'rojo claro', remaining: 700, initial: 1000, price: 18 }];
  const items = [{ material: 'Creality PETG HF', color: '#FC9DA9', grams: 33 }];
  const pending = { '1B': { spoolId: 'chosen-other-brand', material: 'PETG-HF', color: '#FC9DA9', channel: '1B', createdAt: 1000 } };
  const result = utils.applyPendingAssignments(items, spools, pending, 2000);
  assert.equal(result.applied, 1);
  assert.equal(items[0].spoolId, 'chosen-other-brand');
  assert.equal(items[0].spoolIndex, 0);
  assert.deepEqual(Object.keys(result.pending), []);
});

test('si hay varias bobinas exactas con precio no se selecciona una marca arbitrariamente', () => {
  const spools = [
    { id: 'a', brand: 'Creality', material: 'PETG', hex: '#FFFFFF', remaining: 500, initial: 1000, price: 20 },
    { id: 'b', brand: 'Filamentor', material: 'PETG', hex: '#FFFFFF', remaining: 500, initial: 1000, price: 22 }
  ];
  const result = utils.resolveSpoolForCost({ material: 'PETG', color: '#FFFFFF', grams: 10 }, spools);
  assert.equal(result.ready, false);
  assert.equal(result.reason, 'unassigned');
  assert.equal(result.alternatives.length, 2);
});

test('una asignación guardada pero incompatible en material o color no oculta una alternativa válida', () => {
  const spools = [
    { id: 'wrong', brand: 'A', material: 'PLA', hex: '#000000', remaining: 500, initial: 1000, price: 20 },
    { id: 'valid', brand: 'B', material: 'PETG', hex: '#FFFFFF', remaining: 500, initial: 1000, price: 21 }
  ];
  const result = utils.resolveSpoolForCost({ material: 'PETG', color: '#FFFFFF', grams: 10, spoolId: 'wrong' }, spools);
  assert.equal(result.ready, true);
  assert.equal(result.spool.id, 'valid');
  assert.equal(result.autoAssigned, true);
});

test('si el G-code no informa el color, solo se asigna automáticamente una única fila del material', () => {
  const unique = [{ material: 'PETG', grams: 12 }];
  assert.deepEqual(utils.findFilamentMatches(unique, { channel: '1A', material: 'Creality PETG', color: '#FFFFFF' }), [0]);
  const ambiguous = [{ material: 'PETG', grams: 12 }, { material: 'PETG', grams: 15 }];
  assert.deepEqual(utils.findFilamentMatches(ambiguous, { material: 'Creality PETG', color: '#FFFFFF' }), []);
});


test('la selección por canal no se reparte entre varias líneas G-code idénticas sin identificador de canal', () => {
  const items = [
    { material: 'PETG', color: '#FFFFFF', grams: 20 },
    { material: 'Creality PETG', color: '#FFFFFF', grams: 15 }
  ];
  assert.deepEqual(utils.findFilamentMatches(items, { channel: '1A', material: 'PETG', color: '#FFFFFF' }), []);
});

test('un HEX blanco antiguo no prevalece sobre el nombre descriptivo cromático de la bobina', () => {
  const colors = loadColorUtils();
  assert.equal(colors.resolveSpoolColor({ hex: '#FFFFFF', colorName: 'verde intenso' }), '#008000');
  assert.equal(colors.resolveSpoolColor({ hex: '#FFFFFF', colorName: 'azul oscuro' }), '#00008B');
  assert.equal(colors.resolveSpoolColor({ hex: '#FFFFFF', colorName: 'negro' }), '#000000');
  assert.equal(colors.resolveSpoolColor({ hex: '#FFFFFF', colorName: 'gris oscuro' }), '#404040');
});


test('el resolvedor del monitor también corrige HEX neutros heredados de negro, blanco y grises', () => {
  assert.equal(utils.spoolColorHex({ hex: '#FFFFFF', colorName: 'negro' }), '#000000');
  assert.equal(utils.spoolColorHex({ hex: '#000000', colorName: 'blanco' }), '#FFFFFF');
  assert.equal(utils.spoolColorHex({ hex: '#FFFFFF', colorName: 'gris oscuro' }), '#404040');
});

test('el nombre descriptivo de la bobina recupera el color cuando falta colorName', () => {
  const colors = loadColorUtils();
  assert.equal(colors.resolveSpoolColor({ hex: '#FFFFFF', name: 'PETG de verde intenso' }), '#008000');
  assert.equal(utils.spoolColorHex({ hex: '#FFFFFF', name: 'PETG de azul oscuro' }), '#00008B');
});

test('un HEX coherente con el nombre se conserva y no se reemplaza por un color aproximado', () => {
  const colors = loadColorUtils();
  assert.equal(colors.resolveSpoolColor({ hex: '#0064B4', colorName: 'azul oscuro' }), '#0064B4');
  assert.equal(colors.resolveSpoolColor({ hex: '#008000', colorName: 'verde intenso' }), '#008000');
});

test('las tarjetas y el monitor usan el resolvedor canónico de color', () => {
  const inventory = read('js/calculo-costes-y-presupuestos.js');
  const monitor = read('js/monitor-u1-interfaz.js');
  assert.match(inventory, /resolveSpoolColor\?\.\(s\)/);
  assert.match(inventory, /resolveSpoolColor\?\.\(z\)/);
  assert.match(monitor, /spoolColorHex\?\.\(x\.spool\)/);
  assert.match(monitor, /u1ApplyPendingLiveSpoolAssignments\(job\.items,spools,printerEndpoint\)/);
});

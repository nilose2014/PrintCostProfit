const test = require('node:test');
const assert = require('node:assert/strict');
const utils = require('../js/monitor-u1-utils.js');

test('una selección explícita de canal vincula una fila única del material aunque el HEX del G-code difiera', () => {
  const spools = [{ id: 'slot-1a', brand: 'Creality', material: 'PETG', hex: '#FFFFFF', colorName: 'blanco', initial: 1000, remaining: 900, price: 18 }];
  const items = [{ material: 'Creality PETG', color: '#F2F2F2', grams: 20 }];
  const pending = { '1': { spoolId: 'slot-1a', material: 'PETG', color: '#FFFFFF', channel: '1', createdAt: 1000 } };
  const result = utils.applyPendingAssignments(items, spools, pending, 2000);
  assert.equal(result.applied, 1);
  assert.equal(items[0].spoolId, 'slot-1a');
  assert.equal(items[0].channel, '1');
  assert.equal(items[0].alternateSpoolSelected, true);
  assert.deepEqual(Object.keys(result.pending), []);
});

test('no asigna por material solamente si el canal seleccionado tiene varias filas candidatas', () => {
  const spools = [{ id: 'slot-1a', material: 'PETG', hex: '#FFFFFF', initial: 1000, remaining: 900, price: 18 }];
  const items = [{ material: 'PETG', color: '#F2F2F2', grams: 20 }, { material: 'PETG', color: '#F2F2F2', grams: 30 }];
  const pending = { '1': { spoolId: 'slot-1a', material: 'PETG', color: '#FFFFFF', channel: '1', createdAt: 1000 } };
  const result = utils.applyPendingAssignments(items, spools, pending, 2000);
  assert.equal(result.applied, 0);
  assert.equal(items.some(item => item.spoolId), false);
});

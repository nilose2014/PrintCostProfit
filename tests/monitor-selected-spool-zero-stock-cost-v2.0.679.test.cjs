'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const utils = require('../js/monitor-u1-utils.js');

test('una bobina explícitamente seleccionada se valora aunque el inventario indique cero gramos restantes', () => {
  const spools = [{
    id: 'petg-red', material: 'PETG', brand: 'Marca propia', colorName: 'rojo', hex: '#C52C18',
    initial: '1.000 g', remaining: 0, remainingBySpool: [0], quantity: 1, price: '24,90 €'
  }];
  const item = {
    material: 'PETG', color: '#C52C18', grams: 30, channel: '1',
    spoolIndex: 0, spoolId: 'petg-red', selectedSpoolId: 'petg-red', alternateSpoolSelected: true
  };

  const normalResolution = utils.resolveSpoolForCost(item, spools);
  assert.equal(normalResolution.ready, false);
  assert.equal(normalResolution.reason, 'stock');

  const accountingResolution = utils.resolveSpoolForCost(item, spools, { allowExplicitEmptyStock: true });
  assert.equal(accountingResolution.ready, true);
  assert.equal(accountingResolution.autoAssigned, false);
  assert.equal(accountingResolution.spool.id, 'petg-red');
  assert.equal(accountingResolution.stockGrams, 0);
  assert.equal(accountingResolution.stockSufficient, false);
  assert.equal(utils.spoolPurchasePrice(accountingResolution.spool), 24.9);
  assert.equal(utils.spoolInitialGrams(accountingResolution.spool), 1000);
  assert.equal(utils.calculateFilamentCost([item], spools).total, 0.747);
});


test('una bobina guardada por spoolIndex sin spoolId estable también conserva la selección del canal', () => {
  const spools = [{
    material: 'PETG', brand: 'Marca propia', colorName: 'rojo', hex: '#C52C18',
    initial: '1.000 g', remaining: 0, remainingBySpool: [0], quantity: 1, price: '24,90 €'
  }];
  const item = { material: 'PETG', color: '#C52C18', grams: 30, channel: '1', spoolIndex: 0 };
  const result = utils.resolveSpoolForCost(item, spools, { allowExplicitEmptyStock: true });
  assert.equal(result.ready, true);
  assert.equal(result.index, 0);
  assert.equal(result.spool, spools[0]);
  assert.equal(result.stockGrams, 0);
  assert.equal(utils.spoolPurchasePrice(result.spool), 24.9);
  assert.equal(utils.spoolInitialGrams(result.spool), 1000);
});

test('un spoolIndex con material o color incompatible no se acepta como selección estable', () => {
  const spools = [{ id: 'black', material: 'PETG', colorName: 'negro', hex: '#000000', initial: 1000, remaining: 0, price: 20 }];
  const item = { material: 'PETG', color: '#C52C18', grams: 30, spoolIndex: 0 };
  const result = utils.resolveSpoolForCost(item, spools, { allowExplicitEmptyStock: true, maxHueDifference: 10 });
  assert.equal(result.ready, false);
  assert.equal(result.reason, 'stock');
});

test('la excepción de stock cero no permite asignar automáticamente bobinas agotadas', () => {
  const spools = [{ id: 'empty', material: 'PETG', colorName: 'rojo', hex: '#C52C18', initial: 1000, remaining: 0, price: 20 }];
  const unassigned = { material: 'PETG', color: '#C52C18', grams: 30 };
  const result = utils.resolveSpoolForCost(unassigned, spools, { allowExplicitEmptyStock: true });
  assert.equal(result.ready, false);
  assert.equal(result.reason, 'unassigned');
});

test('una bobina seleccionada sin precio sigue marcándose como precio ausente aunque tenga stock cero', () => {
  const spools = [{ id: 'no-price', material: 'PETG', colorName: 'rojo', hex: '#C52C18', initial: 1000, remaining: 0, price: 0 }];
  const selected = { material: 'PETG', color: '#C52C18', grams: 30, spoolId: 'no-price', selectedSpoolId: 'no-price', alternateSpoolSelected: true };
  const result = utils.resolveSpoolForCost(selected, spools, { allowExplicitEmptyStock: true });
  assert.equal(result.ready, false);
  assert.equal(result.reason, 'price');
});

test('el registro contable activa la valoración de bobinas explícitamente seleccionadas aunque tengan stock cero', () => {
  const monitor = read('js/monitor-u1-interfaz.js');
  assert.match(monitor, /resolveSpoolForCost\?\.\(it,spools,\{maxHueDifference:job\.printerAdapter==='bambu-lan'\?10:18,maxNeutralValueDifference:0\.08,allowExplicitEmptyStock:true\}\)/);
});

test('las cuatro bobinas AMS ya seleccionadas con precio se valoran aunque su saldo sea cero', () => {
  const colours = ['#C52C18', '#D5B6A4', '#F6DA5A', '#000000'];
  const spools = colours.map((hex, index) => ({
    id: `ams-${index + 1}`, material: 'PETG', colorName: `color ${index + 1}`, hex,
    initial: 1000, remaining: 0, remainingBySpool: [0], quantity: 1, price: 20 + index
  }));
  const items = colours.map((hex, index) => ({
    extruder: index + 1, material: 'PETG', color: hex, grams: 12 + index,
    spoolId: spools[index].id, selectedSpoolId: spools[index].id, spoolIndex: index
  }));
  const assigned = utils.applyChannelAssignments(items, spools, Object.fromEntries(spools.map((spool, index) => [String(index + 1), spool.id])));
  assert.equal(assigned, 4);
  assert.deepEqual(items.map(item => item.alternateSpoolSelected), [true, true, true, true]);
  const results = items.map(item => utils.resolveSpoolForCost(item, spools, { allowExplicitEmptyStock: true }));
  assert.deepEqual(results.map(result => result.ready), [true, true, true, true]);
  assert.deepEqual(results.map(result => result.stockGrams), [0, 0, 0, 0]);
});

test('una asignación física manual AMS conserva la valoración con saldo cero aunque el ID estable aún no exista', () => {
  const spools = [{ material: 'PETG', colorName: 'rojo', hex: '#C52C18', initial: 1000, remaining: 0, price: 25 }];
  const item = { material: 'PETG', color: '#C52C18', grams: 20, spoolIndex: 0, physicalSpoolSlot: '1', physicalSpoolManual: true };
  const result = utils.resolveSpoolForCost(item, spools, { allowExplicitEmptyStock: true });
  assert.equal(result.ready, true);
  assert.equal(result.spool, spools[0]);
  assert.equal(result.stockGrams, 0);
  assert.equal(utils.calculateFilamentCost([item], spools).total, 0.5);
});

test('la reconstrucción de filas del G-code conserva la asignación física manual del trabajo activo', () => {
  const monitor = read('js/monitor-u1-interfaz.js');
  assert.match(monitor, /const prior=old\.items\.filter\(\(x,index\)=>Number\(x\.filamentIndex\?\?index\)===filamentIndex\)/);
  assert.match(monitor, /physicalSpoolSlot:priorRow\?\.physicalSpoolSlot\|\|''/);
  assert.match(monitor, /physicalSpoolSource:priorRow\?\.physicalSpoolSource\|\|''/);
  assert.match(monitor, /physicalSpoolManual:priorRow\?\.physicalSpoolManual===true/);
});

test('el porcentaje RFID no sustituye ni modifica los gramos restantes guardados en el inventario', () => {
  const spool = { initial: 1000, remaining: 425, remainingPercent: 0, price: 22 };
  assert.equal(utils.spoolRemaining(spool), 425);
  assert.equal(utils.spoolPurchasePrice(spool), 22);
});

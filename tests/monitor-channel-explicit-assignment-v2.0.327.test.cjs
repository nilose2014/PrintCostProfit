const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const utils = require('../js/monitor-u1-utils.js');
const interfaceSource = fs.readFileSync(path.join(root, 'js/monitor-u1-interfaz.js'), 'utf8');

test('la selección manual del slot pasa el canal normalizado aunque el firmware no lo incluya', () => {
  assert.match(interfaceSource, /u1AssignLiveSpoolToJob\(\{\.\.\.f,channel\},Number\(select\.value\)\)/,
    'el selector debe asignar usando {...f, channel} con canal normalizado');
});

test('los slots físicos CFS no se confunden con los canales de extrusor del G-code', () => {
  const rows = [
    { extruder: 1, material: 'Filamento', color: '#FFFFFF', grams: 12 },
    { extruder: 2, material: 'Filamento', color: '#FC9DA9', grams: 10 },
    { extruder: 3, material: 'Filamento', color: '#CE58F8', grams: 8 },
    { extruder: 4, material: 'Filamento', color: '#000000', grams: 7 }
  ];
  const slots = [
    { channel: '1', channelName: 'Slot 1A', source: 'creality-cfs-box', material: 'PETG', color: '#FFFFFF' },
    { channel: '2', channelName: 'Slot 1B', source: 'creality-cfs-box', material: 'PETG', color: '#FC9DA9' },
    { channel: '3', channelName: 'Slot 1C', source: 'creality-cfs-box', material: 'PETG', color: '#CE58F8' },
    { channel: '4', channelName: 'Slot 1D', source: 'creality-cfs-box', material: 'PETG', color: '#000000' }
  ];
  assert.deepEqual(slots.map(slot => utils.normalizeChannelLabel(slot.channelName)), ['1','2','3','4']);
  slots.forEach((slot, index) => assert.deepEqual(utils.findFilamentMatches(rows, slot), [index]));
});

test('una fila G-code etiquetada como Filamento se puede asociar por color al slot CFS aunque el slot sea 1D y el extrusor sea 1', () => {
  const rows = [{ extruder: 1, material: 'Filamento', name: 'Filamento #000000', color: '#000000', grams: 25 }];
  const slot = { channel: '4', channelName: 'Slot 1D', source: 'creality-cfs-box', material: 'PETG', color: '#000000' };
  assert.equal(utils.normalizeMaterial('Filamento'), '');
  assert.equal(utils.materialCompatible('PETG', 'Filamento'), true);
  assert.deepEqual(utils.findFilamentMatches(rows, slot), [0]);
});

test('los slots físicos CFS no usan fallback por posición cuando falta material y color inequívocos', () => {
  const rows = [1,2,3,4].map(extruder => ({ extruder, material: 'Filamento', color: '', grams: 10 }));
  const slot = { channel: '4', source: 'creality-cfs-box', material: 'PETG', color: '#000000' };
  assert.deepEqual(utils.findFilamentMatches(rows, slot), []);
});

test('no usa fallback posicional si existen canales explícitos pero no coinciden y color/material tampoco', () => {
  const rows = [
    { channel: 1, material: 'PETG', color: '#FFFFFF', grams: 12 },
    { channel: 2, material: 'PETG', color: '#FC9DA9', grams: 10 },
    { channel: 3, material: 'PETG', color: '#CE58F8', grams: 8 },
    { channel: 9, material: 'PETG', color: '#00FF00', grams: 7 }
  ];
  assert.deepEqual(utils.findFilamentMatches(rows, { channel: '1D', material: 'PETG', color: '#000000' }), []);
});

test('el último slot CFS se asocia a la única fila PETG aún no reclamada si el G-code omitió su color', () => {
  const rows = [
    { extruder: 1, material: 'PETG', color: '#FFFFFF', grams: 12, physicalSpoolSlot: '1' },
    { extruder: 2, material: 'PETG', color: '#FC9DA9', grams: 10, physicalSpoolSlot: '2' },
    { extruder: 3, material: 'PETG', color: '#CE58F8', grams: 8, physicalSpoolSlot: '3' },
    { extruder: 4, material: 'PETG', color: '', grams: 7 }
  ];
  const slot = { channel: '4', channelName: 'Slot 1D', source: 'creality-cfs-box', material: 'PETG', color: '#000000' };
  assert.deepEqual(utils.findFilamentMatches(rows, slot), [3]);
});

test('las asignaciones pendientes CFS se resuelven sin confundir el slot 1D con el extrusor 4', () => {
  const rows = [
    { extruder: 1, material: 'PETG', color: '#FFFFFF', grams: 12 },
    { extruder: 2, material: 'PETG', color: '#FC9DA9', grams: 10 },
    { extruder: 3, material: 'PETG', color: '#CE58F8', grams: 8 },
    { extruder: 4, material: 'PETG', color: '', grams: 7 }
  ];
  const colors = ['#FFFFFF', '#FC9DA9', '#CE58F8', '#000000'];
  const spools = colors.map((hex, index) => ({ id: 'spool-' + index, material: 'PETG', hex, remaining: 500 }));
  const pending = Object.fromEntries(colors.map((hex, index) => [String(index + 1), {
    spoolId: 'spool-' + index, material: 'PETG', color: hex, channel: String(index + 1),
    source: 'creality-cfs-box', channelKind: 'physical-slot', createdAt: 1000
  }]));
  const result = utils.applyPendingAssignments(rows, spools, pending, 2000);
  assert.equal(result.applied, 4);
  assert.deepEqual(Object.keys(result.pending), []);
  assert.deepEqual(rows.map(row => row.physicalSpoolSlot), ['1', '2', '3', '4']);
  assert.deepEqual(rows.map(row => row.spoolId), ['spool-0', 'spool-1', 'spool-2', 'spool-3']);
  assert.deepEqual(rows.map(row => utils.normalizeFilamentChannel(row)), ['1', '2', '3', '4']);
  assert.deepEqual(rows.map(row => row.channel), [undefined, undefined, undefined, undefined]);
  assert.equal(rows[3].physicalSpoolSource, 'creality-cfs-box');
});

test('el parser de G-code no duplica el primer color en filas cuyo color no se publicó', () => {
  const main = fs.readFileSync(path.join(root, 'desktop/electron/main.cjs'), 'utf8');
  assert.match(main, /const items=grams\.map\(\(g,i\)=>\{const color=String\(colors\[i\]\|\|''\)\.trim\(\)/);
  assert.doesNotMatch(main, /colors\[i\]\|\|colors\[0\]/);
});

test('la migración recupera asignaciones CFS guardadas por versiones anteriores usando material y color únicos', () => {
  assert.match(interfaceSource, /const matched=\(String\(slot\.source\|\|''\)\.toLowerCase\(\)==='creality-cfs-box'\?cfsMapping\.bySlot\?\.\[slotChannel\]:null\)\|\|utils\.findFilamentMatches\(job\.items/);
  assert.match(interfaceSource, /if\(matched\.length!==1\)continue/);
  assert.match(interfaceSource, /item\.physicalSpoolSlot=slotChannel/);
  assert.match(interfaceSource, /job\.liveSlotSpoolAssignments\[slotChannel\]/);
});

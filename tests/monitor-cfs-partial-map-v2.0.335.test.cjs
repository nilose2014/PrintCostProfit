'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '..');
const utils = require('../js/monitor-u1-utils.js');
const interfaceSource = fs.readFileSync(path.join(root, 'js/monitor-u1-interfaz.js'), 'utf8');
const translationSource = fs.readFileSync(path.join(root, 'js/traducciones.js'), 'utf8');

const rows = [
  { filamentIndex: 0, toolId: 0, material: 'PETG', color: '#FFCB97', grams: 6.78 },
  { filamentIndex: 1, toolId: 1, material: 'PETG', color: '#161616', grams: 23.33 },
  { filamentIndex: 2, toolId: 2, material: 'PETG', color: '#FFFFFF', grams: 4.03 },
  { filamentIndex: 4, toolId: 4, material: 'PETG', color: '#8080FF', grams: 6.74 }
];
const slots = [
  { channel: '1', channelName: 'Slot 1A', source: 'creality-cfs-box', exists: true, material: 'PETG', color: '#FFFFFF' },
  { channel: '2', channelName: 'Slot 1B', source: 'creality-cfs-box', exists: true, material: 'PETG', color: '#FC9DA9' },
  { channel: '3', channelName: 'Slot 1C', source: 'creality-cfs-box', exists: true, material: 'PETG', color: '#CE58F8' },
  { channel: '4', channelName: 'Slot 1D', source: 'creality-cfs-box', exists: true, material: 'PETG', color: '#000000' }
];

test('la interfaz CFS vuelve a mostrar cuatro posiciones físicas y un único selector de bobina', () => {
  assert.match(interfaceSource, /channelName/);
  assert.match(interfaceSource, /select\[data-u1-live-spool\]/);
  assert.doesNotMatch(interfaceSource, /data-u1-live-tool-map/);
  assert.doesNotMatch(interfaceSource, /Vincular al filamento del G-code/);
  assert.doesNotMatch(interfaceSource, /Selecciona una línea de consumo/);
  assert.doesNotMatch(translationSource, /'Vincular al filamento del G-code':/);
  assert.doesNotMatch(translationSource, /'Selecciona una línea de consumo':/);
});

test('el archivo Creality se asocia globalmente por color/material, no por orden ni por Tn', () => {
  const colorOnlyRows = rows.map(row => ({ ...row, toolId: null }));
  const result = utils.matchCrealityCfsSlotsToFilaments(colorOnlyRows, slots);
  assert.equal(result.confident, true);
  assert.equal(result.reason, 'unique-global-color-assignment');
  assert.deepEqual(result.bySlot['1'], [2]); // 1A blanco -> índice G-code 2 / T2
  assert.deepEqual(result.bySlot['2'], [0]); // 1B rosa -> índice 0 / T0
  assert.deepEqual(result.bySlot['3'], [3]); // 1C violeta -> índice 4 / T4
  assert.deepEqual(result.bySlot['4'], [1]); // 1D negro -> índice 1 / T1
  assert.equal(rows[3].toolId, 4);
  assert.equal(rows[3].channel, undefined); // nunca convierte slot 1C en extrusor 3
});


test('la bobina elegida en inventario prevalece sobre un color CFS genérico al localizar el consumo', () => {
  const oneRow = [{ filamentIndex: 4, toolId: null, material: 'PETG', color: '#8080FF', grams: 6.74 }];
  const liveSlots = [{ channel: '3', source: 'creality-cfs-box', exists: true, material: 'PETG', color: '#FF0000' }];
  const selectedSpoolsBySlot = { '3': { id: 'purple', material: 'PETG', hex: '#CE58F8', colorName: 'Violeta' } };
  const result = utils.matchCrealityCfsSlotsToFilaments(oneRow, liveSlots, { selectedSpoolsBySlot });
  assert.equal(result.confident, true);
  assert.deepEqual(result.bySlot['3'], [0]);
  assert.equal(oneRow[0].toolId, null);
  assert.equal(oneRow[0].extruder, undefined);
  assert.equal(oneRow[0].channel, undefined);
});


test('una bobina CFS elegida manualmente permite variantes claras/oscuras de la misma familia cromática', () => {
  const oneRow = [{ filamentIndex: 0, toolId: null, material: 'PETG', color: '#FFCB97', grams: 6.78 }];
  const liveSlots = [{ channel: '3', source: 'creality-cfs-box', exists: true, material: 'PETG', color: '#763E29' }];
  const selectedSpoolsBySlot = { '3': { id: 'dark-orange-petg', material: 'PETG', hex: '#763E29', colorName: 'Rojo anaranjado oscuro' } };
  const result = utils.matchCrealityCfsSlotsToFilaments(oneRow, liveSlots, { selectedSpoolsBySlot });
  assert.equal(result.confident, true);
  assert.deepEqual(result.bySlot['3'], [0]);
  assert.equal(oneRow[0].toolId, null);
});

test('un conjunto ambiguo no produce asignaciones automáticas', () => {
  const ambiguousRows = [
    { material: 'PETG', color: '#808080', grams: 10 },
    { material: 'PETG', color: '#808080', grams: 20 }
  ];
  const ambiguousSlots = [
    { channel: '1', source: 'creality-cfs-box', exists: true, material: 'PETG', color: '#808080' },
    { channel: '2', source: 'creality-cfs-box', exists: true, material: 'PETG', color: '#808080' }
  ];
  const result = utils.matchCrealityCfsSlotsToFilaments(ambiguousRows, ambiguousSlots);
  assert.equal(result.confident, false);
  assert.equal(result.reason, 'ambiguous-assignment');
  assert.deepEqual(Object.keys(result.bySlot), []);
});

test('las filas con cero gramos y los slots vacíos se excluyen', () => {
  const inputRows = [...rows.map(row => ({ ...row, toolId: null })), { filamentIndex: 3, toolId: null, material: 'PETG', color: '#FF4FA7', grams: 0 }];
  const inputSlots = [...slots, { channel: '5', source: 'creality-cfs-box', exists: false, material: '', color: '' }];
  const result = utils.matchCrealityCfsSlotsToFilaments(inputRows, inputSlots);
  assert.equal(result.confident, true);
  assert.equal(result.matched, 4);
  assert.deepEqual(Object.keys(result.bySlot).sort(), ['1','2','3','4']);
});

test('la correspondencia especial solo se aplica al adaptador Creality CFS', () => {
  const otherPrinterSlots = slots.map(slot => ({ ...slot, source: 'klipper-multispool' }));
  const result = utils.matchCrealityCfsSlotsToFilaments(rows, otherPrinterSlots);
  assert.equal(result.matched, 0);
  assert.deepEqual(Object.keys(result.bySlot), []);
  assert.match(interfaceSource, /utils\?\.findFilamentMatches\?\.\(job\.items,matchInput\)/);
});

test('las asignaciones CFS pendientes usan el mapa global interno, no una relación slot=Tn', () => {
  assert.match(interfaceSource, /matchCrealityCfsSlotsToFilaments\?\.\(items,window\.PCP_U1_LIVE_FILAMENTS\|\|\[\],\{selectedSpoolsBySlot:selectedCfsSpools,toolSlotMap:window\.PCP_CREALITY_CFS_TOOL_SLOT_MAP/);
  assert.match(interfaceSource, /item\.physicalSpoolSlot=channel/);
  assert.doesNotMatch(interfaceSource, /item\.channel\s*=\s*channel/);
  assert.doesNotMatch(interfaceSource, /item\.extruder\s*=\s*channel/);
});

test('la selección de una bobina CFS se aplica a la fila resuelta y no cambia extruder, channel ni Tn', () => {
  const start = interfaceSource.indexOf('function u1AssignLiveSpoolToJob(filament,spoolIndex){');
  const end = interfaceSource.indexOf('\nfunction u1ApplyPendingLiveSpoolAssignments', start);
  assert.ok(start >= 0 && end > start);
  const spool = { id: 'purple-inventory', brand: 'Creality', material: 'PETG', hex: '#CE58F8', remaining: 600, initial: 1000, price: 20 };
  const job = { items: rows.map(row => ({ ...row })), liveChannelSpoolAssignments: { '3': 'old-map' }, liveSlotSpoolAssignments: {} };
  const store = new Map();
  const sandbox = {
    window: { PCPMonitorU1Utils: utils, PCP_U1_LIVE_FILAMENTS: slots, PCP_CREALITY_CFS_TOOL_SLOT_MAP: { '0': 2, '1': 4, '2': 1, '4': 3 }, PCP_I18N: { t: value => value, format: value => value } },
    localStorage: { getItem: key => store.get(key) || null, setItem: (key, value) => store.set(key, value) },
    u1Spools: () => [spool], u1ReadActive: () => job, u1SelectedPrinterIp: () => '192.0.2.10',
    u1SetNote: () => {}, u1WriteActive: () => {}, u1RenderConsumption: () => {},
    u1RenderLiveFilaments: () => {}, u1SaveSpools: () => true, console
  };
  const helperStart = interfaceSource.indexOf('function u1CfsSelectedSpoolsBySlot(');
  const helperEnd = interfaceSource.indexOf('\nfunction u1RenderLiveFilaments', helperStart);
  assert.ok(helperStart >= 0 && helperEnd > helperStart);
  const helperSource = interfaceSource.slice(helperStart, helperEnd);
  vm.runInNewContext(helperSource + '\n' + interfaceSource.slice(start, end) + '\nthis.assignSpool = u1AssignLiveSpoolToJob;', sandbox);
  assert.equal(sandbox.assignSpool(slots[2], 0), true);
  assert.equal(job.items[3].physicalSpoolSlot, '3');
  assert.equal(job.items[3].physicalSpoolSource, 'creality-cfs-box');
  assert.equal(job.items[3].spoolId, 'purple-inventory');
  assert.equal(job.items[3].toolId, 4);
  assert.equal(job.items[3].channel, undefined);
  assert.equal(job.items[3].extruder, undefined);
  assert.equal(Object.keys(job.liveChannelSpoolAssignments).length, 0);
});

test('una asignación CFS pendiente se recupera contra el mapa global real del G-code', () => {
  const start = interfaceSource.indexOf('function u1ApplyPendingLiveSpoolAssignments(items,spools,printerIp){');
  const end = interfaceSource.indexOf('\nfunction u1SaveSpools', start);
  assert.ok(start >= 0 && end > start);
  const spool = { id: 'purple-inventory', brand: 'Creality', material: 'PETG', hex: '#CE58F8', remaining: 600, initial: 1000, price: 20 };
  const items = rows.map(row => ({ ...row }));
  const store = new Map([['pcp_u1_live_spool_pending_assignments_v331', JSON.stringify({
    '192.0.2.10': { '3': { spoolId: spool.id, material: 'PETG', color: '#CE58F8', channel: '3', source: 'creality-cfs-box', channelKind: 'physical-slot', createdAt: 1000 } }
  })]]);
  const sandbox = {
    window: { PCPMonitorU1Utils: utils, PCP_U1_LIVE_FILAMENTS: slots, PCP_CREALITY_CFS_TOOL_SLOT_MAP: { '0': 2, '1': 4, '2': 1, '4': 3 } },
    localStorage: { getItem: key => store.get(key) || null, setItem: (key, value) => store.set(key, value) },
    u1Spools: () => [spool], console
  };
  const helperStart = interfaceSource.indexOf('function u1CfsSelectedSpoolsBySlot(');
  const helperEnd = interfaceSource.indexOf('\nfunction u1RenderLiveFilaments', helperStart);
  assert.ok(helperStart >= 0 && helperEnd > helperStart);
  const helperSource = interfaceSource.slice(helperStart, helperEnd);
  vm.runInNewContext(helperSource + '\n' + interfaceSource.slice(start, end) + '\nthis.applyPending = u1ApplyPendingLiveSpoolAssignments;', sandbox);
  assert.equal(sandbox.applyPending(items, [spool], '192.0.2.10'), 1);
  assert.equal(items[3].physicalSpoolSlot, '3');
  assert.equal(items[3].spoolId, 'purple-inventory');
  assert.equal(items[3].toolId, 4);
  assert.equal(items[3].channel, undefined);
  assert.equal(items[3].extruder, undefined);
  const pending = JSON.parse(store.get('pcp_u1_live_spool_pending_assignments_v331'));
  assert.equal(pending['192.0.2.10'], undefined);
});


test('una sola fila consumida puede vincularse aunque el CFS tenga cuatro posiciones cargadas', () => {
  const oneRow = [
    { filamentIndex: 0, toolId: 2, material: 'PLA', color: '#FFFFFF', grams: 4.2 }
  ];
  const fourSlots = [
    { channel: '1', source: 'creality-cfs-box', exists: true, material: 'PLA', color: '#FFFFFF' },
    { channel: '2', source: 'creality-cfs-box', exists: true, material: 'PLA', color: '#FFEF3B' },
    { channel: '3', source: 'creality-cfs-box', exists: true, material: 'PETG', color: '#763E29' },
    { channel: '4', source: 'creality-cfs-box', exists: true, material: 'PLA', color: '#000000' }
  ];
  const result = utils.matchCrealityCfsSlotsToFilaments(oneRow, fourSlots, { toolSlotMap: { '2': 1 } });
  assert.equal(result.confident, true);
  assert.equal(result.reason, 'creality-k2-tool-slot-map');
  assert.deepEqual(result.bySlot['1'], [0]);
  assert.equal(result.bySlot['2'], undefined);
  assert.equal(result.bySlot['3'], undefined);
  assert.equal(result.bySlot['4'], undefined);
  assert.equal(oneRow[0].toolId, 2);
});

test('dos filas consumidas se asignan entre cuatro posiciones sin exigir que todas se usen', () => {
  const twoRows = [
    { filamentIndex: 0, toolId: 0, material: 'PETG', color: '#FFFFFF', grams: 8 },
    { filamentIndex: 1, toolId: 1, material: 'PETG', color: '#000000', grams: 12 }
  ];
  const fourSlots = [
    { channel: '1', source: 'creality-cfs-box', exists: true, material: 'PETG', color: '#FFFFFF' },
    { channel: '2', source: 'creality-cfs-box', exists: true, material: 'PLA', color: '#FFEF3B' },
    { channel: '3', source: 'creality-cfs-box', exists: true, material: 'PETG', color: '#000000' },
    { channel: '4', source: 'creality-cfs-box', exists: true, material: 'PLA', color: '#0000FF' }
  ];
  const result = utils.matchCrealityCfsSlotsToFilaments(twoRows, fourSlots, { toolSlotMap: { '0': 1, '1': 3 } });
  assert.equal(result.confident, true);
  assert.deepEqual(result.bySlot['1'], [0]);
  assert.deepEqual(result.bySlot['3'], [1]);
  assert.equal(result.bySlot['2'], undefined);
  assert.equal(result.bySlot['4'], undefined);
  assert.equal(result.matched, 2);
});

test('una fila que puede pertenecer por igual a dos slots no se asigna a ciegas', () => {
  const oneRow = [{ material: 'PETG', color: '#FFFFFF', grams: 5 }];
  const slotsWithDuplicateColor = [
    { channel: '1', source: 'creality-cfs-box', exists: true, material: 'PETG', color: '#FFFFFF' },
    { channel: '2', source: 'creality-cfs-box', exists: true, material: 'PETG', color: '#FFFFFF' },
    { channel: '3', source: 'creality-cfs-box', exists: true, material: 'PLA', color: '#FFEF3B' },
    { channel: '4', source: 'creality-cfs-box', exists: true, material: 'PLA', color: '#000000' }
  ];
  const result = utils.matchCrealityCfsSlotsToFilaments(oneRow, slotsWithDuplicateColor);
  assert.equal(result.confident, false);
  assert.equal(result.reason, 'ambiguous-assignment');
  assert.deepEqual(Object.keys(result.bySlot), []);
});

test('una selección de slot funciona con una sola fila de consumo y no reescribe el Tn', () => {
  const start = interfaceSource.indexOf('function u1AssignLiveSpoolToJob(filament,spoolIndex){');
  const end = interfaceSource.indexOf('\nfunction u1ApplyPendingLiveSpoolAssignments', start);
  assert.ok(start >= 0 && end > start);
  const spool = { id: 'white-pla', brand: 'Creality', material: 'PLA', hex: '#FFFFFF', remaining: 600, initial: 1000, price: 18 };
  const liveSlots = [
    { channel: '1', channelName: 'Slot 1A', source: 'creality-cfs-box', exists: true, material: 'PLA', color: '#FFFFFF' },
    { channel: '2', channelName: 'Slot 1B', source: 'creality-cfs-box', exists: true, material: 'PLA', color: '#FFEF3B' },
    { channel: '3', channelName: 'Slot 1C', source: 'creality-cfs-box', exists: true, material: 'PETG', color: '#763E29' },
    { channel: '4', channelName: 'Slot 1D', source: 'creality-cfs-box', exists: true, material: 'PLA', color: '#000000' }
  ];
  const job = { items: [{ filamentIndex: 0, toolId: 2, material: 'PLA', color: '#FFFFFF', grams: 4.2 }], liveChannelSpoolAssignments: {}, liveSlotSpoolAssignments: {} };
  const store = new Map();
  const sandbox = {
    window: { PCPMonitorU1Utils: utils, PCP_U1_LIVE_FILAMENTS: liveSlots, PCP_CREALITY_CFS_TOOL_SLOT_MAP: { '2': 1 }, PCP_I18N: { t: value => value, format: value => value } },
    localStorage: { getItem: key => store.get(key) || null, setItem: (key, value) => store.set(key, value) },
    u1Spools: () => [spool], u1ReadActive: () => job, u1SelectedPrinterIp: () => '192.0.2.11',
    u1SetNote: () => {}, u1WriteActive: () => {}, u1RenderConsumption: () => {},
    u1RenderLiveFilaments: () => {}, u1SaveSpools: () => true, console
  };
  const helperStart = interfaceSource.indexOf('function u1CfsSelectedSpoolsBySlot(');
  const helperEnd = interfaceSource.indexOf('\nfunction u1RenderLiveFilaments', helperStart);
  assert.ok(helperStart >= 0 && helperEnd > helperStart);
  const helperSource = interfaceSource.slice(helperStart, helperEnd);
  vm.runInNewContext(helperSource + '\n' + interfaceSource.slice(start, end) + '\nthis.assignSpool = u1AssignLiveSpoolToJob;', sandbox);
  assert.equal(sandbox.assignSpool(liveSlots[0], 0), true);
  assert.equal(job.items[0].physicalSpoolSlot, '1');
  assert.equal(job.items[0].spoolId, 'white-pla');
  assert.equal(job.items[0].toolId, 2);
  assert.equal(job.items[0].channel, undefined);
  assert.equal(Object.keys(job.liveChannelSpoolAssignments).length, 0);
});



test('la selección del selector CFS usa el color de la bobina elegida para resolver la fila', () => {
  const start = interfaceSource.indexOf('function u1AssignLiveSpoolToJob(filament,spoolIndex){');
  const end = interfaceSource.indexOf('\nfunction u1ApplyPendingLiveSpoolAssignments', start);
  const helperStart = interfaceSource.indexOf('function u1CfsSelectedSpoolsBySlot(');
  const helperEnd = interfaceSource.indexOf('\nfunction u1RenderLiveFilaments', helperStart);
  const spool = { id: 'purple-selected', brand: 'Creality', material: 'PETG', hex: '#CE58F8', colorName: 'Violeta', remaining: 600, initial: 1000, price: 20 };
  const liveSlots = [{ channel: '3', source: 'creality-cfs-box', exists: true, material: 'PETG', color: '#FF0000' }];
  const job = { items: [{ filamentIndex: 4, toolId: 4, material: 'PETG', color: '#8080FF', grams: 6.74 }], liveChannelSpoolAssignments: {}, liveSlotSpoolAssignments: {} };
  const store = new Map();
  const sandbox = {
    window: { PCPMonitorU1Utils: utils, PCP_U1_LIVE_FILAMENTS: liveSlots, PCP_CREALITY_CFS_TOOL_SLOT_MAP: { '4': 3 }, PCP_I18N: { t: value => value, format: value => value } },
    localStorage: { getItem: key => store.get(key) || null, setItem: (key, value) => store.set(key, value) },
    u1Spools: () => [spool], u1ReadActive: () => job, u1SelectedPrinterIp: () => '192.0.2.12',
    u1SetNote: () => {}, u1WriteActive: () => {}, u1RenderConsumption: () => {},
    u1RenderLiveFilaments: () => {}, u1SaveSpools: () => true, console
  };
  vm.runInNewContext(interfaceSource.slice(helperStart, helperEnd) + '\n' + interfaceSource.slice(start, end) + '\nthis.assignSpool = u1AssignLiveSpoolToJob;', sandbox);
  assert.equal(sandbox.assignSpool(liveSlots[0], 0), true);
  assert.equal(job.items[0].spoolId, 'purple-selected');
  assert.equal(job.items[0].physicalSpoolSlot, '3');
  assert.equal(job.items[0].toolId, 4);
  assert.equal(job.items[0].channel, undefined);
  assert.equal(store.has('pcp_u1_live_spool_pending_assignments_v331'), false);
});

test('una selección pendiente no se reintenta en bucle al volver a dibujar las tarjetas', () => {
  assert.match(interfaceSource, /if\(!savedId&&autoCandidate&&!selectedMapped&&!pendingId\)setTimeout\(\(\)=>u1AssignLiveSpoolToJob/);
  assert.doesNotMatch(interfaceSource, /pendingId===selectedId\)setTimeout\(\(\)=>u1AssignLiveSpoolToJob/);
  assert.match(interfaceSource, /const persistPending=\(\)=>/);
  assert.match(interfaceSource, /grid\.dataset\.liveSignature='';u1RenderLiveFilaments/);
  assert.match(interfaceSource, /u1ApplyPendingLiveSpoolAssignments\(items,spools,printerIp\)/);
});

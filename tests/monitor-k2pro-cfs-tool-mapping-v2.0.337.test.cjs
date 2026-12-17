'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { buildCrealityCfsToolSlotMap } = require('../desktop/electron/creality-cfs-tool-map.cjs');
const utils = require('../js/monitor-u1-utils.js');

test('K2 stock CFS maps virtual tools T0-T15 to physical slots T1A-T4D', () => {
  const map = buildCrealityCfsToolSlotMap(null);
  assert.equal(map['0'], 1);  // T0 -> T1A
  assert.equal(map['1'], 2);  // T1 -> T1B
  assert.equal(map['2'], 3);  // T2 -> T1C
  assert.equal(map['3'], 4);  // T3 -> T1D
  assert.equal(map['4'], 5);  // T4 -> T2A
  assert.equal(map['15'], 16); // T15 -> T4D
});

test('box.map overrides the stock mapping with the actual physical CFS position', () => {
  const map = buildCrealityCfsToolSlotMap({
    T1A: 'T1C',
    T1B: 'T1B',
    T1C: 'T1A',
    T1D: 'T1D'
  });
  assert.equal(map['0'], 3);
  assert.equal(map['1'], 2);
  assert.equal(map['2'], 1);
  assert.equal(map['3'], 4);
  assert.equal(map['4'], 5); // no override for T2A -> keeps stock mapping
});

test('una fila con Tn se asigna a su slot K2 aunque otras posiciones tengan el mismo color', () => {
  const rows = [
    { toolId: 0, material: 'PLA', color: '#26EEEE', grams: 12.5 },
    { toolId: 1, material: 'PLA', color: '#FC9DA9', grams: 4.1 }
  ];
  const slots = [
    { channel: '1', source: 'creality-cfs-box', exists: true, material: 'PLA', color: '#26EEEE' },
    { channel: '2', source: 'creality-cfs-box', exists: true, material: 'PLA', color: '#FC9DA9' },
    { channel: '3', source: 'creality-cfs-box', exists: true, material: 'PLA', color: '#26EEEE' },
    { channel: '4', source: 'creality-cfs-box', exists: true, material: 'PLA', color: '#26EEEE' }
  ];
  const result = utils.matchCrealityCfsSlotsToFilaments(rows, slots, {
    toolSlotMap: buildCrealityCfsToolSlotMap(null)
  });
  assert.equal(result.confident, true);
  assert.equal(result.reason, 'creality-k2-tool-slot-map');
  assert.deepEqual(result.bySlot['1'], [0]);
  assert.deepEqual(result.bySlot['2'], [1]);
  assert.equal(result.bySlot['3'], undefined);
  assert.equal(result.bySlot['4'], undefined);
});

test('la asignación K2 respeta la reasignación de box.map y no mezcla slot con extrusor', () => {
  const rows = [
    { toolId: 0, extruder: 1, material: 'PLA', color: '#FFFFFF', grams: 8 },
    { toolId: 2, extruder: 1, material: 'PLA', color: '#26EEEE', grams: 3 }
  ];
  const slots = [
    { channel: '1', source: 'creality-cfs-box', exists: true, material: 'PLA', color: '#26EEEE' },
    { channel: '2', source: 'creality-cfs-box', exists: true, material: 'PLA', color: '#FC9DA9' },
    { channel: '3', source: 'creality-cfs-box', exists: true, material: 'PLA', color: '#FFFFFF' },
    { channel: '4', source: 'creality-cfs-box', exists: true, material: 'PLA', color: '#000000' }
  ];
  const toolSlotMap = buildCrealityCfsToolSlotMap({ T1A: 'T1C', T1C: 'T1A' });
  const result = utils.matchCrealityCfsSlotsToFilaments(rows, slots, { toolSlotMap });
  assert.deepEqual(result.bySlot['3'], [0]); // T0 remapped to physical T1C
  assert.deepEqual(result.bySlot['1'], [1]); // T2 remapped to physical T1A
  assert.equal(rows[0].extruder, 1);
  assert.equal(rows[0].channel, undefined);
});

test('una herramienta K2 que apunta a una posición CFS no conectada no se reasigna por parecido de color', () => {
  const rows = [{ toolId: 4, material: 'PLA', color: '#26EEEE', grams: 5 }]; // T4 -> T2A / channel 5
  const slots = [
    { channel: '1', source: 'creality-cfs-box', exists: true, material: 'PLA', color: '#26EEEE' },
    { channel: '2', source: 'creality-cfs-box', exists: true, material: 'PLA', color: '#FC9DA9' },
    { channel: '3', source: 'creality-cfs-box', exists: true, material: 'PLA', color: '#26EEEE' },
    { channel: '4', source: 'creality-cfs-box', exists: true, material: 'PLA', color: '#26EEEE' }
  ];
  const result = utils.matchCrealityCfsSlotsToFilaments(rows, slots, {
    toolSlotMap: buildCrealityCfsToolSlotMap(null)
  });
  assert.equal(result.matched, 0);
  assert.equal(result.reason, 'no-k2-tool-slot-present');
  assert.deepEqual(Object.keys(result.bySlot), []);
});

test('la regla de herramientas K2 no se aplica a otros adaptadores multicolor', () => {
  const rows = [{ toolId: 0, material: 'PLA', color: '#26EEEE', grams: 5 }];
  const slots = [{ channel: '1', source: 'klipper-multispool', exists: true, material: 'PLA', color: '#26EEEE' }];
  const result = utils.matchCrealityCfsSlotsToFilaments(rows, slots, {
    toolSlotMap: buildCrealityCfsToolSlotMap(null)
  });
  assert.equal(result.matched, 0);
  assert.deepEqual(Object.keys(result.bySlot), []);
});

test('la integración PowerShell entrega tool como índice lógico y u1MakeJob lo conserva como toolId', () => {
  const fs = require('node:fs');
  const vm = require('node:vm');
  const path = require('node:path');
  const monitorSource = fs.readFileSync(path.resolve(__dirname, '../js/monitor-u1-interfaz.js'), 'utf8');
  const psSource = fs.readFileSync(path.resolve(__dirname, '../Integracion_Print_Cost_Profit.ps1'), 'utf8');
  assert.match(psSource, /tool=\$i/);
  const start = monitorSource.indexOf('function u1NormalizeLogicalToolId(');
  const end = monitorSource.indexOf('\nfunction u1StartJob(', start);
  assert.ok(start >= 0 && end > start, 'u1MakeJob source block must exist');
  const integrationFilaments = [
    { tool: 0, material: 'PLA', color: '#26EEEE', grams: 12.5 },
    { tool: 1, material: 'PLA', color: '#FC9DA9', grams: 4.1 },
    { tool: 2, material: 'PLA', color: '#26EEEE', grams: 2.2 },
    { tool: 3, material: 'PLA', color: '#26EEEE', grams: 1.8 }
  ];
  const sandbox = {
    window: {
      PCP_INTEGRATION_DATA: { filaments: integrationFilaments, hours: 1 },
      PCPColorUtils: { parseHex: () => null, namedColor: () => '' },
      PCPMonitorU1Utils: { normalizeFilamentChannel: () => null }
    },
    getFilaments: () => integrationFilaments.map(f => ({ name: f.material, material: f.material, grams: f.grams, color: f.color, spoolIndex: '' })),
    u1Spools: () => [],
    u1ResolvePrinterAlias: () => 'K2 Pro',
    u1SelectedPrinterIp: () => '192.0.2.20',
    Date
  };
  vm.runInNewContext(monitorSource.slice(start, end) + '\nthis.makeJob = u1MakeJob;', sandbox);
  const job = sandbox.makeJob('k2-cfs-test.gcode');
  assert.deepEqual(Array.from(job.items, item => item.toolId), [0, 1, 2, 3]);
  assert.deepEqual(Array.from(job.items, item => item.filamentIndex), [0, 1, 2, 3]);
  assert.equal(job.items[0].extruder, null);
  assert.equal(job.items[0].tool, 0);
});

test('el normalizador acepta Tn y tool numérico, pero nunca deriva Tn del extrusor físico', () => {
  const monitorSource = require('node:fs').readFileSync(require('node:path').resolve(__dirname, '../js/monitor-u1-interfaz.js'), 'utf8');
  assert.match(monitorSource, /function u1NormalizeLogicalToolId\(\.\.\.values\)/);
  assert.match(monitorSource, /integrated\.toolId\?\?integrated\.tool_index\?\?integrated\.toolIndex\?\?integrated\.tool/);
  assert.match(monitorSource, /extruder:integrated\.extruder\?\?f\.extruder/);
  assert.doesNotMatch(monitorSource, /toolId:.*extruder/);
});

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const utils = require('../js/monitor-u1-utils.js');

test('normaliza extrusor y herramienta del G-code a canales físicos 1-based', () => {
  assert.equal(utils.normalizeFilamentChannel({ tool: 0 }), '1');
  assert.equal(utils.normalizeFilamentChannel({ tool: 3 }), '4');
  assert.equal(utils.normalizeFilamentChannel({ extruder: 1 }), '1');
  assert.equal(utils.normalizeFilamentChannel({ channelName: 'Slot 1A' }), '1');
  assert.equal(utils.normalizeFilamentChannel({ channelName: 'Slot 1D' }), '4');
  assert.equal(utils.normalizeFilamentChannel({ filamentChannel: 'Slot 1C' }), '3');
  assert.equal(utils.normalizeFilamentChannel({ channelName: 'Slot 2B' }), '6');
});

test('asocia las selecciones pendientes de cuatro canales a sus filas G-code, sin exigir la marca', () => {
  const spools = [
    { id: 's1', brand: 'Filamentor', material: 'PETG-HF', hex: '#FFFFFF', colorName: 'blanco', initial: 1000, remaining: 700, price: '15,00 €' },
    { id: 's2', brand: 'Generic', material: 'PETG', hex: '#FC9DA9', colorName: 'rojo claro', initial: 1000, remaining: 600, price: '16,50' },
    { id: 's3', brand: 'Generic', material: 'PETG', hex: '#FF37AF', colorName: 'magenta intenso', initial: 1000, remaining: 500, price: 17 },
    { id: 's4', brand: 'Creality', material: 'PETG', hex: '#000000', colorName: 'negro', initial: 1000, remaining: 400, price: 18 }
  ];
  const items = [
    { extruder: 1, material: 'Creality PETG', color: '#FFFFFF', grams: 20 },
    { extruder: 2, material: 'Creality PETG', color: '#FC9DA9', grams: 30 },
    { extruder: 3, material: 'Creality PETG', color: '#FF37AF', grams: 40 },
    { extruder: 4, material: 'Creality PETG', color: '#000000', grams: 50 }
  ];
  const pending = Object.fromEntries(spools.map((spool, i) => [String(i + 1), {
    spoolId: spool.id, material: spool.material, color: spool.hex, channel: String(i + 1), createdAt: 1000
  }]));
  const result = utils.applyPendingAssignments(items, spools, pending, 2000);
  assert.equal(result.applied, 4);
  assert.deepEqual(items.map(item => item.spoolId), ['s1', 's2', 's3', 's4']);
  assert.deepEqual(items.map(item => item.channel), ['1', '2', '3', '4']);
  assert.deepEqual(Object.keys(result.pending), []);
});

test('el mapa de canales puede vincular filas G-code sin tool usando material y color únicos', () => {
  const spools = [
    { id: 'white', brand: 'Filamentor', material: 'PETG-HF', colorName: 'blanco', hex: '#FFFFFF', initial: 1000, remaining: 700, price: 15 },
    { id: 'pink', brand: 'Creality', material: 'PETG', colorName: 'rojo claro', hex: '#F9C9A9', initial: 1000, remaining: 600, price: 16 },
    { id: 'black', brand: 'Generic', material: 'PETG', colorName: 'negro', hex: '#000000', initial: 1000, remaining: 500, price: 17 }
  ];
  const items = [
    { material: 'Creality PETG', color: '#FFFFFF', grams: 20 },
    { material: 'Creality PETG', color: '#F9C9A9', grams: 30 },
    { material: 'Creality PETG', color: '#000000', grams: 40 }
  ];
  const applied = utils.applyChannelAssignments(items, spools, { 'Slot 1A': 'white', 'Slot 1B': 'pink', 'Slot 1C': 'black' });
  assert.equal(applied, 3);
  assert.deepEqual(items.map(item => item.spoolId), ['white', 'pink', 'black']);
  assert.deepEqual(items.map(item => item.channel), ['1', '2', '3']);
  assert.deepEqual(items.map(item => item.alternateSpoolSelected), [true, true, true]);
  for (const item of items) assert.equal(utils.resolveSpoolForCost(item, spools).ready, true);
});

test('no adivina la asignación cuando varias filas sin canal comparten material y carecen de color', () => {
  const spools = [{ id: 'white', material: 'PETG', colorName: 'blanco', hex: '#FFFFFF', initial: 1000, remaining: 700, price: 15 }];
  const items = [{ material: 'PETG', grams: 20 }, { material: 'PETG', grams: 30 }];
  assert.equal(utils.applyChannelAssignments(items, spools, { '1A': 'white' }), 0);
  assert.deepEqual(items.map(item => item.spoolId || null), [null, null]);
});

test('el descuento de fin de impresión respeta solo la bobina asignada explícitamente al canal', () => {
  const assigned = { id: 'chosen', material: 'PETG-HF', colorName: 'blanco', hex: '#FFFFFF', initial: 1000, remaining: 700, price: 15 };
  const other = { id: 'other', material: 'PETG', colorName: 'negro', hex: '#000000', initial: 1000, remaining: 700, price: 15 };
  const item = { material: 'Creality PETG', color: '#F9C9A9', grams: 20, spoolId: 'chosen', selectedSpoolId: 'chosen', spoolIndex: 0, alternateSpoolSelected: true };
  assert.equal(utils.isExplicitSpoolAssignment(item, assigned, 0), true);
  assert.equal(utils.isExplicitSpoolAssignment(item, other, 1), false);
  const monitor = read('js/monitor-u1-interfaz.js');
  assert.match(monitor, /pendingCompletionAssignments=u1ApplyPendingLiveSpoolAssignments/);
  assert.match(monitor, /mappedCompletionAssignments=u1SyncLiveChannelAssignments/);
  assert.match(monitor, /if\(it\?\.alternateSpoolSelected===true\)/);
});

test('el precio y peso inicial se leen con formato europeo del inventario', () => {
  const spool = { initial: '1.000 g', remaining: '700,5', price: '15,00 €' };
  assert.equal(utils.spoolInitialGrams(spool), 1000);
  assert.equal(utils.spoolPurchasePrice(spool), 15);
  assert.equal(utils.spoolHasValidCost(spool), true);
  assert.equal(utils.spoolRemaining(spool), 700.5);
});

test('una bobina válida de marca distinta se puede asignar y calcular por coste', () => {
  const spool = { id: 'alt', brand: 'Filamentor', material: 'PETG-HF', hex: '#FFFFFF', colorName: 'blanco', initial: 1000, remaining: 700, price: 15 };
  const result = utils.resolveSpoolForCost({ material: 'Creality PETG HF', color: '#FFFFFF', grams: 25 }, [spool]);
  assert.equal(result.ready, true);
  assert.equal(result.spool.id, 'alt');
  assert.equal(utils.calculateFilamentCost([{ material: 'Creality PETG HF', color: '#FFFFFF', grams: 25, spoolId: 'alt' }], [spool]).total, 0.375);
});

test('una bobina sin precio no aparece como alternativa contabilizable', () => {
  const withoutPrice = { id: 'no-price', material: 'PETG', hex: '#FFFFFF', colorName: 'blanco', initial: 1000, remaining: 500, price: 0 };
  const withPrice = { id: 'priced', material: 'PETG', hex: '#FFFFFF', colorName: 'blanco', initial: 1000, remaining: 500, price: 20 };
  const result = utils.resolveSpoolForCost({ material: 'Creality PETG', color: '#FFFFFF', grams: 10 }, [withoutPrice, withPrice]);
  assert.equal(result.ready, true);
  assert.equal(result.spool.id, 'priced');
});

test('u1MakeJob conserva tool/extruder de los datos de integración Orca', () => {
  const monitor = read('js/monitor-u1-interfaz.js');
  assert.match(monitor, /integrationFilaments=Array\.isArray\(integration\.filaments\)/);
  assert.match(monitor, /normalizeChannel\?\.\(integrated\)/);
  assert.match(monitor, /tool:integrated\.tool\?\?f\.tool/);
  assert.match(monitor, /toolId=u1NormalizeLogicalToolId\(rawToolId\)/);
  assert.match(monitor, /extruder:integrated\.extruder\?\?f\.extruder/);
  assert.match(monitor, /channelName:integrated\.channelName\?\?f\.channelName/);
  assert.match(monitor, /slotId:integrated\.slotId\?\?f\.slotId/);
});

test('el monitor recupera selecciones pendientes al cargar un G-code nuevo sin reintentarlas en bucle al renderizar', () => {
  const monitor = read('js/monitor-u1-interfaz.js');
  assert.match(monitor, /jobItems:\(Array\.isArray\(job\?\.items\)/);
  assert.match(monitor, /if\(!savedId&&autoCandidate&&!selectedMapped&&!pendingId\)setTimeout/);
  assert.doesNotMatch(monitor, /pendingId===selectedId\)setTimeout/);
  assert.match(monitor, /u1ApplyPendingLiveSpoolAssignments\(job\.items,spools,printerEndpoint\)/);
});

test('el monitor solo presenta como asignada una bobina con coste válido', () => {
  const monitor = read('js/monitor-u1-interfaz.js');
  assert.match(monitor, /filter\(item=>utils\.spoolHasValidCost\?\.\(item\.spool\)&&item\.remaining>0\)/);
  assert.match(monitor, /selectedHasCost=!!\(selectedSpool&&window\.PCPMonitorU1Utils\?\.spoolHasValidCost/);
});

test('la elección del slot se copia a la fila de consumo y queda marcada como explícita', () => {
  const spools = [
    { id: 'a', material: 'PETG-HF', colorName: 'blanco', hex: '#FFFFFF', initial: 1000, remaining: 600, price: 18 },
    { id: 'b', material: 'PETG', colorName: 'rojo', hex: '#FF0000', initial: 1000, remaining: 500, price: 19 },
    { id: 'c', material: 'PETG', colorName: 'verde', hex: '#008000', initial: 1000, remaining: 400, price: 20 }
  ];
  const items = [
    { extruder: 1, material: 'PETG', color: '#000000', grams: 20 },
    { extruder: 2, material: 'PETG', color: '#0000FF', grams: 30 },
    { extruder: 3, material: 'PETG', color: '#FFFFFF', grams: 40 }
  ];
  assert.equal(utils.applyChannelAssignments(items, spools, { '1A': 'a', '2': 'b', '3': 'c' }), 3);
  assert.deepEqual(items.map(item => item.spoolId), ['a', 'b', 'c']);
  assert.deepEqual(items.map(item => item.alternateSpoolSelected), [true, true, true]);
  assert.deepEqual(items.map(item => item.channel), ['1', '2', '3']);
  for (const item of items) assert.equal(utils.resolveSpoolForCost(item, spools).ready, true);
});

test('la interfaz sincroniza el mapa de canales antes de calcular y registrar', () => {
  const monitor = read('js/monitor-u1-interfaz.js');
  assert.match(monitor, /function u1SyncLiveChannelAssignments\(job,spools\)/);
  assert.match(monitor, /applyChannelAssignments\?\.\(job\.items/);
  assert.match(monitor, /const mappedLiveApplied=u1SyncLiveChannelAssignments\(job,spools\)/);
  assert.match(monitor, /it\.alternateSpoolSelected=true;it\.channel=channel/);
  assert.match(monitor, /selectedMapped=matchedRows\.some/);
  assert.match(monitor, /const showSelect=!!\(candidates\.length&&!hasSavedSelection&&!autoCandidate\)/);
});

test('las bobinas del inventario pintan la muestra directamente con el HEX resuelto', () => {
  const inventory = read('js/calculo-costes-y-presupuestos.js');
  assert.match(inventory, /class=\"spool-swatch\" data-spool-color=/);
  assert.match(inventory, /background:\'\+hex\+'\!important/);
  assert.match(inventory, /node\.style\.setProperty\('background',color,'important'\)/);
  assert.match(inventory, /resolveSpoolColor\?\.\(s\)/);
  assert.doesNotMatch(inventory, /spool-swatch-paint|spool-swatch-svg/);
});

test('los nombres semánticos corrigen HEX heredados incompatibles en tarjetas', () => {
  const vm = require('node:vm');
  const context = { window: {} };
  vm.runInNewContext(read('js/utilidades-color.js'), context);
  const resolve = context.window.PCPColorUtils.resolveSpoolColor;
  assert.equal(resolve({ material: 'PETG', colorName: 'verde intenso', hex: '#FFFFFF' }), '#008000');
  assert.equal(resolve({ material: 'PETG', colorName: 'azul oscuro', hex: '#FFFFFF' }), '#00008B');
  assert.equal(resolve({ material: 'PETG', colorName: 'negro', hex: '#FFFFFF' }), '#000000');
  assert.equal(resolve({ material: 'PETG', colorName: 'rojo claro', hex: '#FFFFFF' }), '#FF6666');
});

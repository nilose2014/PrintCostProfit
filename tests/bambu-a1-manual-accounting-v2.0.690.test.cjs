'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const monitor = read('js/monitor-u1-interfaz.js');
const translations = read('js/traducciones.js');

function loadPendingJobHelper({ active = null, ip = '192.168.1.36', token = 'task-123' } = {}) {
  const start = monitor.indexOf('function u1EnsureBambuPendingAccountingJob(file){');
  const end = monitor.indexOf('\nfunction u1UpdateSendCalculateButton()', start);
  assert.ok(start >= 0 && end > start, 'pending A1 helper is present');
  let saved = active;
  const context = {
    u1ReadActive: () => saved,
    u1SelectedPrinterIp: () => ip,
    u1BambuJobToken: token,
    u1ResolvePrinterAlias: () => 'Bambu Lab A1',
    $: id => id === 'u1-state' ? { dataset: { rawState: 'printing' } } : null,
    u1WriteActive: (job, force) => { saved = job; context.lastForce = force; },
    console,
  };
  vm.runInNewContext(monitor.slice(start, end) + '\nthis.prepare = u1EnsureBambuPendingAccountingJob;', context);
  return { prepare: context.prepare, readSaved: () => saved, context };
}

test('Bambu A1 creates a manual-accounting shell without inventing G-code grams', () => {
  const helper = loadPendingJobHelper();
  const job = helper.prepare('MAIN BODY_A_PETG_14h55m.gcode');
  assert.equal(job.file, 'MAIN BODY_A_PETG_14h55m.gcode');
  assert.equal(job.printerIp, '192.168.1.36');
  assert.equal(job.printerAdapter, 'bambu-lan');
  assert.deepEqual(Array.from(job.items), []);
  assert.equal(job.manualGcodePending, true);
  assert.equal(job.gcodeValidated, false);
  assert.equal(job.bambuJobToken, 'task-123');
  assert.equal(job.deducted, false);
  assert.equal(helper.context.lastForce, true);
});

test('repeated manual clicks for the same A1 task reuse its job identity', () => {
  const helper = loadPendingJobHelper();
  const first = helper.prepare('same-print.gcode');
  const originalId = first.id;
  const originalStartedAt = first.startedAt;
  const second = helper.prepare('same-print.gcode');
  assert.equal(second.id, originalId);
  assert.equal(second.startedAt, originalStartedAt);
  assert.deepEqual(Array.from(second.items), []);
});

test('a changed Bambu task token starts a separate job instead of reusing an old file name', () => {
  const helper = loadPendingJobHelper();
  const first = helper.prepare('same-name.gcode');
  const secondHelper = loadPendingJobHelper({ active: first, token: 'task-456' });
  const second = secondHelper.prepare('same-name.gcode');
  assert.notEqual(second.id, first.id);
  assert.equal(second.bambuJobToken, 'task-456');
  assert.equal(second.file, first.file);
});

test('A1 pending G-code no longer returns before manual accounting can open', () => {
  const start = monitor.indexOf('async function u1RegisterAccounting(kind){');
  const end = monitor.indexOf(' const stateRaw=', start);
  assert.ok(start >= 0 && end > start);
  const beginning = monitor.slice(start, end);
  assert.match(beginning, /bambuGcodePending/);
  assert.match(beginning, /u1EnsureBambuPendingAccountingJob\(liveBambuFile\)/);
  assert.doesNotMatch(beginning, /if\s*\(bambuSelected\s*&&\s*!u1BambuJobReadyForCalculator\([^)]*\)\s*\)\s*\{[^}]*return/s);
  assert.match(beginning, /u1LoadPrinterGcode\(liveBambuFile\)/);
});

test('pending A1 personal expenses require a manual total and sales require both real cost and customer charge', () => {
  assert.match(monitor, /requireManualTotal:kind==='personal'&&unresolved\.length>0\|\|kind==='personal'&&bambuGcodePending/);
  assert.match(monitor, /manualCostRequired:kind==='order'&&bambuGcodePending/);
  assert.match(monitor, /const promptDefault=kind==='order'\?\(bambuGcodePending\?null:grossRevenue\)/);
  assert.match(monitor, /const amountValue=options\.requireManualTotal\?'':/);
  assert.match(monitor, /options\.defaultAmount===null\|\|options\.defaultAmount===undefined/);
  assert.match(monitor, /finish\(\{customerCharge:n,manualCost\}\)/);
  assert.match(monitor, /const inputAmount=bambuGcodePending&&kind==='order'\?Number\(dialogResult\.customerCharge\):dialogResult/);
  assert.match(monitor, /bambuGcodePending\?manualCostAmount:estimatedTotal/);
});

test('a pending A1 accounting shell is reused even when automatic G-code reading started earlier', () => {
  assert.match(monitor, /pendingBambuSession=!!\(old&&old\.manualGcodePending===true&&old\.printerAdapter==='bambu-lan'/);
  assert.match(monitor, /pendingBambuSession\|\|\(trackedJobIdAtRead&&String\(old\.id\|\|''\)===trackedJobIdAtRead\)/);
});

test('manual A1 movements stay explicitly pending and cannot deduct stock from unvalidated G-code', () => {
  assert.match(monitor, /job\.items=\[\];job\.manualGcodePending=true;job\.gcodeValidated=false/);
  assert.match(monitor, /gcodePending:bambuGcodePending,manualCostEntry:bambuGcodePending/);
  assert.match(monitor, /filamentCostComplete:!bambuGcodePending&&unresolved\.length===0/);
  assert.match(monitor, /breakdown:bambuGcodePending\?\{gcodePending:true,manualCostEntry:true,manualCost:amount,filamentCostComplete:false/);
  assert.match(monitor, /bambuJobToken:sameCurrentSession\?/);
  assert.match(monitor, /manualGcodePending:false,gcodeValidated:true/);
});

test('every new A1 dialog or status string has seven translated values', () => {
  const keys = [
    'G-code de Bambu A1 pendiente de validar',
    'El G-code de la Bambu A1 todavía no está validado. No se conoce el consumo real de filamento y no se modificará el inventario con datos incompletos. Puedes registrar ahora el movimiento introduciendo los importes reales. PCP asociará el G-code cuando termine la lectura.',
    'El desglose de filamento y los costes automáticos quedan pendientes de la validación del G-code.',
    'Coste total real de fabricación',
    'Importe cobrado al cliente',
    'Introduce el coste total real de fabricación',
    'Introduce el coste total real de fabricación.',
    'Introduce el importe cobrado al cliente.',
    'G-code pendiente de validar; el importe/coste se ha introducido manualmente y el inventario no se ha modificado.',
    'Consumo de filamento pendiente de validar.',
    'No se puede registrar el movimiento porque la Bambu A1 todavía no muestra un archivo de impresión activo.',
    'No se pudo preparar el registro manual de la Bambu A1. Comprueba la impresora seleccionada e inténtalo de nuevo.',
    'Registra el movimiento con los importes reales mientras termina la lectura del G-code.',
    'La Bambu A1 sigue leyendo el G-code. Puedes registrar el movimiento con los importes reales; el inventario no se modificará hasta validar el consumo.',
    'Pedido de venta registrado. Coste de fabricación: {cost}. Venta base sin impuestos: {net}. Impuesto: {tax}. Total cobrado: {gross}. Comisión: {commission}. Beneficio estimado: {profit}.',
    'Impresión registrada como gasto personal. Coste total de fabricación: {cost}.',
    'Pedido de venta registrado.',
    'Impresión registrada como gasto personal.'
  ];
  for (const key of keys) {
    const line = translations.split('\n').find(row => row.startsWith(`  ${JSON.stringify(key)}: [`));
    assert.ok(line, `translation key exists: ${key}`);
    assert.equal((line.match(/", "/g) || []).length, 6, `seven translations exist: ${key}`);
  }
});

function createDialogHarness() {
  const listeners = new Map();
  const makeInput = () => ({
    value: '',
    validityMessage: '',
    setCustomValidity(value) { this.validityMessage = String(value || ''); },
    reportValidity() { this.reported = true; return !this.validityMessage; },
    addEventListener() {},
    focus() {},
    select() {},
  });
  const amount = makeInput();
  const manualCost = makeInput();
  const cancel = { addEventListener(type, callback) { listeners.set('cancel', callback); } };
  const accept = { addEventListener(type, callback) { listeners.set('accept', callback); } };
  const overlay = {
    className: '',
    html: '',
    set innerHTML(value) { this.html = String(value); },
    get innerHTML() { return this.html; },
    addEventListener() {},
    remove() { this.removed = true; },
    querySelector(selector) {
      if (selector === '#u1CostAmount') return amount;
      if (selector === '#u1CostManualTotal') return manualCost;
      if (selector === '[data-cancel]') return cancel;
      if (selector === '[data-accept]') return accept;
      return null;
    },
  };
  const document = {
    body: { appendChild(node) { this.child = node; } },
    createElement() { return overlay; },
    addEventListener(type, callback) { listeners.set(type, callback); },
    removeEventListener(type) { listeners.delete(type); },
  };
  const context = {
    document,
    window: { PCP_I18N: { t: key => key }, PCP_LOCALE: 'es-ES' },
    Intl,
    Number,
    String,
    Math,
    Promise,
  };
  const start = monitor.indexOf('function u1ShowCostDialog(options){');
  const end = monitor.indexOf('\nasync function u1RegisterAccounting(kind){', start);
  assert.ok(start >= 0 && end > start, 'cost dialog function is present');
  vm.runInNewContext(monitor.slice(start, end) + '\nthis.showDialog = u1ShowCostDialog;', context);
  return { showDialog: context.showDialog, overlay, amount, manualCost, listeners };
}

test('pending A1 personal dialog opens with a blank real-cost field and returns the manual amount', async () => {
  const h = createDialogHarness();
  const resultPromise = h.showDialog({
    kind: 'personal', file: 'active-a1.gcode', currency: 'EUR', formatMoney: n => `${n} €`,
    defaultAmount: null, requireManualTotal: true, manualCostRequired: false, gcodePending: true,
    lines: [], hours: 0,
  });
  assert.match(h.overlay.innerHTML, /G-code de Bambu A1 pendiente de validar/);
  assert.match(h.overlay.innerHTML, /id="u1CostAmount"[^>]*value=""/);
  h.amount.value = '18.75';
  h.listeners.get('accept')();
  assert.equal(await resultPromise, 18.75);
  assert.equal(h.overlay.removed, true);
});

test('pending A1 sale dialog starts blank and returns separate customer charge and actual production cost', async () => {
  const h = createDialogHarness();
  const resultPromise = h.showDialog({
    kind: 'order', file: 'active-a1.gcode', currency: 'EUR', formatMoney: n => `${n} €`,
    defaultAmount: null, requireManualTotal: false, manualCostRequired: true, gcodePending: true,
    lines: [], hours: 0,
  });
  assert.match(h.overlay.innerHTML, /Importe cobrado al cliente/);
  assert.match(h.overlay.innerHTML, /Coste total real de fabricación/);
  assert.match(h.overlay.innerHTML, /id="u1CostAmount"[^>]*value=""/);
  h.amount.value = '32.50';
  h.manualCost.value = '17.25';
  h.listeners.get('accept')();
  const result = await resultPromise;
  assert.equal(result.customerCharge, 32.5);
  assert.equal(result.manualCost, 17.25);
  assert.equal(h.overlay.removed, true);
});

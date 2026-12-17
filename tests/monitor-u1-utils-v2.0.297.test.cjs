const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const utils = require('../js/monitor-u1-utils.js');
const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

test('material matching ignores brand prefixes but keeps material identity', () => {
  assert.equal(utils.normalizeMaterial('Creality · PETG'), 'PETG');
  assert.equal(utils.materialCompatible('Creality · PETG', 'Generic PETG'), true);
  assert.equal(utils.materialCompatible('Creality · PETG', 'Bambu PLA'), false);
});

test('same-color candidates include different brands and lighter/darker orange shades', () => {
  const spools = [
    {id:'orange', brand:'Brand A', material:'PETG', hex:'#FF8000', remaining:700, initial:1000, price:24},
    {id:'light-orange', brand:'Brand B', material:'PETG', hex:'#FFB347', remaining:500, initial:1000, price:21},
    {id:'dark-orange', brand:'Brand C', material:'PETG', hex:'#CC5500', remaining:600, initial:1000, price:20},
    {id:'pla-orange', brand:'Brand D', material:'PLA', hex:'#FF8C00', remaining:800, initial:1000, price:18}
  ];
  const matches = utils.findSpoolCandidates({material:'Creality PETG', color:'#F98A10'}, spools);
  assert.deepEqual(matches.map(x=>x.spool.id).sort(), ['dark-orange','light-orange','orange']);
});

test('live printer channel maps to the matching G-code row', () => {
  const items = [
    {material:'PETG', color:'#763E29', grams:32, channel:1},
    {material:'PLA', color:'#FFEF3B', grams:16, channel:2},
    {material:'PETG', color:'#9E9B42', grams:20, channel:3}
  ];
  assert.deepEqual(utils.findFilamentMatches(items, {channel:1, material:'Creality PETG', color:'#763E29'}), [0]);
});

test('stable spool id wins over a stale array index and contributes purchase price', () => {
  const spools = [
    {id:'other', initial:1000, price:10},
    {id:'created-from-monitor', initial:1000, price:22}
  ];
  const item = {grams:50, spoolIndex:0, spoolId:'created-from-monitor'};
  assert.equal(utils.resolveSpool(item, spools).spool.id, 'created-from-monitor');
  const result = utils.calculateFilamentCost([item], spools);
  assert.equal(result.missing.length, 0);
  assert.equal(result.total, 1.1);
});

test('unassigned or zero-priced filament cannot silently become a zero-cost accounting row', () => {
  const result = utils.calculateFilamentCost([
    {grams:40},
    {grams:20, spoolId:'no-price'}
  ], [{id:'no-price', initial:1000, price:0}]);
  assert.equal(result.total, 0);
  assert.equal(result.missing.length, 2);
});

test('monitor spool dialog requires purchase price and pre-fills remaining weight for monitor-created spools', () => {
  const source = read('js/calculo-costes-y-presupuestos.js');
  assert.match(source, /quickRemaining=.*monitorSource\?quickInitial:0/);
  assert.match(source, /Precio de compra de la bobina \(obligatorio para el monitor\)/);
  assert.match(source, /price<=0\).*focus\(\)/);
  assert.match(source, /spoolId=window\.PCPMonitorU1Utils/);
  assert.match(source, /String\(brandSelect\.value\|\|''\)\.trim\(\)/, 'the selected brand must be saved, not the original printer vendor');
});

test('manual refresh runs printer discovery plus forced status refresh', () => {
  const monitor = read('js/monitor-u1-interfaz.js');
  const printers = read('js/impresoras.js');
  assert.match(printers, /window\.PCPRefreshPrinters=\(\)=>new Promise/);
  assert.match(printers, /Promise\.resolve\(load\(true,true\)\)/);
  assert.match(printers, /discoverNow\?'&force=1':''/);
  assert.match(monitor, /await window\.PCPRefreshPrinters\(\)/);
  assert.match(monitor, /poll\(true\)/);
  assert.match(monitor, /u1BackgroundPollAll\(true(?:,|\))/);
});

test('monitor-created spool assignment is retained by printer channel until G-code is parsed', () => {
  const monitor = read('js/monitor-u1-interfaz.js');
  assert.match(monitor, /pcp_u1_live_spool_pending_assignments_v331/);
  assert.match(monitor, /u1ApplyPendingLiveSpoolAssignments\(items,spools,printerIp\)/);
  assert.match(monitor, /return applied/);
  assert.match(monitor, /pendingAssignments=JSON\.parse\(localStorage\.getItem\('pcp_u1_live_spool_pending_assignments_v331'/);
  assert.match(monitor, /const savedId=String\(\(physicalSlot\?job\?\.liveSlotSpoolAssignments\?\.\[channel\]:job\?\.liveChannelSpoolAssignments\?\.\[channel\]\)/);
  assert.match(monitor, /selectedSpoolId=spool\.id/);
});


test('pending explicit channel assignment overrides an automatic match and remains pending until G-code row exists', () => {
  const spool = {id:'manual-channel', material:'PETG', hex:'#FF8000', initial:1000, remaining:600, price:25};
  const automatic = {id:'automatic', material:'PETG', hex:'#FF8000', initial:1000, remaining:600, price:20};
  const pending = {'1': {spoolId:'manual-channel', material:'PETG', color:'#FF8000', channel:'1', createdAt:1000}};
  const noRows = utils.applyPendingAssignments([], [spool], pending, 2000);
  assert.equal(noRows.applied, 0);
  assert.ok(noRows.pending['1'], 'keep the user choice until matching G-code arrives');
  const items = [{channel:1, material:'PETG', color:'#FF8000', grams:30, spoolId:'automatic', spoolIndex:1}];
  const applied = utils.applyPendingAssignments(items, [spool, automatic], pending, 2000);
  assert.equal(applied.applied, 1);
  assert.equal(items[0].spoolId, 'manual-channel');
  assert.equal(items[0].spoolIndex, 0);
  assert.equal(Object.keys(applied.pending).length, 0);
});


test('explicit printer-channel selection wins even if G-code material or HEX differs', () => {
  const items = [
    {channel:'1A', material:'PLA', color:'#000000', grams:20},
    {channel:'1B', material:'PETG', color:'#FF8000', grams:30}
  ];
  assert.deepEqual(utils.findFilamentMatches(items, {channel:'1A', material:'PETG', color:'#FF8000'}), [0]);
});


test('strict colour variants include same hue shades but exclude unrelated colours and neutrals', () => {
  const spools = [
    {id:'orange', brand:'Brand A', material:'PETG', hex:'#FF8000', remaining:700},
    {id:'light-orange', brand:'Brand B', material:'PETG', hex:'#FFB347', remaining:500},
    {id:'dark-orange', brand:'Brand C', material:'PETG', hex:'#CC5500', remaining:600},
    {id:'yellow', brand:'Brand D', material:'PETG', hex:'#FFFF00', remaining:900},
    {id:'red', brand:'Brand E', material:'PETG', hex:'#FF0000', remaining:900},
    {id:'black', brand:'Brand F', material:'PETG', hex:'#000000', remaining:900},
    {id:'wrong-material', brand:'Brand G', material:'PLA', hex:'#FF8800', remaining:900}
  ];
  const matches = utils.findSpoolCandidates({material:'Creality PETG-HF', color:'#F98A10'}, spools);
  assert.deepEqual(matches.map(x=>x.spool.id).sort(), ['dark-orange','light-orange','orange']);
});

test('white variants do not offer black, dark grey, or beige inventory', () => {
  const spools = [
    {id:'white', material:'PETG', hex:'#FFFFFF', remaining:500},
    {id:'warm-white', material:'PETG', hex:'#F7F4EE', remaining:400},
    {id:'light-grey', material:'PETG', hex:'#DDDDDD', remaining:500},
    {id:'black', material:'PETG', hex:'#000000', remaining:900},
    {id:'dark-grey', material:'PETG', hex:'#333333', remaining:900},
    {id:'beige', material:'PETG', hex:'#D8C39A', remaining:400}
  ];
  const matches = utils.findSpoolCandidates({material:'PETG-HF', color:'#FFFFFF'}, spools);
  assert.deepEqual(matches.map(x=>x.spool.id).sort(), ['warm-white','white']);
});

test('live slot renders a translated human-readable colour name beside material and vendor', () => {
  const monitor = read('js/monitor-u1-interfaz.js');
  assert.match(monitor, /PCPColorUtils\?\.namedColor\(parsed\.rgb\)/);
  assert.match(monitor, /PCP_I18N\?\.colorDisplay\?\./);
  assert.match(monitor, /baseDetail=f\.detailText/);
  assert.match(monitor, /\[baseDetail,displayColorName\]/);
});

test('live spool dropdown is not rebuilt while focused and unchanged polls are skipped', () => {
  const monitor = read('js/monitor-u1-interfaz.js');
  assert.match(monitor, /grid\.contains\(document\.activeElement\).*select\[data-u1-live-spool\]/);
  assert.match(monitor, /grid\.dataset\.liveSignature===signature/);
  assert.match(monitor, /grid\.addEventListener\('focusin'/);
  assert.match(monitor, /grid\.addEventListener\('focusout'/);
  assert.match(monitor, /grid\.dataset\.liveSelectFocused==='1'/);
  assert.match(monitor, /grid\.dataset\.liveRenderPending==='1'/);
});

test('orange shade color names are available in all seven secondary languages', () => {
  const translations = read('js/traducciones.js');
  assert.match(translations, /'naranja claro':\["light orange","orange clair","hellorange","arancione chiaro","jasnopomarańczowy","برتقالي فاتح","浅橙色"\]/);
  assert.match(translations, /'naranja oscuro':\["dark orange","orange foncé","dunkelorange","arancione scuro","ciemnopomarańczowy","برتقالي داكن","深橙色"\]/);
});


test('automatic G-code row matching does not pair white filament with black or beige stock', () => {
  const rows = [
    {material:'PETG-HF', color:'#FFFFFF', grams:30},
    {material:'PETG-HF', color:'#000000', grams:20},
    {material:'PETG-HF', color:'#D8C39A', grams:15}
  ];
  assert.deepEqual(utils.findFilamentMatches(rows, {material:'PETG', color:'#FFFFFF'}), [0]);
});

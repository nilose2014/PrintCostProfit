'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const monitor = fs.readFileSync(path.join(root, 'js/monitor-u1-interfaz.js'), 'utf8');
const inventory = fs.readFileSync(path.join(root, 'js/calculo-costes-y-presupuestos.js'), 'utf8');
const translations = fs.readFileSync(path.join(root, 'js/traducciones.js'), 'utf8');
const html = fs.readFileSync(path.join(root, 'Print_Cost_Profit.html'), 'utf8');

test('personal expense can be entered manually when one or more filament spools have no purchase price', () => {
  assert.match(monitor, /if\(unresolved\.length&&kind==='order'\)/);
  assert.match(monitor, /requireManualTotal:kind==='personal'&&unresolved\.length>0/);
  assert.match(monitor, /missingFilamentMaterials:unpricedMaterials\.map/);
  assert.match(monitor, /filamentCostComplete:unresolved\.length===0/);
  assert.match(monitor, /unpricedMaterials:unpricedMaterials/);
  assert.match(monitor, /el importe total fue introducido manualmente/);
});

test('manual total stays blank and must be positive when filament cost is incomplete', () => {
  assert.match(monitor, /const amountValue=options\.requireManualTotal\?'':/);
  assert.match(monitor, /options\.requireManualTotal&&n<=0/);
  assert.match(monitor, /Introduce el importe total real del gasto, incluyendo los filamentos sin precio/);
});

test('sales orders remain blocked when a used filament has no valid purchase price', () => {
  const at = monitor.indexOf("if(unresolved.length&&kind==='order')");
  const next = monitor.indexOf('// Calcula el coste completo', at);
  assert.ok(at >= 0 && next > at);
  assert.match(monitor.slice(at, next), /alert\(message\);return;/);
});

test('an assigned spool without a price is labelled clearly and can be edited instead of duplicated', () => {
  assert.match(monitor, /Bobina asignada, pero falta el precio de compra o el peso inicial/);
  assert.match(monitor, /data-u1-live-edit/);
  assert.match(monitor, /data-u1-edit-spool/);
  assert.match(monitor, /data-u1-spool-index/);
  assert.match(monitor, /Completar precio de esta bobina/);
  assert.match(inventory, /idEditIndex=data\.editSpoolId/);
  assert.match(inventory, /fallbackEditIndex/);
  assert.match(inventory, /existingSpoolSignature/);
  assert.match(inventory, /list\[index\]=item/);
  assert.match(inventory, /Deliberately preserve remaining, remainingBySpool, quantity and all assignment metadata/);
});

test('editing a spool preserves remaining stock and RFID data is not used to rewrite inventory stock', () => {
  assert.match(inventory, /const existingRemaining=Array\.isArray\(existingSpool\?\.remainingBySpool\)/);
  assert.match(inventory, /const perSpoolRemaining=Array\.isArray\(current\.remainingBySpool\)/);
  assert.match(inventory, /preservedColorName=String\(current\.colorName\|\|current\.color\|\|namedColor\(currentHex\)\)/);
  assert.match(inventory, /item=\{\.\.\.current,material:current\.material\|\|currentMaterial,brand,color:current\.color\|\|preservedColorName,colorName:current\.colorName\|\|preservedColorName/);
  assert.match(inventory, /hex:current\.hex\|\|current\.colorHex\|\|data\.hex\|\|currentHex/);
  assert.match(inventory, /Deliberately preserve remaining, remainingBySpool, quantity and all assignment metadata/);
  assert.doesNotMatch(inventory.slice(inventory.indexOf('if(isEditing){'), inventory.indexOf('}else{', inventory.indexOf('if(isEditing){'))), /item\.remaining\s*=/);
  assert.match(html, /El peso de etiqueta RFID no representa los gramos restantes de la bobina/);
});

test('new monitor expense warnings and spool-edit labels are translated centrally', () => {
  const keys = [
    'Bobina asignada, pero falta el precio de compra o el peso inicial',
    'Completar precio de esta bobina',
    'Completar datos de bobina',
    'Se actualizará esta bobina del inventario. El stock restante y las asignaciones no se modificarán.',
    'El stock restante se conserva exactamente como está en el inventario. La lectura RFID de la impresora no modifica este valor.',
    'Coste de filamento incompleto',
    'Introduce el importe total real',
    'No se puede registrar el pedido: falta asignar una bobina con precio de compra válido para {materials}. Completa el precio de la bobina o selecciona otra con precio registrado.',
    'Hay filamentos sin precio de compra. Puedes registrar el gasto personal introduciendo el importe real; no se inventará el coste del material.',
    'Atención: el desglose de filamento está incompleto. El total guardado es el importe manual que has introducido.'
  ];
  for (const key of keys) assert.ok(translations.includes(JSON.stringify(key)), `translation key exists: ${key}`);
});

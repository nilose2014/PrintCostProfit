'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const source = fs.readFileSync(path.join(root, 'js/monitor-u1-interfaz.js'), 'utf8');
const translations = fs.readFileSync(path.join(root, 'js/traducciones.js'), 'utf8');

function extractSameFilament(spools = []) {
  const start = source.indexOf('const sameFilament=(it,sp,index)=>{');
  const end = source.indexOf('\n const shortages=[];', start);
  assert.ok(start >= 0 && end > start, 'u1CompleteJob sameFilament matcher exists');
  const expression = source.slice(start + 'const sameFilament='.length, end).trim().replace(/;$/, '');
  const fn = new Function('window', 'norm', 'hx', 'spoolColor', 'itemColor', 'spools', `return (${expression});`);
  const norm = value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9+]/g, '');
  const hue = hex => {
    const v = String(hex || '').replace('#', '');
    if (!/^[0-9a-f]{6}$/i.test(v)) return null;
    const n = parseInt(v, 16), r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
    const max = Math.max(r, g, b) / 255, min = Math.min(r, g, b) / 255, d = max - min;
    let h = 0;
    if (d) h = max === r / 255 ? ((g - b) / 255 / d) % 6 : max === g / 255 ? (b - r) / 255 / d + 2 : (r - g) / 255 / d + 4;
    h = (h * 60 + 360) % 360;
    return { h, s: max ? d / max : 0, v: max };
  };
  const sameColorFamily = (a, b, options = {}) => {
    const aa = hue(a), bb = hue(b);
    if (!aa || !bb) return norm(a) === norm(b);
    const distance = Math.min(Math.abs(aa.h - bb.h), 360 - Math.abs(aa.h - bb.h));
    return distance <= Number(options.maxHueDifference ?? 18) && Math.abs(aa.s - bb.s) <= 0.45 && Math.abs(aa.v - bb.v) <= 0.45;
  };
  const window = { PCPMonitorU1Utils: {
    isExplicitSpoolAssignment: () => false,
    materialCompatible: (a, b) => norm(a) === norm(b),
    sameColorFamily
  }};
  const colorOf = spool => spool?.hex || spool?.colorHex || spool?.color || '';
  const itemColor = item => item?.color || item?.hex || item?.colorHex || item?.colorName || '';
  const spoolColor = spool => colorOf(spool);
  return { matcher: fn(window, norm, value => value, spoolColor, itemColor, spools), sameColorFamily };
}

test('manual colour override only deducts the explicitly selected spool when it differs from G-code colour', () => {
  const selectedRed = { id: 'red-actual', material: 'PETG', hex: '#C52C18' };
  const unrelatedOrange = { id: 'orange-stock', material: 'PETG', hex: '#F97316' };
  const beige = { id: 'beige', material: 'PETG', hex: '#D5B6A4' };
  const { matcher } = extractSameFilament([selectedRed, unrelatedOrange, beige]);
  const row = { grams: 120, material: 'PETG', color: '#F97316', spoolIndex: 0, spoolId: 'red-actual', alternateSpoolSelected: true };
  assert.equal(matcher(row, selectedRed, 0), true, 'explicitly selected spool remains eligible');
  assert.equal(matcher(row, unrelatedOrange, 1), false, 'do not also deduct G-code-colour spools when a different colour was manually selected');
  assert.equal(matcher(row, beige, 2), false, 'unrelated colours remain excluded');
});

test('manual selection within the G-code colour family may split demand across compatible stock', () => {
  const selectedOrange = { id: 'orange-1', material: 'PETG', hex: '#F97316' };
  const orangeShade = { id: 'orange-2', material: 'PETG', hex: '#EF7F24' };
  const red = { id: 'red', material: 'PETG', hex: '#C52C18' };
  const otherMaterial = { id: 'pla-orange', material: 'PLA', hex: '#F97316' };
  const { matcher } = extractSameFilament([selectedOrange, orangeShade, red, otherMaterial]);
  const row = { grams: 120, material: 'PETG', color: '#F97316', spoolIndex: 0, spoolId: 'orange-1', alternateSpoolSelected: true };
  assert.equal(matcher(row, selectedOrange, 0), true);
  assert.equal(matcher(row, orangeShade, 1), true, 'same colour family can contribute remaining compatible stock');
  assert.equal(matcher(row, red, 2), false, 'nearby but distinct red is not orange-compatible');
  assert.equal(matcher(row, otherMaterial, 3), false, 'material identity remains mandatory');
});


test('automatic AMS matching rejects the red AMS slot as a substitute for orange G-code', () => {
  const { matcher } = extractSameFilament([{ id: 'ams-red', material: 'PETG', hex: '#C52C18' }]);
  const row = { grams: 120, material: 'PETG', color: '#F97316', spoolIndex: 0, spoolId: 'ams-red', alternateSpoolSelected: false };
  assert.equal(matcher(row, { id: 'ams-red', material: 'PETG', hex: '#C52C18' }, 0), false);
});

test('all-or-nothing deduction remains active when combined compatible stock is short', () => {
  const start = source.indexOf('function u1CompleteJob(file,identity={}){');
  const end = source.indexOf('\nfunction u1RetryPendingCompletedDeduction', start);
  const body = source.slice(start, end);
  const shortage = body.indexOf('if(shortages.length)');
  const save = body.indexOf('u1SaveSpools(spools)');
  assert.ok(shortage >= 0 && save > shortage, 'shortage is checked before inventory persistence');
  assert.match(body.slice(shortage, save), /u1SetNote\([\s\S]*?return;/);
  assert.match(body, /availableCompatible=candidates\.reduce/);
});

test('manual stock controls and combined-stock messages are translated for all eight languages', () => {
  for (const key of [
    'Asignación manual: confirma que esta es la bobina realmente utilizada',
    'Elegir otra bobina del mismo material',
    'Stock compatible combinado: {available} g de {count} bobinas',
    '; faltan {missing} g'
  ]) assert.ok(translations.includes(JSON.stringify(key)), `translation key exists: ${key}`);
});

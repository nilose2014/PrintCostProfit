 'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const utils = require('../js/monitor-u1-utils.js');
const root = path.resolve(__dirname, '..');
const ui = fs.readFileSync(path.join(root, 'js/monitor-u1-interfaz.js'), 'utf8');
const translations = fs.readFileSync(path.join(root, 'js/traducciones.js'), 'utf8');

test('una bobina única de la misma marca, material y familia de color se autoasigna', () => {
  const spools = [
    { id: 'creality-red', brand: 'Creality', material: 'PLA', hex: '#FF0000', remaining: 600, price: 18 },
    { id: 'other-red', brand: 'Generic', material: 'PLA', hex: '#FF0000', remaining: 600, price: 16 }
  ];
  const compatible = utils.findSpoolCandidates({ material: 'PLA', color: '#FF0000' }, spools, { maxHueDifference: 30 });
  const sameBrand = utils.filterSpoolCandidatesByBrand(compatible, 'Creality');
  assert.deepEqual(sameBrand.map(x => x.spool.id), ['creality-red']);
});

test('la marca Creality se reconoce aunque el inventario la guarde como Creality 3D', () => {
  const spools = [{ id: 'creality-3d-white', brand: 'Creality 3D', material: 'PLA', hex: '#FFFFFF', remaining: 600, price: 18 }];
  const compatible = utils.findSpoolCandidates({ material: 'PLA', color: '#FFFFFF' }, spools, { maxHueDifference: 30 });
  assert.deepEqual(utils.filterSpoolCandidatesByBrand(compatible, 'Creality').map(x => x.spool.id), ['creality-3d-white']);
});

test('si no existe bobina de la misma marca, la otra marca compatible se ofrece, no se autoasigna', () => {
  const spools = [
    { id: 'generic-dark-red', brand: 'Generic', material: 'PLA', hex: '#8B0000', remaining: 500, price: 14 }
  ];
  const compatible = utils.findSpoolCandidates({ material: 'PLA', color: '#FF0000' }, spools, { maxHueDifference: 30 });
  assert.equal(compatible.length, 1, 'dark red remains a compatible red-family option');
  assert.equal(utils.filterSpoolCandidatesByBrand(compatible, 'Creality').length, 0, 'different brand must require user choice');
});

test('se admiten tonos próximos de la misma familia, incluido rojo anaranjado', () => {
  const spools = [
    { id: 'red-dark', brand: 'Other', material: 'PLA', hex: '#8B0000', remaining: 400, price: 15 },
    { id: 'red-orange', brand: 'Other', material: 'PLA', hex: '#FF4500', remaining: 450, price: 15 },
    { id: 'blue', brand: 'Other', material: 'PLA', hex: '#0000FF', remaining: 450, price: 15 }
  ];
  const compatible = utils.findSpoolCandidates({ material: 'PLA', color: '#FF0000' }, spools, { maxHueDifference: 30 });
  assert.deepEqual(compatible.map(x => x.spool.id).sort(), ['red-dark', 'red-orange']);
});

test('tres slots iguales reservan tres registros de inventario distintos automáticamente', () => {
  const spools = ['spool-a', 'spool-b', 'spool-c'].map(id => ({ id }));
  const reserved = new Set();
  const selected = [0, 1, 2].map(() => utils.takeNextUnreservedSpoolCandidate(spools.map((spool, index) => ({ spool, index })), reserved));
  assert.deepEqual(selected.map(item => item.spool.id), ['spool-a', 'spool-b', 'spool-c']);
  assert.equal(utils.takeNextUnreservedSpoolCandidate(spools.map((spool, index) => ({ spool, index })), reserved), null);
});

test('la bobina ya asignada a un slot no vuelve a ofrecerse en otro slot CFS', () => {
  const spools = [
    { id: 'red-a', brand: 'Creality', material: 'PLA', hex: '#FF0000', remaining: 500, price: 14 },
    { id: 'red-b', brand: 'Creality', material: 'PLA', hex: '#FF0000', remaining: 500, price: 14 }
  ];
  const candidates = utils.findSpoolCandidates({ material: 'PLA', color: '#FF0000' }, spools, { maxHueDifference: 30 });
  const job = { liveSlotSpoolAssignments: { '1': 'red-a' }, items: [] };
  assert.deepEqual(utils.filterCfsSpoolCandidatesForSlot(candidates, job, {}, '3').map(x => x.spool.id), ['red-b']);
});

test('la interfaz no ofrece Cambiar bobina; una asignación guardada oculta el selector', () => {
  assert.doesNotMatch(ui, /data-u1-live-change/);
  assert.doesNotMatch(ui, /Cambiar bobina/);
  assert.match(ui, /const showSelect=!!\(candidates\.length&&!hasSavedSelection&&!autoCandidate\)/);
  assert.match(ui, /if\(!savedId&&sameBrandCandidates\.length\)/);
});

test('si no hay marca coincidente muestra el selector de alternativas y Añadir bobina al inventario', () => {
  assert.match(ui, /const addButton=present&&!hasSavedSelection&&!sameBrandCandidates\.length/);
  assert.match(ui, /t\('Añadir bobina al inventario'\)/);
  assert.match(ui, /const select=showSelect/);
});

test('Añadir bobina al inventario está traducido en los siete idiomas adicionales', () => {
  const index = translations.indexOf('"Añadir bobina al inventario"');
  assert.ok(index >= 0, 'missing translation key');
  const next = translations.slice(index, translations.indexOf(']', index) + 1);
  const matches = next.match(/"(?:[^"\\]|\\.)*"/g) || [];
  assert.equal(matches.length, 8, 'Spanish source key plus seven translated values');
});

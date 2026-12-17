// Regression tests for Bambu A1 active print ↔ imported G-code association.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const association = require('../js/bambu-job-association.js');

test('Bambu task name matches the same imported G-code basename', () => {
  assert.equal(association.matchesPrintFilename('Charizard_plate_2', 'Charizard_plate_2.gcode'), true);
  assert.equal(association.matchesPrintFilename('Charizard_plate_2', 'C:/Exports/CHARIZARD-PLATE-2.GCODE'), true);
});

test('file matching is exact and never uses partial prefixes', () => {
  assert.equal(association.matchesPrintFilename('Charizard_plate_2', 'Charizard_plate_20.gcode'), false);
  assert.equal(association.matchesPrintFilename('dragon_plate', 'dragon_plate_old.gcode'), false);
  assert.equal(association.matchesPrintFilename('', 'unknown.gcode'), false);
});

test('filename normalization handles accents, folders and G-code extensions', () => {
  assert.equal(association.normalizePrintFilename('C:/jobs/Café_2.GCODE'), 'cafe2');
  assert.equal(association.matchesPrintFilename('Café_2', 'Cafe_2.gcode'), true);
});

test('association requires at least one real positive filament weight', () => {
  assert.equal(association.hasUsableFilamentWeights([{ grams: 12.4 }]), true);
  assert.equal(association.hasUsableFilamentWeights([{ grams: 0 }, { grams: -2 }]), false);
  assert.equal(association.hasUsableFilamentWeights([{ grams: 'unknown' }]), false);
  assert.equal(association.hasUsableFilamentWeights(null), false);
});

test('monitor creates a Bambu job only from a matching imported G-code snapshot', () => {
  const monitor = read('js/monitor-u1-interfaz.js');
  assert.match(monitor, /function u1TryAttachBambuImportedGcode\(activeFile,status=\{\}\)/);
  assert.match(monitor, /association\.matchesPrintFilename\(activeFile,imported\.file\)/);
  assert.match(monitor, /association\.hasUsableFilamentWeights\(imported\.filaments\)/);
  assert.match(monitor, /source:'bambu-lan-imported-gcode'/);
  assert.match(monitor, /gcodeAssociatedBy:'normalized-filename-match'/);
  assert.match(monitor, /u1TryAttachBambuImportedGcode\(p\.filename,s\)/);
  assert.match(monitor, /function u1UpdateSendCalculateButton\(\)/);
  assert.match(monitor, /function u1OpenBambuGcodeImport\(file\)/);
  const openAction = monitor.slice(monitor.indexOf('function u1OpenBambuGcodeImport'), monitor.indexOf('function u1TryAttachBambuImportedGcode'));
  assert.match(openAction, /tab\.click\(\)/);
  assert.match(openAction, /input\.click\(\)/);
  assert.match(monitor, /button\.dataset\.i18n=key/);
});

test('Bambu live RFID percentage is not used as filament grams', () => {
  const monitor = read('js/monitor-u1-interfaz.js');
  const start = monitor.indexOf('function u1TryAttachBambuImportedGcode');
  const end = monitor.indexOf('\nfunction u1TrackJob', start);
  assert.ok(start >= 0 && end > start);
  const attach = monitor.slice(start, end);
  assert.match(attach, /imported\.filaments\.filter\(f=>Number\(f\?\.grams\)>0\)/);
  assert.doesNotMatch(attach, /remainingPercent|tagWeightGrams|rfid/i);
  assert.match(monitor, /Hasta entonces no calculará costes ni descontará filamento/);
});

test('calculator publishes imported G-code grams and monitor listens even with localized UI', () => {
  const calculator = read('js/calculo-costes-y-presupuestos.js');
  const monitor = read('js/monitor-u1-interfaz.js');
  const html = read('Print_Cost_Profit.html');
  assert.match(calculator, /trustedRows=source!=='local-gcode-import'\|\|parsedFilament/);
  assert.match(calculator, /window\.PCP_CALCULATOR_GCODE_STATE=clean\?state:null/);
  assert.match(calculator, /publishCalculatorGcodeState\(filename,'local-gcode-import'\)/);
  assert.match(monitor, /dataset\.rawState=rawState\.toLowerCase\(\)/);
  assert.match(monitor, /pcp-calculator-gcode-loaded/);
  assert.match(monitor, /dataset\?\.rawState\|\|''/);
  assert.ok(html.indexOf('js/bambu-job-association.js?b=20261214-651') < html.indexOf('js/monitor-u1-interfaz.js?b=20261214-651'));
});

test('new Bambu guidance and success labels have seven translated variants', () => {
  const translations = read('js/traducciones.js');
  const guidanceKey = 'La Bambu Lab A1 está imprimiendo {file}. La conexión LAN solo informa del estado de la impresora y del AMS; no proporciona el G-code ni los gramos por material. Exporta desde Bambu Studio el G-code de este mismo trabajo y pulsa «Importar G-code» en PCP. PCP asociará los materiales cuando valide que coincide el nombre del archivo y que contiene gramos válidos. Hasta entonces no calculará costes ni descontará filamento.';
  const guidanceAt = translations.indexOf(JSON.stringify(guidanceKey));
  assert.ok(guidanceAt >= 0, 'Bambu import guidance translation entry must exist');
  const valuesStart = translations.indexOf('[', guidanceAt);
  const valuesEnd = translations.indexOf(']', valuesStart);
  assert.ok(valuesStart > guidanceAt && valuesEnd > valuesStart, 'Bambu guidance translations must be an array');
  const values = translations.slice(valuesStart + 1, valuesEnd).match(/"(?:[^"\\]|\\.)*"/g) || [];
  assert.equal(values.length, 7);
  assert.match(translations, /Bambu A1: estado recibido por LAN\. Importa el G-code de este mismo trabajo/);
  assert.match(translations, /G-code importado asociado a la impresión activa de Bambu A1/);
  assert.ok(translations.includes(JSON.stringify('Importar G-code')) && translations.includes('Import G-code'), 'Import G-code must be translated in the current dictionary format');
});

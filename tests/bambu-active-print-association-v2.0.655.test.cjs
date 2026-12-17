// Automatic Bambu A1 active-print G-code association contract (PCP 2.0.655).
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const association = require('../js/bambu-job-association.js');

test('Bambu task name matches the exact active G-code project basename', () => {
  assert.equal(association.matchesPrintFilename('Charizard_plate_2', 'Charizard_plate_2.gcode'), true);
  assert.equal(association.matchesPrintFilename('Charizard_plate_2', 'C:/jobs/CHARIZARD-PLATE-2.GCODE'), true);
  assert.equal(association.matchesPrintFilename('Charizard_plate_2', 'Charizard_plate_20.gcode'), false);
});

test('association requires real positive grams and rejects RFID/progress-only values', () => {
  assert.equal(association.hasUsableFilamentWeights([{ grams: 42.5 }]), true);
  assert.equal(association.hasUsableFilamentWeights([{ grams: 0 }, { grams: -2 }, { grams: 'unknown' }]), false);
  assert.equal(association.hasUsableFilamentWeights(null), false);
});

test('Electron verifies exact MQTT job identity before and after the FTPS download', () => {
  const main = read('desktop/electron/main.cjs');
  const start = main.indexOf('async function startBambuGcodeRead');
  const end = main.indexOf('\n  async function scanDirectPrinters', start);
  assert.ok(start >= 0 && end > start, 'Bambu G-code reader must exist');
  const block = main.slice(start, end);
  assert.match(block, /getBambuStatus\(key,true\)/);
  assert.match(block, /normalizeBambuJobName\(activeName\)!==normalizeBambuJobName\(requested\)/);
  assert.match(block, /downloadActiveBambuGcode\(/);
  assert.match(block, /const latest=await getBambuStatus\(key,true\)/);
  assert.match(block, /taskId.*subtaskId.*gcodeStartTime.*gcodeFile/s);
  assert.match(block, /parsed\.items\.length.*parsed\.totalGrams/);
});

test('FTPS client downloads the active project and extracts the active plate G-code', () => {
  const ftps = read('desktop/electron/bambu-ftps-client.cjs');
  assert.match(ftps, /async function downloadActiveBambuGcode/);
  assert.match(ftps, /selectActiveJobFile\(collected, activeNames\)/);
  assert.match(ftps, /extractActiveGcode\(buffer,\s*\{\s*gcodeFile,\s*activeName\s*\}\)/);
  assert.match(ftps, /endpoint\.host\s*=\s*this\.host/);
  assert.match(ftps, /this\.control\.write\(`\$\{command\}\\r\\n`\)/);
  assert.match(ftps, /const preliminary = await this\._readReply\(\)/);
  assert.match(ftps, /session:\s*channel\.session/);
});

test('Bambu G-code parser reads per-material gram metadata and time from native header syntax', () => {
  const parser = read('desktop/electron/bambu-gcode-metadata.cjs');
  assert.ok(parser.includes('total\\s+filament\\s+weight'));
  assert.ok(parser.includes('model\\\\s+printing\\\\s+time'));
  assert.ok(parser.includes('total\\\\s+estimated\\\\s+time'));
});

test('Monitor automatically requests active G-code for printing, paused and completed jobs', () => {
  const monitor = read('js/monitor-u1-interfaz.js');
  assert.match(monitor, /if\(\['printing','paused','complete','completed','finished'\]\.includes\(stateNow\)\)\{const activeGcodePath=String\(v\.file_path\|\|p\.filename\|\|''\)\.trim\(\);u1LoadPrinterGcode\(activeGcodePath/);
  assert.match(monitor, /const activeGcodePath=String\(v\.file_path\|\|p\.filename\|\|''\)\.trim\(\)/, 'Monitor must prefer Moonraker virtual_sdcard.file_path and keep print_stats.filename as fallback');
  assert.match(monitor, /function u1LoadPrinterGcode\(file,runtime=\{\}\)/);
  assert.match(monitor, /filenameB64=.*btoa\(/);
  assert.match(monitor, /PCP_PRINTER_DIRECT\.fetch\(startUrl\)/);
});

test('Bambu send-to-calculator waits for the current printer job and valid G-code grams', () => {
  const monitor = read('js/monitor-u1-interfaz.js');
  assert.match(monitor, /function u1BambuJobReadyForCalculator\(file\)/);
  assert.match(monitor, /job\.printerIp.*u1SelectedPrinterIp/);
  assert.match(monitor, /hasUsableFilamentWeights\(job\.items\)/);
  assert.match(monitor, /Leyendo G-code automáticamente/);
  assert.match(monitor, /Esperando lectura automática del G-code/);
  assert.match(monitor, /if\(bambuSelected&&!u1BambuJobReadyForCalculator\(liveBambuFile\)\)/);
});

test('Bambu accounting uses the same standard PCP cost categories as other printers', () => {
  const monitor = read('js/monitor-u1-interfaz.js');
  assert.match(monitor, /lines:\[\[unresolved\.length\?\'Filamento \(parcial; faltan precios\)\':\'Filamento\',filamentCost\],\['Electricidad',electricityCost\],\['Desgaste de impresora',wearCost\],\['Mantenimiento',maintenanceCost\],\['Mano de obra y extras',laborCost\],\['Reserva por fallos',failureCost\]\]/);
  assert.match(monitor, /u1RegisterAccounting\(kind\)/);
  assert.match(monitor, /u1CompleteJob\(fn\)/);
});

test('automatic Bambu path has no manual G-code import prompt or export guidance', () => {
  const monitor = read('js/monitor-u1-interfaz.js');
  const html = read('Print_Cost_Profit.html');
  assert.doesNotMatch(monitor, /u1OpenBambuGcodeImport|u1TryAttachBambuImportedGcode|Importar G-code/);
  assert.doesNotMatch(html, /Exporta desde Bambu Studio|Importar G-code/);
});

test('automatic-reading status strings are translated in all seven secondary languages', () => {
  const translations = read('js/traducciones.js');
  for (const key of [
    'Leyendo G-code automáticamente…',
    'Esperando lectura automática del G-code…',
    'PCP está descargando y analizando el G-code del trabajo activo de la impresora.',
    'PCP leerá automáticamente los materiales, gramos y tiempo desde el G-code del trabajo activo.',
  ]) {
    const at = translations.indexOf(JSON.stringify(key));
    assert.ok(at >= 0, `Missing translation key: ${key}`);
    const valuesStart = translations.indexOf('[', at);
    const valuesEnd = translations.indexOf(']', valuesStart);
    assert.ok(valuesStart > at && valuesEnd > valuesStart, `Missing translated values: ${key}`);
    const values = translations.slice(valuesStart + 1, valuesEnd).match(/"(?:[^"\\]|\\.)*"/g) || [];
    assert.equal(values.length, 7, `Expected seven secondary translations: ${key}`);
  }
});

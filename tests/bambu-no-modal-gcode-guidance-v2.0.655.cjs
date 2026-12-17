'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const monitor = fs.readFileSync(path.join(root, 'js/monitor-u1-interfaz.js'), 'utf8');
const html = fs.readFileSync(path.join(root, 'Print_Cost_Profit.html'), 'utf8');
const start = monitor.indexOf('async function u1RegisterAccounting(kind)');
const end = monitor.indexOf('\n }', start);
assert.ok(start >= 0 && end > start, 'accounting handler must exist');
const handler = monitor.slice(start, end);
const guardStart = handler.indexOf('if(bambuSelected&&!u1BambuJobReadyForCalculator(liveBambuFile))');
assert.ok(guardStart >= 0, 'Bambu accounting must wait for automatically parsed active-job G-code');
const guard = handler.slice(guardStart, handler.indexOf('if(!job||!job.file)', guardStart));
assert.match(guard, /u1SetNote\(/, 'the waiting/error state must be shown inline in the Monitor');
assert.match(guard, /u1LoadPrinterGcode\(liveBambuFile\)/, 'the Monitor must start the automatic G-code reader');
assert.doesNotMatch(guard, /alert\s*\(/, 'Bambu G-code waiting must not show a blocking browser alert');
assert.doesNotMatch(monitor, /u1OpenBambuGcodeImport|u1TryAttachBambuImportedGcode|Importar G-code/,
  'the former manual import flow must not return');
assert.doesNotMatch(html, /Exporta desde Bambu Studio|Importar G-code/,
  'the UI must not tell users to export and import the file manually');
assert.match(html, /id="u1-error" role="status" aria-live="polite"/,
  'the Monitor must expose an accessible live status region');
console.log('PASS Bambu A1 now waits inline for automatic LAN G-code reading; no manual import prompt or blocking alert remains.');

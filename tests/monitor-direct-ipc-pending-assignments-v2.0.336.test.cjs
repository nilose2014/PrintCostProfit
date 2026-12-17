'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const monitor = read('js/monitor-u1-interfaz.js');
const preload = read('desktop/electron/preload.cjs');
const main = read('desktop/electron/main.cjs');
const translations = read('js/traducciones.js');

function extractFunction(source, startToken, nextToken) {
  const start = source.indexOf(startToken);
  assert.ok(start >= 0, `Function not found: ${startToken}`);
  const end = source.indexOf(nextToken, start + startToken.length);
  assert.ok(end > start, `Could not find function boundary after ${startToken}`);
  return source.slice(start, end);
}

test('pendingAssignments se inicializa antes de usarse en el render CFS', () => {
  const fn = extractFunction(monitor, 'function u1RenderLiveFilaments(channels){', '\nfunction ');
  const declaration = fn.indexOf('let pendingAssignments={}');
  const use = fn.indexOf('u1CfsSelectedSpoolsBySlot(job,spools,pendingAssignments)');
  assert.ok(declaration >= 0, 'pendingAssignments must be initialized inside the render function');
  assert.ok(use >= 0, 'selected CFS spools must use pendingAssignments');
  assert.ok(declaration < use, 'pendingAssignments must be initialized before it is read (no temporal-dead-zone error)');
  assert.equal((fn.match(/let pendingAssignments=/g) || []).length, 1, 'there must be exactly one declaration');
});

test('Electron routes printer requests through preload IPC directly to Moonraker', () => {
  assert.match(preload, /ipcRenderer\.invoke\('pcp-printer:request',ip,action,params\)/);
  assert.match(preload, /action='status'/);
  assert.match(main, /ipcMain\.handle\('pcp-printer:request'/);
  assert.match(main, /case 'status': return bambuConfig \? getBambuStatus\(key,!!params\.force\) : directPrinterStatus\(key,!!params\.force\)/);
  assert.match(main, /async function moonrakerFetch\(/);
  assert.match(main, /moonrakerJson\(key,'\/printer\/objects\/query/);
});

test('un error del renderer después de recibir Moonraker no se etiqueta como puente desconectado', () => {
  assert.match(monitor, /let printerStatusReceived=false/);
  assert.match(monitor, /printerStatusReceived=true;u1RenderLiveFilaments/);
  assert.match(monitor, /if\(printerStatusReceived\)\{console\.error\('\[PCP Monitor\] Moonraker respondió/);
  assert.match(monitor, /Error al actualizar el Monitor: \{error\}/);
  assert.match(monitor, /window\.PCP_PRINTER_DIRECT\?\(window\.PCP_I18N\?\.format\('No se pudo consultar la impresora directamente mediante Moonraker/);
});

test('los dos mensajes nuevos del Monitor tienen traducciones en siete idiomas adicionales', () => {
  for (const key of [
    'Error al actualizar el Monitor: {error}',
    'No se pudo consultar la impresora directamente mediante Moonraker: {error}. Comprueba la IP y que Moonraker responda en el puerto 7125.'
  ]) {
    const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const match = translations.match(new RegExp('"' + escaped + '"\\s*:\\s*\\[([^\\]]+)\\]'));
    assert.ok(match, `Missing translation key: ${key}`);
    const values = [...match[1].matchAll(/"(?:[^"\\]|\\.)*"/g)];
    assert.equal(values.length, 7, `Expected seven non-Spanish translations for: ${key}`);
  }
});

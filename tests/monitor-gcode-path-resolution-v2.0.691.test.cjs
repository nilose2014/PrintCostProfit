'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');

test('Monitor uses virtual_sdcard.file_path when Moonraker provides the real active path', () => {
  const monitor = fs.readFileSync(path.join(root, 'js/monitor-u1-interfaz.js'), 'utf8');
  assert.match(monitor, /activeGcodePath=String\(v\.file_path\|\|p\.filename\|\|''\)/);
  assert.match(monitor, /u1LoadPrinterGcode\(activeGcodePath/);
});

test('Electron recovers a Moonraker 404 through the recursive gcodes file index', () => {
  const main = fs.readFileSync(path.join(root, 'desktop/electron/main.cjs'), 'utf8');
  assert.match(main, /fetchMoonrakerGcodeSource\(source, remotePath =>/);
  assert.match(main, /server\/files\/list\?root=gcodes/);
  assert.match(main, /allowNotFound:true/);
});

test('Bambu active project lookup is bounded and checks nested SD-card folders', () => {
  const ftps = fs.readFileSync(path.join(root, 'desktop/electron/bambu-ftps-client.cjs'), 'utf8');
  assert.match(ftps, /maxDirectories = 48/);
  assert.match(ftps, /maxDepth = 3/);
  assert.match(ftps, /queue\.push\(\{ path: entryPath, depth: current\.depth \+ 1 \}\)/);
  assert.ok(ftps.includes("primaryNormalized.replace(/(?:plate|pl)\\d+$/, '')"));
});

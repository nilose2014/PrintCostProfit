'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const pkg = JSON.parse(read('package.json'));
const html = read('Print_Cost_Profit.html');
const renderer = read('js/printer-cameras-v2.0.20.js');
const preload = read('desktop/electron/preload.cjs');
const main = read('desktop/electron/main.cjs');
const translations = read('js/traducciones.js');

const cameraScript = html.match(/<script\b[^>]*src=[\"']js\/printer-cameras-v2\.0\.20\.js\?b=([^\"']+)[\"'][^>]*>/i);
assert.ok(cameraScript, 'Bambu camera renderer must be loaded by the application HTML');
const expectedBuildSuffix = pkg.version.replace(/\D/g, '');
assert.match(cameraScript[1], new RegExp(`^\\d{8}-${expectedBuildSuffix}$`), 'Bambu camera renderer must use the current build cache key');
for (const entry of ['desktop-api.js', 'storage-client.js']) {
  assert.ok(html.includes(`${entry}?b=${cameraScript[1]}`), `${entry} must share the current build cache key`);
}
const cameraContract = pkg.scripts['test:bambu-camera']?.match(/tests\/bambu-camera-integration-v[0-9.]+\.cjs/)?.[0];
assert.ok(cameraContract && fs.existsSync(path.join(root, cameraContract)), 'Bambu camera script must run an existing integration contract');
assert.match(renderer, /pcp_u1_discovered_printers/);
assert.match(renderer, /printerAdapter==='bambu-lan'\|\|p\.protocol==='bambu-mqtts'/);
assert.match(renderer, /return stored==='url'\|\|stored==='web'\?stored:'bambu'/);
assert.match(renderer, /data-bambu-ip=/);
assert.match(renderer, /PCP_CAMERA_BRIDGE\?\.bambuFrame\?\./);
assert.match(renderer, /printers\.filter\(p=>modeOf\(p\)==='auto'\)/);
assert.ok(renderer.indexOf("if(isBambu(p))return stored") < renderer.indexOf("stored==='auto'"), 'Bambu protocol routing must take precedence over generic auto discovery');
assert.match(preload, /bambuFrame:ip=>ipcRenderer\.invoke\('pcp-camera:bambu-frame',ip\)/);
assert.match(main, /ipcMain\.handle\('pcp-camera:bambu-frame'/);
assert.match(main, /const config = bambuConfigFor\(key\)/);
assert.match(main, /bambuCameraClient\.readFrame\(\{ host: key, accessCode: config\.accessCode \}\)/);
assert.ok(pkg.build.files.includes('desktop/electron/bambu-camera-client.cjs'), 'camera transport must be packaged inside app.asar');
assert.ok(pkg.scripts['test:bambu-camera'], 'Bambu camera tests must be available as an npm script');
for (const key of [
  'Bambu Lab A1 (LAN)',
  'Cámara de la Bambu Lab A1',
  'Cámara Bambu A1: utiliza el código LAN guardado y una conexión cifrada en el puerto 6000.',
  'Conectando a la cámara Bambu Lab A1…',
  'No se pudo obtener la imagen de la Bambu Lab A1. Comprueba que esté conectada y que la cámara LAN esté disponible.',
]) {
  const marker = `\"${key}\"`;
  const index = translations.indexOf(marker);
  assert.ok(index >= 0, `Missing translated camera label: ${key}`);
  const open = translations.indexOf('[', index + marker.length);
  const close = translations.indexOf(']', open + 1);
  assert.ok(open >= 0 && close > open, `Malformed translation entry: ${key}`);
  const values = translations.slice(open + 1, close).match(/\"(?:\\.|[^\"\\])*\"/g) || [];
  assert.equal(values.length, 7, `Translation must cover seven non-Spanish languages: ${key}`);
}
console.log(`PASS PCP ${pkg.version}: Bambu A1 camera is routed to the native TLS/JPEG transport, never Moonraker webcam URL probing; translations and Electron packaging are present.`);

#!/usr/bin/env node
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const exists = file => fs.existsSync(path.join(root, file));
const pkg = JSON.parse(read('package.json'));
const lock = JSON.parse(read('package-lock.json'));
const core = JSON.parse(read('moldlab-core/package.json'));
assert.match(pkg.version, /^\d+\.\d+\.\d+$/, 'PCP package version must be valid');
assert.equal(read('VERSION').trim(), pkg.version);
assert.equal(read('BUILD_ID').trim(), pkg.version);
assert.equal(lock.version, pkg.version);
assert.equal(lock.packages[''].version, pkg.version);
assert.equal(lock.packages['moldlab-core'].version, core.version);
assert.match(core.version, /^\d+\.\d+\.\d+$/, 'MoldLab Core version must be valid');
assert.equal(pkg.license, 'GPL-3.0-only');
for (const file of ['desktop/electron/bambu-ftps-client.cjs','desktop/electron/bambu-gcode-metadata.cjs','desktop/electron/bambu-lan-client.cjs']) {
  assert.ok(exists(file), `Missing Bambu runtime file ${file}`);
  assert.ok(pkg.build.files.includes(file), `${file} must be included in app.asar`);
}
for (const file of ['desktop/electron/tests/bambu-ftps-gcode.test.cjs','tests/bambu-automatic-gcode-v2.0.655.cjs']) assert.ok(exists(file));
const main = read('desktop/electron/main.cjs');
assert.match(main, /require\('\.\/bambu-lan-client\.cjs'\)/);
assert.match(main, /require\('\.\/bambu-ftps-client\.cjs'\)/);
assert.match(main, /require\('\.\/bambu-gcode-metadata\.cjs'\)/);
assert.match(main, /safeStorage\.encryptString\(JSON\.stringify\(readBambuConfigs\(\)\)\)/);
assert.match(main, /safeStorage\.decryptString\(encrypted\)/);
assert.match(main, /bambu-lan-printers-v1\.enc/);
assert.match(main, /case 'gcode-start': return bambuConfig \? startBambuGcodeRead/);
assert.match(main, /downloadActiveBambuGcode\(/);
assert.match(main, /taskId','subtaskId','gcodeStartTime','gcodeFile/);
const client = read('desktop/electron/bambu-lan-client.cjs');
assert.match(client, /port: 8883/);
assert.match(client, /rejectUnauthorized: false/);
assert.match(client, /username: 'bblp'/);
assert.match(client, /device\/\$\{this\.serial\}\/report/);
assert.match(client, /device\/\$\{this\.serial\}\/request/);
assert.match(client, /command: 'pushall'/);
assert.match(client, /tagWeightGrams: null/);
assert.match(client, /remainingPercent: finiteNumber/);
assert.match(client, /source: 'bambu-ams-lite'/);
assert.match(client, /source: 'bambu-external-spool'/);
const form = read('Print_Cost_Profit.html');
for (const id of ['pcpBambuA1Ip','pcpBambuA1Serial','pcpBambuA1AccessCode','pcpBambuA1Connect','pcpBambuA1Remove','pcpBambuA1Status']) assert.match(form, new RegExp(`id="${id}"`));
assert.match(form, /id="pcpBambuA1AccessCode" type="password"/);
assert.match(form, /misma red local/);
const ui = read('js/monitor-bambu-a1.js');
assert.match(ui, /pcpBambuA1AccessCode/);
assert.match(ui, /access\.value = ''/);
assert.match(ui, /bambu-configure/);
assert.match(ui, /bambu-remove/);
assert.doesNotMatch(ui, /localStorage\.(?:setItem|getItem)\([^\n]*accessCode/i);
assert.match(ui, /rememberPrinter\(info, selectPrinter = true\)/);
assert.match(ui, /pcp_u1_discovered_printers/);
const monitor = read('js/monitor-u1-interfaz.js');
assert.match(monitor, /printerAdapter==='bambu-lan'/);
assert.match(monitor, /u1LoadPrinterGcode\(activeGcodePath,/);
assert.match(monitor, /u1BambuJobReadyForCalculator/);
assert.match(monitor, /u1RegisterAccounting/);
assert.match(monitor, /Restante en la bobina: '\+remainPercent\+'%'/);
assert.match(monitor, /maxHueDifference:job\.printerAdapter==='bambu-lan'\?10:18/);
const translations = read('js/traducciones.js');
for (const key of [
 'Esperando lectura automática del G-code…',
 'Conectando por FTPS al almacenamiento local de Bambu…',
 'G-code de Bambu leído y asociado al trabajo activo.',
 'PCP leerá automáticamente los materiales, gramos y tiempo desde el G-code del trabajo activo.',
 'PCP está esperando y leyendo automáticamente el G-code de la Bambu A1. No se calcularán costes hasta validar los datos.',
]) assert.match(translations, new RegExp(key.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')));
console.log(`PASS PCP ${pkg.version} / MoldLab Core ${core.version}: Bambu A1 local MQTT telemetry, encrypted LAN access code, automatic FTPS active G-code download and translated eight-language monitor.`);

#!/usr/bin/env node
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const exists = file => fs.existsSync(path.join(root, file));
const pkg = JSON.parse(read('package.json'));
const lock = JSON.parse(read('package-lock.json'));
assert.equal(pkg.version, '2.0.610');
assert.equal(read('VERSION').trim(), '2.0.610');
assert.equal(read('BUILD_ID').trim(), '2.0.610');
assert.equal(pkg.version, lock.version);
assert.equal(lock.packages[''].version, pkg.version);
assert.equal(JSON.parse(read('moldlab-core/package.json')).version, '2.172.139');
assert.equal(lock.packages['moldlab-core'].version, '2.172.139');
assert.equal(pkg.license, 'GPL-3.0-only');
assert.ok(pkg.build.files.includes('desktop/electron/bambu-lan-client.cjs'), 'Bambu MQTT adapter must be packaged into app.asar');
for (const file of ['desktop/electron/bambu-lan-client.cjs','desktop/electron/tests/bambu-lan-client.test.cjs','tests/bambu-lan-client-v2.0.610.test.cjs','js/monitor-bambu-a1.js','tests/bambu-a1-integration-v2.0.610.cjs']) assert.ok(exists(file), `Missing Bambu integration file ${file}`);
assert.ok(pkg.scripts['test:bambu-a1-integration']?.includes('bambu-lan-client-v2.0.610.test.cjs'));
assert.ok(pkg.scripts['test:bambu-a1-integration']?.includes('bambu-a1-integration-v2.0.610.cjs'));

const main = read('desktop/electron/main.cjs');
assert.match(main, /require\('\.\/bambu-lan-client\.cjs'\)/);
assert.match(main, /safeStorage\.encryptString\(JSON\.stringify\(readBambuConfigs\(\)\)\)/);
assert.match(main, /safeStorage\.decryptString\(encrypted\)/);
assert.match(main, /bambu-lan-printers-v1\.enc/);
const identityBlock = main.match(/function safeBambuIdentity\([\s\S]*?\n  }/);
assert.ok(identityBlock);
assert.doesNotMatch(identityBlock[0], /accessCode/);
assert.match(main, /case 'gcode-start': if \(bambuConfig\) throw new Error/);
assert.match(main, /operation==='bambu-configure'/);
assert.match(main, /operation==='bambu-remove'/);

const client = read('desktop/electron/bambu-lan-client.cjs');
assert.match(client, /port: 8883/);
assert.match(client, /rejectUnauthorized: false/); // Bambu's local printer certificate is self-signed; this is LAN-only TLS without CA verification.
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
assert.match(form, /El código LAN no es la contraseña de tu cuenta Bambu/);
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
assert.match(monitor, /hasImportedJob/);
assert.match(monitor, /hasRemain=f\.remainingPercent!==null&&f\.remainingPercent!==undefined/);
assert.match(monitor, /remainLabel=present&&Number\.isFinite\(remain\)/);
assert.match(monitor, /Restante en la bobina: \{percent\}%/);
assert.match(read('js/monitor-u1-utils.js'), /bambu-ams-lite\|bambu-external-spool/);

// Validate every new Bambu translation entry has all seven target languages.
const translationSource = read('js/traducciones.js');
const starts = [
  '/* PCP 2.0.610 — Bambu Lab A1 local MQTT connection. */',
  '/* PCP 2.0.610 — Bambu LAN diagnostics and AMS Lite physical slots. */',
];
for (const marker of starts) {
  const start = translationSource.indexOf(marker);
  assert.ok(start >= 0, `Missing translation block ${marker}`);
  const end = translationSource.indexOf('})();', start);
  assert.ok(end > start, `Unclosed translation block ${marker}`);
  const block = translationSource.slice(start, end);
  const match = block.match(/const entries = (\{[\s\S]*?\n  \});/);
  assert.ok(match, `Missing entries catalog in ${marker}`);
  const entries = vm.runInNewContext(`(${match[1]})`);
  for (const [key, values] of Object.entries(entries)) {
    assert.equal(values.length, 7, `Translation ${key} must have seven target languages`);
    assert.ok(values.every(value => typeof value === 'string' && value.trim()), `Translation ${key} has an empty locale`);
  }
}
assert.match(translationSource, /"Restante en la bobina: \{percent\}%"/);

assert.match(translationSource, /"Windows no ofrece almacenamiento seguro para proteger el código de acceso LAN\."/);
assert.match(translationSource, /"La impresora ha conectado, pero no ha enviado sus datos de estado\."/);
assert.match(translationSource, /"La Bambu Lab se ha conectado, pero no ha entregado un informe de estado válido\."/);

console.log('PASS PCP 2.0.610: Bambu A1 local MQTT packaging, encrypted credentials, telemetry-only safety, physical AMS slots, monitor selection and eight-language UI translations.');

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const zlib = require('node:zlib');
const { resolveMoonrakerGcodeSource, fetchMoonrakerGcodeSource } = require('../moonraker-gcode-source.cjs');
const { extractActiveGcode } = require('../bambu-ftps-client.cjs');
const fs = require('node:fs');
const path = require('node:path');

function fsSafeReadMain() { return fs.readFileSync(path.resolve(__dirname, '../main.cjs'), 'utf8'); }

function crc32(buffer) {
  let crc = 0xFFFFFFFF;
  for (const byte of buffer) { crc ^= byte; for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ (0xEDB88320 & -(crc & 1)); }
  return (crc ^ 0xFFFFFFFF) >>> 0;
}
function makeZip(entries) {
  const local = [], central = []; let offset = 0;
  for (const [name, value] of Object.entries(entries)) {
    const n = Buffer.from(name), raw = Buffer.from(value), compressed = zlib.deflateRawSync(raw), crc = crc32(raw);
    const l = Buffer.alloc(30); l.writeUInt32LE(0x04034B50,0); l.writeUInt16LE(20,4); l.writeUInt16LE(8,8); l.writeUInt32LE(crc,14); l.writeUInt32LE(compressed.length,18); l.writeUInt32LE(raw.length,22); l.writeUInt16LE(n.length,26); local.push(l,n,compressed);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014B50,0); c.writeUInt16LE(20,4); c.writeUInt16LE(20,6); c.writeUInt16LE(8,10); c.writeUInt32LE(crc,16); c.writeUInt32LE(compressed.length,20); c.writeUInt32LE(raw.length,24); c.writeUInt16LE(n.length,28); c.writeUInt32LE(offset,42); central.push(c,n);
    offset += l.length + n.length + compressed.length;
  }
  const cd = Buffer.concat(central), end = Buffer.alloc(22); end.writeUInt32LE(0x06054B50,0); end.writeUInt16LE(Object.keys(entries).length,8); end.writeUInt16LE(Object.keys(entries).length,10); end.writeUInt32LE(cd.length,12); end.writeUInt32LE(offset,16);
  return Buffer.concat([...local,cd,end]);
}


function makeZip64(entries) {
  const local = [], central = [];
  let offset = 0;
  const names = Object.entries(entries);
  for (const [name, value] of names) {
    const nameBytes = Buffer.from(name);
    const raw = Buffer.from(value);
    const compressed = zlib.deflateRawSync(raw);
    const crc = crc32(raw);
    const localExtra = Buffer.alloc(20);
    localExtra.writeUInt16LE(0x0001, 0);
    localExtra.writeUInt16LE(16, 2);
    localExtra.writeBigUInt64LE(BigInt(raw.length), 4);
    localExtra.writeBigUInt64LE(BigInt(compressed.length), 12);
    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034B50, 0);
    localHeader.writeUInt16LE(45, 4);
    localHeader.writeUInt16LE(0, 6);
    localHeader.writeUInt16LE(8, 8);
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(0xFFFFFFFF, 18);
    localHeader.writeUInt32LE(0xFFFFFFFF, 22);
    localHeader.writeUInt16LE(nameBytes.length, 26);
    localHeader.writeUInt16LE(localExtra.length, 28);
    local.push(localHeader, nameBytes, localExtra, compressed);

    const centralExtra = Buffer.alloc(28);
    centralExtra.writeUInt16LE(0x0001, 0);
    centralExtra.writeUInt16LE(24, 2);
    centralExtra.writeBigUInt64LE(BigInt(raw.length), 4);
    centralExtra.writeBigUInt64LE(BigInt(compressed.length), 12);
    centralExtra.writeBigUInt64LE(BigInt(offset), 20);
    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014B50, 0);
    centralHeader.writeUInt16LE(45, 4);
    centralHeader.writeUInt16LE(45, 6);
    centralHeader.writeUInt16LE(0, 8);
    centralHeader.writeUInt16LE(8, 10);
    centralHeader.writeUInt32LE(crc, 16);
    centralHeader.writeUInt32LE(0xFFFFFFFF, 20);
    centralHeader.writeUInt32LE(0xFFFFFFFF, 24);
    centralHeader.writeUInt16LE(nameBytes.length, 28);
    centralHeader.writeUInt16LE(centralExtra.length, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt16LE(0, 34);
    centralHeader.writeUInt32LE(0, 38);
    centralHeader.writeUInt32LE(0xFFFFFFFF, 42);
    central.push(centralHeader, nameBytes, centralExtra);
    offset += localHeader.length + nameBytes.length + localExtra.length + compressed.length;
  }
  const centralBytes = Buffer.concat(central);
  const zip64EocdOffset = offset + centralBytes.length;
  const zip64Eocd = Buffer.alloc(56);
  zip64Eocd.writeUInt32LE(0x06064B50, 0);
  zip64Eocd.writeBigUInt64LE(44n, 4);
  zip64Eocd.writeUInt16LE(45, 12);
  zip64Eocd.writeUInt16LE(45, 14);
  zip64Eocd.writeUInt32LE(0, 16);
  zip64Eocd.writeUInt32LE(0, 20);
  zip64Eocd.writeBigUInt64LE(BigInt(names.length), 24);
  zip64Eocd.writeBigUInt64LE(BigInt(names.length), 32);
  zip64Eocd.writeBigUInt64LE(BigInt(centralBytes.length), 40);
  zip64Eocd.writeBigUInt64LE(BigInt(offset), 48);
  const locator = Buffer.alloc(20);
  locator.writeUInt32LE(0x07064B50, 0);
  locator.writeUInt32LE(0, 4);
  locator.writeBigUInt64LE(BigInt(zip64EocdOffset), 8);
  locator.writeUInt32LE(1, 16);
  const classicEocd = Buffer.alloc(22);
  classicEocd.writeUInt32LE(0x06054B50, 0);
  classicEocd.writeUInt16LE(0, 4);
  classicEocd.writeUInt16LE(0, 6);
  classicEocd.writeUInt16LE(0xFFFF, 8);
  classicEocd.writeUInt16LE(0xFFFF, 10);
  classicEocd.writeUInt32LE(0xFFFFFFFF, 12);
  classicEocd.writeUInt32LE(0xFFFFFFFF, 16);
  return Buffer.concat([...local, centralBytes, zip64Eocd, locator, classicEocd]);
}

const activePath = '.Flexi Dragon_gcode.3mf/Flexi Dragon_gcode_plate_1.gcode';
const gcode = '; filament_type = PETG;PLA\n; filament_colour = #565656;#F31C1C\n; total filament weight [g] : 18.25, 7.10\nG1 X1 Y1 E1\n';

test('Creality SparkX i7 virtual path resolves to its .gcode.3mf package and internal plate', () => {
  assert.deepEqual(resolveMoonrakerGcodeSource(activePath), {
    remotePath: '.Flexi Dragon_gcode.3mf',
    fallbackRemotePath: 'Flexi Dragon_gcode.3mf',
    archiveEntry: 'Flexi Dragon_gcode_plate_1.gcode',
    displayFilename: 'Flexi Dragon_gcode_plate_1.gcode',
    plateIndex: 1,
    identity: '.flexi dragon_gcode.3mf/flexi dragon_gcode_plate_1.gcode',
  });
});

test('3MF reader maps Creality virtual plate_1 filename to Metadata/plate_1.gcode', () => {
  const otherPlate = '; filament_type = PLA\n; total filament weight [g] : 99.00\nG1 X99 Y99 E99\n';
  const archive = makeZip({
    '[Content_Types].xml': '<Types/>',
    'Metadata/model_settings.config': '<config/>',
    'Metadata/plate_1.gcode': gcode,
    'Metadata/plate_2.gcode': otherPlate,
  });
  const source = resolveMoonrakerGcodeSource(activePath);
  const result = extractActiveGcode(archive, { gcodeFile: source.archiveEntry, plateIndex: source.plateIndex });
  assert.equal(result.entryName, 'Metadata/plate_1.gcode');
  assert.equal(result.buffer.toString('utf8'), gcode);
  assert.notEqual(result.buffer.toString('utf8'), otherPlate);
});

test('Creality Print ZIP64 3MF extracts the exact active Metadata plate G-code', () => {
  const otherPlate = '; filament_type = PLA\n; total filament weight [g] : 99.00\nG1 X99 Y99 E99\n';
  const archive = makeZip64({
    '[Content_Types].xml': '<Types/>',
    'Metadata/model_settings.config': '<config/>',
    'Metadata/plate_1.gcode': gcode,
    'Metadata/plate_2.gcode': otherPlate,
  });
  const source = resolveMoonrakerGcodeSource(activePath);
  const result = extractActiveGcode(archive, { gcodeFile: source.archiveEntry, activeName: source.displayFilename, plateIndex: source.plateIndex });
  assert.equal(result.entryName, 'Metadata/plate_1.gcode');
  assert.equal(result.buffer.toString('utf8'), gcode);
  assert.notEqual(result.buffer.toString('utf8'), otherPlate);
});

test('Moonraker retries the same 3MF filename without its leading dot after HTTP 404', async () => {
  const source = resolveMoonrakerGcodeSource(activePath);
  const attempted = [];
  const archiveResponse = { ok: true, status: 200, body: 'zip-payload' };
  const result = await fetchMoonrakerGcodeSource(source, async remotePath => {
    attempted.push(remotePath);
    return remotePath.startsWith('.') ? { ok: false, status: 404 } : archiveResponse;
  });
  assert.deepEqual(attempted, ['.Flexi Dragon_gcode.3mf', 'Flexi Dragon_gcode.3mf']);
  assert.equal(result.response, archiveResponse);
  assert.equal(result.remotePath, 'Flexi Dragon_gcode.3mf');
});

test('Moonraker does not hide permission or server errors behind the fallback', async () => {
  const source = resolveMoonrakerGcodeSource(activePath);
  const attempted = [];
  await assert.rejects(() => fetchMoonrakerGcodeSource(source, async remotePath => {
    attempted.push(remotePath);
    return { ok: false, status: 403 };
  }), /HTTP 403/);
  assert.deepEqual(attempted, ['.Flexi Dragon_gcode.3mf', 'Flexi Dragon_gcode.3mf']);
});

test('Moonraker retries a dot-prefixed Creality 3MF path after HTTP 403 Forbidden', async () => {
  const source = resolveMoonrakerGcodeSource(activePath);
  const attempted = [];
  const archiveResponse = { ok: true, status: 200, body: 'zip-payload' };
  const result = await fetchMoonrakerGcodeSource(source, async remotePath => {
    attempted.push(remotePath);
    return remotePath.startsWith('.') ? { ok: false, status: 403 } : archiveResponse;
  });
  assert.deepEqual(attempted, ['.Flexi Dragon_gcode.3mf', 'Flexi Dragon_gcode.3mf']);
  assert.equal(result.response, archiveResponse);
  assert.equal(result.remotePath, 'Flexi Dragon_gcode.3mf');
});

test('Moonraker does not retry HTTP 403 for a non-hidden path', async () => {
  const source = resolveMoonrakerGcodeSource('Flexi Dragon_gcode.3mf/Flexi Dragon_gcode_plate_1.gcode');
  const attempted = [];
  await assert.rejects(() => fetchMoonrakerGcodeSource(source, async remotePath => {
    attempted.push(remotePath);
    return { ok: false, status: 403, text: async () => 'Forbidden' };
  }), /HTTP 403.*Forbidden/);
  assert.deepEqual(attempted, ['Flexi Dragon_gcode.3mf']);
});

test('Electron exposes the 404 only for the guarded Moonraker fallback and passes the reported plate index to extraction', () => {
  const main = fsSafeReadMain();
  assert.match(main, /response\.status === 404 && options\.allowNotFound === true/);
  assert.match(main, /response\.status === 403 && options\.allowHiddenPathForbidden === true/);
  assert.match(main, /fetchMoonrakerGcodeSource\(source, remotePath =>/);
  assert.match(main, /plateIndex:source\.plateIndex/);
});

test('Moonraker G-code path validation rejects traversal and unrelated file types', () => {
  assert.throws(() => resolveMoonrakerGcodeSource('../escape.gcode.3mf/plate.gcode'), /segura|no es válida/i);
  assert.throws(() => resolveMoonrakerGcodeSource('project.3mf/plate.stl'), /no válido/i);
});

test('Monitor preserves the complete virtual path when requesting G-code from Electron', () => {
  const monitor = fs.readFileSync(path.resolve(__dirname, '../../../js/monitor-u1-interfaz.js'), 'utf8');
  assert.match(monitor, /sourceFile=String\(file\|\|''\).*?fn=sourceFile\.split/s);
  assert.match(monitor, /encodeURIComponent\(sourceFile\)/);
});


test('Moonraker normalizes gcodes-root prefixes and absolute virtual_sdcard file paths', () => {
  assert.equal(resolveMoonrakerGcodeSource('gcodes/MAIN BODY B_PETG_11h11m.gcode').remotePath, 'MAIN BODY B_PETG_11h11m.gcode');
  assert.equal(resolveMoonrakerGcodeSource('/home/snapmaker/printer_data/gcodes/jobs/MAIN BODY B_PETG_11h11m.gcode').remotePath, 'jobs/MAIN BODY B_PETG_11h11m.gcode');
  assert.equal(resolveMoonrakerGcodeSource('/home/snapmaker/printer_data/gcodes/jobs/gcodes/MAIN BODY B_PETG_11h11m.gcode').remotePath, 'jobs/gcodes/MAIN BODY B_PETG_11h11m.gcode');
  assert.equal(resolveMoonrakerGcodeSource('jobs/MAIN BODY B_PETG_11h11m.gcode').remotePath, 'jobs/MAIN BODY B_PETG_11h11m.gcode');
});

test('Moonraker retries an active G-code from the recursive file index when print_stats omits its subfolder', async () => {
  const source = resolveMoonrakerGcodeSource('MAIN BODY B_PETG_11h11m.gcode');
  const attempted = [];
  const expectedResponse = { ok: true, status: 200, body: 'gcode-payload' };
  const result = await fetchMoonrakerGcodeSource(source, async remotePath => {
    attempted.push(remotePath);
    return remotePath === 'jobs/MAIN BODY B_PETG_11h11m.gcode' ? expectedResponse : { ok: false, status: 404, body: { cancel: async () => {} } };
  }, async () => ({ result: [
    { path: 'old/another-print.gcode', size: 12 },
    { path: 'jobs/MAIN BODY B_PETG_11h11m.gcode', size: 3456 },
  ] }));
  assert.deepEqual(attempted, ['MAIN BODY B_PETG_11h11m.gcode', 'jobs/MAIN BODY B_PETG_11h11m.gcode']);
  assert.equal(result.remotePath, 'jobs/MAIN BODY B_PETG_11h11m.gcode');
  assert.equal(result.response, expectedResponse);
});

test('Moonraker refuses ambiguous duplicate active G-code basenames instead of choosing another print', async () => {
  const source = resolveMoonrakerGcodeSource('MAIN BODY B_PETG_11h11m.gcode');
  let downloads = 0;
  await assert.rejects(() => fetchMoonrakerGcodeSource(source, async () => {
    downloads++;
    return { ok: false, status: 404, body: { cancel: async () => {} } };
  }, async () => ({ result: [
    { path: 'jobs-a/MAIN BODY B_PETG_11h11m.gcode' },
    { path: 'jobs-b/MAIN BODY B_PETG_11h11m.gcode' },
  ] })), /varias rutas|varios archivos/i);
  assert.equal(downloads, 1, 'no second file may be downloaded after ambiguous listing');
});

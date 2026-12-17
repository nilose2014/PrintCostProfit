'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const zlib = require('node:zlib');
const {
  normalizeJobName, selectActiveJobFile, parseFtpListing, parsePasvReply,
  readZipEntries, extractActiveGcode, downloadActiveBambuGcode,
} = require('../bambu-ftps-client.cjs');
const { parseBambuGcodeMetadata } = require('../bambu-gcode-metadata.cjs');
const { normalizeBambuReport } = require('../bambu-lan-client.cjs');

function crc32(buffer) {
  let crc = 0xFFFFFFFF;
  for (const byte of buffer) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ (0xEDB88320 & -(crc & 1));
  }
  return (crc ^ 0xFFFFFFFF) >>> 0;
}

function makeZip(entries) {
  const localParts = [];
  const centralParts = [];
  let localOffset = 0;
  for (const [name, rawValue] of Object.entries(entries)) {
    const nameBytes = Buffer.from(name, 'utf8');
    const raw = Buffer.isBuffer(rawValue) ? rawValue : Buffer.from(String(rawValue), 'utf8');
    const compressed = zlib.deflateRawSync(raw);
    const crc = crc32(raw);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034B50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0, 6);
    local.writeUInt16LE(8, 8);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(compressed.length, 18);
    local.writeUInt32LE(raw.length, 22);
    local.writeUInt16LE(nameBytes.length, 26);
    local.writeUInt16LE(0, 28);
    localParts.push(local, nameBytes, compressed);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014B50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0, 8);
    central.writeUInt16LE(8, 10);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(compressed.length, 20);
    central.writeUInt32LE(raw.length, 24);
    central.writeUInt16LE(nameBytes.length, 28);
    central.writeUInt16LE(0, 30);
    central.writeUInt16LE(0, 32);
    central.writeUInt32LE(0, 38);
    central.writeUInt32LE(localOffset, 42);
    centralParts.push(central, nameBytes);
    localOffset += local.length + nameBytes.length + compressed.length;
  }
  const centralData = Buffer.concat(centralParts);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054B50, 0);
  end.writeUInt16LE(Object.keys(entries).length, 8);
  end.writeUInt16LE(Object.keys(entries).length, 10);
  end.writeUInt32LE(centralData.length, 12);
  end.writeUInt32LE(localOffset, 16);
  return Buffer.concat([...localParts, centralData, end]);
}

function makeZip64(entries) {
  const localParts = [], centralParts = [];
  let localOffset = 0;
  const pairs = Object.entries(entries);
  for (const [name, rawValue] of pairs) {
    const nameBytes = Buffer.from(name, 'utf8');
    const raw = Buffer.isBuffer(rawValue) ? rawValue : Buffer.from(String(rawValue), 'utf8');
    const compressed = zlib.deflateRawSync(raw);
    const crc = crc32(raw);
    const localExtra = Buffer.alloc(20);
    localExtra.writeUInt16LE(0x0001, 0);
    localExtra.writeUInt16LE(16, 2);
    localExtra.writeBigUInt64LE(BigInt(raw.length), 4);
    localExtra.writeBigUInt64LE(BigInt(compressed.length), 12);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034B50, 0);
    local.writeUInt16LE(45, 4);
    local.writeUInt16LE(8, 8);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(0xFFFFFFFF, 18);
    local.writeUInt32LE(0xFFFFFFFF, 22);
    local.writeUInt16LE(nameBytes.length, 26);
    local.writeUInt16LE(localExtra.length, 28);
    localParts.push(local, nameBytes, localExtra, compressed);

    const centralExtra = Buffer.alloc(28);
    centralExtra.writeUInt16LE(0x0001, 0);
    centralExtra.writeUInt16LE(24, 2);
    centralExtra.writeBigUInt64LE(BigInt(raw.length), 4);
    centralExtra.writeBigUInt64LE(BigInt(compressed.length), 12);
    centralExtra.writeBigUInt64LE(BigInt(localOffset), 20);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014B50, 0);
    central.writeUInt16LE(45, 4);
    central.writeUInt16LE(45, 6);
    central.writeUInt16LE(8, 10);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(0xFFFFFFFF, 20);
    central.writeUInt32LE(0xFFFFFFFF, 24);
    central.writeUInt16LE(nameBytes.length, 28);
    central.writeUInt16LE(centralExtra.length, 30);
    central.writeUInt32LE(0, 38);
    central.writeUInt32LE(0xFFFFFFFF, 42);
    centralParts.push(central, nameBytes, centralExtra);
    localOffset += local.length + nameBytes.length + localExtra.length + compressed.length;
  }
  const centralData = Buffer.concat(centralParts);
  const zip64Offset = localOffset + centralData.length;
  const zip64Eocd = Buffer.alloc(56);
  zip64Eocd.writeUInt32LE(0x06064B50, 0);
  zip64Eocd.writeBigUInt64LE(44n, 4);
  zip64Eocd.writeUInt16LE(45, 12);
  zip64Eocd.writeUInt16LE(45, 14);
  zip64Eocd.writeBigUInt64LE(BigInt(pairs.length), 24);
  zip64Eocd.writeBigUInt64LE(BigInt(pairs.length), 32);
  zip64Eocd.writeBigUInt64LE(BigInt(centralData.length), 40);
  zip64Eocd.writeBigUInt64LE(BigInt(localOffset), 48);
  const locator = Buffer.alloc(20);
  locator.writeUInt32LE(0x07064B50, 0);
  locator.writeBigUInt64LE(BigInt(zip64Offset), 8);
  locator.writeUInt32LE(1, 16);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054B50, 0);
  eocd.writeUInt16LE(0xFFFF, 8);
  eocd.writeUInt16LE(0xFFFF, 10);
  eocd.writeUInt32LE(0xFFFFFFFF, 12);
  eocd.writeUInt32LE(0xFFFFFFFF, 16);
  return Buffer.concat([...localParts, centralData, zip64Eocd, locator, eocd]);
}

const gcodeOne = [
  '; filament_type = PETG;PLA',
  '; filament_colour = #F97316;#FFFFFF',
  '; total filament weight [g] : 45.50, 12.25',
  '; total estimated time: 1h 20m 10s',
  'T0', 'G1 X10 Y10 E1',
].join('\n');
const gcodeTwo = [
  '; filament_type = PETG;PETG',
  '; filament_colour = #C52C18;#76D9F4',
  '; total filament weight [g] : 44.80, 8.25',
  '; total estimated time: 2h 5m 30s',
  'T1', 'G1 X20 Y20 E2',
].join('\n');


test('FTPS passive data channel remains pinned to the authenticated printer IP', () => {
  const parsed = parsePasvReply('227 Entering Passive Mode (8,8,8,8,195,80)', '192.168.1.36');
  assert.deepEqual(parsed, { host: '192.168.1.36', port: 50000 });
});

test('Bambu G-code parser reads colon-based per-material grams and estimated time', () => {
  const parsed = parseBambuGcodeMetadata(gcodeTwo);
  assert.deepEqual(parsed.grams, [44.8, 8.25]);
  assert.deepEqual(parsed.colors, ['#C52C18', '#76D9F4']);
  assert.deepEqual(parsed.types, ['PETG', 'PETG']);
  assert.equal(parsed.estimatedTimeSeconds, 7530);
  assert.equal(parsed.estimatedHours, 7530 / 3600);
});

test('Bambu G-code parser does not infer weights from RFID, layer progress or filament length', () => {
  const parsed = parseBambuGcodeMetadata('; total filament length [mm] : 3000,4000\n; mc_percent = 85');
  assert.deepEqual(parsed.grams, []);
  assert.equal(parsed.estimatedHours, 0);
});

test('active Bambu project selection requires a unique exact normalized job match', () => {
  assert.equal(normalizeJobName('Charizard_plate_2.gcode.3mf'), 'charizardplate2');
  const selected = selectActiveJobFile([
    { name: 'other.gcode.3mf', path: '/cache/other.gcode.3mf', type: 'file' },
    { name: 'Charizard_plate_2.gcode.3mf', path: '/cache/Charizard_plate_2.gcode.3mf', type: 'file' },
  ], 'Charizard_plate_2');
  assert.equal(selected.path, '/cache/Charizard_plate_2.gcode.3mf');
  assert.throws(() => selectActiveJobFile([
    { name: 'Charizard_plate_2.gcode.3mf', path: '/cache/Charizard_plate_2.gcode.3mf', type: 'file' },
    { name: 'Charizard_plate_2.gcode.3mf', path: '/Charizard_plate_2.gcode.3mf', type: 'file' },
  ], 'Charizard_plate_2'), /varios archivos Bambu/);
});

test('FTP LIST parser recognizes Unix and MLSD file listings', () => {
  const entries = parseFtpListing([
    '-rw-rw-r-- 1 bblp bblp 12345 Dec 14 12:00 Charizard_plate_2.gcode.3mf',
    'type=file;size=678;modify=20261214120000; preview.png',
  ].join('\n'));
  assert.deepEqual(entries.map(item => [item.name, item.type, item.size]), [
    ['Charizard_plate_2.gcode.3mf', 'file', 12345],
    ['preview.png', 'file', 678],
  ]);
});

test('Bambu 3MF selects the exact active plate G-code entry from gcode_file', () => {
  const project = makeZip({
    '[Content_Types].xml': '<Types/>',
    'Metadata/plate_1.gcode': gcodeOne,
    'Metadata/plate_2.gcode': gcodeTwo,
  });
  const extracted = extractActiveGcode(project, { gcodeFile: 'Metadata/plate_2.gcode', activeName: 'Charizard_plate_2' });
  assert.equal(extracted.entryName, 'Metadata/plate_2.gcode');
  assert.equal(extracted.buffer.toString('utf8'), gcodeTwo);
});

test('Bambu 3MF can resolve selected plate from model_settings.config metadata', () => {
  const project = makeZip({
    'Metadata/model_settings.config': '<config><metadata key="gcode_file" value="Metadata/plate_2.gcode" /></config>',
    'Metadata/plate_1.gcode': gcodeOne,
    'Metadata/plate_2.gcode': gcodeTwo,
  });
  const extracted = extractActiveGcode(project, { activeName: 'Charizard' });
  assert.equal(extracted.entryName, 'Metadata/plate_2.gcode');
  assert.equal(extracted.buffer.toString('utf8'), gcodeTwo);
});

test('Bambu 3MF refuses to guess when several plate G-codes exist without an active plate identity', () => {
  const project = makeZip({
    'Metadata/plate_1.gcode': gcodeOne,
    'Metadata/plate_2.gcode': gcodeTwo,
  });
  assert.throws(() => extractActiveGcode(project, { activeName: 'Charizard' }), /varias placas G-code/);
});

test('Bambu 3MF extraction verifies the ZIP entry CRC', () => {
  const project = makeZip({ 'Metadata/plate_1.gcode': gcodeOne });
  const marker = Buffer.from('Metadata/plate_1.gcode');
  const at = project.lastIndexOf(marker);
  assert.ok(at > 30);
  // The central-directory CRC field sits 30 bytes before the filename.
  project[at - 30] ^= 0x01;
  assert.throws(() => extractActiveGcode(project, { activeName: 'Charizard' }), /CRC/);
});

test('normalized Bambu telemetry exposes subtask name and internal G-code plate path', () => {
  const result = normalizeBambuReport({ print: {
    gcode_state: 'RUNNING', subtask_name: 'Charizard_plate_2',
    gcode_file: 'Metadata/plate_2.gcode', mc_percent: 8,
  } }, { ip: '192.168.1.36', serial: 'A1TEST' });
  assert.equal(result.status.print_stats.filename, 'Charizard_plate_2');
  assert.equal(result.status.bambu.activeSubtaskName, 'Charizard_plate_2');
  assert.equal(result.status.bambu.gcodeFile, 'Metadata/plate_2.gcode');
});

test('Bambu G-code prefers total estimated time when both slicer times share one line', () => {
  const parsed = parseBambuGcodeMetadata([
    '; total filament weight [g] : 3.40, 8.15',
    '; filament_type = PETG;PLA',
    '; filament_colour = #F97316;#FFFFFF',
    '; model printing time: 22m 40s; total estimated time: 28m 55s',
  ].join('\n'));
  assert.equal(parsed.estimatedTimeRaw, '28m 55s');
  assert.equal(parsed.estimatedTimeSeconds, 1735);
});

test('Bambu job basename suffix plate_2 is not treated as internal plate index', () => {
  const project = makeZip({
    'Metadata/plate_1.gcode': gcodeOne,
    'Metadata/plate_2.gcode': gcodeTwo,
  });
  assert.throws(() => extractActiveGcode(project, { activeName: 'Charizard_plate_2' }), /varias placas G-code/);
});

test('Bambu FTPS sends LIST/RETR and receives 150 before starting the data TLS handshake', async () => {
  const { EventEmitter } = require('node:events');
  const commands = [];
  const control = new EventEmitter();
  control.destroyed = false;
  control.getSession = () => Buffer.from('bambu-control-tls-session');
  control.end = () => { control.destroyed = true; };
  control.write = command => {
    const clean = String(command).trim();
    commands.push(clean);
    if (clean === 'PASV') setImmediate(() => control.emit('data', Buffer.from('227 Entering Passive Mode (8,8,8,8,195,80)\r\n')));
    if (clean.startsWith('RETR ')) setImmediate(() => control.emit('data', Buffer.from('150 Opening BINARY mode data connection\r\n')));
    if (clean === 'QUIT') setImmediate(() => control.emit('data', Buffer.from('221 Goodbye\r\n')));
    return true;
  };
  const tcp = new EventEmitter();
  tcp.destroyed = false;
  tcp.destroy = function destroy() { this.destroyed = true; this.emit('close'); };
  let tlsHandshakeStartedAfter150 = false;
  let receivedSession = null;
  const data = new EventEmitter();
  data.destroyed = false;
  data.readableEnded = false;
  data.destroy = function destroy() { this.destroyed = true; this.emit('close'); };
  data.isSessionReused = () => true;
  const client = new (require('../bambu-ftps-client.cjs').BambuFtpsClient)({
    host: '192.168.1.36', accessCode: 'ABCDEFGH',
    netConnect: () => { process.nextTick(() => tcp.emit('connect')); return tcp; },
    tlsConnect: options => {
      assert.equal(options.socket, tcp, 'data TLS must wrap the already-connected passive TCP socket');
      receivedSession = options.session;
      tlsHandshakeStartedAfter150 = commands.includes('RETR test.gcode.3mf') && commands.includes('PASV');
      assert.equal(tlsHandshakeStartedAfter150, true, 'RETR must be sent before the data TLS handshake starts');
      setImmediate(() => data.emit('secureConnect'));
      setImmediate(() => {
        data.emit('data', Buffer.from('GCODE-DATA'));
        data.readableEnded = true;
        data.emit('end');
        setImmediate(() => control.emit('data', Buffer.from('226 Transfer complete\r\n')));
      });
      return data;
    },
  });
  client.control = control;
  control.on('data', chunk => client._onControlData(chunk));
  const result = await client._transfer('RETR test.gcode.3mf', { maxBytes: 1024 });
  assert.equal(result.toString('utf8'), 'GCODE-DATA');
  assert.deepEqual(commands.slice(0, 2), ['PASV', 'RETR test.gcode.3mf']);
  assert.equal(tlsHandshakeStartedAfter150, true);
  assert.deepEqual(receivedSession, Buffer.from('bambu-control-tls-session'));
  await client.close();
});

test('Bambu A1 reads only the active G-code plate by FTPS byte ranges instead of downloading the whole 3MF', async () => {
  const { downloadActiveBambuGcode } = require('../bambu-ftps-client.cjs');
  const project = makeZip({
    '[Content_Types].xml': '<Types/>',
    '3D/3dmodel.model': require('node:crypto').randomBytes(450000),
    'Metadata/plate_1.gcode': gcodeOne,
    'Metadata/plate_2.gcode': gcodeTwo,
  });
  let requestedBytes = 0;
  let fullDownloadCalled = false;
  const phases = [];
  const clientFactory = () => ({
    async connect() {},
    async findActiveProject() { return { name: 'active.gcode.3mf', path: '/cache/active.gcode.3mf', size: project.length }; },
    async downloadRange(_path, { offset, length }) {
      requestedBytes += length;
      return project.subarray(offset, offset + length);
    },
    async download() { fullDownloadCalled = true; throw new Error('full project download must not be used'); },
    async close() {},
  });
  const result = await downloadActiveBambuGcode({
    host: '192.168.1.36', accessCode: '12345678', activeName: 'active',
    gcodeFile: 'Metadata/plate_2.gcode', clientFactory, onPhase: phase => phases.push(phase),
  });
  assert.equal(result.downloadMode, 'selective-range');
  assert.ok(phases.some(phase => /índice/i.test(phase)));
  assert.ok(phases.some(phase => /únicamente el G-code/i.test(phase)));
  assert.equal(result.entryName, 'Metadata/plate_2.gcode');
  assert.equal(result.buffer.toString('utf8'), gcodeTwo);
  assert.equal(fullDownloadCalled, false);
  assert.equal(result.remoteProjectBytes, project.length);
  assert.equal(requestedBytes, result.projectBytes);
  assert.ok(requestedBytes < project.length / 2, `read ${requestedBytes} of ${project.length} project bytes`);
});

test('FTPS range transfer sends REST before RETR and preserves Bambu data TLS handshake order', async () => {
  const { BambuFtpsClient } = require('../bambu-ftps-client.cjs');
  const { EventEmitter } = require('node:events');
  const commands = [];
  const replies = [
    { code: 350, text: '350 Restarting at 123' },
    { code: 150, text: '150 Opening data connection' },
    { code: 226, text: '226 Transfer complete' },
  ];
  const stream = new EventEmitter();
  stream.destroy = () => { stream.destroyed = true; };
  stream.readableEnded = false;
  const client = new BambuFtpsClient({
    host: '192.168.1.36', accessCode: '12345678',
    tlsConnect: () => stream,
  });
  client.control = { write: command => commands.push(command), getSession: () => null, destroyed: false };
  client._openDataChannel = async () => ({ socket: { destroy() {} }, host: '192.168.1.36', port: 50000, session: null });
  client._readReply = async () => replies.shift();
  process.nextTick(() => stream.emit('secureConnect'));
  setImmediate(() => {
    stream.emit('data', Buffer.from('abc'));
    stream.readableEnded = true;
    stream.emit('end');
  });
  const result = await client._transfer('RETR active.gcode.3mf', { restOffset: 123, maxBytes: 3, expectedSize: 3 });
  assert.equal(result.toString('utf8'), 'abc');
  assert.deepEqual(commands, ['REST 123\r\n', 'RETR active.gcode.3mf\r\n']);
});


test('Bambu FTPS falls back to full project download only when REST byte ranges are unsupported', async () => {
  const { downloadActiveBambuGcode } = require('../bambu-ftps-client.cjs');
  const project = makeZip({ 'Metadata/plate_1.gcode': gcodeOne });
  let fullDownloadCalled = false;
  const phases = [];
  const clientFactory = () => ({
    async connect() {},
    async findActiveProject() { return { name: 'active.gcode.3mf', path: '/cache/active.gcode.3mf', size: project.length }; },
    async downloadRange() { const error = new Error('REST not supported'); error.code = 'BAMBU_FTPS_RANGE_UNAVAILABLE'; throw error; },
    async download() { fullDownloadCalled = true; return project; },
    async close() {},
  });
  const result = await downloadActiveBambuGcode({
    host: '192.168.1.36', accessCode: '12345678', activeName: 'active',
    gcodeFile: 'Metadata/plate_1.gcode', clientFactory, onPhase: phase => phases.push(phase),
  });
  assert.equal(fullDownloadCalled, true);
  assert.equal(result.downloadMode, 'full-project-fallback');
  assert.equal(result.entryName, 'Metadata/plate_1.gcode');
  assert.equal(result.buffer.toString('utf8'), gcodeOne);
  assert.ok(phases.some(phase => /no permite lectura parcial/i.test(phase)));
});


test('Bambu ZIP64 project falls back from range reading to full download and still extracts the active plate', async () => {
  const project = makeZip64({
    '[Content_Types].xml': '<Types/>',
    'Metadata/model_settings.config': '<config><metadata key=\"gcode_file\" value=\"Metadata/plate_1.gcode\" /></config>',
    'Metadata/plate_1.gcode': gcodeOne,
    'Metadata/plate_2.gcode': gcodeTwo,
  });
  let rangeReads = 0, fullDownloads = 0, closed = false;
  const client = {
    async connect() {},
    async findActiveProject() { return { name: 'YOSHI_OEUF_multipart_plate_1.gcode.3mf', path: '/cache/YOSHI_OEUF_multipart_plate_1.gcode.3mf', size: project.length }; },
    async downloadRange(_path, { offset, length }) { rangeReads += 1; return project.subarray(offset, offset + length); },
    async download() { fullDownloads += 1; return project; },
    async close() { closed = true; },
  };
  const result = await downloadActiveBambuGcode({
    host: '192.168.1.40', accessCode: 'ABCDEFGH', activeName: 'YOSHI_OEUF_multipart_plate_1',
    clientFactory: () => client,
  });
  assert.equal(rangeReads, 1, 'the selective range path should detect ZIP64 in the package index');
  assert.equal(fullDownloads, 1, 'ZIP64 must trigger the bounded full-project fallback');
  assert.equal(result.downloadMode, 'full-project-fallback');
  assert.equal(result.entryName, 'Metadata/plate_1.gcode');
  assert.equal(result.buffer.toString('utf8'), gcodeOne);
  assert.notEqual(result.buffer.toString('utf8'), gcodeTwo);
  assert.equal(closed, true);
});


test('Bambu A1 finds the active 3MF inside a nested SD-card directory after checking root and cache', async () => {
  const { BambuFtpsClient } = require('../bambu-ftps-client.cjs');
  const client = new BambuFtpsClient({ host: '192.168.1.36', accessCode: '12345678' });
  const calls = [];
  const directories = {
    '/cache': [],
    '/': [{ name: 'jobs', type: 'dir' }, { name: 'unrelated.gcode.3mf', type: 'file', size: 10 }],
    '/jobs': [{ name: 'active-project.gcode.3mf', type: 'file', size: 4096 }],
  };
  client.listDirectory = async dir => { calls.push(dir); return directories[dir] || []; };
  const found = await client.findActiveProject(['active-project']);
  assert.equal(found.name, 'active-project.gcode.3mf');
  assert.equal(found.path, '/jobs/active-project.gcode.3mf');
  assert.deepEqual(calls, ['/cache', '/', '/jobs']);
  await client.close();
});


test('Bambu A1 returns the unique project from cache or SD root without scanning unrelated folders', async () => {
  const { BambuFtpsClient } = require('../bambu-ftps-client.cjs');
  const client = new BambuFtpsClient({ host: '192.168.1.36', accessCode: '12345678' });
  const calls = [];
  const directories = {
    '/cache': [{ name: 'active-project.gcode.3mf', path: '/cache/active-project.gcode.3mf', type: 'file', size: 4096 }],
    '/': [{ name: 'archive', type: 'dir' }, { name: 'unrelated.gcode.3mf', type: 'file', size: 10 }],
  };
  client.listDirectory = async dir => { calls.push(dir); return directories[dir] || []; };
  const found = await client.findActiveProject(['active-project']);
  assert.equal(found.path, '/cache/active-project.gcode.3mf');
  assert.deepEqual(calls, ['/cache', '/']);
  await client.close();
});

test('Bambu A1 matches the unique SD-card project when MQTT subtask name adds a plate suffix', () => {
  const selected = selectActiveJobFile([
    { name: 'YOSHI_OEUF.gcode.3mf', path: '/YOSHI_OEUF.gcode.3mf', type: 'file', size: 1234 },
    { name: 'other-project.gcode.3mf', path: '/other-project.gcode.3mf', type: 'file', size: 5678 },
  ], ['YOSHI_OEUF_plate_4', 'Metadata/plate_4.gcode']);
  assert.equal(selected.name, 'YOSHI_OEUF.gcode.3mf');
});

test('Bambu A1 refuses plate-suffix fallback when several SD-card projects share the same base', () => {
  assert.throws(() => selectActiveJobFile([
    { name: 'YOSHI_OEUF.gcode.3mf', path: '/YOSHI_OEUF.gcode.3mf', type: 'file' },
    { name: 'YOSHI_OEUF.gcode', path: '/YOSHI_OEUF.gcode', type: 'file' },
  ], ['YOSHI_OEUF_plate_4', 'Metadata/plate_4.gcode']), /varios proyectos/i);
});

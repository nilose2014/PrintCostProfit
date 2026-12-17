'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const {
  BambuLanClient, normalizeBambuReport, normalizeBambuState, extractBambuFilaments,
  buildConnectPacket, buildSubscribePacket, buildPublishPacket, takeMqttPackets, mergeReport,
} = require('../desktop/electron/bambu-lan-client.cjs');

function mqttPublish(topic, value) {
  const payload = Buffer.from(JSON.stringify(value));
  const topicBytes = Buffer.from(topic);
  const body = Buffer.concat([Buffer.from([topicBytes.length >> 8, topicBytes.length & 255]), topicBytes, payload]);
  const length = [];
  let n = body.length;
  do { let digit = n % 128; n = Math.floor(n / 128); if (n) digit |= 0x80; length.push(digit); } while (n);
  return Buffer.concat([Buffer.from([0x30, ...length]), body]);
}

class FakeTlsSocket extends EventEmitter {
  constructor(report) { super(); this.destroyed = false; this.report = report; this.writes = []; setImmediate(() => this.emit('secureConnect')); }
  setNoDelay() {}
  setKeepAlive() {}
  write(packet) {
    this.writes.push(Buffer.from(packet));
    const kind = packet[0] >> 4;
    if (kind === 1) setImmediate(() => this.emit('data', Buffer.from([0x20, 0x02, 0x00, 0x00])));
    if (kind === 8) setImmediate(() => {
      this.emit('data', Buffer.from([0x90, 0x03, 0x00, 0x01, 0x00]));
      this.emit('data', mqttPublish('device/01A123456789012/report', { print: this.report }));
    });
    return true;
  }
  end() { this.destroyed = true; this.emit('close'); }
  destroy() { this.destroyed = true; this.emit('close'); }
}

test('MQTT encoders build CONNECT, SUBSCRIBE and PUBLISH packets', () => {
  const connect = buildConnectPacket({ clientId: 'PCP_TEST', username: 'bblp', password: '12345678' });
  assert.equal(connect[0], 0x10);
  assert.equal(connect.toString('utf8').includes('MQTT'), true);
  assert.equal(buildSubscribePacket('device/serial/report')[0], 0x82);
  assert.equal(buildPublishPacket('device/serial/request', '{}')[0], 0x30);
  assert.throws(() => buildConnectPacket({ clientId: 'x', password: '' }), /access code/i);
});

test('MQTT packet parser preserves incomplete frames across chunks', () => {
  const packet = mqttPublish('device/test/report', { print: { mc_percent: 5 } });
  const first = takeMqttPackets(packet.subarray(0, 3));
  assert.equal(first.packets.length, 0);
  const second = takeMqttPackets(Buffer.concat([first.rest, packet.subarray(3)]));
  assert.equal(second.packets.length, 1);
  assert.equal(second.packets[0].header >> 4, 3);
  assert.equal(second.rest.length, 0);
});

test('Bambu state mapper recognises print lifecycle states', () => {
  assert.equal(normalizeBambuState('RUNNING'), 'printing');
  assert.equal(normalizeBambuState('PAUSE'), 'paused');
  assert.equal(normalizeBambuState('FINISH'), 'complete');
  assert.equal(normalizeBambuState('FAILED'), 'error');
  assert.equal(normalizeBambuState('IDLE'), 'standby');
});

test('A1 status normalizer maps progress, layers, temperatures and AMS Lite slots', () => {
  const report = { print: {
    gcode_state: 'RUNNING', mc_percent: 46, layer_num: 23, total_layer_num: 50,
    subtask_name: 'dragon.gcode.3mf', nozzle_temper: 215.5, nozzle_target_temper: 220,
    bed_temper: 58, bed_target_temper: 60,
    ams: { ams: [{ id: '0', tray: [
      { id: '0', tray_type: 'PLA', tray_color: 'FF0000FF', tray_sub_brands: 'Generic', tray_info_idx: 'GFA00', remain: 70 },
      { id: '1', tray_type: 'PETG', tray_color: '00FF00FF', tray_info_idx: 'GFB00', remain: 20 },
    ] }] },
    vt_tray: { tray_type: 'TPU', tray_color: '0000FFFF', tray_info_idx: 'GFT00', remain: 40 },
  } };
  const result = normalizeBambuReport(report, { ip: '192.168.1.30', serial: '01A123456789012', now: 1_800_000_000_000 });
  assert.equal(result.printerAdapter, 'bambu-lan');
  assert.equal(result.status.print_stats.state, 'printing');
  assert.equal(result.status.print_stats.filename, 'dragon.gcode.3mf');
  assert.equal(result.status.print_stats.info.current_layer, 23);
  assert.equal(result.status.virtual_sdcard.progress, 0.46);
  assert.equal(result.status.extruder.temperature, 215.5);
  assert.deepEqual(result.printerFilaments.map(x => x.channel), [1, 2, 5]);
  assert.equal(result.printerFilaments[0].color, '#FF0000');
  assert.equal(result.printerFilaments[2].material, 'TPU');
  assert.equal(result.status.print_stats.filament_used, undefined, 'must not fabricate consumption');
});

test('delta updates merge nested Bambu report state without losing prior fields', () => {
  const current = { print: { nozzle_temper: 210, ams: { ams: [{ tray: [{ tray_type: 'PLA' }] }] } } };
  mergeReport(current, { print: { mc_percent: 20, ams: { ams: [{ humidity: '3' }] } } });
  assert.equal(current.print.nozzle_temper, 210);
  assert.equal(current.print.mc_percent, 20);
  assert.equal(current.print.ams.ams[0].tray[0].tray_type, 'PLA');
  assert.equal(current.print.ams.ams[0].humidity, '3');
});

test('Bambu MQTT client authenticates, subscribes, requests pushall and receives report', async () => {
  const report = { gcode_state: 'RUNNING', mc_percent: 81, subtask_name: 'test.3mf' };
  let options;
  const client = new BambuLanClient({
    host: '192.168.1.30', serial: '01A123456789012', accessCode: '12345678', statusTimeoutMs: 1000,
    tlsConnect: value => { options = value; return new FakeTlsSocket(report); },
  });
  const received = await client.getReport({ force: true, waitMs: 1000 });
  assert.equal(options.host, '192.168.1.30');
  assert.equal(options.port, 8883);
  assert.equal(options.rejectUnauthorized, false, 'Bambu local printer uses a self-signed TLS certificate');
  assert.equal(received.print.mc_percent, 81);
  assert.equal(received.print.subtask_name, 'test.3mf');
  assert.ok(client.socket.writes.some(packet => (packet[0] >> 4) === 8), 'must subscribe to the printer report topic');
  assert.ok(client.socket.writes.some(packet => (packet[0] >> 4) === 3), 'must request a full status report');
  client.close();
});

test('AMS parser ignores an empty external spool record', () => {
  assert.deepEqual(extractBambuFilaments({ vt_tray: { tray_type: '', tray_color: '00000000', tray_info_idx: '' } }), []);
});

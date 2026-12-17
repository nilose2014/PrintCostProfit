'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const {
  BambuCameraClient,
  AUTH_PACKET_SIZE,
  CAMERA_PORT,
  buildCameraAuthPacket,
  decodeCameraFrame,
  isPrivateIPv4,
} = require('../bambu-camera-client.cjs');

function fakeJpeg() {
  return Buffer.concat([Buffer.from([0xFF, 0xD8]), Buffer.alloc(150, 0x44), Buffer.from([0xFF, 0xD9])]);
}
function framed(jpeg) {
  const header = Buffer.alloc(16);
  header.writeUInt32LE(jpeg.length, 0);
  header.writeUInt32LE(0, 4);
  header.writeUInt32LE(1, 8);
  header.writeUInt32LE(0, 12);
  return Buffer.concat([header, jpeg]);
}
class FakeTlsSocket extends EventEmitter {
  constructor() { super(); this.writes = []; this.destroyed = false; }
  write(value) { this.writes.push(Buffer.from(value)); return true; }
  destroy() { this.destroyed = true; this.emit('close'); }
  removeAllListeners(...args) { return super.removeAllListeners(...args); }
}

test('Bambu A1 camera authentication packet matches the 80-byte LAN camera handshake', () => {
  const packet = buildCameraAuthPacket('AB12CD34');
  assert.equal(packet.length, AUTH_PACKET_SIZE);
  assert.equal(packet.readUInt32LE(0), 0x40);
  assert.equal(packet.readUInt32LE(4), 0x3000);
  assert.equal(packet.readUInt32LE(8), 0);
  assert.equal(packet.readUInt32LE(12), 0);
  assert.equal(packet.subarray(16, 48).toString('ascii').replace(/\0+$/, ''), 'bblp');
  assert.equal(packet.subarray(48, 80).toString('ascii').replace(/\0+$/, ''), 'AB12CD34');
  assert.throws(() => buildCameraAuthPacket('bad'), /exactamente 8/);
});

test('frame decoder waits for partial payload and returns only a complete JPEG', () => {
  const jpeg = fakeJpeg(), payload = framed(jpeg);
  assert.equal(decodeCameraFrame(payload.subarray(0, 32)), null);
  const decoded = decodeCameraFrame(payload);
  assert.deepEqual(decoded.jpeg, jpeg);
  assert.equal(decoded.bytesConsumed, payload.length);
});

test('frame decoder rejects invalid size and invalid JPEG signatures', () => {
  const badSize = Buffer.alloc(16); badSize.writeUInt32LE(0xFFFFFFFF, 0);
  assert.throws(() => decodeCameraFrame(badSize), /Tamaño de imagen/);
  const badJpeg = framed(Buffer.alloc(160, 0x44));
  assert.throws(() => decodeCameraFrame(badJpeg), /JPEG completa/);
});

test('Bambu camera client authenticates over TLS and joins fragmented frame chunks', async () => {
  const socket = new FakeTlsSocket();
  let connectionOptions;
  const client = new BambuCameraClient({ connect: options => { connectionOptions = options; queueMicrotask(() => socket.emit('secureConnect')); return socket; }, timeoutMs: 2000 });
  const jpeg = fakeJpeg();
  const promise = client.readFrame({ host: '192.168.1.36', accessCode: 'AB12CD34' });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(connectionOptions.host, '192.168.1.36');
  assert.equal(connectionOptions.port, CAMERA_PORT);
  assert.equal(connectionOptions.rejectUnauthorized, false);
  assert.equal(socket.writes.length, 1);
  assert.equal(socket.writes[0].length, AUTH_PACKET_SIZE);
  const packet = framed(jpeg);
  socket.emit('data', packet.subarray(0, 7));
  socket.emit('data', packet.subarray(7, 37));
  socket.emit('data', packet.subarray(37));
  assert.deepEqual(await promise, jpeg);
  assert.equal(socket.destroyed, true);
});

test('camera client rejects non-local hosts before opening a socket', async () => {
  let opened = false;
  const client = new BambuCameraClient({ connect: () => { opened = true; throw new Error('unexpected'); } });
  assert.throws(() => client.readFrame({ host: '8.8.8.8', accessCode: 'AB12CD34' }), /red local/);
  assert.equal(opened, false);
  assert.equal(isPrivateIPv4('192.168.1.36'), true);
  assert.equal(isPrivateIPv4('10.0.0.10'), true);
  assert.equal(isPrivateIPv4('172.16.0.2'), true);
  assert.equal(isPrivateIPv4('172.32.0.2'), false);
  assert.equal(isPrivateIPv4('8.8.8.8'), false);
});

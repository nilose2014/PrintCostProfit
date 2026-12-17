'use strict';

const tls = require('node:tls');
const net = require('node:net');

const CAMERA_PORT = 6000;
const AUTH_PACKET_SIZE = 80;
const DEFAULT_TIMEOUT_MS = 12000;
const MAX_FRAME_BYTES = 8 * 1024 * 1024;

function isPrivateIPv4(host) {
  if (net.isIP(host) !== 4) return false;
  const octets = host.split('.').map(Number);
  const [a, b] = octets;
  return a === 10 || a === 127 || (a === 192 && b === 168) ||
    (a === 172 && b >= 16 && b <= 31) || (a === 169 && b === 254);
}

function buildCameraAuthPacket(accessCode, username = 'bblp') {
  const password = String(accessCode || '').trim();
  const user = String(username || 'bblp');
  if (!/^[A-Za-z0-9]{8}$/.test(password)) {
    throw new Error('El código LAN de Bambu debe contener exactamente 8 letras o números.');
  }
  if (!user || Buffer.byteLength(user, 'ascii') > 32 || /[^\x20-\x7e]/.test(user)) {
    throw new Error('El usuario de cámara Bambu no es válido.');
  }
  const packet = Buffer.alloc(AUTH_PACKET_SIZE);
  packet.writeUInt32LE(0x40, 0);
  packet.writeUInt32LE(0x3000, 4);
  packet.writeUInt32LE(0, 8);
  packet.writeUInt32LE(0, 12);
  packet.write(user, 16, 32, 'ascii');
  packet.write(password, 48, 32, 'ascii');
  return packet;
}

function decodeCameraFrame(buffer, maxFrameBytes = MAX_FRAME_BYTES) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 16) return null;
  const length = buffer.readUInt32LE(0);
  if (!Number.isInteger(length) || length < 100 || length > maxFrameBytes) {
    throw new Error(`Tamaño de imagen Bambu no válido (${length} bytes).`);
  }
  const total = 16 + length;
  if (buffer.length < total) return null;
  const jpeg = buffer.subarray(16, total);
  if (jpeg[0] !== 0xFF || jpeg[1] !== 0xD8 || jpeg[jpeg.length - 2] !== 0xFF || jpeg[jpeg.length - 1] !== 0xD9) {
    throw new Error('La cámara Bambu no ha enviado una imagen JPEG completa.');
  }
  return { jpeg, bytesConsumed: total };
}

class BambuCameraClient {
  constructor(options = {}) {
    this.connect = options.connect || tls.connect;
    this.timeoutMs = Math.max(1000, Number(options.timeoutMs) || DEFAULT_TIMEOUT_MS);
    this.maxFrameBytes = Math.max(1024, Number(options.maxFrameBytes) || MAX_FRAME_BYTES);
    this.port = Math.max(1, Math.min(65535, Number(options.port) || CAMERA_PORT));
  }

  readFrame({ host, accessCode } = {}) {
    const ip = String(host || '').trim();
    if (!isPrivateIPv4(ip)) throw new Error('La cámara Bambu solo se puede consultar mediante una dirección IPv4 de red local.');
    const authPacket = buildCameraAuthPacket(accessCode);

    return new Promise((resolve, reject) => {
      let socket;
      let buffer = Buffer.alloc(0);
      let settled = false;
      let authenticated = false;
      const timeout = setTimeout(() => finish(new Error('Tiempo agotado al recibir una imagen de la cámara Bambu.')), this.timeoutMs);
      timeout.unref?.();

      const finish = (error, value) => {
        if (settled) return;
        settled = true;
        clearTimeout(timeout);
        try { socket?.removeAllListeners(); socket?.destroy(); } catch (_) {}
        if (error) reject(error);
        else resolve(value);
      };

      try {
        socket = this.connect({
          host: ip,
          port: this.port,
          rejectUnauthorized: false, // Bambu uses a device-local certificate not trusted by the OS store.
          minVersion: 'TLSv1.2',
        });
      } catch (error) {
        finish(error);
        return;
      }

      socket.once('secureConnect', () => {
        if (settled) return;
        try {
          socket.write(authPacket);
          authenticated = true;
        } catch (error) {
          finish(error);
        }
      });

      socket.on('data', chunk => {
        if (settled) return;
        if (!authenticated) {
          finish(new Error('La cámara Bambu ha enviado datos antes de autenticar la sesión.'));
          return;
        }
        buffer = buffer.length ? Buffer.concat([buffer, chunk]) : Buffer.from(chunk);
        try {
          const frame = decodeCameraFrame(buffer, this.maxFrameBytes);
          if (frame) finish(null, frame.jpeg);
          else if (buffer.length > this.maxFrameBytes + 16) finish(new Error('La respuesta de la cámara Bambu supera el tamaño permitido.'));
        } catch (error) {
          finish(error);
        }
      });
      socket.once('error', error => finish(new Error(`No se pudo conectar con la cámara Bambu (${ip}:${this.port}): ${error.message}`)));
      socket.once('close', () => {
        if (!settled) finish(new Error('La cámara Bambu cerró la conexión antes de enviar una imagen.'));
      });
    });
  }
}

module.exports = {
  BambuCameraClient,
  CAMERA_PORT,
  AUTH_PACKET_SIZE,
  buildCameraAuthPacket,
  decodeCameraFrame,
  isPrivateIPv4,
};

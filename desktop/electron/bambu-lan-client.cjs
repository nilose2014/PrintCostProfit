'use strict';

const tls = require('node:tls');
const crypto = require('node:crypto');

function encodeRemainingLength(length) {
  let value = Math.max(0, Number(length) || 0);
  const bytes = [];
  do {
    let digit = value % 128;
    value = Math.floor(value / 128);
    if (value > 0) digit |= 0x80;
    bytes.push(digit);
  } while (value > 0 && bytes.length < 4);
  return Buffer.from(bytes);
}

function encodeUtf8(value) {
  const data = Buffer.from(String(value ?? ''), 'utf8');
  if (data.length > 65535) throw new RangeError('MQTT string exceeds 65535 bytes.');
  const prefix = Buffer.allocUnsafe(2);
  prefix.writeUInt16BE(data.length, 0);
  return Buffer.concat([prefix, data]);
}

function mqttPacket(header, body) {
  const payload = Buffer.isBuffer(body) ? body : Buffer.from(body || '');
  return Buffer.concat([Buffer.from([header]), encodeRemainingLength(payload.length), payload]);
}

function buildConnectPacket({ clientId, username = 'bblp', password }) {
  if (!password) throw new Error('Bambu LAN access code is required.');
  const flags = 0xC2; // clean session + username + password
  const variable = Buffer.concat([
    encodeUtf8('MQTT'), Buffer.from([4, flags]), Buffer.from([0, 60]),
  ]);
  return mqttPacket(0x10, Buffer.concat([variable, encodeUtf8(clientId), encodeUtf8(username), encodeUtf8(password)]));
}

function buildSubscribePacket(topic, packetId = 1) {
  const id = Buffer.allocUnsafe(2); id.writeUInt16BE(packetId & 0xFFFF, 0);
  return mqttPacket(0x82, Buffer.concat([id, encodeUtf8(topic), Buffer.from([0])]));
}

function buildPublishPacket(topic, payload) {
  return mqttPacket(0x30, Buffer.concat([encodeUtf8(topic), Buffer.from(String(payload), 'utf8')]));
}

function readRemainingLength(buffer, offset = 1) {
  let multiplier = 1, value = 0, index = offset;
  while (index < buffer.length && index < offset + 4) {
    const digit = buffer[index++];
    value += (digit & 0x7F) * multiplier;
    if (!(digit & 0x80)) return { value, bytes: index - offset, complete: true };
    multiplier *= 128;
  }
  return { value: 0, bytes: 0, complete: false };
}

function takeMqttPackets(buffer) {
  const packets = [];
  let offset = 0;
  while (offset + 2 <= buffer.length) {
    const remaining = readRemainingLength(buffer, offset + 1);
    if (!remaining.complete) break;
    const headerLength = 1 + remaining.bytes;
    const packetLength = headerLength + remaining.value;
    if (offset + packetLength > buffer.length) break;
    packets.push({ header: buffer[offset], body: buffer.subarray(offset + headerLength, offset + packetLength) });
    offset += packetLength;
  }
  return { packets, rest: buffer.subarray(offset) };
}

function mergeReport(target, patch) {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) return target;
  for (const [key, value] of Object.entries(patch)) {
    if (Array.isArray(value)) {
      // Bambu emite informes parciales. Si llega una fila AMS con solo un
      // campo actualizado, conserva los demás campos de esa misma ranura.
      // Los arrays se emparejan por id cuando existe y, como respaldo, por
      // posición estable (AMS y bandejas tienen índices físicos fijos).
      const previous = Array.isArray(target[key]) ? target[key] : [];
      const merged = previous.slice();
      for (let index = 0; index < value.length; index += 1) {
        const item = value[index];
        if (item && typeof item === 'object' && !Array.isArray(item)) {
          const itemId = item.id === undefined || item.id === null ? null : String(item.id);
          const matchIndex = itemId === null ? index : previous.findIndex(entry => entry && typeof entry === 'object' && String(entry.id ?? '') === itemId);
          const destinationIndex = matchIndex >= 0 ? matchIndex : index;
          const base = merged[destinationIndex] && typeof merged[destinationIndex] === 'object' && !Array.isArray(merged[destinationIndex])
            ? { ...merged[destinationIndex] } : {};
          merged[destinationIndex] = mergeReport(base, item);
        } else {
          merged[index] = item;
        }
      }
      target[key] = merged;
    } else if (value && typeof value === 'object') {
      const current = target[key] && typeof target[key] === 'object' && !Array.isArray(target[key]) ? target[key] : {};
      target[key] = mergeReport(current, value);
    } else if (value !== undefined) target[key] = value;
  }
  return target;
}

function finiteNumber(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function normalizeBambuState(value) {
  const state = String(value || '').trim().toUpperCase();
  if (state === 'RUNNING') return 'printing';
  if (state === 'PAUSE' || state === 'PAUSED') return 'paused';
  if (state === 'FINISH' || state === 'FINISHED') return 'complete';
  if (state === 'FAILED' || state === 'ERROR') return 'error';
  if (state === 'CANCEL' || state === 'CANCELLED' || state === 'CANCELED') return 'cancelled';
  if (state === 'PREPARE' || state === 'PREPARING') return 'preparing';
  if (state === 'IDLE' || state === 'INIT' || state === '') return 'standby';
  return state.toLowerCase();
}

function normalizeBambuColor(value) {
  let text = String(value || '').trim().replace(/^#/, '');
  if (/^0{8}$/i.test(text) || /^0{6}$/i.test(text)) return '';
  if (/^[0-9a-f]{8}$/i.test(text)) text = text.slice(0, 6);
  return /^[0-9a-f]{6}$/i.test(text) ? `#${text.toUpperCase()}` : '';
}

function extractBambuFilaments(print = {}) {
  const result = [];
  const systems = Array.isArray(print.ams?.ams) ? print.ams.ams : [];
  for (const system of systems) {
    const amsId = Math.max(0, Number(system?.id) || 0);
    for (const tray of Array.isArray(system?.tray) ? system.tray : []) {
      const trayId = Math.max(0, Number(tray?.id) || 0);
      const material = String(tray?.tray_type || '').trim();
      const color = normalizeBambuColor(tray?.tray_color || tray?.cols?.[0]);
      const uidRaw = String(tray?.tag_uid || tray?.tray_uuid || '').trim();
      const uid = /^(?:0+|none|null|undefined)$/i.test(uidRaw) ? '' : uidRaw;
      const rawInfo = String(tray?.tray_info_idx || '').trim();
      const info = /^(?:0+|none|null|undefined|-1)$/i.test(rawInfo) ? '' : rawInfo;
      const exists = !!(material || color || info || uid);
      result.push({
        channel: amsId * 4 + trayId + 1,
        channelName: `AMS ${amsId + 1} · ${trayId + 1}`,
        slot: `${amsId + 1}${String.fromCharCode(65 + trayId)}`,
        slotId: trayId,
        material, subtype: String(tray?.tray_sub_brands || '').trim(),
        vendor: String(tray?.tray_sub_brands || '').trim(),
        color, colorName: '', exists,
        sku: String(tray?.tray_info_idx || '').trim() || null,
        tagWeightGrams: null, rfidDetected: !!(tray?.tray_info_idx || (uid && uid.length > 0)),
        source: 'bambu-ams-lite', remainingPercent: finiteNumber(tray?.remain),
      });
    }
  }
  const external = print.vt_tray;
  if (external && typeof external === 'object') {
    const material = String(external.tray_type || '').trim();
    const color = normalizeBambuColor(external.tray_color || external.cols?.[0]);
    const info = String(external.tray_info_idx || '').trim();
    if (material || color || info) result.push({
      channel: 5, channelName: 'Bobina externa', slot: 'EXT', slotId: 254,
      material, subtype: String(external.tray_sub_brands || '').trim(),
      vendor: String(external.tray_sub_brands || '').trim(), color, colorName: '',
      exists: true, sku: info || null, tagWeightGrams: null,
      rfidDetected: !!info, source: 'bambu-external-spool',
      remainingPercent: finiteNumber(external.remain),
    });
  }
  return result;
}

function normalizeBambuReport(report, { ip, serial, name = 'Bambu Lab A1', now = Date.now() } = {}) {
  const print = report?.print && typeof report.print === 'object' ? report.print : {};
  const state = normalizeBambuState(print.gcode_state);
  const subtaskName = String(print.subtask_name || '').trim();
  const gcodeFile = String(print.gcode_file || '').trim();
  const filename = String(subtaskName || gcodeFile || '').split(/[\\/]/).pop();
  const percent = finiteNumber(print.mc_percent);
  const progress = percent === null ? 0 : clamp(percent / 100, 0, 1);
  const currentLayer = finiteNumber(print.layer_num);
  const totalLayer = finiteNumber(print.total_layer_num);
  const startSeconds = finiteNumber(print.gcode_start_time);
  const elapsedSeconds = startSeconds && startSeconds > 1_000_000_000 ? Math.max(0, Math.floor(now / 1000 - startSeconds)) : null;
  const status = {
    print_stats: {
      state, filename,
      info: { current_layer: currentLayer, total_layer: totalLayer },
    },
    virtual_sdcard: { progress },
    display_status: { progress },
    extruder: { temperature: finiteNumber(print.nozzle_temper), target: finiteNumber(print.nozzle_target_temper) },
    heater_bed: { temperature: finiteNumber(print.bed_temper), target: finiteNumber(print.bed_target_temper) },
    webhooks: { state },
    bambu: {
      model: 'A1', serial: String(serial || ''), wifiSignal: print.wifi_signal || '',
      remainingMinutes: finiteNumber(print.mc_remaining_time),
      printStage: print.mc_print_stage ?? null,
      errorCode: print.mc_print_error_code ?? print.print_error ?? null,
      hms: Array.isArray(print.hms) ? print.hms : [],
      speedLevel: finiteNumber(print.spd_lvl),
      chamberTemperature: finiteNumber(print.chamber_temper),
      activeSubtaskName: subtaskName,
      gcodeFile,
      taskId: print.task_id ?? print.project_id ?? null,
      subtaskId: print.subtask_id ?? null,
      projectId: print.project_id ?? null,
      gcodeStartTime: startSeconds,
      source: 'LAN MQTT',
    },
  };
  if (elapsedSeconds !== null) {
    status.print_stats.total_duration = elapsedSeconds;
    status.print_stats.print_duration = elapsedSeconds;
  }
  const filaments = extractBambuFilaments(print);
  return {
    ok: true, online: true, printerOffline: false, ip, printerIp: ip,
    name, model: 'Bambu Lab A1', serial: String(serial || ''),
    printerAdapter: 'bambu-lan', protocol: 'mqtts', port: 8883,
    status, printerFilaments: filaments, u1Filaments: filaments,
    filamentAdapter: 'bambu-ams-lite', multicolorSystemDetected: filaments.length > 0,
    updatedAt: new Date(now).toISOString(), lastSuccessAt: new Date(now).toISOString(),
    source: 'bambu-lan-mqtt',
  };
}

class BambuLanClient {
  constructor({ host, serial, accessCode, tlsConnect = tls.connect, connectTimeoutMs = 8000, statusTimeoutMs = 6500, now = Date.now } = {}) {
    this.host = String(host || '').trim();
    this.serial = String(serial || '').trim().toUpperCase();
    this.accessCode = String(accessCode || '').trim();
    this.tlsConnect = tlsConnect;
    this.connectTimeoutMs = connectTimeoutMs;
    this.statusTimeoutMs = statusTimeoutMs;
    this.now = now;
    this.socket = null;
    this.connected = false;
    this.closed = false;
    this.buffer = Buffer.alloc(0);
    this.report = {};
    this.lastReportAt = 0;
    this.pendingConnection = null;
    this.pendingStatus = [];
    this.packetId = 1;
    this.pingTimer = null;
    this.lastActivityAt = 0;
    this.lastPushAllAt = 0;
    this.connectionError = '';
    this.clientId = `PCP_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
  }

  connect() {
    if (this.connected && this.socket && !this.socket.destroyed) return Promise.resolve(true);
    if (this.pendingConnection) return this.pendingConnection;
    this.closed = false;
    this.pendingConnection = new Promise((resolve, reject) => {
      let settled = false;
      const timer = setTimeout(() => finish(new Error('Tiempo agotado al conectar por MQTT TLS con la Bambu Lab.')), this.connectTimeoutMs);
      const finish = (error) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (error) { this.connectionError = error.message || String(error); reject(error); }
        else { this.connectionError = ''; resolve(true); }
      };
      let socket;
      try {
        socket = this.tlsConnect({ host: this.host, port: 8883, rejectUnauthorized: false, minVersion: 'TLSv1.2' });
      } catch (error) { finish(error); return; }
      this.socket = socket;
      socket.setNoDelay?.(true);
      socket.setKeepAlive?.(true, 30000);
      socket.once('secureConnect', () => {
        try { socket.write(buildConnectPacket({ clientId: this.clientId, username: 'bblp', password: this.accessCode })); }
        catch (error) { finish(error); socket.destroy(); }
      });
      socket.on('data', chunk => {
        this.lastActivityAt = this.now();
        this.buffer = Buffer.concat([this.buffer, Buffer.from(chunk)]);
        const parsed = takeMqttPackets(this.buffer);
        this.buffer = Buffer.from(parsed.rest);
        for (const packet of parsed.packets) this.#handlePacket(packet, finish);
      });
      socket.once('error', error => { if (!this.connected) finish(error); this.connectionError = error.message || String(error); });
      socket.once('close', () => {
        this.connected = false;
        this.socket = null;
        this.#stopPing();
        if (!settled) finish(new Error('La conexión MQTT de Bambu Lab se ha cerrado antes de completar la autenticación.'));
      });
    }).finally(() => { this.pendingConnection = null; });
    return this.pendingConnection;
  }

  #handlePacket(packet, finishConnection) {
    const type = packet.header >> 4;
    if (type === 2) { // CONNACK
      const code = packet.body.length >= 2 ? packet.body[1] : 255;
      if (code !== 0) {
        const reasons = { 1: 'versión MQTT no aceptada', 2: 'identificador de cliente rechazado', 4: 'usuario o código de acceso incorrectos', 5: 'acceso MQTT no autorizado' };
        const error = new Error(`Bambu Lab rechazó la conexión MQTT: ${reasons[code] || `código ${code}`}.`);
        finishConnection(error);
        this.socket?.destroy();
        return;
      }
      this.connected = true;
      finishConnection(null);
      this.socket?.write(buildSubscribePacket(`device/${this.serial}/report`, this.packetId++));
      this.#startPing();
      return;
    }
    if (type === 9) { // SUBACK
      this.requestFullStatus();
      return;
    }
    if (type === 3) { // PUBLISH
      try {
        if (packet.body.length < 2) return;
        const topicLength = packet.body.readUInt16BE(0);
        const qos = (packet.header >> 1) & 0x03;
        const payloadOffset = 2 + topicLength + (qos > 0 ? 2 : 0);
        if (payloadOffset > packet.body.length) return;
        const parsed = JSON.parse(packet.body.toString('utf8', payloadOffset));
        if (parsed && typeof parsed === 'object') {
          mergeReport(this.report, parsed);
          this.lastReportAt = this.now();
          for (const waiter of this.pendingStatus.splice(0)) waiter.resolve(this.report);
        }
        if (qos === 1) {
          const packetIdOffset = 2 + topicLength;
          const id = packet.body.readUInt16BE(packetIdOffset);
          const ack = Buffer.allocUnsafe(2); ack.writeUInt16BE(id, 0);
          this.socket?.write(mqttPacket(0x40, ack));
        }
      } catch (error) {
        this.connectionError = `Mensaje MQTT de Bambu no válido: ${error.message}`;
      }
      return;
    }
    if (type === 13) this.lastActivityAt = this.now(); // PINGRESP
  }

  requestFullStatus() {
    if (!this.connected || !this.socket || this.socket.destroyed) return false;
    this.lastPushAllAt = this.now();
    const payload = JSON.stringify({ pushing: { sequence_id: String(this.packetId++), command: 'pushall' } });
    this.socket.write(buildPublishPacket(`device/${this.serial}/request`, payload));
    return true;
  }

  #startPing() {
    this.#stopPing();
    this.pingTimer = setInterval(() => {
      if (!this.connected || !this.socket || this.socket.destroyed) return;
      if (this.now() - this.lastActivityAt >= 25000) this.socket.write(Buffer.from([0xC0, 0x00]));
      if (this.now() - this.lastPushAllAt >= 30000) this.requestFullStatus();
    }, 10000);
    this.pingTimer.unref?.();
  }

  #stopPing() { if (this.pingTimer) clearInterval(this.pingTimer); this.pingTimer = null; }

  async getReport({ waitMs = this.statusTimeoutMs, force = false } = {}) {
    await this.connect();
    if (force || !this.lastReportAt || this.now() - this.lastReportAt > 30000) this.requestFullStatus();
    if (this.lastReportAt && this.now() - this.lastReportAt < 15000) return structuredClone(this.report);
    await new Promise((resolve, reject) => {
      const waiter = { resolve, reject, timer: null };
      waiter.timer = setTimeout(() => {
        const index = this.pendingStatus.indexOf(waiter);
        if (index >= 0) this.pendingStatus.splice(index, 1);
        reject(new Error('La Bambu Lab se ha conectado, pero no ha enviado todavía el estado MQTT. Comprueba el número de serie y que la impresora esté en la misma red.'));
      }, waitMs);
      const done = (error, value) => { clearTimeout(waiter.timer); error ? reject(error) : resolve(value); };
      waiter.resolve = value => done(null, value);
      waiter.reject = error => done(error);
      this.pendingStatus.push(waiter);
    });
    return structuredClone(this.report);
  }

  close() {
    this.closed = true;
    this.connected = false;
    this.#stopPing();
    for (const waiter of this.pendingStatus.splice(0)) waiter.reject(new Error('Conexión Bambu cerrada.'));
    const socket = this.socket;
    this.socket = null;
    try { socket?.end(); } catch (_) {}
    try { socket?.destroy(); } catch (_) {}
  }
}

module.exports = {
  BambuLanClient, normalizeBambuReport, normalizeBambuState, extractBambuFilaments,
  encodeRemainingLength, encodeUtf8, buildConnectPacket, buildSubscribePacket,
  buildPublishPacket, takeMqttPackets, mergeReport,
};

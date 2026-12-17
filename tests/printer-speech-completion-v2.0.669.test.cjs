'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const source = fs.readFileSync(path.join(root, 'js', 'centro-avisos.js'), 'utf8');
const html = fs.readFileSync(path.join(root, 'Print_Cost_Profit.html'), 'utf8');
const translations = fs.readFileSync(path.join(root, 'js', 'traducciones.js'), 'utf8');

function createHarness(options = {}) {
  const storage = new Map(Object.entries(options.storage || {}));
  const spoken = [];
  const sequence = options.sequence || [];
  const listeners = new Map();
  const windowListeners = new Map();
  class SpeechSynthesisUtterance {
    constructor(text) { this.text = text; }
  }
  const voices = options.voices === undefined
    ? [{ name: 'Microsoft Local Spanish', lang: 'es-ES', localService: true, default: true }]
    : options.voices;
  const speechSynthesis = {
    getVoices: () => voices,
    speak(utterance) {
      spoken.push(utterance);
      sequence.push('voice');
      if (options.speechError) utterance.onerror?.({ error: 'synthesis-failed' });
      else utterance.onend?.();
    },
    addEventListener(name, callback) { listeners.set(name, callback); },
    removeEventListener(name) { listeners.delete(name); },
  };
  const localStorage = {
    getItem(key) { return storage.has(key) ? storage.get(key) : null; },
    setItem(key, value) { storage.set(key, String(value)); },
    removeItem(key) { storage.delete(key); },
    get length() { return storage.size; },
    key(index) { return [...storage.keys()][index] ?? null; },
  };
  const document = {
    readyState: options.initialize ? 'complete' : 'loading',
    addEventListener() {},
    getElementById() { return null; },
  };
  class FakeAudioContext {
    constructor() { this.state = 'running'; this.currentTime = 0; this.destination = {}; }
    createDynamicsCompressor() { const parameter = { setValueAtTime() {} }; return { threshold: parameter, knee: parameter, ratio: parameter, attack: parameter, release: parameter, connect() {} }; }
    createOscillator() { return { type: '', frequency: { value: 0 }, connect() {}, start() {}, stop() {} }; }
    createGain() { return { gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect() {} }; }
  }
  const window = {
    ...(options.nativeSound ? { PCP_DESKTOP_NOTIFY: { sound: async () => { sequence.push('melody-start'); await Promise.resolve(); sequence.push('melody-finished'); return { ok: true }; } } } : {}),
    ...(options.fallbackAudio ? { AudioContext: FakeAudioContext } : {}),
    PCP_I18N: {
      t: (key) => key,
      format(key, values = {}) { return String(key).replace(/\{(\w+)\}/g, (_, name) => values[name] ?? ''); },
    },
    speechSynthesis,
    SpeechSynthesisUtterance,
    addEventListener(name, callback) { windowListeners.set(name, callback); },
    setInterval() { return 0; },
    setTimeout: options.fallbackAudio ? ((callback, delay, ...args) => { if (delay >= 1000 && delay < 10000) { sequence.push('melody-wait-start'); return setTimeout(() => { sequence.push('melody-finished'); callback(...args); }, 0); } return setTimeout(callback, delay, ...args); }) : setTimeout,
    clearTimeout,
  };
  const context = { window, document, localStorage, console, setTimeout, clearTimeout, Map, Set, Promise, Date, Math, JSON, String, Number, Array, Object, RegExp };
  vm.runInNewContext(source, context, { filename: 'centro-avisos.js' });
  return { api: window.PCPNotifications, spoken, sequence, storage, window, windowListeners };
}

test('speech cleans file extensions and separators for a readable operation name', () => {
  const { api } = createHarness();
  assert.equal(api.normalizeSpeechOperation('C:\\prints\\placa_regalo.gcode.3mf'), 'placa regalo');
  assert.equal(api.normalizeSpeechOperation('soporte-movil.gcode'), 'soporte movil');
});

test('completion phrase announces the configured printer name and the operation in Spanish', () => {
  const { api } = createHarness();
  assert.equal(
    api.buildCompletionSpeech('U1 José', 'placa_regalo.gcode.3mf'),
    'La impresora U1 José ha terminado la impresión de placa regalo.'
  );
});

test('local Windows speech reads a completed job once and uses the app language', async () => {
  const { api, spoken, storage } = createHarness();
  const result = await api.speakCompletedPrint('Bambu A1 Laura', 'llavero_corazon.gcode.3mf', 'job-001');
  assert.equal(result, true);
  assert.equal(spoken.length, 1);
  assert.equal(spoken[0].text, 'La impresora Bambu A1 Laura ha terminado la impresión de llavero corazon.');
  assert.equal(spoken[0].lang, 'es-ES');
  assert.equal(spoken[0].rate, 0.94);
  assert.equal(spoken[0].volume, 1, 'speech defaults to maximum volume');
  assert.deepEqual(JSON.parse(storage.get('pcp_spoken_printer_completions_v1')), ['Bambu A1 Laura|job-001']);
  assert.equal(await api.speakCompletedPrint('Bambu A1 Laura', 'llavero_corazon.gcode.3mf', 'job-001'), false);
  assert.equal(spoken.length, 1, 'a retried completion must not speak twice');
  assert.equal(await api.speakCompletedPrint('i7 Taller', 'llavero_corazon.gcode.3mf', 'job-001'), true, 'the same job id from another printer must still be announced');
  assert.equal(spoken.length, 2);
});

test('completed-print alert plays the full melody before speaking the printer name and operation', async () => {
  const sequence = [];
  const { api, spoken } = createHarness({
    sequence,
    nativeSound: true,
    storage: { pcp_notification_settings_v1: JSON.stringify({ eventCompletedNotify: false, eventCompletedSound: true, eventCompletedSpeak: true, speechVolume: 100 }) },
  });
  const result = await api.printerEventAlert('completed', 'U1 José', 'soporte_movil.gcode.3mf', 'u1-job-900');
  assert.equal(result, true);
  assert.deepEqual(sequence, ['melody-start', 'melody-finished', 'voice']);
  assert.equal(spoken.length, 1);
  assert.equal(spoken[0].text, 'La impresora U1 José ha terminado la impresión de soporte movil.');
  assert.equal(spoken[0].volume, 1);
});

test('Web Audio fallback finishes the complete melody before the spoken announcement starts', async () => {
  const sequence = [];
  const { api, windowListeners } = createHarness({
    sequence,
    initialize: true,
    fallbackAudio: true,
    storage: { pcp_notification_settings_v1: JSON.stringify({ eventCompletedNotify: false, eventCompletedSound: true, eventCompletedSpeak: true, speechVolume: 100 }) },
  });
  windowListeners.get('pointerdown')?.();
  const result = await api.printerEventAlert('completed', 'Bambu A1 Laura', 'llavero.gcode', 'fallback-job-01');
  assert.equal(result, true);
  assert.deepEqual(sequence, ['melody-wait-start', 'melody-finished', 'voice']);
});

test('saved speech volume is applied and remains within the supported 0–100 percent range', async () => {
  const { api, spoken } = createHarness({
    storage: { pcp_notification_settings_v1: JSON.stringify({ speechVolume: 85 }) },
  });
  await api.speakCompletedPrint('i7 Taller', 'placa_regalo.gcode', 'volume-85');
  assert.equal(spoken[0].volume, 0.85);
});

test('speech does not use a remote voice when no local Windows voice is installed', async () => {
  const { api, spoken } = createHarness({ voices: [{ name: 'Cloud voice', lang: 'es-ES', localService: false }] });
  const result = await api.speakCompletedPrint('i7', 'soporte_movil.gcode', 'job-remote-voice');
  assert.equal(result, false);
  assert.equal(spoken.length, 0);
});

test('completion speech is an independent setting and is only triggered for completed events', () => {
  const disabled = createHarness({ storage: { pcp_notification_settings_v1: JSON.stringify({ eventCompletedSpeak: false, eventCompletedNotify: false, eventCompletedSound: false }) } });
  disabled.api.printerEventAlert('completed', 'U1 José', 'caja.gcode', 'job-disabled');
  assert.equal(disabled.spoken.length, 0);

  const enabled = createHarness({ storage: { pcp_notification_settings_v1: JSON.stringify({ eventCompletedSpeak: true, eventCompletedNotify: false, eventCompletedSound: false, eventErrorNotify: false, eventErrorSound: false }) } });
  enabled.api.printerEventAlert('error', 'i7', 'thermal runaway', 'job-error');
  assert.equal(enabled.spoken.length, 0);
  enabled.api.printerEventAlert('completed', 'i7 taller', 'placa_mesa.gcode', 'job-i7');
  return new Promise((resolve) => setImmediate(() => {
    assert.equal(enabled.spoken.length, 1);
    assert.equal(enabled.spoken[0].text, 'La impresora i7 taller ha terminado la impresión de placa mesa.');
    resolve();
  }));
});

test('options expose the speech toggle and the voice test; all seven secondary translations are present', () => {
  for (const id of ['pcpEventCompletedSpeak', 'pcpEventSpeechTest', 'pcpEventSpeechTestStatus', 'pcpEventSpeechVolume', 'pcpEventSpeechVolumeValue']) assert.ok(html.includes(`id="${id}"`), `missing ${id}`);
  const keys = [
    'Hablar al terminar la impresión',
    'Primero sonará la melodía y después la voz anunciará el nombre personalizado de la impresora y la operación terminada.',
    'Volumen de voz',
    'El volumen de voz empieza al máximo. Puedes ajustarlo aquí.',
    'La voz dirá el nombre personalizado de la impresora y el nombre de la operación terminada. Utiliza una voz local instalada en Windows.',
    'Probar voz',
    'La impresora {printer} ha terminado la impresión de {operation}.',
    'Este nombre también se utilizará en los avisos hablados de esta impresora.',
  ];
  for (const key of keys) {
    const line = translations.split('\n').find((entry) => entry.includes(JSON.stringify(key) + ':'));
    assert.ok(line, `missing translation key: ${key}`);
    const values = line.slice(line.indexOf(':') + 1);
    assert.equal((values.match(/"/g) || []).length > 0, true);
    assert.match(values, /\[.*,.+,.+,.+,.+,.+,.+\]/, `translation must include all seven secondary languages: ${key}`);
  }
});

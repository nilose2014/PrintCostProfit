'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createPrinterEventWav, PRINTER_EVENT_SOUND_PATTERNS } = require('../desktop/electron/printer-event-sound.cjs');

for (const event of ['completed', 'paused', 'error', 'disconnected', 'cancelled']) {
  test(`${event} printer alert has stronger sustained WAV level and three repeats`, () => {
    const result = createPrinterEventWav(event);
    const { wav } = result;
    assert.equal(wav.toString('ascii', 0, 4), 'RIFF');
    assert.equal(wav.toString('ascii', 8, 12), 'WAVE');
    assert.equal(wav.readUInt32LE(24), 44100);
    assert.equal(wav.readUInt32LE(40), wav.length - 44);
    assert.equal(result.repeats, 3);
    assert.ok(result.durationMs >= 3600, `duration ${result.durationMs} ms is too short`);
    let peak = 0, sumSquares = 0, sampleCount = 0;
    for (let offset = 44; offset < wav.length; offset += 2) {
      const sample = wav.readInt16LE(offset) / 32767;
      peak = Math.max(peak, Math.abs(sample));
      sumSquares += sample * sample;
      sampleCount += 1;
    }
    const rms = Math.sqrt(sumSquares / sampleCount);
    assert.ok(peak >= 0.99 && peak <= 1, `unexpected measured WAV peak ${peak}`);
    assert.ok(rms >= 0.81, `alert RMS ${rms.toFixed(3)} is not sufficiently strong`);
    assert.ok(result.targetRmsAmplitude >= 0.82);
  });
}

test('all native printer event tone patterns remain defined and audible', () => {
  assert.deepEqual(Object.keys(PRINTER_EVENT_SOUND_PATTERNS).sort(), ['cancelled', 'completed', 'disconnected', 'error', 'paused']);
  for (const [event, pattern] of Object.entries(PRINTER_EVENT_SOUND_PATTERNS)) {
    assert.ok(pattern.length >= 2, `${event} needs at least two tones`);
    assert.ok(pattern.every(({ hz, ms }) => hz >= 250 && hz <= 2200 && ms >= 280), `${event} tones must remain clearly audible`);
  }
});

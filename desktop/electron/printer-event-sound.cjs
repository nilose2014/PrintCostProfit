'use strict';

const PRINTER_EVENT_SOUND_PATTERNS = Object.freeze({
  completed: Object.freeze([{ hz: 1047, ms: 300 }, { hz: 1318, ms: 340 }, { hz: 1568, ms: 400 }, { hz: 2093, ms: 520 }]),
  error: Object.freeze([{ hz: 1175, ms: 380 }, { hz: 880, ms: 440 }, { hz: 740, ms: 500 }, { hz: 587, ms: 620 }]),
  paused: Object.freeze([{ hz: 1047, ms: 380 }, { hz: 1047, ms: 420 }, { hz: 784, ms: 500 }]),
  disconnected: Object.freeze([{ hz: 988, ms: 360 }, { hz: 784, ms: 440 }, { hz: 587, ms: 600 }]),
  cancelled: Object.freeze([{ hz: 880, ms: 380 }, { hz: 587, ms: 560 }]),
});

const SAMPLE_RATE = 44100;
const PEAK_AMPLITUDE = 0.995;
const INTER_TONE_SILENCE_MS = 80;
const REPEAT_GAP_MS = 180;
const REPEATS = 3;
const SATURATION_DRIVE = 6.0;
const HARMONIC_MIX = 0.12;
const SATURATION_NORMALIZER = Math.tanh(SATURATION_DRIVE * (1 + HARMONIC_MIX));

function createPrinterEventWav(eventKey = 'completed') {
  const key = String(eventKey || 'completed').toLowerCase();
  const pattern = PRINTER_EVENT_SOUND_PATTERNS[key] || PRINTER_EVENT_SOUND_PATTERNS.completed;
  const segments = [];
  for (let round = 0; round < REPEATS; round += 1) {
    for (const tone of pattern) {
      segments.push({ hz: tone.hz, frames: Math.round(SAMPLE_RATE * tone.ms / 1000) });
      segments.push({ hz: 0, frames: Math.round(SAMPLE_RATE * INTER_TONE_SILENCE_MS / 1000) });
    }
    if (round < REPEATS - 1) segments.push({ hz: 0, frames: Math.round(SAMPLE_RATE * REPEAT_GAP_MS / 1000) });
  }

  const totalFrames = segments.reduce((sum, segment) => sum + segment.frames, 0);
  const wav = Buffer.alloc(44 + totalFrames * 2);
  wav.write('RIFF', 0);
  wav.writeUInt32LE(wav.length - 8, 4);
  wav.write('WAVE', 8);
  wav.write('fmt ', 12);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(SAMPLE_RATE, 24);
  wav.writeUInt32LE(SAMPLE_RATE * 2, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write('data', 36);
  wav.writeUInt32LE(totalFrames * 2, 40);

  let frame = 0;
  for (const segment of segments) {
    for (let index = 0; index < segment.frames; index += 1) {
      let sample = 0;
      if (segment.hz) {
        const edge = Math.min(1, index / Math.max(1, SAMPLE_RATE * 0.012), (segment.frames - index) / Math.max(1, SAMPLE_RATE * 0.018));
        const phase = 2 * Math.PI * segment.hz * index / SAMPLE_RATE;
        // Saturated, speaker-forward waveform: higher RMS than a quiet sine,
        // while the normalized peak stays below digital full scale. The third
        // harmonic keeps the alert audible on small laptop speakers.
        const rawTone = Math.sin(phase) + HARMONIC_MIX * Math.sin(phase * 3);
        const speakerRichTone = Math.tanh(SATURATION_DRIVE * rawTone) / SATURATION_NORMALIZER;
        sample = speakerRichTone * PEAK_AMPLITUDE * Math.max(0, edge);
      }
      wav.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(sample * 32767))), 44 + frame * 2);
      frame += 1;
    }
  }

  return Object.freeze({
    wav,
    event: key,
    sampleRate: SAMPLE_RATE,
    peakAmplitude: PEAK_AMPLITUDE,
    targetRmsAmplitude: 0.82,
    durationMs: totalFrames * 1000 / SAMPLE_RATE,
    repeats: REPEATS,
  });
}

module.exports = { createPrinterEventWav, PRINTER_EVENT_SOUND_PATTERNS };

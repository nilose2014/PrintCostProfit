import test from 'node:test';
import assert from 'node:assert/strict';
import { requestSvgAnalysis } from '../src/editor/svg-analysis-request.mjs?test=svg-request-601';

test('sends an SVG map request through the injected Core service and clears busy state', async () => {
  const busy = [];
  const calls = [];
  const payload = { regiones: [{ area: 4 }], mapa: { width: 2 } };
  const result = await requestSvgAnalysis({
    calculate: async (...args) => { calls.push(args); return { resultado: payload }; },
    text: '<svg/>', strictNative: true,
    setBusy: (value) => busy.push(value),
    translate: (key) => `translated:${key}`,
  });
  assert.equal(result, payload);
  assert.deepEqual(calls, [['svgMapa', { texto: '<svg/>', strictNative: true }]]);
  assert.deepEqual(busy, ['translated:tf.c.leyendo-svg', null]);
});

test('returns null for cancellation and worker-reported errors', async () => {
  const notices = [];
  const options = { calculate: async () => ({ cancelado: true }), notify: (...args) => notices.push(args) };
  assert.equal(await requestSvgAnalysis(options), null);
  assert.deepEqual(notices, []);
  assert.equal(await requestSvgAnalysis({ ...options, calculate: async () => ({ error: 'invalid svg' }) }), null);
  assert.deepEqual(notices, [['invalid svg', 'error']]);
});

test('converts worker exceptions into an editor notification and always clears busy state', async () => {
  const notices = [];
  const busy = [];
  const result = await requestSvgAnalysis({
    calculate: async () => { throw new Error('worker offline'); },
    setBusy: (value) => busy.push(value),
    translate: (key) => key,
    notify: (...args) => notices.push(args),
  });
  assert.equal(result, null);
  assert.deepEqual(notices, [['worker offline', 'error']]);
  assert.deepEqual(busy, ['tf.c.leyendo-svg', null]);
});

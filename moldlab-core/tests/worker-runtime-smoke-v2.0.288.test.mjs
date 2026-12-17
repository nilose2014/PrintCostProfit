import test from 'node:test';
import assert from 'node:assert/strict';

// Exercise the exact module worker's message handler in Node's isolated test runtime.
test('MoldLab automatic worker loads its module graph and answers raster analysis', async () => {
  const messages = [];
  globalThis.self = {
    onmessage: null,
    postMessage(message) { messages.push(message); },
  };
  try {
    await import('../src/automatic/automatic-thermoform.worker.mjs?runtime-smoke=2.0.288');
    assert.equal(typeof globalThis.self.onmessage, 'function', 'worker must install its message handler');
    const width = 8, height = 8;
    const data = new Uint8ClampedArray(width * height * 4);
    for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) {
      const offset = (y * width + x) * 4;
      const left = x < 4;
      data[offset] = left ? 255 : 20;
      data[offset + 1] = left ? 20 : 80;
      data[offset + 2] = left ? 20 : 220;
      data[offset + 3] = 255;
    }
    globalThis.self.onmessage({ data: {
      id: 287,
      action: 'analyse',
      payload: { data, width, height, maxColors: 4, minRegionPixels: 1, minAlpha: 16, removeWhiteBorder: false },
    } });
    const deadline = Date.now() + 4000;
    while (!messages.some(message => message.id === 287 && message.result) && Date.now() < deadline) {
      await new Promise(resolve => setTimeout(resolve, 10));
    }
    const response = messages.find(message => message.id === 287 && message.result);
    assert.ok(response, 'worker must answer the analysis request');
    assert.equal(response.error, undefined, response.error || 'worker analysis must not fail');
    assert.ok(response.result?.palette?.length >= 2, 'worker must return the detected palette');
    assert.ok(response.result?.regions?.length >= 2, 'worker must return separated image regions');
  } finally {
    delete globalThis.self;
  }
});

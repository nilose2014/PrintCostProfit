import test from 'node:test';
import assert from 'node:assert/strict';
import { loadDesignFontResource } from '../src/editor/font-resource-loader.mjs?test=font-resource-2.0.607';

test('loads and decodes the font before invalidating derived geometry and repainting', async () => {
  const events = [];
  const registry = {};
  const parsedFont = { glyphs: 17 };
  const result = await loadDesignFontResource({
    fetchResource: async (url) => {
      events.push(['fetch', url]);
      return { ok: true, arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer };
    },
    url: 'local-font.ttf',
    target: registry,
    key: 'DejaVu',
    decode: (bytes) => { events.push(['decode', [...new Uint8Array(bytes)]]); return parsedFont; },
    invalidateCache: () => events.push(['invalidate']),
    isVisible: () => true,
    repaint: () => events.push(['repaint']),
  });
  assert.deepEqual(result, { loaded: true, font: parsedFont });
  assert.equal(registry.DejaVu, parsedFont);
  assert.deepEqual(events.map(([name]) => name), ['fetch', 'decode', 'invalidate', 'repaint']);
});

test('does not repaint a hidden editor after a successful font load', async () => {
  let repaints = 0;
  const result = await loadDesignFontResource({
    fetchResource: async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(0) }),
    target: {}, key: 'font', decode: () => ({ ready: true }),
    isVisible: () => false,
    repaint: () => { repaints++; },
  });
  assert.equal(result.loaded, true);
  assert.equal(repaints, 0);
});

test('reports failed HTTP responses without mutating font registry or throwing', async () => {
  const registry = {};
  const errors = [];
  const notices = [];
  const result = await loadDesignFontResource({
    fetchResource: async () => ({ ok: false, status: 404 }),
    target: registry,
    key: 'font',
    decode: () => assert.fail('decoder must not run for HTTP errors'),
    logError: (error) => errors.push(error),
    notify: (...args) => notices.push(args),
  });
  assert.equal(result.loaded, false);
  assert.ok(result.error instanceof Error);
  assert.match(result.error.message, /404/);
  assert.equal(registry.font, undefined);
  assert.equal(errors.length, 1);
  assert.deepEqual(notices, [['No se pudo cargar la fuente de las letras.', 'error']]);
});

test('reports decoder failures and keeps prior cached font intact', async () => {
  const previous = { previous: true };
  const registry = { font: previous };
  let notice;
  const result = await loadDesignFontResource({
    fetchResource: async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(0) }),
    target: registry, key: 'font', decode: () => { throw new Error('font parser failed'); },
    notify: (...args) => { notice = args; },
  });
  assert.equal(result.loaded, false);
  assert.equal(registry.font, previous);
  assert.deepEqual(notice, ['No se pudo cargar la fuente de las letras.', 'error']);
});

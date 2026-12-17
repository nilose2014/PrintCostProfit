import test from 'node:test';
import assert from 'node:assert/strict';
import { removeBackgroundPixels, restoreBackgroundPixels, normalizeBackgroundRecord } from '../src/editor/palette-background.mjs';

test('background removal is copy-on-write, deduplicated and bounded to valid pixels', () => {
  const original = Int16Array.from([-2, 0, 1, -2, 2]);
  const result = removeBackgroundPixels(original, [1, 1, 3, -1, 99, 2], 'Azul');
  assert.deepEqual([...original], [-2, 0, 1, -2, 2]);
  assert.deepEqual([...result.overrides], [-2, -1, -1, -1, 2]);
  assert.deepEqual([...result.background.pix], [1, 3, 2]);
  assert.equal(result.background.color, 'Azul');
  assert.equal(result.removed, 3);
});

test('restoring removed pixels only resets pixels still marked as removed', () => {
  const original = Int16Array.from([-1, 7, -1, 0, -2]);
  const result = restoreBackgroundPixels(original, [0, 1, 2, 4, 100]);
  assert.deepEqual([...original], [-1, 7, -1, 0, -2]);
  assert.deepEqual([...result.overrides], [-2, 7, -2, 0, -2]);
  assert.equal(result.restored, 2);
  assert.deepEqual(result.background, { pix: null });
});

test('background records normalize typed and ordinary pixel arrays without aliasing', () => {
  const source = { pix: [2, 4, 6], color: 'Rojo' };
  const normalized = normalizeBackgroundRecord(source);
  assert.ok(normalized.pix instanceof Int32Array);
  assert.deepEqual([...normalized.pix], [2, 4, 6]);
  normalized.pix[0] = 9;
  assert.equal(source.pix[0], 2);
  assert.deepEqual(normalizeBackgroundRecord(null), { pix: null });
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { readPaletteBase } from '../src/editor/palette-base-cache.mjs?test=base-cache-601';

test('builds a base once and refreshes its recency when reused', () => {
  const cache = { entries: [], clock: 0 };
  let builds = 0;
  const build = () => ({ id: ++builds });
  const first = readPaletteBase(cache, 1, build, 2);
  assert.equal(readPaletteBase(cache, 1, build, 2), first);
  assert.equal(builds, 1);
  assert.equal(cache.entries[0].touched, 2);
});

test('evicts the least recently used level while retaining the refreshed one', () => {
  const cache = { entries: [], clock: 0 };
  const build = (id) => () => ({ id });
  const one = readPaletteBase(cache, 1, build('one'), 2);
  readPaletteBase(cache, 2, build('two'), 2);
  assert.equal(readPaletteBase(cache, 1, build('unused'), 2), one);
  readPaletteBase(cache, 3, build('three'), 2);
  assert.deepEqual(cache.entries.map((entry) => entry.level), [1, 3]);
  assert.equal(readPaletteBase(cache, 2, build('two-again'), 2).id, 'two-again');
});

test('uses a bounded positive capacity and validates the builder', () => {
  const cache = {};
  assert.equal(readPaletteBase(cache, 'x', () => 7, 0), 7);
  assert.equal(cache.entries.length, 1);
  assert.throws(() => readPaletteBase(cache, 'y', null), /builder/);
});

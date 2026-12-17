import test from 'node:test';
import assert from 'node:assert/strict';
import { inferMachineModeFromPalette } from '../machine-mode-defaults.mjs';

test('multi-colour source defaults to multicolour from the detected image palette', () => {
  assert.equal(inferMachineModeFromPalette([
    { color: '#087D29' }, { color: '#D8B42A' }, { color: '#C62E20' }, { color: '#F2E9DC' },
  ]), 'multicolor');
});

test('single-colour, empty and invalid palettes default safely to monocolor', () => {
  assert.equal(inferMachineModeFromPalette([{ color: '#087D29' }]), 'monocolor');
  assert.equal(inferMachineModeFromPalette([]), 'monocolor');
  assert.equal(inferMachineModeFromPalette([{ color: 'rgb(0,0,0)' }, { color: null }]), 'monocolor');
});

test('palette mode inference ignores duplicate colours and accepts case-insensitive hex', () => {
  assert.equal(inferMachineModeFromPalette([
    { color: '#087D29' }, { color: '#087d29' }, { color: '#D8B42A' },
  ]), 'multicolor');
});

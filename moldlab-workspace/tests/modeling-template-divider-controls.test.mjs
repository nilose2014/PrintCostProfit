import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = (file) => fs.readFileSync(new URL(file, import.meta.url), 'utf8');
const html = read('../index.html');
const studio = read('../modeling-studio.mjs');
const core = read('../../moldlab-core/src/modeling/modeling-operations.mjs');
const translations = read('../../js/traducciones.js');

test('compartment-box uses dedicated bounded X/Y controls, never the gear teeth field', () => {
  assert.match(html, /(?=[^>]*id="modeling-template-dividers-x")(?=[^>]*type="number")(?=[^>]*min="0")(?=[^>]*max="12")[^>]*>/);
  assert.match(html, /(?=[^>]*id="modeling-template-dividers-y")(?=[^>]*type="number")(?=[^>]*min="0")(?=[^>]*max="12")[^>]*>/);
  assert.match(studio, /const gear = kind === 'gear'/);
  assert.match(studio, /const compartmentBox = kind === 'compartment-box'/);
  assert.match(studio, /teethField\) teethField\.hidden = !\(gear \|\| gearRack\)/);
  assert.match(studio, /dividerFields\) dividerFields\.hidden = !compartmentBox/);
  assert.match(studio, /\['gear', 'gear-rack'\]\.includes\(kind\)/);
  assert.match(core, /options\.dividersX \?\? 1/);
  assert.doesNotMatch(core, /options\.dividersX \?\? options\.teeth/);
});

test('new divider labels have seven secondary-language translations', () => {
  for (const key of ['Divisiones X', 'Divisiones Y', 'Holgura de cierre (mm)']) {
    const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const match = translations.match(new RegExp(`"${escaped}"\\s*:\\s*\\[([^\\]]+)\\]`));
    assert.ok(match, `missing translation key: ${key}`);
    assert.equal([...match[1].matchAll(/"(?:\\.|[^"\\])*"/g)].length, 7, `translation count mismatch: ${key}`);
  }
});

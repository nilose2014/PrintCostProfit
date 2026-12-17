'use strict';
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const pattern = 'professional phrase with spaces | geometry export';
const encoded = Buffer.from(pattern, 'utf8').toString('base64');
const result = spawnSync(process.execPath, [
  path.join(__dirname, 'run-test-name-pattern.cjs'),
  encoded,
  'tests/run-test-name-pattern-fixture.test.mjs',
], { cwd: root, encoding: 'utf8', windowsHide: true });
assert.ifError(result.error);
const output = `${result.stdout || ''}\n${result.stderr || ''}`;
assert.equal(result.status, 0, output);
assert.match(output, /pass 1/);
assert.match(output, /# tests 1\s/);
assert.match(output, /# pass 1\s/);
assert.match(output, /# fail 0\s/);
assert.doesNotMatch(output, /unrelated sibling case/);
assert.match(output, /professional phrase with spaces \| geometry export/);
console.log('PASS cross-platform test-name-pattern forwarding preserves spaces and literal pipes.');

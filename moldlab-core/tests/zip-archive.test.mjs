import test from 'node:test';
import assert from 'node:assert/strict';
import { createZipArchive } from '../src/export/zip-archive.mjs';
import { inspectZipArchive, readZipEntry } from './zip-test-utils.mjs';

test('creates and validates a UTF-8 ZIP, preserving text and binary content', () => {
  const archive = createZipArchive({ 'guide.txt': 'Matriz y cavidad', 'data.bin': Buffer.from([0, 1, 2, 255]) });
  const entries = inspectZipArchive(archive);
  assert.deepEqual([...entries.keys()].sort(), ['data.bin', 'guide.txt']);
  assert.equal(readZipEntry(entries, 'guide.txt').toString('utf8'), 'Matriz y cavidad');
  assert.deepEqual(readZipEntry(entries, 'data.bin'), Buffer.from([0, 1, 2, 255]));
});

test('rejects path traversal and duplicate paths in ZIP archives', () => {
  assert.throws(() => createZipArchive({ '../escape.txt': 'no' }), /Unsafe ZIP archive path/);
  assert.throws(() => createZipArchive({ 'same.txt': 'one', './same.txt': 'two' }), /Unsafe ZIP archive path|Duplicate ZIP archive path/);
});

test('rejects archive data with a broken CRC', () => {
  const archive = createZipArchive({ 'guide.txt': 'integrity check' });
  const entries = inspectZipArchive(archive);
  assert.equal(readZipEntry(entries, 'guide.txt').toString('utf8'), 'integrity check');
  const broken = Buffer.from(archive);
  const centralOffset = broken.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02]));
  assert.notEqual(centralOffset, -1);
  broken.writeUInt32LE((broken.readUInt32LE(centralOffset + 16) ^ 0x01) >>> 0, centralOffset + 16);
  assert.throws(() => inspectZipArchive(broken), /CRC mismatch/);
});

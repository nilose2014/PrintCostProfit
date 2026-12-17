import { inflateRawSync } from 'node:zlib';

const EOCD_SIGNATURE = 0x06054b50;
const CENTRAL_SIGNATURE = 0x02014b50;
const LOCAL_SIGNATURE = 0x04034b50;

const CRC_TABLE = new Uint32Array(256);
for (let index = 0; index < 256; index += 1) {
  let value = index;
  for (let bit = 0; bit < 8; bit += 1) value = (value & 1) ? (0xedb88320 ^ (value >>> 1)) : (value >>> 1);
  CRC_TABLE[index] = value >>> 0;
}

function crc32(data) {
  let crc = 0xffffffff;
  for (const byte of data) crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function requireRange(buffer, offset, length, label) {
  if (!Number.isSafeInteger(offset) || !Number.isSafeInteger(length) || offset < 0 || length < 0 || offset + length > buffer.length) {
    throw new Error(`Invalid ZIP ${label} bounds.`);
  }
}

/**
 * Read and validate a conventional ZIP archive using only Node built-ins.
 * This deliberately supports the STORE and DEFLATE methods emitted by PCP's
 * ZIP writer and avoids relying on the Unix-only `unzip` executable in tests.
 */
export function inspectZipArchive(input) {
  const buffer = Buffer.isBuffer(input) ? input : Buffer.from(input ?? []);
  if (buffer.length < 22) throw new Error('ZIP archive is too short.');

  const minOffset = Math.max(0, buffer.length - 22 - 0xffff);
  let endOffset = -1;
  for (let offset = buffer.length - 22; offset >= minOffset; offset -= 1) {
    if (buffer.readUInt32LE(offset) === EOCD_SIGNATURE) {
      const commentLength = buffer.readUInt16LE(offset + 20);
      if (offset + 22 + commentLength === buffer.length) { endOffset = offset; break; }
    }
  }
  if (endOffset < 0) throw new Error('ZIP end-of-central-directory record was not found.');

  const diskNumber = buffer.readUInt16LE(endOffset + 4);
  const centralDisk = buffer.readUInt16LE(endOffset + 6);
  const entriesOnDisk = buffer.readUInt16LE(endOffset + 8);
  const entryCount = buffer.readUInt16LE(endOffset + 10);
  const centralSize = buffer.readUInt32LE(endOffset + 12);
  const centralOffset = buffer.readUInt32LE(endOffset + 16);
  if (diskNumber !== 0 || centralDisk !== 0 || entriesOnDisk !== entryCount) {
    throw new Error('Multi-disk ZIP archives are not supported by this test helper.');
  }
  if (entryCount === 0xffff || centralSize === 0xffffffff || centralOffset === 0xffffffff) {
    throw new Error('ZIP64 archives are not supported by this test helper.');
  }
  requireRange(buffer, centralOffset, centralSize, 'central-directory');
  if (centralOffset + centralSize > endOffset) throw new Error('ZIP central directory overlaps its end record.');

  const entries = new Map();
  let cursor = centralOffset;
  for (let index = 0; index < entryCount; index += 1) {
    requireRange(buffer, cursor, 46, 'central-directory entry');
    if (buffer.readUInt32LE(cursor) !== CENTRAL_SIGNATURE) throw new Error(`Invalid ZIP central-directory signature at entry ${index}.`);
    const flags = buffer.readUInt16LE(cursor + 8);
    const method = buffer.readUInt16LE(cursor + 10);
    const expectedCrc = buffer.readUInt32LE(cursor + 16);
    const compressedSize = buffer.readUInt32LE(cursor + 20);
    const uncompressedSize = buffer.readUInt32LE(cursor + 24);
    const nameLength = buffer.readUInt16LE(cursor + 28);
    const extraLength = buffer.readUInt16LE(cursor + 30);
    const commentLength = buffer.readUInt16LE(cursor + 32);
    const localOffset = buffer.readUInt32LE(cursor + 42);
    const recordLength = 46 + nameLength + extraLength + commentLength;
    requireRange(buffer, cursor, recordLength, 'central-directory record');
    if (flags & 0x0001) throw new Error('Encrypted ZIP entries are not supported by this test helper.');
    const name = buffer.subarray(cursor + 46, cursor + 46 + nameLength).toString('utf8');
    if (!name || entries.has(name)) throw new Error(`ZIP contains an empty or duplicate entry name: ${name}`);
    if (method !== 0 && method !== 8) throw new Error(`Unsupported ZIP compression method ${method} for ${name}.`);

    requireRange(buffer, localOffset, 30, `local header for ${name}`);
    if (buffer.readUInt32LE(localOffset) !== LOCAL_SIGNATURE) throw new Error(`Invalid ZIP local-header signature for ${name}.`);
    const localNameLength = buffer.readUInt16LE(localOffset + 26);
    const localExtraLength = buffer.readUInt16LE(localOffset + 28);
    const dataOffset = localOffset + 30 + localNameLength + localExtraLength;
    requireRange(buffer, dataOffset, compressedSize, `compressed data for ${name}`);
    const compressed = buffer.subarray(dataOffset, dataOffset + compressedSize);
    const content = method === 0 ? Buffer.from(compressed) : inflateRawSync(compressed);
    if (content.length !== uncompressedSize) throw new Error(`ZIP uncompressed size mismatch for ${name}.`);
    if (crc32(content) !== expectedCrc) throw new Error(`ZIP CRC mismatch for ${name}.`);
    entries.set(name, content);
    cursor += recordLength;
  }
  if (cursor !== centralOffset + centralSize) throw new Error('ZIP central-directory size does not match its entries.');
  return entries;
}

export function readZipEntry(archive, name) {
  const entries = archive instanceof Map ? archive : inspectZipArchive(archive);
  const content = entries.get(name);
  if (!content) throw new Error(`ZIP entry not found: ${name}`);
  return content;
}

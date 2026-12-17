import { deflateRawSync } from 'node:zlib';

const encoder = new TextEncoder();
const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n += 1) {
  let value = n;
  for (let bit = 0; bit < 8; bit += 1) value = (value & 1) ? (0xedb88320 ^ (value >>> 1)) : (value >>> 1);
  CRC_TABLE[n] = value >>> 0;
}

function crc32(data) {
  let crc = 0xffffffff;
  for (const byte of data) crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function normaliseArchivePath(value) {
  const name = String(value ?? '').replace(/\\/g, '/');
  if (!name || name.startsWith('/') || name.split('/').some((part) => part === '..' || part === '.' || part === '')) {
    throw new TypeError(`Unsafe ZIP archive path: ${value}`);
  }
  return name;
}

/** Create a deterministic UTF-8 ZIP archive using DEFLATE (no extra dependency). */
export function createZipArchive(files, { compressionLevel = 6 } = {}) {
  if (!files || typeof files !== 'object' || Array.isArray(files)) throw new TypeError('ZIP files must be supplied as a path-to-content object.');
  const entries = Object.entries(files);
  if (!entries.length) throw new TypeError('At least one file is required for a ZIP archive.');
  if (entries.length > 0xffff) throw new RangeError('ZIP archive contains too many files.');

  const localParts = [];
  const centralParts = [];
  let localOffset = 0;
  const seen = new Set();

  for (const [rawPath, content] of entries) {
    const archivePath = normaliseArchivePath(rawPath);
    if (seen.has(archivePath)) throw new TypeError(`Duplicate ZIP archive path: ${archivePath}`);
    seen.add(archivePath);
    const name = encoder.encode(archivePath);
    const raw = typeof content === 'string' ? encoder.encode(content) : Buffer.from(content);
    const compressed = deflateRawSync(raw, { level: compressionLevel });
    if (raw.length > 0xffffffff || compressed.length > 0xffffffff || localOffset > 0xffffffff) {
      throw new RangeError('ZIP64 is not supported by this lightweight archive writer.');
    }
    const checksum = crc32(raw);

    const local = Buffer.alloc(30 + name.length);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6); // UTF-8 file names
    local.writeUInt16LE(8, 8); // DEFLATE
    local.writeUInt16LE(0, 10);
    local.writeUInt16LE(0x0021, 12); // fixed 1980-01-01 timestamp
    local.writeUInt32LE(checksum, 14);
    local.writeUInt32LE(compressed.length, 18);
    local.writeUInt32LE(raw.length, 22);
    local.writeUInt16LE(name.length, 26);
    local.writeUInt16LE(0, 28);
    name.copy?.(local, 30) ?? local.set(name, 30);
    localParts.push(local, compressed);

    const central = Buffer.alloc(46 + name.length);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(8, 10);
    central.writeUInt16LE(0, 12);
    central.writeUInt16LE(0x0021, 14);
    central.writeUInt32LE(checksum, 16);
    central.writeUInt32LE(compressed.length, 20);
    central.writeUInt32LE(raw.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt16LE(0, 30);
    central.writeUInt16LE(0, 32);
    central.writeUInt16LE(0, 34);
    central.writeUInt16LE(0, 36);
    central.writeUInt32LE(0, 38);
    central.writeUInt32LE(localOffset, 42);
    central.set(name, 46);
    centralParts.push(central);
    localOffset += local.length + compressed.length;
  }

  const centralSize = centralParts.reduce((sum, part) => sum + part.length, 0);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(0, 4);
  end.writeUInt16LE(0, 6);
  end.writeUInt16LE(centralParts.length, 8);
  end.writeUInt16LE(centralParts.length, 10);
  end.writeUInt32LE(centralSize, 12);
  end.writeUInt32LE(localOffset, 16);
  end.writeUInt16LE(0, 20);
  return Buffer.concat([...localParts, ...centralParts, end]);
}

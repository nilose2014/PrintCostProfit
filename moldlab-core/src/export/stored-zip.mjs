/** Minimal deterministic ZIP writer using STORE (method 0), suitable for 3MF packages. */
const encoder = new TextEncoder();
const crcTable = new Uint32Array(256);
for (let index = 0; index < 256; index += 1) {
  let value = index;
  for (let bit = 0; bit < 8; bit += 1) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
  crcTable[index] = value >>> 0;
}
function crc32(bytes) {
  let crc = 0xffffffff;
  for (let index = 0; index < bytes.length; index += 1) {
    crc = crcTable[(crc ^ bytes[index]) & 255] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}
function safePath(value) {
  const path = String(value).replace(/\\/g, '/');
  if (!path || path.startsWith('/') || path.split('/').some((part) => !part || part === '.' || part === '..')) {
    throw new TypeError(`Unsafe ZIP path: ${value}`);
  }
  return path;
}
function asBytes(content) {
  if (typeof content === 'string') return encoder.encode(content);
  if (content instanceof Uint8Array) return content;
  if (content instanceof ArrayBuffer) return new Uint8Array(content);
  if (ArrayBuffer.isView(content)) return new Uint8Array(content.buffer, content.byteOffset, content.byteLength);
  return Uint8Array.from(content || []);
}
export function createStoredZip(files) {
  const entries = Object.entries(files || {});
  if (!entries.length || entries.length > 0xffff) throw new TypeError('ZIP requires between 1 and 65535 files.');
  const records = [];
  let offset = 0;
  const seen = new Set();
  for (const [rawPath, content] of entries) {
    const path = safePath(rawPath);
    if (seen.has(path)) throw new TypeError(`Duplicate ZIP entry: ${path}`);
    seen.add(path);
    const name = encoder.encode(path);
    const data = asBytes(content);
    if (name.length > 0xffff || data.length > 0xffffffff || offset > 0xffffffff) throw new RangeError('ZIP64 is not supported.');
    const checksum = crc32(data);
    const local = new Uint8Array(30 + name.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true); lv.setUint16(4, 20, true); lv.setUint16(6, 0x0800, true);
    lv.setUint16(8, 0, true); lv.setUint16(10, 0, true); lv.setUint16(12, 0x21, true);
    lv.setUint32(14, checksum, true); lv.setUint32(18, data.length, true); lv.setUint32(22, data.length, true);
    lv.setUint16(26, name.length, true); lv.setUint16(28, 0, true); local.set(name, 30);
    const central = new Uint8Array(46 + name.length);
    const cv = new DataView(central.buffer);
    cv.setUint32(0, 0x02014b50, true); cv.setUint16(4, 20, true); cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true); cv.setUint16(10, 0, true); cv.setUint16(12, 0, true); cv.setUint16(14, 0x21, true);
    cv.setUint32(16, checksum, true); cv.setUint32(20, data.length, true); cv.setUint32(24, data.length, true);
    cv.setUint16(28, name.length, true); cv.setUint16(30, 0, true); cv.setUint16(32, 0, true); cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true); cv.setUint32(38, 0, true); cv.setUint32(42, offset, true); central.set(name, 46);
    records.push({ local, data, central });
    offset += local.length + data.length;
  }
  const centralSize = records.reduce((sum, record) => sum + record.central.length, 0);
  const end = new Uint8Array(22); const ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true); ev.setUint16(4, 0, true); ev.setUint16(6, 0, true);
  ev.setUint16(8, entries.length, true); ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true); ev.setUint32(16, offset, true); ev.setUint16(20, 0, true);
  const total = offset + centralSize + end.length;
  const output = new Uint8Array(total);
  let cursor = 0;
  for (const record of records) {
    output.set(record.local, cursor); cursor += record.local.length;
    output.set(record.data, cursor); cursor += record.data.length;
  }
  for (const record of records) { output.set(record.central, cursor); cursor += record.central.length; }
  output.set(end, cursor);
  return output;
}

'use strict';

const net = require('node:net');
const tls = require('node:tls');
const zlib = require('node:zlib');

const MAX_PROJECT_BYTES = 256 * 1024 * 1024;
const MAX_GCODE_BYTES = 512 * 1024 * 1024;
const FTP_TIMEOUT_MS = 15000;
const TRANSFER_TIMEOUT_MS = 180000;

function safeText(value, max = 256) {
  const text = String(value ?? '').trim();
  if (!text || text.length > max || /[\r\n\0]/.test(text)) throw new Error('Bambu FTPS: valor FTP no válido.');
  return text;
}

function normalizeJobName(value) {
  return String(value || '').trim().split(/[\\/]/).pop()
    .replace(/\.(?:gcode\.3mf|3mf|gcode|gco|gc)$/i, '')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '');
}

function parsePasvReply(reply, controlHost) {
  const text = String(reply || '');
  const match = text.match(/\((\d{1,3}),\s*(\d{1,3}),\s*(\d{1,3}),\s*(\d{1,3}),\s*(\d{1,3}),\s*(\d{1,3})\)/);
  if (!match) throw new Error('La Bambu A1 devolvió una respuesta PASV no válida.');
  const octets = match.slice(1, 5).map(Number);
  if (octets.some(value => value < 0 || value > 255)) throw new Error('La Bambu A1 devolvió una IP PASV no válida.');
  const advertised = octets.join('.');
  // El canal de datos debe volver al mismo equipo LAN autenticado. No se confía
  // en la IP anunciada por PASV: así se evita que una respuesta FTP manipulada
  // convierta al cliente en un puente hacia otra dirección de red.
  const host = String(controlHost || '').trim();
  if (net.isIP(host) !== 4) throw new Error('La IP de control FTPS de Bambu no es IPv4.');
  const port = Number(match[5]) * 256 + Number(match[6]);
  if (port < 1 || port > 65535) throw new Error('El puerto pasivo de Bambu no es válido.');
  return { host, port };
}

function parseFtpListing(text) {
  const entries = [];
  for (const rawLine of String(text || '').split(/\r?\n/)) {
    const line = rawLine.trimEnd();
    if (!line) continue;
    // MLSD: type=file;size=123;modify=...; filename
    const mlsd = line.match(/^(.*?)\s+(.+)$/);
    if (mlsd && /(?:^|;)type=(?:file|dir|cdir|pdir);?/i.test(mlsd[1])) {
      const facts = Object.fromEntries(mlsd[1].split(';').filter(Boolean).map(part => {
        const at = part.indexOf('='); return at > 0 ? [part.slice(0, at).toLowerCase(), part.slice(at + 1)] : ['', ''];
      }).filter(([key]) => key));
      entries.push({ name: mlsd[2], type: String(facts.type || '').toLowerCase(), size: Number(facts.size) || 0 });
      continue;
    }
    // Unix LIST output; filename is everything after the date/time columns.
    const unix = line.match(/^([bcdlps-][rwxstST-]{9})\s+\d+\s+\S+\s+\S+\s+(\d+)\s+\w{3}\s+\d{1,2}\s+(?:\d{2}:\d{2}|\d{4})\s+(.+)$/);
    if (unix) {
      const type = unix[1][0] === 'd' ? 'dir' : 'file';
      entries.push({ name: unix[3], type, size: Number(unix[2]) || 0 });
      continue;
    }
    // DOS-style listing fallback.
    const dos = line.match(/^(\d{2}-\d{2}-\d{2,4}\s+\d{2}:\d{2}[AP]M)\s+(<DIR>|\d+)\s+(.+)$/i);
    if (dos) entries.push({ name: dos[3], type: dos[2] === '<DIR>' ? 'dir' : 'file', size: Number(dos[2]) || 0 });
  }
  return entries.filter(entry => entry.name && entry.name !== '.' && entry.name !== '..');
}

function selectActiveJobFile(entries, activeNames) {
  const wanted = [...new Set((Array.isArray(activeNames) ? activeNames : [activeNames]).map(normalizeJobName).filter(Boolean))];
  if (!wanted.length) throw new Error('La impresora no comunicó el nombre del archivo activo.');
  const candidates = (entries || []).filter(entry => entry && entry.type !== 'dir' && /\.(?:gcode\.3mf|3mf|gcode|gco)$/i.test(String(entry.path || entry.name || '')));
  const exact = candidates.filter(entry => wanted.includes(normalizeJobName(entry.name)));
  if (exact.length === 1) return exact[0];
  if (exact.length > 1) {
    const sorted = exact.slice().sort((a, b) => {
      const rank = item => /\.gcode\.3mf$/i.test(item.name) ? 0 : /\.3mf$/i.test(item.name) ? 1 : 2;
      return rank(a) - rank(b) || (/^\/cache\//i.test(b.path || '') ? 1 : 0) - (/^\/cache\//i.test(a.path || '') ? 1 : 0);
    });
    if (sorted.length > 1 && rankFile(sorted[0]) === rankFile(sorted[1]) && String(sorted[0].path).toLowerCase() !== String(sorted[1].path).toLowerCase()) {
      throw new Error('Hay varios archivos Bambu con el mismo nombre de trabajo; no se elegirá uno a ciegas.');
    }
    return sorted[0];
  }
  const partial = candidates.filter(entry => wanted.some(name => name.length >= 8 && normalizeJobName(entry.name).includes(name)));
  if (partial.length === 1) return partial[0];
  if (partial.length > 1) throw new Error('Hay varios archivos Bambu parecidos al trabajo activo; no se elegirá uno a ciegas.');

  // On Bambu printers the MQTT subtask name may append `_plate_N` while
  // the SD-card project keeps only the common project name. Use this reduced
  // identity only when it selects exactly one project; multiple projects are
  // deliberately rejected rather than reading a different print.
  const primaryName = Array.isArray(activeNames) ? activeNames[0] : activeNames;
  const primaryNormalized = normalizeJobName(primaryName);
  const projectBase = primaryNormalized.replace(/(?:plate|pl)\d+$/, '');
  if (projectBase && projectBase !== primaryNormalized) {
    const baseMatches = candidates.filter(entry => normalizeJobName(entry.name) === projectBase);
    if (baseMatches.length === 1) return baseMatches[0];
    if (baseMatches.length > 1) throw new Error('Hay varios proyectos Bambu con la misma identidad base de placa; no se elegirá uno a ciegas.');
  }
  throw new Error('No se encontró en el almacenamiento LAN de Bambu el archivo del trabajo activo. Se revisaron la raíz, /cache y sus subcarpetas; comprueba que el proyecto siga almacenado en la impresora.');
}
function rankFile(entry) { return /\.gcode\.3mf$/i.test(entry?.name || '') ? 0 : /\.3mf$/i.test(entry?.name || '') ? 1 : 2; }

function findZipEnd(buffer) {
  const min = Math.max(0, buffer.length - 65557);
  for (let offset = buffer.length - 22; offset >= min; offset -= 1) {
    if (buffer.readUInt32LE(offset) === 0x06054B50) return offset;
  }
  throw new Error('El archivo descargado no es un paquete 3MF/ZIP válido.');
}

function crc32(buffer) {
  let crc = 0xFFFFFFFF;
  for (let i = 0; i < buffer.length; i += 1) {
    crc ^= buffer[i];
    for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ (0xEDB88320 & -(crc & 1));
  }
  return (crc ^ 0xFFFFFFFF) >>> 0;
}

function zip64SafeNumber(value, label) {
  const number = typeof value === 'bigint' ? value : BigInt(value);
  if (number < 0n || number > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new Error(`El paquete 3MF ZIP64 contiene una posición o tamaño no seguro (${label}).`);
  }
  return Number(number);
}

function readZipEntries(buffer, { maxEntryBytes = MAX_GCODE_BYTES, includeEntries = null } = {}) {
  if (!Buffer.isBuffer(buffer)) buffer = Buffer.from(buffer || []);
  if (buffer.length < 22) throw new Error('El paquete 3MF descargado está incompleto.');
  const eocd = findZipEnd(buffer);
  const classicEntries = buffer.readUInt16LE(eocd + 10);
  const classicCentralSize = buffer.readUInt32LE(eocd + 12);
  const classicCentralOffset = buffer.readUInt32LE(eocd + 16);
  let entryCount = classicEntries;
  let centralSize = classicCentralSize;
  let centralOffset = classicCentralOffset;
  let centralEndLimit = eocd;

  // Creality Print writes 3MF projects in ZIP64 mode. In that format the
  // classic EOCD may contain sentinel values and the real directory offsets
  // live in the ZIP64 EOCD record referenced by the locator immediately
  // preceding it. Support both ZIP64 and ordinary ZIP archives.
  const locatorOffset = eocd - 20;
  const hasZip64Locator = locatorOffset >= 0 && buffer.readUInt32LE(locatorOffset) === 0x07064B50;
  if (hasZip64Locator || classicEntries === 0xFFFF || classicCentralSize === 0xFFFFFFFF || classicCentralOffset === 0xFFFFFFFF) {
    if (!hasZip64Locator) throw new Error('El paquete 3MF usa ZIP64, pero falta su localizador de directorio.');
    const locatorDisk = buffer.readUInt32LE(locatorOffset + 4);
    const zip64EocdOffset = zip64SafeNumber(buffer.readBigUInt64LE(locatorOffset + 8), 'ZIP64 EOCD');
    const totalDisks = buffer.readUInt32LE(locatorOffset + 16);
    if (locatorDisk !== 0 || totalDisks !== 1) throw new Error('El paquete 3MF ZIP64 está dividido en varios volúmenes y no es compatible.');
    if (zip64EocdOffset + 56 > locatorOffset || buffer.readUInt32LE(zip64EocdOffset) !== 0x06064B50) {
      throw new Error('El registro ZIP64 del paquete 3MF no es válido.');
    }
    const recordSize = zip64SafeNumber(buffer.readBigUInt64LE(zip64EocdOffset + 4), 'tamaño del registro ZIP64');
    if (recordSize < 44 || zip64EocdOffset + 12 + recordSize > locatorOffset) throw new Error('El registro ZIP64 del paquete 3MF está truncado.');
    const diskNumber = buffer.readUInt32LE(zip64EocdOffset + 16);
    const centralDisk = buffer.readUInt32LE(zip64EocdOffset + 20);
    const entriesOnDisk = zip64SafeNumber(buffer.readBigUInt64LE(zip64EocdOffset + 24), 'entradas del disco ZIP64');
    entryCount = zip64SafeNumber(buffer.readBigUInt64LE(zip64EocdOffset + 32), 'total de entradas ZIP64');
    centralSize = zip64SafeNumber(buffer.readBigUInt64LE(zip64EocdOffset + 40), 'tamaño del directorio ZIP64');
    centralOffset = zip64SafeNumber(buffer.readBigUInt64LE(zip64EocdOffset + 48), 'posición del directorio ZIP64');
    if (diskNumber !== 0 || centralDisk !== 0 || entriesOnDisk !== entryCount) throw new Error('El índice ZIP64 multidisco no es compatible.');
    centralEndLimit = zip64EocdOffset;
  }

  if (entryCount > 10000 || centralOffset + centralSize > centralEndLimit || centralOffset + centralSize > buffer.length) {
    throw new Error('El índice del paquete 3MF no es válido.');
  }
  const entries = new Map();
  let cursor = centralOffset;
  const centralEnd = centralOffset + centralSize;
  for (let index = 0; index < entryCount; index += 1) {
    if (cursor + 46 > centralEnd || buffer.readUInt32LE(cursor) !== 0x02014B50) throw new Error('El índice central del paquete 3MF está dañado.');
    const flags = buffer.readUInt16LE(cursor + 8);
    const method = buffer.readUInt16LE(cursor + 10);
    const expectedCrc = buffer.readUInt32LE(cursor + 16);
    const compressed32 = buffer.readUInt32LE(cursor + 20);
    const uncompressed32 = buffer.readUInt32LE(cursor + 24);
    const nameLength = buffer.readUInt16LE(cursor + 28);
    const extraLength = buffer.readUInt16LE(cursor + 30);
    const commentLength = buffer.readUInt16LE(cursor + 32);
    const diskStart16 = buffer.readUInt16LE(cursor + 34);
    const localOffset32 = buffer.readUInt32LE(cursor + 42);
    const nameStart = cursor + 46;
    const extraStart = nameStart + nameLength;
    const extraEnd = extraStart + extraLength;
    const recordEnd = extraEnd + commentLength;
    if (recordEnd > centralEnd) throw new Error('Una entrada del índice central 3MF está truncada.');
    const name = buffer.toString('utf8', nameStart, extraStart).replace(/\\/g, '/');
    let compressedSize = compressed32;
    let uncompressedSize = uncompressed32;
    let localOffset = localOffset32;
    let diskStart = diskStart16;

    const needsZip64 = uncompressed32 === 0xFFFFFFFF || compressed32 === 0xFFFFFFFF || localOffset32 === 0xFFFFFFFF || diskStart16 === 0xFFFF;
    if (needsZip64) {
      let extraCursor = extraStart;
      let foundZip64 = false;
      while (extraCursor + 4 <= extraEnd) {
        const fieldId = buffer.readUInt16LE(extraCursor);
        const fieldSize = buffer.readUInt16LE(extraCursor + 2);
        const fieldData = extraCursor + 4;
        const fieldEnd = fieldData + fieldSize;
        if (fieldEnd > extraEnd) throw new Error(`El campo extra de la entrada ${name || index} está truncado.`);
        if (fieldId === 0x0001) {
          foundZip64 = true;
          let z = fieldData;
          if (uncompressed32 === 0xFFFFFFFF) { if (z + 8 > fieldEnd) throw new Error('Falta el tamaño ZIP64 sin comprimir.'); uncompressedSize = zip64SafeNumber(buffer.readBigUInt64LE(z), 'tamaño sin comprimir'); z += 8; }
          if (compressed32 === 0xFFFFFFFF) { if (z + 8 > fieldEnd) throw new Error('Falta el tamaño ZIP64 comprimido.'); compressedSize = zip64SafeNumber(buffer.readBigUInt64LE(z), 'tamaño comprimido'); z += 8; }
          if (localOffset32 === 0xFFFFFFFF) { if (z + 8 > fieldEnd) throw new Error('Falta la posición local ZIP64.'); localOffset = zip64SafeNumber(buffer.readBigUInt64LE(z), 'posición local'); z += 8; }
          if (diskStart16 === 0xFFFF) { if (z + 4 > fieldEnd) throw new Error('Falta el número de disco ZIP64.'); diskStart = buffer.readUInt32LE(z); }
          break;
        }
        extraCursor = fieldEnd;
      }
      if (!foundZip64) throw new Error(`La entrada ${name || index} necesita datos ZIP64 y no los contiene.`);
    }
    if (diskStart !== 0) throw new Error('El paquete 3MF contiene entradas en varios volúmenes y no es compatible.');
    cursor = recordEnd;
    if (!name || name.endsWith('/')) continue;
    if (name.startsWith('/') || name.split('/').some(part => part === '..')) throw new Error('El paquete 3MF contiene una ruta interna no segura.');
    if (flags & 1) throw new Error('El G-code interno está cifrado y no se puede analizar.');
    if (uncompressedSize > maxEntryBytes || compressedSize > buffer.length) throw new Error('Una entrada del paquete 3MF supera el límite de lectura permitido.');
    if (localOffset + 30 > buffer.length || buffer.readUInt32LE(localOffset) !== 0x04034B50) throw new Error('Una entrada del paquete 3MF tiene una cabecera local inválida.');
    const include = typeof includeEntries === 'function' ? includeEntries(name) : null;
    if (includeEntries && !include) continue;
    const localNameLength = buffer.readUInt16LE(localOffset + 26);
    const localExtraLength = buffer.readUInt16LE(localOffset + 28);
    const dataStart = localOffset + 30 + localNameLength + localExtraLength;
    const dataEnd = dataStart + compressedSize;
    if (dataEnd > buffer.length) throw new Error('Una entrada del paquete 3MF está truncada.');
    let data;
    if (method === 0) data = buffer.subarray(dataStart, dataEnd);
    else if (method === 8) data = zlib.inflateRawSync(buffer.subarray(dataStart, dataEnd), { maxOutputLength: maxEntryBytes });
    else throw new Error(`El paquete 3MF usa un método de compresión no compatible (${method}) en ${name}.`);
    if (data.length !== uncompressedSize || crc32(data) !== expectedCrc) throw new Error(`La entrada ${name} no supera la comprobación de integridad CRC.`);
    entries.set(name, Buffer.from(data));
  }
  if (cursor !== centralEnd) throw new Error('La longitud del índice central ZIP/ZIP64 no coincide con sus entradas.');
  return entries;
}

function extractActiveGcode(projectBuffer, { gcodeFile = '', activeName = '', plateIndex = null } = {}) {
  // A1 stores sliced jobs as .gcode.3mf (ZIP). Some firmware variants expose
  // the plate G-code directly; accept only readable text G-code in that case.
  if (Buffer.isBuffer(projectBuffer) && projectBuffer.length >= 4 && projectBuffer.readUInt32LE(0) !== 0x04034B50) {
    if (projectBuffer.includes(0)) throw new Error('El archivo devuelto por Bambu no es un G-code de texto válido.');
    return { buffer: projectBuffer, entryName: '', projectEntries: [] };
  }
  const entries = readZipEntries(projectBuffer, {
    includeEntries: name => /(?:^|\/)metadata\/(?:model_settings\.config)$/i.test(name) || /\.gcode$/i.test(name),
  });
  const names = [...entries.keys()];
  const normalisePath = value => String(value || '').replace(/\\/g, '/').replace(/^\/+/, '').toLowerCase();
  let target = normalisePath(gcodeFile);
  if (target && !entries.has(target)) {
    const key = names.find(name => normalisePath(name) === target);
    target = key || '';
    if (!target) {
      const base = normalisePath(gcodeFile).split('/').pop();
      const matches = names.filter(name => normalisePath(name).split('/').pop() === base);
      if (matches.length === 1) target = matches[0];
      else if (matches.length > 1) throw new Error('El paquete 3MF contiene varias entradas G-code con el mismo nombre; no se elegirá una a ciegas.');
    }
  }
  // Creality/Klipper reports a virtual path such as
  // .job.gcode.3mf/job_gcode_plate_1.gcode. In a normal sliced 3MF the actual
  // plate entry is Metadata/plate_1.gcode, not the virtual reported basename.
  // The explicit plate number is authoritative; never choose the first plate.
  const requestedPlate = Number(plateIndex);
  if (!target && Number.isInteger(requestedPlate) && requestedPlate > 0) {
    const plateName = `metadata/plate_${requestedPlate}.gcode`;
    const matches = names.filter(name => normalisePath(name) === plateName);
    if (matches.length === 1) target = matches[0];
    else if (matches.length > 1) throw new Error(`El paquete 3MF contiene varias entradas para la placa ${requestedPlate}; no se elegirá una a ciegas.`);
  }
  if (!target) {
    // Bambu embeds the selected plate path in Metadata/model_settings.config.
    for (const [name, content] of entries) {
      if (!/model_settings\.config$/i.test(name)) continue;
      const xml = content.toString('utf8');
      const metadataNodes = [...xml.matchAll(/<metadata\b([^>]*)\/?\s*>/gi)].map(match => match[1]);
      const values = metadataNodes.map(attributes => {
        const key = attributes.match(/\bkey=["']([^"']+)["']/i)?.[1];
        if (String(key || '').toLowerCase() !== 'gcode_file') return '';
        return attributes.match(/\bvalue=["']([^"']+)["']/i)?.[1] || '';
      }).filter(Boolean);
      const preferred = values.map(normalisePath).find(value => names.some(name => normalisePath(name) === value));
      if (preferred) { target = names.find(name => normalisePath(name) === preferred) || ''; break; }
    }
  }
  // Do not infer the internal plate index from the job basename. A file named
  // `Charizard_plate_2.gcode.3mf` may still contain only Metadata/plate_1.gcode;
  // the suffix belongs to the project name, not necessarily to the plate index.
  // Prefer the MQTT gcode_file or model_settings.config reference; if neither
  // exists, only a single internal G-code entry is safe to select.
  if (!target) {
    const gcodes = names.filter(name => /(?:^|\/)metadata\/plate_\d+\.gcode$/i.test(name) || /\.gcode$/i.test(name));
    if (gcodes.length === 1) target = gcodes[0];
    else if (gcodes.length > 1) throw new Error('El paquete Bambu contiene varias placas G-code y no informa de cuál está imprimiendo.');
  }
  if (!target || !entries.has(target)) throw new Error('Se descargó el proyecto Bambu, pero no se pudo identificar el G-code de la placa activa.');
  const gcode = entries.get(target);
  if (!gcode.length || gcode.includes(0)) throw new Error('El archivo G-code de la placa activa está vacío o no es texto legible.');
  return { buffer: gcode, entryName: target, projectEntries: names };
}

function parseZipDirectoryWindow(tail, absoluteOffset, fileSize) {
  if (!Buffer.isBuffer(tail) || tail.length < 22) throw new Error('El índice remoto del paquete Bambu está incompleto.');
  const eocd = findZipEnd(tail);
  const diskNumber = tail.readUInt16LE(eocd + 4);
  const centralDisk = tail.readUInt16LE(eocd + 6);
  const entriesOnDisk = tail.readUInt16LE(eocd + 8);
  const entryCount = tail.readUInt16LE(eocd + 10);
  const centralSize = tail.readUInt32LE(eocd + 12);
  const centralOffset = tail.readUInt32LE(eocd + 16);
  const commentLength = tail.readUInt16LE(eocd + 20);
  const eocdAbsolute = absoluteOffset + eocd;
  const zip64LocatorOffset = eocd - 20;
  const hasZip64Locator = zip64LocatorOffset >= 0 && tail.readUInt32LE(zip64LocatorOffset) === 0x07064B50;
  if (hasZip64Locator || entryCount === 0xffff || centralSize === 0xffffffff || centralOffset === 0xffffffff) {
    const error = new Error('El paquete 3MF usa ZIP64 y requiere descarga completa para conservar la lectura exacta de la placa.');
    error.code = 'BAMBU_FTPS_RANGE_UNAVAILABLE';
    throw error;
  }
  if (diskNumber !== 0 || centralDisk !== 0 || entriesOnDisk !== entryCount || entryCount > 10000) throw new Error('El índice ZIP multidisco o con demasiadas entradas no es compatible.');
  if (eocd + 22 + commentLength > tail.length || centralOffset + centralSize > eocdAbsolute || centralOffset + centralSize > fileSize) throw new Error('Las posiciones del índice remoto del paquete Bambu no son válidas.');
  let centralBuffer = null;
  if (centralOffset >= absoluteOffset && centralOffset + centralSize <= absoluteOffset + tail.length) {
    centralBuffer = tail.subarray(centralOffset - absoluteOffset, centralOffset - absoluteOffset + centralSize);
  }
  return { entryCount, centralSize, centralOffset, centralBuffer };
}

function parseZipCentralDirectory(buffer, { entryCount, centralOffset = 0 } = {}) {
  if (!Buffer.isBuffer(buffer)) buffer = Buffer.from(buffer || []);
  const entries = [];
  let cursor = 0;
  for (let index = 0; index < Number(entryCount || 0); index += 1) {
    if (cursor + 46 > buffer.length || buffer.readUInt32LE(cursor) !== 0x02014B50) throw new Error('El índice central remoto del paquete 3MF está dañado.');
    const flags = buffer.readUInt16LE(cursor + 8);
    const method = buffer.readUInt16LE(cursor + 10);
    const expectedCrc = buffer.readUInt32LE(cursor + 16);
    const compressedSize = buffer.readUInt32LE(cursor + 20);
    const uncompressedSize = buffer.readUInt32LE(cursor + 24);
    const nameLength = buffer.readUInt16LE(cursor + 28);
    const extraLength = buffer.readUInt16LE(cursor + 30);
    const commentLength = buffer.readUInt16LE(cursor + 32);
    const localOffset = buffer.readUInt32LE(cursor + 42);
    const recordEnd = cursor + 46 + nameLength + extraLength + commentLength;
    if (recordEnd > buffer.length) throw new Error('Una entrada del índice central está truncada.');
    const name = buffer.toString('utf8', cursor + 46, cursor + 46 + nameLength).replace(/\\/g, '/');
    cursor = recordEnd;
    if (!name || name.endsWith('/')) continue;
    if (name.startsWith('/') || name.split('/').some(part => part === '..')) throw new Error('El paquete 3MF contiene una ruta interna no segura.');
    if ([compressedSize, uncompressedSize, localOffset].includes(0xffffffff)) throw new Error('Una entrada del paquete 3MF usa ZIP64 y requiere descarga completa.');
    entries.push({ name, flags, method, expectedCrc, compressedSize, uncompressedSize, localOffset, centralOffset });
  }
  if (entries.length > entryCount) throw new Error('El índice central contiene más entradas de las declaradas.');
  return entries;
}

function inflateZipEntry(compressed, entry, maxEntryBytes = MAX_GCODE_BYTES) {
  if (entry.flags & 1) throw new Error(`La entrada ${entry.name} está cifrada y no se puede analizar.`);
  if (entry.uncompressedSize > maxEntryBytes || entry.compressedSize > MAX_PROJECT_BYTES) throw new Error(`La entrada ${entry.name} supera el límite seguro de lectura.`);
  let data;
  if (entry.method === 0) data = Buffer.from(compressed);
  else if (entry.method === 8) data = zlib.inflateRawSync(compressed, { maxOutputLength: maxEntryBytes });
  else throw new Error(`La entrada ${entry.name} utiliza un método de compresión no compatible.`);
  if (data.length !== entry.uncompressedSize || crc32(data) !== entry.expectedCrc) throw new Error(`La entrada ${entry.name} no supera la comprobación de integridad CRC.`);
  return data;
}

async function readZipEntryByRange(client, remotePath, entry, { maxEntryBytes = MAX_GCODE_BYTES, onProgress = null } = {}) {
  if (entry.flags & 1) throw new Error(`La entrada ${entry.name} está cifrada y no se puede analizar.`);
  if (entry.uncompressedSize > maxEntryBytes || entry.compressedSize > MAX_PROJECT_BYTES) throw new Error(`La entrada ${entry.name} supera el límite seguro de lectura.`);
  const localHeader = await client.downloadRange(remotePath, { offset: entry.localOffset, length: 30 });
  if (localHeader.length !== 30 || localHeader.readUInt32LE(0) !== 0x04034B50) throw new Error(`La cabecera local de ${entry.name} no es válida.`);
  const localFlags = localHeader.readUInt16LE(6), localMethod = localHeader.readUInt16LE(8);
  if ((localFlags & 1) || localMethod !== entry.method) throw new Error(`La cabecera local de ${entry.name} no coincide con su índice central.`);
  const nameLength = localHeader.readUInt16LE(26), extraLength = localHeader.readUInt16LE(28);
  const dataOffset = entry.localOffset + 30 + nameLength + extraLength;
  if (dataOffset + entry.compressedSize > MAX_PROJECT_BYTES * 8) throw new Error('La posición de datos del G-code está fuera del rango seguro.');
  const compressed = entry.compressedSize ? await client.downloadRange(remotePath, { offset: dataOffset, length: entry.compressedSize, onProgress }) : Buffer.alloc(0);
  if (compressed.length !== entry.compressedSize) throw new Error(`La entrada ${entry.name} llegó incompleta desde FTPS.`);
  return inflateZipEntry(compressed, entry, maxEntryBytes);
}

function selectGcodeEntry(entries, { gcodeFile = '', activeName = '' } = {}) {
  const normalize = value => String(value || '').replace(/\\/g, '/').replace(/^\/+/, '').toLowerCase();
  const gcodeEntries = entries.filter(entry => /(?:^|\/)metadata\/plate_\d+\.gcode$/i.test(entry.name) || /(?:^|\/)plate_\d+\.gcode$/i.test(entry.name) || /\.gcode$/i.test(entry.name));
  const requested = normalize(gcodeFile);
  if (requested) {
    const exact = gcodeEntries.find(entry => normalize(entry.name) === requested || normalize(entry.name).endsWith('/' + requested));
    if (exact) return exact;
  }
  return null;
}

async function downloadActiveBambuGcodeByRanges(client, project, { gcodeFile = '', activeName = '', onProgress = null, onPhase = null } = {}) {
  if (typeof onPhase === 'function') onPhase('Leyendo el índice del paquete de impresión de la Bambu…');
  const fileSize = Number(project.size) || 0;
  if (!Number.isSafeInteger(fileSize) || fileSize < 22 || fileSize > MAX_PROJECT_BYTES) throw new Error('El tamaño del proyecto Bambu no permite lectura selectiva segura.');
  const tailLength = Math.min(fileSize, 65557), tailOffset = fileSize - tailLength;
  const tail = await client.downloadRange(project.path, { offset: tailOffset, length: tailLength });
  const directoryInfo = parseZipDirectoryWindow(tail, tailOffset, fileSize);
  let central = directoryInfo.centralBuffer;
  if (!central) central = await client.downloadRange(project.path, { offset: directoryInfo.centralOffset, length: directoryInfo.centralSize });
  if (central.length !== directoryInfo.centralSize) throw new Error('No se pudo leer completo el índice del paquete 3MF.');
  const entries = parseZipCentralDirectory(central, directoryInfo);
  let selected = selectGcodeEntry(entries, { gcodeFile, activeName });
  if (!selected) {
    const configEntry = entries.find(entry => /(?:^|\/)metadata\/model_settings\.config$/i.test(entry.name));
    if (configEntry) {
      const config = await readZipEntryByRange(client, project.path, configEntry, { maxEntryBytes: 4 * 1024 * 1024 });
      const xml = config.toString('utf8');
      const values = [...xml.matchAll(/<metadata\b([^>]*)\/?\s*>/gi)].map(match => match[1]).map(attributes => {
        const key = attributes.match(/\bkey=["']([^"']+)["']/i)?.[1];
        if (String(key || '').toLowerCase() !== 'gcode_file') return '';
        return attributes.match(/\bvalue=["']([^"']+)["']/i)?.[1] || '';
      }).filter(Boolean);
      selected = selectGcodeEntry(entries, { gcodeFile: values[0] || '' });
    }
  }
  if (!selected) {
    const gcodes = entries.filter(entry => /(?:^|\/)metadata\/plate_\d+\.gcode$/i.test(entry.name) || /(?:^|\/)plate_\d+\.gcode$/i.test(entry.name));
    if (gcodes.length === 1) selected = gcodes[0];
    else if (gcodes.length > 1) throw new Error('El paquete Bambu contiene varias placas G-code y no informa de cuál está imprimiendo.');
  }
  if (!selected) throw new Error('No se pudo identificar la placa G-code activa dentro del paquete Bambu.');
  if (typeof onPhase === 'function') onPhase('Descargando únicamente el G-code de la placa activa…');
  const gcode = await readZipEntryByRange(client, project.path, selected, { maxEntryBytes: MAX_GCODE_BYTES, onProgress });
  if (!gcode.length || gcode.includes(0)) throw new Error('El archivo G-code de la placa activa está vacío o no es texto legible.');
  if (typeof onProgress === 'function') onProgress(selected.compressedSize, selected.compressedSize || 1);
  return { buffer: gcode, entryName: selected.name, projectEntries: entries.map(entry => entry.name), projectBytes: tail.length + (directoryInfo.centralBuffer ? 0 : central.length) + 30 + selected.compressedSize, remoteProjectBytes: fileSize, downloadMode: 'selective-range' };
}

class BambuFtpsClient {
  constructor({ host, accessCode, signal = null, tlsConnect = tls.connect, netConnect = net.connect, timeoutMs = FTP_TIMEOUT_MS, transferTimeoutMs = TRANSFER_TIMEOUT_MS } = {}) {
    this.host = safeText(host, 64);
    this.accessCode = safeText(accessCode, 64);
    if (!/^[A-Za-z0-9]{8}$/.test(this.accessCode)) throw new Error('El código de acceso LAN de Bambu no tiene un formato válido.');
    this.tlsConnect = tlsConnect;
    this.netConnect = netConnect;
    this.timeoutMs = timeoutMs;
    this.transferTimeoutMs = transferTimeoutMs;
    this.signal = signal;
    this.control = null;
    this.activeData = null;
    this.controlBuffer = '';
    this.lines = [];
    this.pendingReplies = [];
    this.replyWaiters = [];
    this.closed = false;
    this.abortHandler = () => this._abort();
    if (this.signal) {
      if (this.signal.aborted) this._abort();
      else this.signal.addEventListener('abort', this.abortHandler, { once: true });
    }
  }
  _assertActive() {
    if (this.signal?.aborted) throw this.signal.reason || new Error('La lectura FTPS de Bambu fue cancelada.');
    if (this.closed) throw new Error('La sesión FTPS de Bambu está cerrada.');
  }
  _abort() {
    const error = this.signal?.reason instanceof Error ? this.signal.reason : new Error('La lectura FTPS de Bambu fue cancelada.');
    try { this.activeData?.destroy(error); } catch (_) {}
    try { this.control?.destroy(error); } catch (_) {}
    this._fail(error);
  }
  async connect() {
    this._assertActive();
    if (this.control) return;
    this.control = this.tlsConnect({ host: this.host, port: 990, rejectUnauthorized: false, minVersion: 'TLSv1.2', maxVersion: 'TLSv1.2', servername: net.isIP(this.host) ? undefined : this.host });
    // Registrar los eventos antes de esperar secureConnect para no perder el
    // saludo 220 si el servidor lo envía inmediatamente tras el handshake TLS.
    this.control.on('data', chunk => this._onControlData(chunk));
    this.control.on('error', error => this._fail(error));
    this.control.on('close', () => this._fail(new Error('La conexión FTPS de Bambu se ha cerrado.')));
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Tiempo agotado al conectar por FTPS con la Bambu A1.')), this.timeoutMs);
      this.control.once('secureConnect', () => { clearTimeout(timer); resolve(); });
      this.control.once('error', error => { clearTimeout(timer); reject(error); });
    });
    this._assertActive();
    const greeting = await this._readReply();
    this._assertCode(greeting, [220], 'saludo FTPS');
    const user = await this._command('USER bblp');
    if (user.code === 331) this._assertCode(await this._command(`PASS ${this.accessCode}`), [230], 'autenticación FTPS');
    else this._assertCode(user, [230], 'autenticación FTPS');
    this._assertCode(await this._command('PBSZ 0'), [200], 'PBSZ');
    this._assertCode(await this._command('PROT P'), [200], 'PROT P');
    this._assertCode(await this._command('TYPE I'), [200], 'TYPE I');
  }
  _onControlData(chunk) {
    this.controlBuffer += chunk.toString('utf8');
    let index;
    while ((index = this.controlBuffer.indexOf('\n')) >= 0) {
      const line = this.controlBuffer.slice(0, index).replace(/\r$/, '');
      this.controlBuffer = this.controlBuffer.slice(index + 1);
      this.lines.push(line);
    }
    this._drainReply();
  }
  _drainReply() {
    while (this.lines.length) {
      const line = this.lines.shift();
      const first = line.match(/^(\d{3})([ -])(.*)$/);
      if (!this._multiReply) {
        if (!first) continue;
        if (first[2] === '-') this._multiReply = { code: Number(first[1]), lines: [line] };
        else this._deliverReply({ code: Number(first[1]), lines: [line], text: line });
      } else {
        this._multiReply.lines.push(line);
        if (line.startsWith(`${this._multiReply.code} `)) {
          const reply = { code: this._multiReply.code, lines: this._multiReply.lines, text: this._multiReply.lines.join('\n') };
          this._multiReply = null;
          this._deliverReply(reply);
        }
      }
    }
  }
  _deliverReply(reply) { const waiter = this.replyWaiters.shift(); if (waiter) waiter.resolve(reply); else this.pendingReplies.push(reply); }
  _fail(error) { while (this.replyWaiters.length) this.replyWaiters.shift().reject(error); }
  _readReply() {
    if (this.pendingReplies.length) return Promise.resolve(this.pendingReplies.shift());
    return new Promise((resolve, reject) => {
      const waiter = {
        resolve: reply => { clearTimeout(timer); resolve(reply); },
        reject: error => { clearTimeout(timer); reject(error); },
      };
      const timer = setTimeout(() => { this.replyWaiters = this.replyWaiters.filter(item => item !== waiter); reject(new Error('Tiempo agotado esperando una respuesta FTP de Bambu.')); }, this.timeoutMs);
      this.replyWaiters.push(waiter);
    });
  }
  async _command(command) {
    this._assertActive();
    if (!this.control || this.control.destroyed || this.closed) throw new Error('La sesión FTPS de Bambu no está conectada.');
    if (/[\r\n\0]/.test(command)) throw new Error('Comando FTP no válido.');
    this.control.write(`${command}\r\n`);
    return this._readReply();
  }
  _assertCode(reply, expected, label) { if (!reply || !expected.includes(reply.code)) throw new Error(`Bambu FTPS: fallo en ${label}: ${reply?.text || 'sin respuesta'}`); return reply; }
  async _openDataChannel() {
    this._assertActive();
    const pasv = await this._command('PASV');
    this._assertCode(pasv, [227], 'PASV');
    const endpoint = parsePasvReply(pasv.text, this.host);
    // En redes locales se usa la IP de control de la impresora, no una IP
    // alternativa anunciada por PASV que podría no ser enrutable desde PCP.
    endpoint.host = this.host;
    const tcp = this.netConnect({ host: endpoint.host, port: endpoint.port });
    this.activeData = tcp;
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => { tcp.destroy(); reject(new Error('Tiempo agotado al abrir el canal de datos FTPS de Bambu.')); }, this.timeoutMs);
      tcp.once('connect', () => { clearTimeout(timer); resolve(); });
      tcp.once('error', error => { clearTimeout(timer); reject(error); });
    });
    // Bambu starts its TLS data-channel handshake only after it has received
    // LIST/RETR and sent 150. Starting TLS immediately after the TCP connect
    // leaves A1 firmware waiting forever for the FTP transfer command.
    return { socket: tcp, host: endpoint.host, port: endpoint.port, session: this.control.getSession?.() };
  }
  async _transfer(command, { maxBytes = MAX_PROJECT_BYTES, onProgress = null, expectedSize = 0, restOffset = null } = {}) {
    const channel = await this._openDataChannel();
    let data = null;
    try {
      // Bambu starts TLS only after RETR and its 150 reply. For selective ZIP
      // reads, REST is sent on the authenticated control channel before RETR.
      if (restOffset !== null && restOffset !== undefined) {
        const offset = Number(restOffset);
        if (!Number.isSafeInteger(offset) || offset < 0) throw new Error('El desplazamiento REST de Bambu no es válido.');
        const restart = await this._command(`REST ${offset}`);
        this._assertCode(restart, [350], 'REST para lectura parcial');
      }
      this.control.write(`${command}\r\n`);
      const preliminary = await this._readReply();
      this._assertCode(preliminary, [125, 150], command);
      data = this.tlsConnect({
        socket: channel.socket,
        host: channel.host,
        port: channel.port,
        session: channel.session,
        rejectUnauthorized: false,
        minVersion: 'TLSv1.2',
        maxVersion: 'TLSv1.2',
        servername: net.isIP(channel.host) ? undefined : channel.host,
      });
      this.activeData = data;
      await new Promise((resolve, reject) => {
        const timer = setTimeout(() => { data.destroy(); reject(new Error('Tiempo agotado al negociar TLS en el canal de datos Bambu.')); }, this.timeoutMs);
        data.once('secureConnect', () => { clearTimeout(timer); resolve(); });
        data.once('error', error => { clearTimeout(timer); reject(error); });
      });
      const chunks = [];
      let total = 0;
      await new Promise((resolve, reject) => {
        const timer = setTimeout(() => { data.destroy(); reject(new Error('Tiempo agotado durante la transferencia FTPS de Bambu.')); }, this.transferTimeoutMs);
        data.on('data', chunk => {
          total += chunk.length;
          if (total > maxBytes) { clearTimeout(timer); data.destroy(); reject(new Error('El archivo de Bambu supera el límite seguro de 256 MiB.')); return; }
          chunks.push(Buffer.from(chunk));
          if (typeof onProgress === 'function') onProgress(total, expectedSize || 0);
        });
        data.once('end', () => { clearTimeout(timer); resolve(); });
        data.once('error', error => { clearTimeout(timer); reject(error); });
        data.once('close', () => { if (!data.readableEnded) { clearTimeout(timer); reject(new Error('El canal de descarga FTPS se cerró antes de completar el archivo.')); } });
      });
      this.activeData = null;
      this._assertActive();
      const final = await this._readReply();
      this._assertCode(final, [226, 250], `${command} final`);
      return Buffer.concat(chunks, total);
    } catch (error) {
      try { (data || channel.socket)?.destroy(error); } catch (_) {}
      if (this.activeData === data || this.activeData === channel.socket) this.activeData = null;
      throw error;
    }
  }
  async listDirectory(path = '/') {
    const safePath = String(path || '/');
    if (!safePath.startsWith('/') || safePath.includes('..') || /[\r\n\0]/.test(safePath)) throw new Error('Ruta de directorio FTPS no válida.');
    this._assertCode(await this._command(`CWD ${safePath}`), [250], `CWD ${safePath}`);
    const data = await this._transfer('LIST', { maxBytes: 2 * 1024 * 1024 });
    return parseFtpListing(data.toString('utf8'));
  }
  async download(remotePath, { maxBytes = MAX_PROJECT_BYTES, onProgress = null, expectedSize = 0 } = {}) {
    const target = safeText(remotePath, 512).replace(/\\/g, '/');
    if (!target.startsWith('/') || target.split('/').some(part => part === '..')) throw new Error('Ruta de archivo Bambu no válida.');
    const slash = target.lastIndexOf('/'), dir = target.slice(0, slash) || '/', name = target.slice(slash + 1);
    if (!name || name === '.' || name === '..') throw new Error('Nombre de archivo Bambu no válido.');
    this._assertCode(await this._command(`CWD ${dir}`), [250], `CWD ${dir}`);
    return this._transfer(`RETR ${name}`, { maxBytes, onProgress, expectedSize });
  }
  async downloadRange(remotePath, { offset, length, onProgress = null } = {}) {
    const start = Number(offset), size = Number(length);
    if (!Number.isSafeInteger(start) || start < 0 || !Number.isSafeInteger(size) || size < 0 || size > MAX_PROJECT_BYTES || start + size > MAX_PROJECT_BYTES * 8) throw new Error('El rango de lectura FTPS solicitado no es válido.');
    const target = safeText(remotePath, 512).replace(/\\/g, '/');
    if (!target.startsWith('/') || target.split('/').some(part => part === '..')) throw new Error('Ruta de archivo Bambu no válida.');
    const slash = target.lastIndexOf('/'), dir = target.slice(0, slash) || '/', name = target.slice(slash + 1);
    if (!name || name === '.' || name === '..') throw new Error('Nombre de archivo Bambu no válido.');
    this._assertCode(await this._command(`CWD ${dir}`), [250], `CWD ${dir}`);
    let buffer;
    try { buffer = await this._transfer(`RETR ${name}`, { maxBytes: size, onProgress, expectedSize: size, restOffset: start }); }
    catch (error) {
      const wrapped = new Error(`Bambu FTPS no admite o no ha completado la lectura parcial: ${error.message || error}`);
      wrapped.code = 'BAMBU_FTPS_RANGE_UNAVAILABLE'; wrapped.cause = error; throw wrapped;
    }
    if (buffer.length !== size) { const error = new Error(`Bambu FTPS devolvió ${buffer.length} de ${size} bytes solicitados por rango.`); error.code = 'BAMBU_FTPS_RANGE_UNAVAILABLE'; throw error; }
    return buffer;
  }
  async findActiveProject(activeNames) {
    const collected = [];
    const visited = new Set();
    const queue = [];
    const rootDirectories = [{ path: '/cache', depth: 0 }, { path: '/', depth: 0 }];
    const maxDirectories = 48;
    const maxDepth = 3;
    const maxEntries = 5000;

    const collectDirectory = async current => {
      const dir = String(current?.path || '/');
      if (visited.has(dir)) return;
      visited.add(dir);
      let entries;
      try {
        entries = await this.listDirectory(dir);
      } catch (error) {
        if (dir === '/') throw error;
        return;
      }
      for (const entry of entries || []) {
        const entryName = String(entry?.name || '').trim();
        if (!entryName || entryName === '.' || entryName === '..' || /[\\/\r\n\0]/.test(entryName)) continue;
        const entryPath = `${dir === '/' ? '' : dir}/${entryName}` || `/${entryName}`;
        if (entry.type === 'dir') {
          if (current.depth < maxDepth && !visited.has(entryPath) && queue.length + visited.size < maxDirectories) {
            queue.push({ path: entryPath, depth: current.depth + 1 });
          }
          continue;
        }
        collected.push({ ...entry, name: entryName, path: entryPath });
        if (collected.length >= maxEntries) break;
      }
    };

    // Preserve the original fast path: most A1 projects live directly in
    // /cache or at the SD root. Do not crawl dozens of folders when a unique
    // active project is already found in those two locations.
    for (const directory of rootDirectories) {
      if (visited.size >= maxDirectories || collected.length >= maxEntries) break;
      await collectDirectory(directory);
    }

    const selectOrContinue = () => {
      try { return selectActiveJobFile(collected, activeNames); }
      catch (error) {
        if (/^No se encontró en el almacenamiento LAN de Bambu el archivo del trabajo activo\./.test(String(error?.message || error))) return null;
        throw error;
      }
    };
    const directMatch = selectOrContinue();
    if (directMatch) return directMatch;

    // Some firmware/library layouts place the project inside a child folder.
    // Only perform the bounded recursive lookup when the two normal locations
    // do not contain the active project.
    while (queue.length && visited.size < maxDirectories && collected.length < maxEntries) {
      const current = queue.shift();
      await collectDirectory(current);
    }
    if (!collected.length) throw new Error('Bambu FTPS no devolvió archivos en la raíz ni en /cache.');
    return selectActiveJobFile(collected, activeNames);
  }
  async close() {
    if (this.closed) return;
    this.closed = true;
    if (this.signal && this.abortHandler) this.signal.removeEventListener('abort', this.abortHandler);
    try { this.activeData?.destroy(); } catch (_) {}
    this.activeData = null;
    try { if (this.control && !this.control.destroyed) { this.control.write('QUIT\r\n'); } } catch (_) {}
    try { this.control?.end(); } catch (_) {}
    this.control = null;
  }
}

async function downloadActiveBambuGcode({ host, accessCode, activeName, gcodeFile = '', onProgress = null, onPhase = null, signal = null, clientFactory = options => new BambuFtpsClient(options) } = {}) {
  if (signal?.aborted) throw signal.reason || new Error('La descarga FTPS de Bambu fue cancelada.');
  const client = clientFactory({ host, accessCode, signal });
  try {
    await client.connect();
    const project = await client.findActiveProject([activeName, gcodeFile]);
    if (!project || !project.path) throw new Error('No se pudo identificar el paquete de la impresión Bambu activa.');
    if (/\.gcode$/i.test(project.name || project.path)) {
      if (typeof onPhase === 'function') onPhase('Descargando el G-code activo…');
      const buffer = await client.download(project.path, { maxBytes: MAX_GCODE_BYTES, expectedSize: project.size, onProgress });
      if (buffer.includes(0)) throw new Error('El archivo G-code devuelto por Bambu contiene bytes nulos.');
      return { buffer, entryName: '', projectEntries: [], remotePath: project.path, projectBytes: buffer.length, remoteProjectBytes: project.size || buffer.length, downloadMode: 'direct-gcode' };
    }
    if (typeof client.downloadRange === 'function' && Number(project.size) > 0) {
      try {
        if (typeof onPhase === 'function') onPhase('Leyendo el índice del paquete Bambu…');
        const extracted = await downloadActiveBambuGcodeByRanges(client, project, { gcodeFile, activeName, onProgress, onPhase });
        return { ...extracted, remotePath: project.path };
      } catch (error) {
        if (signal?.aborted) throw signal.reason || error;
        if (error?.code !== 'BAMBU_FTPS_RANGE_UNAVAILABLE') throw error;
        if (typeof onPhase === 'function') onPhase('La impresora no permite lectura parcial; usando descarga completa…');
      }
    }
    if (typeof onPhase === 'function') onPhase('Descargando el paquete de impresión completo…');
    const buffer = await client.download(project.path, { maxBytes: MAX_PROJECT_BYTES, expectedSize: project.size, onProgress });
    const extracted = extractActiveGcode(buffer, { gcodeFile, activeName });
    return { ...extracted, remotePath: project.path, projectBytes: buffer.length, remoteProjectBytes: project.size || buffer.length, downloadMode: 'full-project-fallback' };
  } finally {
    await client.close();
  }
}

module.exports = {
  BambuFtpsClient, downloadActiveBambuGcode, parsePasvReply, parseFtpListing,
  normalizeJobName, selectActiveJobFile, readZipEntries, extractActiveGcode, parseZipDirectoryWindow, parseZipCentralDirectory, inflateZipEntry, downloadActiveBambuGcodeByRanges,
  MAX_PROJECT_BYTES, MAX_GCODE_BYTES,
};

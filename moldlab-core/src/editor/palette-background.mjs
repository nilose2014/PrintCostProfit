/** Immutable pixel-overlay transitions for the palette editor background tool. */
function validIndex(value, length) {
  return Number.isInteger(value) && value >= 0 && value < length;
}

export function removeBackgroundPixels(overrides, pixels, color = null) {
  if (!ArrayBuffer.isView(overrides) || !(overrides instanceof Int16Array)) {
    throw new TypeError('Background overrides must be an Int16Array');
  }
  if (!pixels || typeof pixels[Symbol.iterator] !== 'function') {
    throw new TypeError('Background pixels must be iterable');
  }
  const next = new Int16Array(overrides);
  const unique = new Set();
  let removed = 0;
  for (const raw of pixels) {
    const index = Number(raw);
    if (!validIndex(index, next.length) || unique.has(index)) continue;
    unique.add(index);
    if (next[index] !== -1) removed++;
    next[index] = -1;
  }
  return {
    overrides: next,
    background: { pix: Int32Array.from(unique), color: color ?? null },
    removed,
  };
}

export function restoreBackgroundPixels(overrides, pixels) {
  if (!(overrides instanceof Int16Array)) {
    throw new TypeError('Background overrides must be an Int16Array');
  }
  if (!pixels || typeof pixels[Symbol.iterator] !== 'function') {
    throw new TypeError('Background pixels must be iterable');
  }
  const next = new Int16Array(overrides);
  let restored = 0;
  for (const raw of pixels) {
    const index = Number(raw);
    if (!validIndex(index, next.length) || next[index] !== -1) continue;
    next[index] = -2;
    restored++;
  }
  return { overrides: next, restored, background: { pix: null } };
}

export function normalizeBackgroundRecord(record) {
  if (!record?.pix) return { pix: null };
  return {
    pix: record.pix instanceof Int32Array ? new Int32Array(record.pix) : Int32Array.from(record.pix),
    color: record.color ?? null,
  };
}

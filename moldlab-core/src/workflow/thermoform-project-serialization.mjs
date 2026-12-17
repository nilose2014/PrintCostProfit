// Compact, bounded codecs for non-derivable pixel state in PCP project snapshots.
// The public tuple layout remains compatible with existing saved projects.

export const MAX_SERIALIZED_PIXEL_ITEMS = 100_000_000;
const MAX_I32 = 0x7fffffff;

function assertArrayLike(value, name) {
  if (value == null || typeof value.length !== 'number' || !Number.isSafeInteger(value.length) || value.length < 0) {
    throw new TypeError(`${name} debe ser una secuencia con longitud válida.`);
  }
  if (value.length > MAX_SERIALIZED_PIXEL_ITEMS) {
    throw new RangeError(`${name} supera el límite de ${MAX_SERIALIZED_PIXEL_ITEMS} elementos.`);
  }
  return value;
}

function assertInteger(value, name, min = -MAX_I32 - 1, max = MAX_I32) {
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new RangeError(`${name} debe ser un entero entre ${min} y ${max}.`);
  }
  return value;
}

function createNumericTypedArray(Type, length) {
  if (typeof Type !== 'function' || !(Number(Type.BYTES_PER_ELEMENT) > 0)) {
    throw new TypeError('El tipo de salida debe ser un array tipado numérico.');
  }
  if (!Number.isSafeInteger(length) || length < 0 || length > MAX_SERIALIZED_PIXEL_ITEMS) {
    throw new RangeError(`La longitud de salida debe estar entre 0 y ${MAX_SERIALIZED_PIXEL_ITEMS}.`);
  }
  let output;
  try { output = new Type(length); }
  catch (error) { throw new RangeError(`No se puede reservar una secuencia de ${length} elementos.`, { cause: error }); }
  if (!ArrayBuffer.isView(output) || typeof output.fill !== 'function' || typeof output[0] !== 'number' && length > 0) {
    throw new TypeError('El tipo de salida debe almacenar valores numéricos.');
  }
  return output;
}

function assertRepresentable(Type, value) {
  const probe = createNumericTypedArray(Type, 1);
  probe[0] = value;
  if (!Number.isFinite(probe[0]) || probe[0] !== value) {
    throw new RangeError(`El valor ${value} no cabe en ${Type.name || 'el tipo solicitado'}.`);
  }
}

/** Run-length encodes an integer pixel map as [value, runLength, ...]. */
export function enTramos(arr) {
  assertArrayLike(arr, 'El mapa de píxeles');
  const encoded = [];
  for (let start = 0; start < arr.length;) {
    const value = assertInteger(arr[start], `Valor de píxel ${start}`);
    let end = start + 1;
    while (end < arr.length && arr[end] === value) end += 1;
    encoded.push(value, end - start);
    start = end;
  }
  return Int32Array.from(encoded);
}

/** Decodes [value, runLength, ...], optionally requiring an exact pixel count. */
export function deTramos(tramos, Tipo = Int16Array, largo = null) {
  assertArrayLike(tramos, 'Los tramos guardados');
  if (tramos.length % 2 !== 0) throw new RangeError('Los tramos deben contener pares de valor y longitud.');
  let total = 0;
  for (let i = 0; i < tramos.length; i += 2) {
    assertInteger(tramos[i], `Valor del tramo ${i / 2}`);
    const count = assertInteger(tramos[i + 1], `Longitud del tramo ${i / 2}`, 1, MAX_I32);
    total += count;
    if (!Number.isSafeInteger(total) || total > MAX_SERIALIZED_PIXEL_ITEMS) {
      throw new RangeError(`La longitud reconstruida supera el límite de ${MAX_SERIALIZED_PIXEL_ITEMS} píxeles.`);
    }
  }
  if (largo != null && (!Number.isSafeInteger(largo) || largo < 0 || largo !== total)) {
    throw new Error(`El trabajo guardado no coincide con la imagen (${total} contra ${largo} píxeles).`);
  }
  const output = createNumericTypedArray(Tipo, total);
  for (let i = 0; i < tramos.length; i += 2) assertRepresentable(Tipo, tramos[i]);
  let cursor = 0;
  for (let i = 0; i < tramos.length; i += 2) {
    const next = cursor + tramos[i + 1];
    output.fill(tramos[i], cursor, next);
    cursor = next;
  }
  return output;
}

/** Encodes pixel indices as sorted, unique contiguous ranges [start, count, ...]. */
export function enRangos(pixeles) {
  assertArrayLike(pixeles, 'Los índices de píxel');
  if (pixeles.length === 0) return new Int32Array(0);
  const sorted = Array.from(pixeles, (value, index) => assertInteger(value, `Índice de píxel ${index}`, 0, MAX_I32));
  sorted.sort((a, b) => a - b);
  const ranges = [];
  let start = sorted[0], previous = start;
  for (let i = 1; i < sorted.length; i += 1) {
    const value = sorted[i];
    if (value <= previous + 1) {
      previous = value;
      continue;
    }
    ranges.push(start, previous - start + 1);
    start = previous = value;
  }
  ranges.push(start, previous - start + 1);
  return Int32Array.from(ranges);
}

/** Expands sorted contiguous ranges into original pixel indices, with a hard allocation bound. */
export function deRangos(rangos) {
  assertArrayLike(rangos, 'Los rangos guardados');
  if (rangos.length % 2 !== 0) throw new RangeError('Los rangos deben contener pares de inicio y longitud.');
  let total = 0, previousEnd = -1;
  for (let i = 0; i < rangos.length; i += 2) {
    const start = assertInteger(rangos[i], `Inicio del rango ${i / 2}`, 0, MAX_I32);
    const count = assertInteger(rangos[i + 1], `Longitud del rango ${i / 2}`, 1, MAX_I32);
    const end = start + count;
    if (!Number.isSafeInteger(end) || end - 1 > MAX_I32) throw new RangeError(`El rango ${i / 2} excede el límite de índices.`);
    if (start <= previousEnd) throw new RangeError('Los rangos deben estar ordenados y no solaparse.');
    previousEnd = end - 1;
    total += count;
    if (!Number.isSafeInteger(total) || total > MAX_SERIALIZED_PIXEL_ITEMS) {
      throw new RangeError(`La cantidad reconstruida supera el límite de ${MAX_SERIALIZED_PIXEL_ITEMS} píxeles.`);
    }
  }
  const output = createNumericTypedArray(Int32Array, total);
  let cursor = 0;
  for (let i = 0; i < rangos.length; i += 2) {
    const start = rangos[i], count = rangos[i + 1];
    for (let offset = 0; offset < count; offset += 1) output[cursor++] = start + offset;
  }
  return output;
}

// Estado y operaciones de edición para etiquetas de color por píxel.
// Cada celda contiene un índice de paleta; -1 representa fondo transparente.
import { lab } from '../vector/color-regions.mjs?build=2.1.0';
import { distanceToOutside } from './raster-distance-transform.mjs?build=2.1.0';

const clampByte = (n) => Math.max(0, Math.min(255, Math.round(n)));
const toHex = (rgb) => `#${rgb.map((v) => clampByte(v).toString(16).padStart(2, '0')).join('')}`;
const delta = (a, b) => {
  const labComponents = [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  return Math.hypot(...labComponents);
};

function validateGrid(labels, width, height) {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1 || labels.length !== width * height) {
    throw new RangeError('Mapa de etiquetas y dimensiones incompatibles.');
  }
}

function validateImage(image) {
  const width = Number(image?.width), height = Number(image?.height), data = image?.data;
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1 || !data || data.length < width * height * 4) {
    throw new TypeError('Imagen RGBA no válida.');
  }
  return { width, height, data, size: width * height };
}

function visitZone(labels, width, height, seed, visited) {
  const value = labels[seed];
  const queue = [seed];
  let read = 0;
  const pixels = [];
  visited[seed] = 1;
  while (read < queue.length) {
    const p = queue[read++];
    pixels.push(p);
    const x = p % width;
    if (x > 0 && !visited[p - 1] && labels[p - 1] === value) { visited[p - 1] = 1; queue.push(p - 1); }
    if (x + 1 < width && !visited[p + 1] && labels[p + 1] === value) { visited[p + 1] = 1; queue.push(p + 1); }
    if (p >= width && !visited[p - width] && labels[p - width] === value) { visited[p - width] = 1; queue.push(p - width); }
    if (p + width < labels.length && !visited[p + width] && labels[p + width] === value) { visited[p + width] = 1; queue.push(p + width); }
  }
  return pixels;
}

/** Detecta imágenes de pocos colores ignorando píxeles de borde suavizado. */
export function contarColores(img, { maximo = 8, parecido = 12, minimo = 0.008, cobertura = 0.93 } = {}) {
  const { width, height, data, size } = validateImage(img);
  const bins = new Map();
  let opaque = 0, flat = 0;
  const isFlatNeighbour = (a, b) => Math.abs(data[a] - data[b]) + Math.abs(data[a + 1] - data[b + 1]) + Math.abs(data[a + 2] - data[b + 2]) <= 36;
  for (let p = 0; p < size; p++) {
    const offset = p * 4;
    if (data[offset + 3] < 128) continue;
    opaque++;
    const x = p % width, y = Math.floor(p / width);
    if ((x > 0 && !isFlatNeighbour(offset, offset - 4)) ||
        (x + 1 < width && !isFlatNeighbour(offset, offset + 4)) ||
        (y > 0 && !isFlatNeighbour(offset, offset - width * 4)) ||
        (y + 1 < height && !isFlatNeighbour(offset, offset + width * 4))) continue;
    flat++;
    const r = data[offset], g = data[offset + 1], b = data[offset + 2];
    const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
    let bin = bins.get(key);
    if (!bin) { bin = { n: 0, rgb: [0, 0, 0] }; bins.set(key, bin); }
    bin.n++; bin.rgb[0] += r; bin.rgb[1] += g; bin.rgb[2] += b;
  }
  if (!opaque) return { pocos: true, paleta: [], cuantos: 0 };
  if (flat < opaque * 0.2) return { pocos: false, paleta: [], cuantos: 99 };

  const samples = [...bins.values()].map((bin) => {
    const rgb = bin.rgb.map((sum) => sum / bin.n);
    return { count: bin.n, rgb, lab: lab(toHex(rgb)) };
  }).sort((a, b) => b.count - a.count);
  const clusters = [];
  const threshold = Math.max(0, Number(parecido) || 0);
  for (const sample of samples) {
    let nearest = null, nearestDistance = threshold;
    for (const candidate of clusters) {
      const distance = delta(sample.lab, candidate.lab);
      if (distance < nearestDistance) { nearest = candidate; nearestDistance = distance; }
    }
    if (!nearest) {
      clusters.push({ lab: sample.lab.slice(), count: sample.count, rgbSums: sample.rgb.map((v) => v * sample.count) });
    } else {
      const oldWeight = nearest.count, total = oldWeight + sample.count;
      nearest.count = total;
      for (let axis = 0; axis < 3; axis++) {
        nearest.rgbSums[axis] += sample.rgb[axis] * sample.count;
        nearest.lab[axis] = (nearest.lab[axis] * oldWeight + sample.lab[axis] * sample.count) / total;
      }
    }
  }
  const minimumPixels = Math.max(0, Number(minimo) || 0) * flat;
  const important = clusters.filter((cluster) => cluster.count >= minimumPixels).sort((a, b) => b.count - a.count);
  const coverage = important.reduce((sum, group) => sum + group.count, 0) / Math.max(1, flat);
  const few = important.length <= Math.max(1, Number(maximo) || 1) && coverage >= Number(cobertura);
  return {
    pocos: few,
    cuantos: few ? important.length : clusters.filter((group) => group.count >= flat * 0.002).length,
    paleta: few ? important.map((group) => toHex(group.rgbSums.map((sum) => sum / group.count))) : [],
  };
}

/** Crea el modelo editable que separa etiquetas originales, agrupaciones y cambios manuales. */
export function estadoNuevo(base, w, h, n) {
  validateGrid(base, w, h);
  const count = Math.max(0, Math.floor(Number(n) || 0));
  const group = new Int16Array(count);
  for (let i = 0; i < count; i++) group[i] = i;
  return { w, h, base: Int16Array.from(base), grupo: group, over: new Int16Array(w * h).fill(-2) };
}

/** Materializa las etiquetas visibles aplicando reasignaciones y colores excluidos. */
export function etiquetasDe(state, colours = []) {
  if (!state || !Number.isInteger(state.w) || !Number.isInteger(state.h)) throw new TypeError('Estado de paleta no válido.');
  const count = state.w * state.h;
  if (!state.base || state.base.length !== count || !state.over || state.over.length !== count || !state.grupo) throw new RangeError('Estado de paleta incompleto.');
  const result = new Int16Array(count);
  for (let p = 0; p < count; p++) {
    const manual = state.over[p];
    let label = manual === -2 ? (state.base[p] < 0 ? -1 : (state.grupo[state.base[p]] ?? -1)) : manual;
    if (label >= 0 && colours[label]?.quitado) label = -1;
    result[p] = label;
  }
  return result;
}

/** Devuelve los píxeles conectados ortogonalmente con el color presente en la posición indicada. */
export function zonaEn(etq, w, h, p0, visto = new Uint8Array(w * h)) {
  validateGrid(etq, w, h);
  if (!Number.isInteger(p0) || p0 < 0 || p0 >= etq.length) return [];
  if (visto.length !== etq.length) throw new RangeError('Mapa de visitados incompatible.');
  if (visto[p0]) return [];
  return visitZone(etq, w, h, p0, visto);
}

/** Localiza las zonas de color que alcanzan el borde exterior de la imagen. */
export function quitarFondoDeAfuera(etq, w, h) {
  validateGrid(etq, w, h);
  const rim = [];
  for (let x = 0; x < w; x++) rim.push(x);
  if (h > 1) for (let x = 0; x < w; x++) rim.push((h - 1) * w + x);
  for (let y = 1; y + 1 < h; y++) { rim.push(y * w, y * w + w - 1); }
  const counts = new Map();
  let empty = 0;
  for (const p of rim) {
    const label = etq[p];
    if (label < 0) empty++;
    else counts.set(label, (counts.get(label) || 0) + 1);
  }
  if (!counts.size) return null;
  let selected = -1, maximum = -1;
  for (const [label, count] of counts) if (count > maximum) { selected = label; maximum = count; }
  const transparent = empty >= rim.length / 2;
  const visited = new Uint8Array(w * h);
  const pixels = [];
  for (const seed of rim) {
    if (visited[seed] || etq[seed] !== selected) continue;
    for (const pixel of visitZone(etq, w, h, seed, visited)) pixels.push(pixel);
  }
  // Los pequeños fragmentos pegados al marco se consideran restos del fondo si no penetran en el dibujo.
  const band = Math.max(3, Math.round(Math.max(w, h) * 0.01));
  const staysNearFrame = (p) => {
    const x = p % w, y = Math.floor(p / w);
    return Math.min(x, w - 1 - x, y, h - 1 - y) < band;
  };
  for (const seed of rim) {
    if (visited[seed] || etq[seed] < 0 || etq[seed] === selected) continue;
    const component = visitZone(etq, w, h, seed, visited);
    if (component.every(staysNearFrame)) for (const pixel of component) pixels.push(pixel);
  }
  return { color: selected, pixeles: pixels, transparente: transparent };
}

/** Devuelve la propuesta de fondo sin aplicarla automáticamente. */
export function sugerirFondo(etq, w, h) {
  const result = quitarFondoDeAfuera(etq, w, h);
  if (!result || !result.pixeles.length) return null;
  let drawn = 0;
  for (const label of etq) if (label >= 0) drawn++;
  return { ...result, parte: result.pixeles.length / Math.max(1, drawn), sugerencia: result.transparente ? 'dejar' : 'quitar' };
}

function ringArea(ring) {
  let area = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    area += ring[j][0] * ring[i][1] - ring[i][0] * ring[j][1];
  }
  return Math.abs(area * 0.5);
}

/** Propone la región de fondo de un diseño vectorial en función de su cobertura de caja. */
export function sugerirFondoSVG(regiones, caja) {
  if (!caja || !Array.isArray(regiones) || regiones.length < 2) return null;
  const boundsArea = (caja.max?.[0] - caja.min?.[0]) * (caja.max?.[1] - caja.min?.[1]);
  let largest = 0;
  for (let i = 1; i < regiones.length; i++) if ((regiones[i].area || 0) > (regiones[largest].area || 0)) largest = i;
  if (boundsArea > 0) {
    for (let i = 0; i < regiones.length; i++) {
      const outerArea = Math.max(0, ...(regiones[i].poligonos || []).map(ringArea));
      if (outerArea >= boundsArea * 0.97) return { i, sugerencia: 'quitar' };
    }
  }
  return { i: largest, sugerencia: 'dejar' };
}

/** Pinta una franja interior respecto al fondo y al límite del lienzo. */
export function aplicarBorde(etq, w, h, anchoPx, id) {
  validateGrid(etq, w, h);
  const output = Int16Array.from(etq);
  const width = Number(anchoPx);
  if (!(width > 0) || !Number.isFinite(width) || !Number.isInteger(id) || id < 0) return output;
  const distance = distanceToOutside(etq, w, h);
  for (let p = 0; p < etq.length; p++) if (etq[p] >= 0 && distance[p] <= width + 1e-9) output[p] = id;
  return output;
}

/** Estadísticas de superficie y componentes independientes por etiqueta. */
export function resumen(etq, w, h, n) {
  validateGrid(etq, w, h);
  const summary = Array.from({ length: Math.max(0, Math.floor(n)) }, () => ({ pixeles: 0, zonas: 0 }));
  const visited = new Uint8Array(etq.length);
  for (let p = 0; p < etq.length; p++) {
    const label = etq[p];
    if (label < 0 || label >= summary.length) continue;
    summary[label].pixeles++;
    if (!visited[p]) { summary[label].zonas++; visitZone(etq, w, h, p, visited); }
  }
  return summary;
}

/** Caja ajustada al conjunto de píxeles que realmente se imprimirán. */
export function cajaPieza(etq, w, h) {
  validateGrid(etq, w, h);
  let minX = w, minY = h, maxX = -1, maxY = -1;
  for (let p = 0; p < etq.length; p++) {
    if (etq[p] < 0) continue;
    const x = p % w, y = Math.floor(p / w);
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  return maxX < 0 ? null : { x0: minX, y0: minY, x1: maxX, y1: maxY, lado: Math.max(maxX - minX + 1, maxY - minY + 1) };
}

/** Media del color original de una selección de píxeles. */
export function colorPromedio(img, pixeles) {
  const { data, size } = validateImage(img);
  let r = 0, g = 0, b = 0, count = 0;
  for (const p of pixeles || []) {
    if (!Number.isInteger(p) || p < 0 || p >= size) continue;
    const i = p * 4;
    if (data[i + 3] < 128) continue;
    r += data[i]; g += data[i + 1]; b += data[i + 2]; count++;
  }
  return count ? toHex([r / count, g / count, b / count]) : '#808080';
}

/** Selecciona el tono con menor luminosidad perceptual. */
export function masOscuro(hexes) {
  let chosen = null, lightness = Infinity;
  for (const color of hexes || []) {
    if (typeof color !== 'string' || !/^#[\da-f]{6}$/i.test(color)) continue;
    const current = lab(color)[0];
    if (current < lightness) { lightness = current; chosen = color; }
  }
  return chosen;
}

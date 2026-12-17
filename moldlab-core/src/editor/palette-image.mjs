// Procesamiento de imagen para el editor de color de MoldLab.
// La paleta se obtiene de un histograma compacto y una partición determinista en CIELAB.
// Los contornos salen de las aristas expuestas de las celdas, no de un trazador externo.
import { lab } from '../vector/color-regions.mjs?build=2.1.0';
import { mergeSmallRasterRegions } from './raster-region-merger.mjs?build=2.1.0';

const clampByte = (n) => Math.max(0, Math.min(255, Math.round(n)));
const toHex = (rgb) => `#${rgb.map((v) => clampByte(v).toString(16).padStart(2, '0')).join('')}`;
const distanceSquared = (a, b) => {
  const x = a[0] - b[0], y = a[1] - b[1], z = a[2] - b[2];
  return x * x + y * y + z * z;
};

function imageShape(img) {
  const width = Number(img?.width), height = Number(img?.height), data = img?.data;
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1 || !data || data.length < width * height * 4) {
    throw new TypeError('Imagen RGBA no válida.');
  }
  return { width, height, data, pixels: width * height };
}

function histogram(img, bits = 5) {
  const { width, height, data } = imageShape(img);
  const shift = 8 - bits;
  const greenShift = bits;
  const redShift = bits * 2;
  const buckets = new Map();
  for (let p = 0, end = width * height; p < end; p++) {
    const offset = p * 4;
    if (data[offset + 3] < 128) continue;
    const r = data[offset], g = data[offset + 1], b = data[offset + 2];
    const key = ((r >> shift) << redShift) | ((g >> shift) << greenShift) | (b >> shift);
    let entry = buckets.get(key);
    if (!entry) {
      entry = { count: 0, r: 0, g: 0, b: 0 };
      buckets.set(key, entry);
    }
    entry.count++;
    entry.r += r; entry.g += g; entry.b += b;
  }
  return [...buckets.entries()].map(([key, v]) => {
    const rgb = [v.r / v.count, v.g / v.count, v.b / v.count];
    return { key, count: v.count, rgb, lab: lab(toHex(rgb)) };
  }).sort((a, b) => b.count - a.count || a.key - b.key);
}

/** Devuelve una paleta determinista, ordenada por superficie cubierta. */
export function sugerirPaleta(img, cantidad = 4) {
  const muestras = histogram(img, 5);
  if (!muestras.length) return [];
  const limite = Math.max(1, Math.min(16, Math.floor(Number(cantidad) || 1), muestras.length));
  const centres = [muestras[0].lab.slice()];
  const nearest = new Float64Array(muestras.length);
  for (let i = 0; i < muestras.length; i++) nearest[i] = distanceSquared(muestras[i].lab, centres[0]);

  // Selección determinista de semillas: cada nueva semilla explica el mayor error ponderado por área.
  while (centres.length < limite) {
    let chosen = -1, bestScore = -1;
    for (let i = 0; i < muestras.length; i++) {
      const score = nearest[i] * muestras[i].count;
      if (score > bestScore) { bestScore = score; chosen = i; }
    }
    if (chosen < 0 || nearest[chosen] < 16) break;
    const centre = muestras[chosen].lab.slice();
    centres.push(centre);
    for (let i = 0; i < muestras.length; i++) nearest[i] = Math.min(nearest[i], distanceSquared(muestras[i].lab, centre));
  }

  let clusters = [];
  for (let iteration = 0; iteration < 22; iteration++) {
    clusters = centres.map(() => ({ weight: 0, lab: [0, 0, 0], rgb: [0, 0, 0] }));
    for (const sample of muestras) {
      let slot = 0, best = Infinity;
      for (let c = 0; c < centres.length; c++) {
        const distance = distanceSquared(sample.lab, centres[c]);
        if (distance < best) { best = distance; slot = c; }
      }
      const group = clusters[slot], weight = sample.count;
      group.weight += weight;
      for (let axis = 0; axis < 3; axis++) {
        group.lab[axis] += sample.lab[axis] * weight;
        group.rgb[axis] += sample.rgb[axis] * weight;
      }
    }
    let moved = 0;
    clusters.forEach((group, i) => {
      if (!group.weight) return;
      const next = group.lab.map((v) => v / group.weight);
      moved = Math.max(moved, distanceSquared(next, centres[i]));
      centres[i] = next;
      group.rgb = group.rgb.map((v) => v / group.weight);
    });
    if (moved < 0.0004) break;
  }
  return clusters.filter((group) => group.weight > 0)
    .sort((a, b) => b.weight - a.weight)
    .map((group) => toHex(group.rgb));
}

/** Asigna cada píxel opaco al color perceptualmente más próximo. */
export function etiquetar(img, paleta) {
  const { pixels, data } = imageShape(img);
  const swatches = (Array.isArray(paleta) ? paleta : []).filter((c) => typeof c === 'string').map((color) => lab(color));
  const output = new Int16Array(pixels).fill(-1);
  if (!swatches.length) return output;
  const memo = new Map();
  for (let p = 0; p < pixels; p++) {
    const i = p * 4;
    if (data[i + 3] < 128) continue;
    const key = (data[i] << 16) | (data[i + 1] << 8) | data[i + 2];
    let picked = memo.get(key);
    if (picked === undefined) {
      const point = lab(toHex([data[i], data[i + 1], data[i + 2]]));
      let min = Infinity;
      picked = 0;
      for (let c = 0; c < swatches.length; c++) {
        const d = distanceSquared(point, swatches[c]);
        if (d < min) { min = d; picked = c; }
      }
      memo.set(key, picked);
    }
    output[p] = picked;
  }
  return output;
}

/** Fusiona componentes pequeños según la longitud real de su frontera compartida. */
export function limpiarEtiquetas(etq, w, h, minimo = 12) {
  return mergeSmallRasterRegions(etq, w, h, minimo);
}

const vertexId = (x, y, stride) => y * stride + x;
const direction = (from, to, stride) => {
  const dx = (to % stride) - (from % stride);
  const dy = Math.floor(to / stride) - Math.floor(from / stride);
  if (dx > 0) return 0;
  if (dy > 0) return 1;
  if (dx < 0) return 2;
  return 3;
};

/** Convierte una máscara binaria en anillos cerrados usando únicamente sus lados expuestos. */
export function contornosDeMascara(mask, w, h) {
  if (!Number.isInteger(w) || !Number.isInteger(h) || w < 1 || h < 1 || mask.length !== w * h) throw new RangeError('Máscara y dimensiones incompatibles.');
  const stride = w + 1;
  const edges = [];
  const starts = new Map();
  const add = (ax, ay, bx, by) => {
    const from = vertexId(ax, ay, stride), to = vertexId(bx, by, stride);
    const index = edges.length;
    edges.push({ from, to, dir: direction(from, to, stride) });
    const list = starts.get(from) || [];
    list.push(index); starts.set(from, list);
  };
  const filled = (x, y) => x >= 0 && y >= 0 && x < w && y < h && mask[y * w + x] > 0;

  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (!filled(x, y)) continue;
    // La orientación mantiene el material a la derecha del recorrido.
    if (!filled(x, y - 1)) add(x, y, x + 1, y);
    if (!filled(x + 1, y)) add(x + 1, y, x + 1, y + 1);
    if (!filled(x, y + 1)) add(x + 1, y + 1, x, y + 1);
    if (!filled(x - 1, y)) add(x, y + 1, x, y);
  }

  const consumed = new Uint8Array(edges.length);
  const rings = [];
  for (let initial = 0; initial < edges.length; initial++) {
    if (consumed[initial]) continue;
    const first = edges[initial];
    const start = first.from;
    const ring = [];
    let edgeIndex = initial;
    let closed = false;
    for (let guard = 0; guard <= edges.length; guard++) {
      if (consumed[edgeIndex]) break;
      const edge = edges[edgeIndex];
      consumed[edgeIndex] = 1;
      ring.push([edge.from % stride, Math.floor(edge.from / stride)]);
      if (edge.to === start) { closed = true; break; }
      const options = (starts.get(edge.to) || []).filter((candidate) => !consumed[candidate]);
      if (!options.length) break;
      // En vértices compartidos por diagonales se prioriza el giro horario: mantiene las islas separadas.
      const preference = [1, 0, 3, 2];
      let next = options[0], best = Infinity;
      for (const candidate of options) {
        const turn = (edges[candidate].dir - edge.dir + 4) % 4;
        const rank = preference.indexOf(turn);
        if (rank < best) { best = rank; next = candidate; }
      }
      edgeIndex = next;
    }
    if (closed && ring.length >= 3) rings.push(ring);
  }
  return rings;
}

/** Simplificación de anillos por eliminación de vértices de baja desviación. */
export function simplificar(lazo, tolerancia = 0) {
  if (!Array.isArray(lazo) || lazo.length <= 3 || !(tolerancia > 0)) return lazo;
  let points = lazo.map(([x, y]) => [Number(x), Number(y)]);
  const maxDeviation = Number(tolerancia);
  let changed = true;
  while (changed && points.length > 3) {
    changed = false;
    let removeAt = -1, bestDeviation = maxDeviation;
    for (let i = 0; i < points.length; i++) {
      const a = points[(i + points.length - 1) % points.length];
      const b = points[i];
      const c = points[(i + 1) % points.length];
      const dx = c[0] - a[0], dy = c[1] - a[1];
      const length = Math.hypot(dx, dy);
      if (length < 1e-9) continue;
      const deviation = Math.abs(dx * (a[1] - b[1]) - (a[0] - b[0]) * dy) / length;
      if (deviation <= bestDeviation) { bestDeviation = deviation; removeAt = i; }
    }
    if (removeAt >= 0) { points.splice(removeAt, 1); changed = true; }
  }
  return points;
}

/** Suaviza el contorno con desplazamiento acotado para no comerse detalles pequeños. */
export function suavizarLazo(lazo, pasadas = 2, limite = 1.5) {
  if (!Array.isArray(lazo) || lazo.length < 4 || !(pasadas > 0) || !(limite > 0)) return lazo;
  let points = lazo.map(([x, y]) => [Number(x), Number(y)]);
  const steps = Math.min(5, Math.floor(pasadas));
  for (let pass = 0; pass < steps; pass++) {
    const next = points.map(([x, y], i) => {
      const prev = points[(i + points.length - 1) % points.length];
      const after = points[(i + 1) % points.length];
      const target = [(prev[0] + 2 * x + after[0]) / 4, (prev[1] + 2 * y + after[1]) / 4];
      const dx = target[0] - x, dy = target[1] - y, distance = Math.hypot(dx, dy);
      const scale = distance > limite ? limite / distance : 1;
      return [x + dx * scale, y + dy * scale];
    });
    points = next;
  }
  return points;
}

/** Construye una forma por etiqueta, conservando anillos interiores y el orden de superposición. */
export function formasDeEtiquetas(etq, w, h, paleta, { ancho = 100, detalle = 0.7 } = {}) {
  if (!Number.isInteger(w) || !Number.isInteger(h) || etq.length !== w * h) throw new RangeError('Dimensiones de etiquetas no válidas.');
  const scale = Number(ancho) / Math.max(w, h);
  if (!Number.isFinite(scale) || scale <= 0) throw new RangeError('El ancho de salida debe ser positivo.');
  const counts = new Uint32Array(paleta.length);
  for (const label of etq) if (label >= 0 && label < counts.length) counts[label]++;
  const order = Array.from({ length: counts.length }, (_, i) => i)
    .filter((i) => counts[i] > 0).sort((a, b) => counts[b] - counts[a] || a - b);
  const forms = [];
  for (const label of order) {
    const mask = new Uint8Array(w * h);
    for (let p = 0; p < etq.length; p++) if (etq[p] === label) mask[p] = 1;
    const contours = contornosDeMascara(mask, w, h).map((ring) => {
      const reduced = simplificar(ring, detalle);
      const smoothed = suavizarLazo(reduced, 2, 0.65);
      return smoothed.map(([x, y]) => [x * scale, (h - y) * scale]);
    }).filter((ring) => ring.length >= 3);
    if (contours.length) forms.push({ color: paleta[label], regla: 'evenodd', contornos: contours, indice: label });
  }
  return forms;
}

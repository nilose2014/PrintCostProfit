import { squaredRgbDistance } from '../color/rgb-distance.mjs?build=2.1.0';
import {
  borderVectorZoneMap, buildPaintedVectorRegions, buildVectorZoneMapFromRegions, restoreVectorZoneMap,
} from '../editor/vector-document.mjs';

// Motor raster de MoldLab Core, implementado como recorrido de fronteras por celdas.
// Cada frontera entre dos etiquetas se emite una sola vez; sus dos caras conservan
// sus respectivos colores. La geometría se expresa en milímetros y con Y ascendente.
export const AFUERA = -1;
const MIN_HUECO = 0.5;
const SIN = -2;

export const NIVELES = Object.freeze({
  poco: Object.freeze({ mota: 0.2, simplificar: 0.01, sigma: 0.6, ventana: 3, fina: 0 }),
  medio: Object.freeze({ mota: 1, simplificar: 0.02, sigma: 1, ventana: 4, fina: 0.8 }),
  mucho: Object.freeze({ mota: 4, simplificar: 0.05, sigma: 1.6, ventana: 6, fina: 1.3 }),
});
export const ALISADO = Object.freeze({ poco: 0, medio: 5, mucho: 10 });

export function parametrosAlisado(valor) {
  const n = Number.isFinite(Number(valor)) ? Math.max(0, Math.min(10, Number(valor))) : 5;
  const a = n <= 5 ? NIVELES.poco : NIVELES.medio;
  const b = n <= 5 ? NIVELES.medio : NIVELES.mucho;
  const t = n <= 5 ? n / 5 : (n - 5) / 5;
  return Object.fromEntries(Object.keys(a).map((key) => [key, a[key] + (b[key] - a[key]) * t]));
}

const nivelDe = (value) => typeof value === 'number'
  ? parametrosAlisado(value)
  : value && typeof value === 'object' ? value : NIVELES[value] || NIVELES.medio;

function rgbDeHex(value) {
  const h = String(value || '').replace('#', '');
  if (!/^(?:[\da-f]{3}|[\da-f]{6})$/i.test(h)) throw new TypeError(`Color de paleta no válido: ${value}`);
  const full = h.length === 3 ? [...h].map((c) => c + c).join('') : h;
  return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16));
}

function validarRaster(img, paleta) {
  const w = Number(img?.width), h = Number(img?.height);
  if (!Number.isInteger(w) || !Number.isInteger(h) || w < 1 || h < 1) throw new TypeError('La imagen debe tener dimensiones enteras mayores que cero.');
  if (!img.data || img.data.length !== w * h * 4) throw new TypeError('Los datos de imagen deben contener exactamente cuatro canales por píxel.');
  if (!Array.isArray(paleta) || paleta.length < 1) throw new TypeError('La paleta debe contener al menos un color.');
  return { w, h, colores: paleta.map(rgbDeHex) };
}

export function vectorizarImagen(img, paleta, { nivel = 'medio', ancho = 100, factor = 1 } = {}) {
  if (!(Number(ancho) > 0)) throw new RangeError('El ancho de vectorización debe ser mayor que cero.');
  const { w, h } = validarRaster(img, paleta);
  const escala = Number(ancho) / w;
  const etiquetas = etiquetarImagen(img, paleta, { nivel, mmPorPx: escala, factor });
  return vectorizarEtiquetas(etiquetas, w, h, { nivel, ancho: Number(ancho), colores: paleta, factor });
}

// Clasificación de color y limpieza topológica. Se guardan también la segunda
// etiqueta y la proporción estimada de mezcla para que el editor pueda recuperar
// los píxeles de borde al cambiar o agrupar colores.
export function etiquetarImagen(img, paleta, { nivel = 'medio', mmPorPx = 0.1, factor = 1 } = {}) {
  const { w, h, colores } = validarRaster(img, paleta);
  if (!(Number(mmPorPx) > 0)) throw new RangeError('mmPorPx debe ser mayor que cero.');
  const n = w * h, etq = new Int16Array(n), par = new Int16Array(n).fill(SIN), fr = new Float32Array(n);
  const data = img.data;
  for (let i = 0; i < n; i++) {
    const offset = i * 4, alpha = data[offset + 3];
    if (alpha < 16) { etq[i] = AFUERA; continue; }
    const sample = [data[offset], data[offset + 1], data[offset + 2]];
    let first = -1, second = -1, d1 = Infinity, d2 = Infinity;
    for (let c = 0; c < colores.length; c++) {
      const color = colores[c];
      const d = squaredRgbDistance(sample, color);
      if (d < d1) { second = first; d2 = d1; first = c; d1 = d; }
      else if (d < d2) { second = c; d2 = d; }
    }
    etq[i] = first;
    // Una mezcla útil existe cuando el píxel cae cerca del segmento RGB entre dos tonos.
    if (second >= 0) {
      const a = colores[first], b = colores[second], v = b.map((x, k) => x - a[k]);
      const length = v.reduce((sum, x) => sum + x * x, 0);
      if (length > 0) {
        const t = Math.max(0, Math.min(0.5, sample.reduce((sum, x, k) => sum + (x - a[k]) * v[k], 0) / length));
        const residual = sample.reduce((sum, x, k) => sum + (x - a[k] - t * v[k]) ** 2, 0);
        if (t >= 0.04 && residual <= d1 + 100) { par[i] = second; fr[i] = t; }
      }
    }
    if (alpha < 255) {
      const opacity = alpha / 255;
      if (opacity < 0.5) { etq[i] = AFUERA; par[i] = first; fr[i] = opacity; }
      else { par[i] = AFUERA; fr[i] = 1 - opacity; }
    }
  }
  const clean = limpiarComponentes(etq, w, h, Math.max(1, Math.round(nivelDe(nivel).mota / (mmPorPx * mmPorPx))), nivelDe(nivel).fina * Math.max(1, Number(factor) || 1), colores, data);
  for (let i = 0; i < n; i++) if (clean[i] !== etq[i]) { etq[i] = clean[i]; par[i] = SIN; fr[i] = 0; }
  return { etq, par, fr };
}

function limpiarComponentes(labels, width, height, minPixels, minWidth, palette, pixels) {
  const count = width * height, component = new Int32Array(count).fill(-1), queue = new Int32Array(count);
  const regions = [];
  for (let seed = 0; seed < count; seed++) {
    if (component[seed] !== -1) continue;
    const id = regions.length, color = labels[seed]; let head = 0, tail = 0, perimeter = 0;
    queue[tail++] = seed; component[seed] = id;
    const border = new Map(), members = [];
    while (head < tail) {
      const index = queue[head++], x = index % width, y = Math.floor(index / width); members.push(index);
      for (const [dx, dy] of [[1,0],[-1,0],[0,1],[0,-1]]) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= width || ny >= height) { perimeter++; border.set(AFUERA, (border.get(AFUERA) || 0) + 1); continue; }
        const next = ny * width + nx;
        if (labels[next] === color) { if (component[next] === -1) { component[next] = id; queue[tail++] = next; } }
        else { perimeter++; border.set(labels[next], (border.get(labels[next]) || 0) + 1); }
      }
    }
    regions.push({ color, members, perimeter, border, thin: minWidth > 0 && perimeter > 0 && 2 * members.length / perimeter < minWidth });
  }
  const result = Int16Array.from(labels);
  for (let pass = 0; pass < 3; pass++) {
    let changed = false;
    for (const region of regions) {
      if (region.members.length >= minPixels && !region.thin) continue;
      let target = null, best = -Infinity;
      for (const [candidate, shared] of region.border) {
        if (candidate < 0) continue;
        const score = region.thin
          ? -paletteDistance(palette[region.color], palette[candidate])
          : shared;
        if (score > best) { best = score; target = candidate; }
      }
      if (target === null) continue;
      for (const index of region.members) result[index] = target;
      changed = true;
    }
    if (!changed) break;
    // Reconstruir componentes tras cada pasada evita depender de identificadores obsoletos.
    if (pass < 2) return limpiarComponentes(result, width, height, minPixels, 0, palette, pixels);
  }
  return result;
}
const paletteDistance = squaredRgbDistance;

// Construcción del grafo planar directamente desde los límites de las celdas.
// No se interpolan contornos de terceros: cada arista separa exactamente dos etiquetas.
export function vectorizarEtiquetas(px, width, height, options = {}) {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1 || px?.etq?.length !== width * height) {
    throw new TypeError('El mapa de etiquetas no coincide con sus dimensiones.');
  }
  const requested = options.nivel ?? 'medio';
  const scale = Number(options.ancho ?? 100) / width;
  if (!(scale > 0) || !Number.isFinite(scale)) throw new RangeError('El ancho del mapa debe ser positivo.');
  const labels = px.etq, nodes = [], nodeIds = new Map(), edges = [];
  const node = (x, y) => {
    const key = y * (width + 1) + x;
    if (!nodeIds.has(key)) { nodeIds.set(key, nodes.length); nodes.push([x * scale, (height - y) * scale]); }
    return nodeIds.get(key);
  };
  const add = (x1, y1, x2, y2, left, right) => {
    if (left === right) return;
    const a = node(x1, y1), b = node(x2, y2);
    edges.push({ a, b, pts: [nodes[a], nodes[b]], izq: left, der: right });
  };
  const at = (x, y) => x < 0 || y < 0 || x >= width || y >= height ? AFUERA : labels[y * width + x];
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const current = at(x, y);
    if (current === AFUERA) continue;
    const top = at(x, y - 1), left = at(x - 1, y), right = at(x + 1, y), bottom = at(x, y + 1);
    if (y === 0 || top === AFUERA) add(x, y, x + 1, y, top, current);
    if (x === 0 || left === AFUERA) add(x, y, x, y + 1, current, left);
    if (right !== current) add(x + 1, y + 1, x + 1, y, current, right);
    if (bottom !== current) add(x + 1, y + 1, x, y + 1, bottom, current);
  }
  const map = { nodos: nodes, fronteras: edges, colores: [...(options.colores || [])], ancho: Number(options.ancho ?? 100), alto: height * scale, nivelPedido: requested, nivelUsado: requested, nudosQuietos: 0 };
  armarZonas(map);
  return map;
}

const SVG_TOLERANCE_STEPS = [0.000025, 0.00007, 0.00018, 0.00042, 0.0009, 0.0018];
const SVG_PERIMETER_DRIFT = 0.004;

function largoExterior(mapa) {
  return mapa.fronteras.reduce((total, edge) => {
    if (edge.izq !== AFUERA && edge.der !== AFUERA) return total;
    let edgeLength = 0;
    for (let point = 1; point < edge.pts.length; point++) {
      const a = edge.pts[point - 1], b = edge.pts[point];
      edgeLength += Math.hypot(b[0] - a[0], b[1] - a[1]);
    }
    return total + edgeLength;
  }, 0);
}

export function vectorizarSVG(wasm, formas, { eps, minArea = 0.05 } = {}) {
  if (!Array.isArray(formas)) throw new TypeError('El vectorizador SVG necesita una lista de formas.');
  if (!formas.length) {
    const empty = vectorizarSVGCon(wasm, [], 0.001, minArea);
    empty.epsSVG = 0.001;
    empty.largoExtSVG = largoExterior(empty);
    return empty;
  }
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const shape of formas) {
    for (const ring of shape.contornos || []) {
      for (const [x, y] of ring) {
        if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
        minX = Math.min(minX, x); minY = Math.min(minY, y);
        maxX = Math.max(maxX, x); maxY = Math.max(maxY, y);
      }
    }
  }
  const extent = Math.max(maxX - minX, maxY - minY);
  const buildCandidate = (tolerance) => {
    const candidate = vectorizarSVGCon(wasm, formas, tolerance, minArea);
    candidate.epsSVG = tolerance;
    candidate.largoExtSVG = largoExterior(candidate);
    return candidate;
  };
  if (Number.isFinite(eps) && eps > 0) return buildCandidate(eps);
  if (!(extent > 0) || !Number.isFinite(extent)) return buildCandidate(0.001);

  const candidates = SVG_TOLERANCE_STEPS.map((fraction) => buildCandidate(Math.max(1e-6, extent * fraction)));
  const valid = candidates.filter((candidate) => !candidate.inconsistencias);
  if (!valid.length) {
    return candidates.reduce((best, candidate) =>
      (candidate.inconsistencias || Infinity) < (best.inconsistencias || Infinity) ? candidate : best,
    candidates[0]);
  }

  const reference = valid[0];
  const stable = valid.filter((candidate) => {
    const perimeterDrift = Math.abs(candidate.largoExtSVG - reference.largoExtSVG)
      / Math.max(reference.largoExtSVG, candidate.largoExtSVG, 1e-12);
    return candidate.zonas.length <= reference.zonas.length && perimeterDrift <= SVG_PERIMETER_DRIFT;
  });
  if (stable.length) return stable[stable.length - 1];

  // When no tolerance preserves both topology and perimeter, prefer the map
  // with the smallest geometric drift, then fewer zones, then the finer pass.
  return valid.reduce((best, candidate) => {
    const score = (map) => {
      const drift = Math.abs(map.largoExtSVG - reference.largoExtSVG)
        / Math.max(reference.largoExtSVG, map.largoExtSVG, 1e-12);
      return drift * 1000 + map.zonas.length * 0.001 + map.epsSVG / extent * 1e-6;
    };
    return score(candidate) < score(best) ? candidate : best;
  }, valid[0]);
}

function vectorizarSVGCon(wasm, formas, eps, minArea) {
  // SVG uses the same Core-owned painted-region pipeline as the active vector
  // editor. Resolving paint order before topology prevents overlaps from being
  // represented as contradictory shared edges.
  const regions = buildPaintedVectorRegions(wasm, formas, {
    minArea: Math.max(0, Number(minArea) || 0),
    simplify: Math.max(1e-6, eps / 8),
    sortByArea: false,
  });
  const palette = regions.map((region) => region.color);
  const map = buildVectorZoneMapFromRegions(regions, palette, { snapEps: Math.max(1e-7, eps / 8) });
  map.epsSVG = eps;
  map.largoExtSVG = largoExterior(map);
  map.engine = 'moldlab-core';
  return map;
}

/**
 * Assemble a worker-safe shared-boundary map from one polygon collection per
 * colour channel. The channel index is kept separate from the displayed colour
 * value so equal HEX values can still represent distinct editable channels.
 */
export function coser(colores, polys, { eps = 1e-3, minArea = 0.05 } = {}) {
  if (!Array.isArray(colores) || !Array.isArray(polys)) throw new TypeError('Se necesitan una paleta y una colección de polígonos por canal.');
  const channels = colores.map((_, index) => index);
  const regions = polys.map((rings, index) => ({ color: index, poligonos: Array.isArray(rings) ? rings : [] }));
  const map = buildVectorZoneMapFromRegions(regions, channels, { snapEps: Math.max(1e-7, Number(eps) || 1e-3) });
  map.colores = colores.slice();
  map.engine = 'moldlab-core';
  if (Number(minArea) > 0) fundirZonasChicas(map, Number(minArea));
  return map;
}

export function areaAnillo(ring) {
  if (!Array.isArray(ring) || ring.length < 3) return 0;
  const origin = ring[0];
  let signedDoubleArea = 0;
  for (let index = 1; index < ring.length - 1; index++) {
    const a = ring[index];
    const b = ring[index + 1];
    signedDoubleArea += (a[0] - origin[0]) * (b[1] - origin[1])
      - (b[0] - origin[0]) * (a[1] - origin[1]);
  }
  return signedDoubleArea / 2;
}

// Recorre las caras del mapa (cada media frontera deja su color a la izquierda) y arma las zonas con sus agujeros.
export function armarZonas(mapa) {
  if (!mapa || !Array.isArray(mapa.nodos) || !Array.isArray(mapa.fronteras) || !Array.isArray(mapa.colores)) {
    throw new TypeError('El mapa vectorial necesita nodos, fronteras y paleta.');
  }
  // Rebuild faces from the canonical endpoint graph. This avoids carrying stale
  // derived face records after a border, recolour or component merge operation.
  const topology = restoreVectorZoneMap({
    nodos: mapa.nodos,
    fronteras: mapa.fronteras,
    colores: mapa.colores,
    ancho: mapa.ancho,
    alto: mapa.alto,
  });
  mapa.caras = topology.caras;
  mapa.zonas = topology.zonas;
  mapa.inconsistencias = topology.inconsistencias;
  mapa.carasMalas = topology.carasMalas;
  if (!Number.isFinite(mapa.encimados)) mapa.encimados = 0;
  return mapa;
}

// Zonas más chicas que minArea (mm²) pasan al color del vecino con más frontera compartida.
export function fundirZonasChicas(mapa, minArea) {
  const threshold = Math.max(0, Number(minArea) || 0);
  if (!threshold) return armarZonas(mapa);

  const edgeLength = (edge) => {
    let length = 0;
    for (let point = 1; point < edge.pts.length; point++) {
      const a = edge.pts[point - 1];
      const b = edge.pts[point];
      length += Math.hypot(b[0] - a[0], b[1] - a[1]);
    }
    return length;
  };
  const adjacentColour = (zone, edges) => {
    const shared = new Map();
    for (const halfEdge of zone.medias) {
      const edge = edges[Math.floor(halfEdge / 2)];
      if (!edge) continue;
      const neighbour = halfEdge % 2 === 0 ? edge.der : edge.izq;
      if (neighbour === zone.color) continue;
      shared.set(neighbour, (shared.get(neighbour) || 0) + edgeLength(edge));
    }
    let selected = AFUERA;
    let maximum = -1;
    for (const [colour, length] of shared) {
      if (length > maximum) {
        maximum = length;
        selected = colour;
      }
    }
    return selected;
  };

  for (let round = 0; round < 4; round++) {
    armarZonas(mapa);
    const tinyZones = mapa.zonas.filter((zone) => zone.area < threshold);
    if (!tinyZones.length) return mapa;

    const updates = new Map();
    for (const zone of tinyZones) {
      const replacement = adjacentColour(zone, mapa.fronteras);
      if (replacement === zone.color) continue;
      for (const halfEdge of zone.medias) updates.set(halfEdge, replacement);
    }
    if (!updates.size) break;

    const revisedEdges = [];
    mapa.fronteras.forEach((edge, index) => {
      const left = updates.get(index * 2) ?? edge.izq;
      const right = updates.get(index * 2 + 1) ?? edge.der;
      if (left !== right) revisedEdges.push({ ...edge, izq: left, der: right });
    });
    mapa.fronteras = revisedEdges;
  }
  return armarZonas(mapa);
}

// Nuevos colores por zona (juntar colores, quitar alguno): colorDe(zona) → índice en `colores` o AFUERA.
// Las fronteras entre zonas que quedan del mismo color desaparecen; las demás son las mismas líneas (sin rendijas).
export function recolorear(mapa, colourForZone, colours = mapa.colores) {
  const sideColours = new Int32Array(mapa.fronteras.length * 2);
  sideColours.fill(AFUERA);
  for (const zone of mapa.zonas) {
    const colour = colourForZone(zone);
    for (const halfEdge of zone.medias) sideColours[halfEdge] = colour;
  }

  const retainedEdges = [];
  for (let index = 0; index < mapa.fronteras.length; index++) {
    const source = mapa.fronteras[index];
    const leftColour = sideColours[index * 2];
    const rightColour = sideColours[index * 2 + 1];
    if (leftColour === rightColour) continue;
    retainedEdges.push({
      a: source.a,
      b: source.b,
      pts: source.pts,
      izq: leftColour,
      der: rightColour,
    });
  }

  return armarZonas({
    nodos: mapa.nodos,
    fronteras: retainedEdges,
    colores: colours.slice(),
    ancho: mapa.ancho,
    alto: mapa.alto,
  });
}

// Estirar el mapa entero en X y/o Y (escala independiente por eje). Se usa ANTES del borde uniforme, así la franja del borde
// sigue midiendo lo mismo en todos los lados aunque la pieza se estire. Devuelve un mapa nuevo ya armado (no toca el original).
export function estirarMapa(mapa, sx = 1, sy = 1) {
  const scaleX = Number(sx), scaleY = Number(sy);
  if (!(scaleX > 0) || !(scaleY > 0) || !Number.isFinite(scaleX + scaleY)) {
    throw new Error('El estirado necesita factores mayores que cero.');
  }

  const nodes = new Array(mapa.nodos.length);
  for (let index = 0; index < mapa.nodos.length; index++) {
    const [x, y] = mapa.nodos[index];
    nodes[index] = [x * scaleX, y * scaleY];
  }

  const boundaries = [];
  for (const edge of mapa.fronteras) {
    const points = edge.pts.map(([x, y]) => [x * scaleX, y * scaleY]);
    if (edge.a >= 0) {
      points[0] = nodes[edge.a];
      points[points.length - 1] = nodes[edge.b];
    }
    boundaries.push({ ...edge, pts: points });
  }

  return armarZonas({
    nodos: nodes,
    fronteras: boundaries,
    colores: [...mapa.colores],
    ancho: mapa.ancho * scaleX,
    alto: mapa.alto * scaleY,
  });
}

// Borde uniforme: franja pareja de `ancho` mm, del color k, por dentro del contorno EXTERIOR de lo que se imprime
// (la pieza no cambia de tamaño; los agujeros de adentro no llevan borde). Se hace con Manifold y se vuelve a coser.
// hacia: 'afuera' (predefinido) = franja nueva alrededor del contorno exterior; el dibujo no cambia (ni tamaño ni colores).
//        'adentro' = franja por dentro del contorno exterior; la pieza no crece pero el borde tapa la orilla del dibujo.
// Huecos (Josue, 3-nov-2026, opción C): cada hueco GRANDE (le cabe un círculo de `huecos.minimo` después de su marco)
// lleva también su franja: 'afuera' crece hacia dentro del hueco (el dibujo no cambia); 'adentro' tapa la orilla del
// dibujo junto al hueco. Los huecos chicos se quedan sin franja. `dibujo` lleva además los anillos (horarios) de los
// huecos grandes del dibujo original: así el motor 3D sabe dónde va su marco; `huecosChicos` cuenta los que no llevan.
/**
 * Apply a manufacturing border to a shared-boundary vector map.
 *
 * The editor's document layer owns boolean offsets and polygon cleanup. This
 * adapter translates the public PCP options and keeps the worker-facing map
 * contract stable; it deliberately does not maintain a second offset pipeline.
 */
export function bordearMapa(wasm, mapa, ancho, k, hacia = 'afuera', huecos = null) {
  const distance = Number(ancho);
  if (!(distance > 0) || !Number.isFinite(distance) || !Number.isInteger(k) || k < 0) return mapa;
  if (!mapa || !Array.isArray(mapa.nodos) || !Array.isArray(mapa.fronteras)
      || !Array.isArray(mapa.colores) || !Array.isArray(mapa.zonas)) {
    throw new TypeError('Se necesita un mapa vectorial MoldLab válido para generar el borde.');
  }
  if (k >= mapa.colores.length || mapa.zonas.length === 0) return mapa;
  if (!wasm?.CrossSection) throw new TypeError('El runtime geométrico no proporciona CrossSection.');

  // Rebuild derived faces if the map crossed a worker/serialisation boundary.
  const source = restoreVectorZoneMap({
    nodos: mapa.nodos,
    fronteras: mapa.fronteras,
    colores: mapa.colores,
    ancho: mapa.ancho,
    alto: mapa.alto,
    ...(Array.isArray(mapa.caras) ? { caras: mapa.caras } : {}),
    ...(Array.isArray(mapa.zonas) ? { zonas: mapa.zonas } : {}),
    ...(mapa.dibujo ? { dibujo: mapa.dibujo } : {}),
    ...(Number.isFinite(mapa.huecosChicos) ? { huecosChicos: mapa.huecosChicos } : {}),
  });
  const holeOptions = huecos?.activo
    ? { active: true, minimum: Math.max(0, Number(huecos.minimo) || 0) }
    : null;
  const result = borderVectorZoneMap(
    wasm,
    source,
    Math.min(distance, 30),
    k,
    hacia === 'adentro' ? 'inside' : 'outside',
    holeOptions,
  );
  result.engine = 'moldlab-core';
  return result;
}

// Entrega para la 3D actual: por color, { color, area, poligonos } (el mismo formato que regionesDeFormas).
export function regionesDelMapa(map) {
  const accumulated = new Map();
  for (const zone of map.zonas) {
    let entry = accumulated.get(zone.color);
    if (!entry) {
      entry = { area: 0, poligonos: [] };
      accumulated.set(zone.color, entry);
    }
    entry.area += zone.area;
    entry.poligonos.push(...zone.anillos);
  }
  return map.colores.map((color, index) => {
    const entry = accumulated.get(index) || { area: 0, poligonos: [] };
    return { color, area: entry.area, poligonos: entry.poligonos };
  });
}

// Revisión con números (Manifold): suma de áreas, unión, encimados y rendijas (huecos que no son agujeros del dibujo).
/**
 * Geometric diagnostics for a vector map.
 *
 * The report compares the sum of independently printable colour zones with
 * their boolean union, then distinguishes intentional enclosed void faces
 * from additional voids in the resulting silhouette. The edge graph is also
 * checked independently so malformed worker data is not hidden by Manifold.
 */
export function revisarMapa(wasm, mapa) {
  if (!mapa || !Array.isArray(mapa.zonas) || !Array.isArray(mapa.fronteras)
      || !Array.isArray(mapa.nodos)) {
    throw new TypeError('El mapa que se quiere revisar no tiene una topología válida.');
  }
  if (!wasm?.CrossSection) throw new TypeError('El runtime geométrico no proporciona CrossSection.');

  const handles = [];
  const keep = (value) => {
    if (value && typeof value.delete === 'function') handles.push(value);
    return value;
  };
  const tolerance = 1e-8;
  let suma = 0;
  let unionSection = null;
  let erroresGeometricos = 0;
  let aristasDegeneradas = 0;
  let extremosAbiertos = 0;

  try {
    const grado = new Uint32Array(mapa.nodos.length);
    for (const edge of mapa.fronteras) {
      const a = Number(edge?.a), b = Number(edge?.b);
      const validIds = Number.isInteger(a) && Number.isInteger(b)
        && a >= 0 && b >= 0 && a < mapa.nodos.length && b < mapa.nodos.length;
      if (!validIds) { aristasDegeneradas += 1; continue; }
      if (a === b) aristasDegeneradas += 1;
      grado[a] += 1;
      grado[b] += 1;
      const pa = mapa.nodos[a], pb = mapa.nodos[b];
      if (!Array.isArray(pa) || !Array.isArray(pb)
          || !Number.isFinite(Number(pa[0])) || !Number.isFinite(Number(pa[1]))
          || !Number.isFinite(Number(pb[0])) || !Number.isFinite(Number(pb[1]))) {
        aristasDegeneradas += 1;
      } else if (Math.hypot(Number(pa[0]) - Number(pb[0]), Number(pa[1]) - Number(pb[1])) <= tolerance) {
        aristasDegeneradas += 1;
      }
      if (edge.izq === edge.der) erroresGeometricos += 1;
    }
    for (const degree of grado) if (degree === 1) extremosAbiertos += 1;
    erroresGeometricos += extremosAbiertos;

    const validSections = [];
    for (const zone of mapa.zonas) {
      if (!Array.isArray(zone?.anillos) || !zone.anillos.length) {
        erroresGeometricos += 1;
        continue;
      }
      const section = keep(new wasm.CrossSection(zone.anillos, 'Positive'));
      if (!section || section.isEmpty()) continue;
      const area = Number(section.area());
      if (!Number.isFinite(area) || area < -tolerance) {
        erroresGeometricos += 1;
        continue;
      }
      if (area <= tolerance) continue;
      suma += area;
      validSections.push(section);
    }

    if (!validSections.length) {
      return {
        suma: 0, union: 0, silueta: 0, encimados: 0, rendijas: 0, nRendijas: 0,
        inconsistencias: Number(mapa.inconsistencias) || 0,
        erroresGeometricos, aristasDegeneradas, extremosAbiertos,
      };
    }

    unionSection = validSections.length === 1
      ? keep(validSections[0].clone())
      : keep(wasm.CrossSection.union(validSections));
    const union = Math.max(0, Number(unionSection.area()) || 0);
    let silueta = 0;
    let areaHuecos = 0;
    let numeroHuecos = 0;
    for (const ring of unionSection.toPolygons()) {
      const signed = areaAnillo(ring);
      if (signed > tolerance) silueta += signed;
      else if (signed < -tolerance) { areaHuecos -= signed; numeroHuecos += 1; }
    }

    // Positive bounded faces labelled as outside are intentional holes in the
    // drawing. The unbounded exterior face has negative winding and is excluded.
    const caras = Array.isArray(mapa.caras) ? mapa.caras : [];
    const huecosDelDibujo = caras.filter((face) => face?.color === AFUERA && Number(face.area) > tolerance);
    const areaHuecosDelDibujo = huecosDelDibujo.reduce((sum, face) => sum + Number(face.area), 0);
    const rendijas = Math.max(0, areaHuecos - areaHuecosDelDibujo);
    const nRendijas = Math.max(0, numeroHuecos - huecosDelDibujo.length);

    return {
      suma,
      union,
      silueta,
      encimados: Math.max(0, suma - union),
      rendijas,
      nRendijas,
      inconsistencias: (Number(mapa.inconsistencias) || 0) + erroresGeometricos,
      erroresGeometricos,
      aristasDegeneradas,
      extremosAbiertos,
    };
  } finally {
    for (let index = handles.length - 1; index >= 0; index -= 1) {
      try { handles[index].delete(); } catch { /* release every WASM handle independently */ }
    }
  }
}


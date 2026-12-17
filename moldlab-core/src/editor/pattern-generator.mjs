// PCP / MoldLab Core — motor geométrico paramétrico independiente.
// La escena se describe como primitivas métricas y se evalúa en una retícula de distancia
// firmada. Los contornos se reconstruyen a partir de cruces orientados de la retícula.
// Contrato público estable: generar(), contornoBola(), elementosDeGenerador(), rng(), alAzar().
import { letrasTexto } from './design-text.mjs?build=2.1.0';

export const GROSOR_MIN = 1.5;
export const PASO = 0.2;
export const NOMBRE_MIN = 8;
export const COLORES_GEN = Object.freeze({ fondo: '#c62828', figura: '#ffffff', figura2: '#9fd3f5', patron: '#8e1b1b', borde: null, nombre: '#ffd54f' });

// PCP product preset: values are stored as field records so each group can be
// reviewed and versioned independently from the pattern-generation algorithms.
const DEFAULT_PATTERN_FIELDS = Object.freeze([
  ['gen', 'copo'], ['semilla', 12345],
  ['estilo', 'clasico'], ['ramas', 6], ['ramitas', 3], ['largo', 35],
  ['ang', 60], ['red', 1.5], ['centro', 'hex'], ['punta', 'redonda'],
  ['anillos', 3],
  ['festilo', 'mezcla'], ['fcant', 4], ['famp', 5], ['fpicos', 6],
  ['gros', 2.5], ['dos', false], ['giro', 0], ['escala', 80], ['tocar', false],
  ['marco', true], ['tam', 90], ['forma', 'circulo'], ['pauto', true],
  ['puntasE', 5], ['interior', 50], ['redE', 3], ['modo', 'relieve'], ['aro', 0], ['tapa', false],
  ['fondo', 'no'], ['fesc', 12], ['fgros', 1.6],
  ['nombre', ''], ['npos', 'centro'], ['ntam', 9], ['nfondo', 'cinta'],
  ['ncinta', 1.5], ['nx', 0], ['ny', 0],
]);
export const PREDEFINIDO = Object.freeze(Object.fromEntries(DEFAULT_PATTERN_FIELDS));

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const finite = (v, fallback) => Number.isFinite(Number(v)) ? Number(v) : fallback;
const TAU = Math.PI * 2;
const point = (r, a, x = 0, y = 0) => [x + r * Math.cos(a), y + r * Math.sin(a)];
const rotatePoint = ([x, y], a, ox = 0, oy = 0) => [ox + x * Math.cos(a) - y * Math.sin(a), oy + x * Math.sin(a) + y * Math.cos(a)];

export const nuevoGenerador = (cambios = {}) => ({ ...PREDEFINIDO, ...cambios });

// PRNG xorshift32 con semilla normalizada; la salida es repetible y no depende del navegador.
export function rng(seed) {
  let state = (Number(seed) | 0) || 0x6d2b79f5;
  return () => {
    state ^= state << 13; state ^= state >>> 17; state ^= state << 5;
    return (state >>> 0) / 4294967296;
  };
}

export function alAzar(gen, random = Math.random) {
  const choose = (items) => items[Math.floor(clamp(random(), 0, 0.999999999) * items.length)];
  const seed = 1 + Math.floor(clamp(random(), 0, 0.999999999) * 99999);
  if (gen.gen === 'mandala') return { ...gen, semilla: seed, ramas: choose([6, 8, 8, 10, 12, 12, 16]), anillos: 2 + Math.floor(random() * 4), gros: +(1.6 + random() * 1.4).toFixed(1), giro: 0 };
  if (gen.gen === 'franjas') return { ...gen, semilla: seed, festilo: choose(['mezcla', 'mezcla', 'ondas', 'zigzag', 'puntos', 'rayas', 'diagonal', 'nieve']), fcant: 2 + Math.floor(random() * 4), famp: +(2 + random() * 8).toFixed(1), fpicos: 4 + Math.floor(random() * 6), gros: +(1.8 + random() * 1.8).toFixed(1), giro: 0 };
  if (gen.gen !== 'copo') return { ...gen, semilla: seed };
  return { ...gen, semilla: seed, estilo: choose(['clasico', 'helecho', 'placa', 'estrella']), ramas: choose([6, 6, 6, 8, 5, 12]), ramitas: 1 + Math.floor(random() * 5), largo: 15 + Math.floor(random() * 40), ang: 40 + Math.floor(random() * 30), gros: +(1.8 + random() * 2).toFixed(1), red: +(random() * 3).toFixed(1), centro: choose(['hex', 'circulo', 'estrella', 'anillo', 'no']), punta: choose(['redonda', 'rombo', 'placa', 'flecha']) };
}

// ---------- contorno físico de la pieza
function formaBase(P) {
  const radius = Math.max(1, finite(P.tam, PREDEFINIDO.tam) / 2);
  if (P.forma === 'estrella') {
    const count = clamp(Math.round(P.pauto ? P.ramas : P.puntasE), 3, 24);
    const inner = radius * clamp(finite(P.interior, 50), 10, 95) / 100;
    const corners = Array.from({ length: count * 2 }, (_, i) => point(i % 2 ? inner : radius, -Math.PI / 2 + i * Math.PI / count));
    return softenVertices(corners, finite(P.redE, 0));
  }
  if (P.forma === 'gota') {
    // Silueta de gota: arco superior amplio y punta inferior suavizada por una curva cuadrática.
    const r = radius * 0.66, cy = -radius + r, pts = [];
    for (let i = 0; i <= 56; i++) { const a = Math.PI * 0.16 + (Math.PI * 1.68 * i) / 56; pts.push(point(r, a, 0, cy)); }
    const right = pts[0], left = pts[pts.length - 1];
    const bottom = [0, radius];
    for (let i = 1; i <= 18; i++) { const t = i / 19, u = 1 - t; pts.push([u * u * left[0] + 2 * u * t * bottom[0] + t * t * right[0], u * u * left[1] + 2 * u * t * bottom[1] + t * t * right[1]]); }
    return pts;
  }
  return Array.from({ length: 96 }, (_, i) => point(radius, i * TAU / 96));
}

export function contornoBola(input) { return formaBase({ ...PREDEFINIDO, ...input }); }

function centroForma(P) {
  if (P.marco && P.forma === 'gota') {
    const r = (finite(P.tam, 90) / 2) * 0.66;
    return { cy: -finite(P.tam, 90) / 2 + r, radio: r };
  }
  return { cy: 0, radio: finite(P.tam, 90) / 2 };
}

// ---------- escena vectorial local
class EscenaPatron {
  constructor() { this.layers = new Map(); this.stack = []; this.transform = { x: 0, y: 0, a: 0, sx: 1, sy: 1 }; }
  layer(slot, suffix = '') {
    const key = suffix ? `${slot}-${suffix}` : slot;
    if (!this.layers.has(key)) this.layers.set(key, { nombre: key, color: slot, shapes: [], cuts: [] });
    return this.layers.get(key);
  }
  select(target) { this.target = target; }
  push() { this.stack.push({ ...this.transform }); }
  pop() { this.transform = this.stack.pop() || { x: 0, y: 0, a: 0, sx: 1, sy: 1 }; }
  move(x, y) { this.transform.x += x * this.transform.sx * Math.cos(this.transform.a) - y * this.transform.sy * Math.sin(this.transform.a); this.transform.y += x * this.transform.sx * Math.sin(this.transform.a) + y * this.transform.sy * Math.cos(this.transform.a); }
  turn(a) { this.transform.a += a; }
  mirror(sx, sy) { this.transform.sx *= sx; this.transform.sy *= sy; }
  map(p) { return rotatePoint([p[0] * this.transform.sx, p[1] * this.transform.sy], this.transform.a, this.transform.x, this.transform.y); }
  segment(a, b, width, target = this.target) { if (target) target.shapes.push({ type: 'capsule', a: this.map(a), b: this.map(b), radius: Math.max(0, width / 2) }); }
  polyline(points, width, target = this.target, closed = false) {
    if (!target || points.length < 2) return;
    for (let i = 1; i < points.length; i++) this.segment(points[i - 1], points[i], width, target);
    if (closed) this.segment(points[points.length - 1], points[0], width, target);
  }
  polygon(points, target = this.target, stroke = 0) {
    if (!target || points.length < 3) return;
    target.shapes.push({ type: 'polygon', points: points.map((p) => this.map(p)), radius: Math.max(0, stroke / 2) });
  }
  disk(center, radius, target = this.target) {
    if (!target) return;
    const c = this.map(center); target.shapes.push({ type: 'disk', center: c, radius: Math.max(0, radius * Math.max(Math.abs(this.transform.sx), Math.abs(this.transform.sy))) });
  }
  cutPolyline(points, width, target = this.target) {
    if (!target) return;
    const stash = target.shapes; target.shapes = target.cuts; this.polyline(points, width, target); target.shapes = stash;
  }
}

const poly = (cx, cy, r, sides, rotation = 0) => Array.from({ length: sides }, (_, i) => point(r, rotation + (i * TAU) / sides, cx, cy));
function softenVertices(vertices, radius) {
  if (!(radius > 0) || vertices.length < 3) return vertices;
  const rounded = [];
  for (let i = 0; i < vertices.length; i++) {
    const previous = vertices[(i + vertices.length - 1) % vertices.length], current = vertices[i], next = vertices[(i + 1) % vertices.length];
    const a = Math.hypot(previous[0] - current[0], previous[1] - current[1]);
    const b = Math.hypot(next[0] - current[0], next[1] - current[1]);
    const cut = Math.min(radius, a * 0.32, b * 0.32);
    if (cut < 1e-4) { rounded.push(current); continue; }
    const start = [current[0] + (previous[0] - current[0]) * cut / a, current[1] + (previous[1] - current[1]) * cut / a];
    const end = [current[0] + (next[0] - current[0]) * cut / b, current[1] + (next[1] - current[1]) * cut / b];
    for (let j = 0; j <= 5; j++) { const t = j / 5, u = 1 - t; rounded.push([u * u * start[0] + 2 * u * t * current[0] + t * t * end[0], u * u * start[1] + 2 * u * t * current[1] + t * t * end[1]]); }
  }
  return rounded;
}
const sampleArc = (cx, cy, radius, a0, a1, n = 48) => Array.from({ length: n + 1 }, (_, i) => point(radius, a0 + ((a1 - a0) * i) / n, cx, cy));

function snowflake(scene, P, radius) {
  const main = scene.layer('figura'); scene.select(main);
  const arms = clamp(Math.round(P.ramas), 3, 16), baseAngle = (finite(P.ang, 60) * Math.PI) / 180;
  const width = Math.max(GROSOR_MIN, P.gros), length = radius * clamp(P.largo, 5, 90) / 100;
  if (P.estilo === 'placa') scene.polygon(poly(0, 0, radius * 0.42, arms, -Math.PI / 2), main, width);
  for (let arm = 0; arm < arms; arm++) {
    const angle = -Math.PI / 2 + (arm * TAU) / arms;
    const endpoint = point(radius, angle);
    scene.segment([0, 0], endpoint, width, main);
    if (P.estilo === 'placa') {
      const slot = point(radius * 0.25, angle + Math.PI / arms);
      scene.disk(slot, width * 0.8, main);
    }
    const branchCount = P.estilo === 'helecho' ? Math.min(9, 3 + Math.round(P.ramitas * 1.6)) : Math.min(6, Math.round(P.ramitas));
    for (let b = 0; b < branchCount; b++) {
      const t = P.estilo === 'placa' ? 0.58 + 0.27 * (b / Math.max(1, branchCount - 1)) : 0.22 + 0.66 * ((b + 1) / (branchCount + 1));
      const origin = point(radius * t, angle);
      if (finite(P.red, 0) > 0) scene.disk(origin, Math.min(1.8, finite(P.red, 0)) * 0.45, main);
      const len = length * (1 - 0.46 * t) * (P.estilo === 'helecho' ? 0.84 : 1);
      const sideAngle = P.estilo === 'helecho' ? baseAngle * 0.75 : baseAngle;
      for (const sign of P.estilo === 'helecho' ? [-1] : [-1, 1]) {
        const tip = [origin[0] + len * Math.cos(angle + sign * sideAngle), origin[1] + len * Math.sin(angle + sign * sideAngle)];
        scene.segment(origin, tip, width, main);
        if (P.estilo === 'estrella' && b === branchCount - 1) scene.disk(tip, width * 0.85, main);
      }
    }
    const tipRadius = Math.max(width * 1.3, radius * 0.055);
    if (P.punta === 'rombo') scene.polygon([point(tipRadius, angle, endpoint[0], endpoint[1]), point(tipRadius * 0.55, angle + Math.PI / 2, endpoint[0], endpoint[1]), point(tipRadius, angle + Math.PI, endpoint[0], endpoint[1]), point(tipRadius * 0.55, angle - Math.PI / 2, endpoint[0], endpoint[1])], main, width * 0.6);
    else if (P.punta === 'placa') scene.polygon(poly(endpoint[0], endpoint[1], tipRadius, 6, angle), main, width * 0.5);
    else if (P.punta === 'flecha') scene.polyline([point(tipRadius, angle + Math.PI * 0.8, endpoint[0], endpoint[1]), endpoint, point(tipRadius, angle - Math.PI * 0.8, endpoint[0], endpoint[1])], width, main);
  }
  if (P.estilo === 'placa') {
    const centerCut = poly(0, 0, radius * 0.28, arms, -Math.PI / 2);
    scene.cutPolyline(centerCut, width * 0.8, main);
  }
  if (P.centro !== 'no') {
    const centerLayer = P.dos ? scene.layer('figura2') : scene.layer('figura', 'centro');
    scene.select(centerLayer);
    const cr = radius * (P.estilo === 'placa' ? 0.105 : 0.15) + width;
    if (P.centro === 'circulo') scene.disk([0, 0], cr, centerLayer);
    else if (P.centro === 'hex') scene.polygon(poly(0, 0, cr, 6, -Math.PI / 2), centerLayer, width);
    else if (P.centro === 'estrella') scene.polygon(Array.from({ length: arms * 2 }, (_, i) => point(cr * (i % 2 ? 0.52 : 1.12), (i * Math.PI) / arms - Math.PI / 2)), centerLayer, width);
    else if (P.centro === 'anillo') scene.polyline(sampleArc(0, 0, cr, 0, TAU, 60), width * 1.4, centerLayer, true);
  }
}

function mandala(scene, P, radius, random) {
  const main = scene.layer('figura'); scene.select(main);
  const petals = clamp(Math.round(P.ramas), 4, 24), rings = clamp(Math.round(P.anillos), 1, 8), core = radius * 0.13;
  const weights = Array.from({ length: rings }, () => 0.65 + random());
  const total = weights.reduce((sum, v) => sum + v, 0);
  let inner = core + P.gros * 0.55;
  const motifNames = ['leaf', 'drop', 'arc', 'diamond', 'spike', 'double'];
  for (let index = 0; index < rings; index++) {
    const band = (radius - core - P.gros * 0.5) * weights[index] / total;
    const count = index > 0 && random() < 0.35 ? petals * 2 : petals;
    const offset = index % 2 ? Math.PI / count : 0;
    const kind = motifNames[Math.floor(random() * motifNames.length)];
    const length = Math.max(2, band * 0.92), mid = inner + band * 0.5;
    if (index > 0) scene.polyline(sampleArc(0, 0, inner, 0, TAU, Math.max(48, count * 8)), P.gros, main, true);
    for (let i = 0; i < count; i++) {
      const a = (i * TAU) / count + offset - Math.PI / 2;
      const radial = (r, tangent = 0) => [r * Math.cos(a) - tangent * Math.sin(a), r * Math.sin(a) + tangent * Math.cos(a)];
      const half = Math.min((mid * Math.PI) / count * 0.72, length * 0.42);
      if (kind === 'leaf' || kind === 'double') {
        const pts = [radial(inner), radial(mid, half), radial(inner + band, 0), radial(mid, -half)];
        scene.polygon(pts, main, P.gros);
        if (kind === 'double') scene.disk(radial(mid), P.gros * 0.9, main);
      } else if (kind === 'drop') scene.disk(radial(mid), Math.max(half * 0.58, P.gros), main);
      else if (kind === 'arc') scene.polyline(sampleArc(0, 0, mid, a - 0.42, a + 0.42, 14), P.gros, main);
      else if (kind === 'diamond') scene.polygon([radial(inner), radial(mid, half), radial(inner + band, 0), radial(mid, -half)], main, P.gros);
      else scene.polygon([radial(inner, -half), radial(inner + band, 0), radial(inner, half)], main, P.gros);
    }
    inner += band;
  }
  const center = P.dos ? scene.layer('figura2') : main;
  scene.disk([0, 0], core, center);
  if (P.dos) scene.disk([0, 0], core * 0.34, scene.layer('figura', 'centro'));
}

function stripePattern(scene, P, radius, random) {
  const first = scene.layer('figura'), second = P.dos ? scene.layer('figura2') : first;
  const count = clamp(Math.round(P.fcant), 1, 12), wave = Math.max(0, finite(P.famp, 5)), periods = clamp(Math.round(P.fpicos), 2, 20);
  const spacing = (radius * 2) / periods, width = P.gros;
  const yLine = (x, y) => y + (wave / 2) * Math.sin(((x + radius) / spacing) * TAU);
  const sampleCount = Math.max(32, periods * 16);
  const makeWave = (y) => Array.from({ length: sampleCount + 1 }, (_, i) => { const x = -radius - spacing + ((radius * 2 + spacing * 2) * i) / sampleCount; return [x, yLine(x, y)]; });
  const style = P.festilo;
  if (style === 'diagonal') {
    const step = (radius * 2) / (count * 2 + 1);
    for (let j = -count * 3; j <= count * 3; j++) {
      const target = P.dos && j % 2 ? second : first;
      const points = Array.from({ length: 70 }, (_, i) => { const y = -radius + (2 * radius * i) / 69; return [j * step + y * 0.35 + wave * Math.sin((y / radius) * Math.PI), y]; });
      scene.polyline(points, width, target);
    }
    return;
  }
  if (style === 'nieve') {
    const edge = -radius + 2 * radius * (0.25 + 0.08 * (count - 1)), boundary = makeWave(edge);
    scene.polygon([[-radius * 1.5, -radius - 2], ...boundary, [radius * 1.5, -radius - 2]], first);
    if (P.dos) scene.polygon([[-radius * 1.5, radius + 2], ...boundary.map(([x, y]) => [x, y + width * 1.5]), [radius * 1.5, radius + 2]], second);
    return;
  }
  const variants = ['zigzag', 'puntos', 'rayas', 'ondas'];
  for (let i = 0; i < count; i++) {
    const y = -radius + (2 * radius * (i + 1)) / (count + 1), target = P.dos && i % 2 ? second : first;
    const mode = style === 'mezcla' ? variants[Math.floor(random() * variants.length)] : style;
    if (mode === 'puntos') {
      for (let x = -radius + spacing * 0.5; x < radius; x += spacing) scene.disk([x, y], Math.max(width * 1.2, 1), target);
    } else if (mode === 'rayas') scene.segment([-radius - 2, y], [radius + 2, y], width * 1.6, target);
    else if (mode === 'zigzag') {
      const points = Array.from({ length: periods * 2 + 4 }, (_, j) => [-radius - spacing + (j * spacing) / 2, y + (j % 2 ? wave / 2 : -wave / 2)]);
      scene.polyline(points, width, target);
    } else scene.polyline(makeWave(y), width, target);
  }
}

function backgroundGeometry(scene, P, radius) {
  const layer = scene.layer('patron'); scene.select(layer);
  if (P.fondo === 'panal') {
    const side = Math.max(2, P.fesc / 2), dx = side * Math.sqrt(3), dy = side * 1.5;
    const rows = Math.ceil(radius / dy) + 2, cols = Math.ceil(radius / dx) + 2;
    for (let row = -rows; row <= rows; row++) for (let col = -cols; col <= cols; col++) {
      const cx = col * dx + (Math.abs(row) % 2 ? dx / 2 : 0), cy = row * dy;
      if (Math.hypot(cx, cy) <= radius + side * 2) scene.polyline(poly(cx, cy, side, 6, Math.PI / 6), P.fgros, layer, true);
    }
  } else if (P.fondo === 'espiro') {
    const random = rng(P.semilla * 13 + 19), p = 5 + Math.floor(random() * 9), q = 2 + Math.floor(random() * (p - 3));
    const ratio = q / p, offset = ratio * (0.55 + random() * 0.45), scale = radius * 0.97 / (1 - ratio + offset), samples = 240 * q;
    const path = Array.from({ length: samples + 1 }, (_, i) => {
      const t = (i / samples) * TAU * q;
      return [((1 - ratio) * Math.cos(t) + offset * Math.cos(((1 - ratio) / ratio) * t)) * scale, ((1 - ratio) * Math.sin(t) - offset * Math.sin(((1 - ratio) / ratio) * t)) * scale];
    });
    scene.polyline(path, P.fgros, layer);
  }
  return layer;
}

function gyroidSample(x, y, z) {
  const sine = [Math.sin(x), Math.sin(y), Math.sin(z)];
  const cosine = [Math.cos(x), Math.cos(y), Math.cos(z)];
  return sine[0] * cosine[1] + sine[1] * cosine[2] + sine[2] * cosine[0];
}

function backgroundField(P, radius) {
  const random = rng(P.semilla * 7 + 31), halfWidth = P.fgros / 2, scale = TAU / Math.max(1, P.fesc), phase = random() * 8;
  if (P.fondo === 'giroide') {
    const tilt = random() * Math.PI, stretch = 0.5 + random() * 0.6, c = Math.cos(tilt), s = Math.sin(tilt);
    const surface = (x, y) => {
      const X = scale * (c * x - s * y), baseY = scale * (s * x + c * y), Y = baseY * stretch, Z = baseY * Math.sqrt(1 - stretch * stretch) + phase;
      return gyroidSample(X, Y, Z);
    };
    return (x, y) => {
      const value = surface(x, y), h = 0.025;
      const gx = (surface(x + h, y) - surface(x - h, y)) / (2 * h), gy = (surface(x, y + h) - surface(x, y - h)) / (2 * h);
      return Math.abs(value) / Math.max(1e-6, Math.hypot(gx, gy)) - halfWidth;
    };
  }
  const wanted = clamp(Math.round((Math.PI * radius * radius) / Math.max(16, P.fesc * P.fesc)), 8, 180);
  const sites = Array.from({ length: wanted }, () => { const a = random() * TAU, r = Math.sqrt(random()) * radius * 1.04; return [r * Math.cos(a), r * Math.sin(a)]; });
  return (x, y) => {
    let nearest = Infinity, second = Infinity, firstSite = null, secondSite = null;
    for (const site of sites) {
      const d = (site[0] - x) ** 2 + (site[1] - y) ** 2;
      if (d < nearest) { second = nearest; secondSite = firstSite; nearest = d; firstSite = site; }
      else if (d < second) { second = d; secondSite = site; }
    }
    return (second - nearest) / Math.max(1e-6, 2 * Math.hypot(firstSite[0] - secondSite[0], firstSite[1] - secondSite[1])) - halfWidth;
  };
}

// ---------- distancia firmada en retícula
const OUTSIDE = 1e5;
function boundsFromShapes(layers, fallbackRadius = 0) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const include = (x, y, r = 0) => { x0 = Math.min(x0, x - r); y0 = Math.min(y0, y - r); x1 = Math.max(x1, x + r); y1 = Math.max(y1, y + r); };
  for (const layer of layers) for (const shape of [...layer.shapes, ...layer.cuts]) {
    if (shape.type === 'disk') include(shape.center[0], shape.center[1], shape.radius);
    else if (shape.type === 'capsule') { include(...shape.a, shape.radius); include(...shape.b, shape.radius); }
    else for (const p of shape.points) include(p[0], p[1], shape.radius || 0);
  }
  if (!Number.isFinite(x0) && fallbackRadius > 0) { x0 = -fallbackRadius; x1 = fallbackRadius; y0 = -fallbackRadius; y1 = fallbackRadius; }
  if (!Number.isFinite(x0)) return null;
  return { x0, y0, x1, y1 };
}

function pointSegmentDistance(x, y, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1], len = dx * dx + dy * dy;
  const t = len ? clamp(((x - a[0]) * dx + (y - a[1]) * dy) / len, 0, 1) : 0;
  return Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy);
}

function polygonDistance(points, x, y) {
  let nearest = Infinity, inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const a = points[j], b = points[i];
    nearest = Math.min(nearest, pointSegmentDistance(x, y, a, b));
    if ((a[1] > y) !== (b[1] > y) && x < a[0] + ((y - a[1]) * (b[0] - a[0])) / (b[1] - a[1])) inside = !inside;
  }
  return inside ? -nearest : nearest;
}

function primitiveDistance(shape, x, y) {
  if (shape.type === 'disk') return Math.hypot(x - shape.center[0], y - shape.center[1]) - shape.radius;
  if (shape.type === 'capsule') return pointSegmentDistance(x, y, shape.a, shape.b) - shape.radius;
  return polygonDistance(shape.points, x, y) - (shape.radius || 0);
}

class Reticula {
  constructor(box, step) {
    this.step = step; this.x0 = box.x0; this.y0 = box.y0;
    this.width = Math.ceil((box.x1 - box.x0) / step) + 1; this.height = Math.ceil((box.y1 - box.y0) / step) + 1;
    if (this.width * this.height > 4_000_000) throw new RangeError('El patrón supera el límite geométrico de cálculo.');
    this.data = new Float32Array(this.width * this.height).fill(OUTSIDE);
  }
  at(i, j) { return j * this.width + i; }
  coordinates(i, j) { return [this.x0 + i * this.step, this.y0 + j * this.step]; }
  visit(box, callback) {
    const s = this.step;
    const left = clamp(Math.floor((box.x0 - this.x0) / s), 0, this.width - 1), right = clamp(Math.ceil((box.x1 - this.x0) / s), 0, this.width - 1);
    const top = clamp(Math.floor((box.y0 - this.y0) / s), 0, this.height - 1), bottom = clamp(Math.ceil((box.y1 - this.y0) / s), 0, this.height - 1);
    for (let j = top; j <= bottom; j++) for (let i = left; i <= right; i++) { const [x, y] = this.coordinates(i, j); callback(this.at(i, j), x, y); }
  }
  unionPrimitive(shape) {
    let box;
    if (shape.type === 'disk') box = { x0: shape.center[0] - shape.radius, y0: shape.center[1] - shape.radius, x1: shape.center[0] + shape.radius, y1: shape.center[1] + shape.radius };
    else if (shape.type === 'capsule') box = { x0: Math.min(shape.a[0], shape.b[0]) - shape.radius, y0: Math.min(shape.a[1], shape.b[1]) - shape.radius, x1: Math.max(shape.a[0], shape.b[0]) + shape.radius, y1: Math.max(shape.a[1], shape.b[1]) + shape.radius };
    else {
      const xs = shape.points.map((p) => p[0]), ys = shape.points.map((p) => p[1]);
      box = { x0: Math.min(...xs) - shape.radius, y0: Math.min(...ys) - shape.radius, x1: Math.max(...xs) + shape.radius, y1: Math.max(...ys) + shape.radius };
    }
    this.visit(box, (index, x, y) => { const d = primitiveDistance(shape, x, y); if (d < this.data[index]) this.data[index] = d; });
  }
  unionFunction(fn) { this.visit({ x0: this.x0, y0: this.y0, x1: this.x0 + (this.width - 1) * this.step, y1: this.y0 + (this.height - 1) * this.step }, (index, x, y) => { const d = fn(x, y); if (d < this.data[index]) this.data[index] = d; }); }
  unionMask(mask) { for (let i = 0; i < this.data.length; i++) this.data[i] = Math.max(this.data[i], mask.data[i]); }
  subtract(other) { for (let i = 0; i < this.data.length; i++) this.data[i] = Math.max(this.data[i], -other.data[i]); }
}

function rasterLayer(layer, box, step) {
  const field = new Reticula(box, step);
  for (const shape of layer.shapes) field.unionPrimitive(shape);
  if (layer.cuts.length) {
    const cut = new Reticula(box, step);
    for (const shape of layer.cuts) cut.unionPrimitive(shape);
    field.subtract(cut);
  }
  return field;
}

function polygonField(points, box, step) {
  const field = new Reticula(box, step);
  field.unionPrimitive({ type: 'polygon', points, radius: 0 });
  return field;
}

function signedArea(ring) {
  let sum = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) sum += ring[j][0] * ring[i][1] - ring[i][0] * ring[j][1];
  return sum / 2;
}

// Cruces interpolados sobre celdas cuadradas y segmentos con orientación coherente.
function extractContours(field) {
  const { width: w, height: h, data, step, x0, y0 } = field;
  const segments = [];
  const edgePoint = (i, j, edge, values) => {
    const pairs = [[0, 1], [1, 2], [3, 2], [0, 3]];
    const [a, b] = pairs[edge], corners = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]];
    const t = clamp(values[a] / (values[a] - values[b]), 0, 1), pa = corners[a], pb = corners[b];
    return [x0 + (pa[0] + (pb[0] - pa[0]) * t) * step, y0 + (pa[1] + (pb[1] - pa[1]) * t) * step];
  };
  const sample = (x, y) => {
    const gx = clamp((x - x0) / step, 0, w - 1.000001), gy = clamp((y - y0) / step, 0, h - 1.000001);
    const i = Math.floor(gx), j = Math.floor(gy), tx = gx - i, ty = gy - j;
    const a = data[j * w + i], b = data[j * w + i + 1], c = data[(j + 1) * w + i + 1], d = data[(j + 1) * w + i];
    return (a * (1 - tx) + b * tx) * (1 - ty) + (d * (1 - tx) + c * tx) * ty;
  };
  const orient = (a, b) => {
    const dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy) || 1;
    const eps = step * 0.22, mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
    return sample(mx - (dy / len) * eps, my + (dx / len) * eps) < 0 ? [a, b] : [b, a];
  };
  for (let j = 0; j < h - 1; j++) for (let i = 0; i < w - 1; i++) {
    const ids = [j * w + i, j * w + i + 1, (j + 1) * w + i + 1, (j + 1) * w + i];
    const values = ids.map((id) => data[id]), inside = values.map((v) => v < 0);
    const crossed = [];
    for (let edge = 0; edge < 4; edge++) if (inside[edge] !== inside[(edge + 1) % 4]) crossed.push(edge);
    if (crossed.length === 2) segments.push(orient(edgePoint(i, j, crossed[0], values), edgePoint(i, j, crossed[1], values)));
    else if (crossed.length === 4) {
      const centerInside = (values[0] + values[1] + values[2] + values[3]) / 4 < 0;
      const pairs = centerInside === inside[0] ? [[0, 1], [2, 3]] : [[3, 0], [1, 2]];
      for (const [a, b] of pairs) segments.push(orient(edgePoint(i, j, a, values), edgePoint(i, j, b, values)));
    }
  }
  const pointKey = (p) => `${Math.round(p[0] * 100000)}:${Math.round(p[1] * 100000)}`;
  const outgoing = new Map();
  for (let i = 0; i < segments.length; i++) {
    const key = pointKey(segments[i][0]);
    if (!outgoing.has(key)) outgoing.set(key, []);
    outgoing.get(key).push(i);
  }
  const used = new Uint8Array(segments.length), rings = [];
  for (let seed = 0; seed < segments.length; seed++) {
    if (used[seed]) continue;
    const ring = [], first = segments[seed][0]; let current = seed, guard = 0;
    while (current != null && !used[current] && guard++ <= segments.length + 2) {
      used[current] = 1; const [a, b] = segments[current];
      if (!ring.length) ring.push(a);
      ring.push(b);
      if (pointKey(b) === pointKey(first)) break;
      const candidates = outgoing.get(pointKey(b)) || [];
      current = candidates.find((candidate) => !used[candidate]);
    }
    if (ring.length >= 4 && pointKey(ring[0]) === pointKey(ring[ring.length - 1])) {
      ring.pop();
      const clean = simplifyRing(ring, step * 0.35);
      if (clean.length >= 3 && Math.abs(signedArea(clean)) > step * step * 0.6) rings.push(clean);
    }
  }
  return rings;
}

function simplifyRing(points, tolerance) {
  if (points.length < 8) return points;
  let far = 1, max = 0;
  for (let i = 1; i < points.length; i++) { const d = (points[i][0] - points[0][0]) ** 2 + (points[i][1] - points[0][1]) ** 2; if (d > max) { max = d; far = i; } }
  const keep = new Uint8Array(points.length); keep[0] = 1; keep[far] = 1;
  const reduce = (start, end) => {
    const queue = [[start, end]];
    while (queue.length) {
      const [a, b] = queue.pop(), A = points[a % points.length], B = points[b % points.length], dx = B[0] - A[0], dy = B[1] - A[1], length = Math.hypot(dx, dy) || 1;
      let best = -1, distance = tolerance;
      for (let k = a + 1; k < b; k++) { const p = points[k % points.length], d = Math.abs((p[0] - A[0]) * dy - (p[1] - A[1]) * dx) / length; if (d > distance) { distance = d; best = k; } }
      if (best >= 0) { keep[best % points.length] = 1; queue.push([a, best], [best, b]); }
    }
  };
  reduce(0, far); reduce(far, points.length);
  return points.filter((_, i) => keep[i]);
}

function transformLetter(rings, dx, dy, angle = 0) { return rings.map((ring) => ring.map((p) => rotatePoint(p, angle, dx, dy))); }

function buildName(P, center, innerRadius, font) {
  const text = String(P.nombre || '').trim();
  if (!text || !font) return null;
  const height = Math.max(3, finite(P.ntam, PREDEFINIDO.ntam));
  const parsed = letrasTexto(font, text, { alto: height, tol: 0.05 });
  if (!parsed?.letras?.length) return null;
  const width = height / 2 + Math.max(0, finite(P.ncinta, PREDEFINIDO.ncinta)), cx = finite(P.nx, 0), cy = center.cy + finite(P.ny, 0);
  if (P.npos !== 'abajo' && P.npos !== 'arriba') {
    return { letters: parsed.letras.map((letter) => transformLetter(letter.anillos, cx + letter.s, cy)), width, tape: { type: 'capsule', a: [cx - parsed.ancho / 2, cy], b: [cx + parsed.ancho / 2, cy], radius: width } };
  }
  const lower = P.npos === 'abajo', baseline = Math.max(height, innerRadius - width - 1.5), radius = Math.max(baseline, parsed.ancho / (2 * 0.75));
  const start = lower ? Math.PI / 2 : -Math.PI / 2, direction = lower ? -1 : 1, arcCy = cy + (lower ? baseline - radius : radius - baseline);
  const letterRings = parsed.letras.map((letter) => {
    const angle = start + direction * letter.s / radius;
    return transformLetter(letter.anillos, cx + radius * Math.cos(angle), arcCy + radius * Math.sin(angle), angle - start);
  });
  return { letters: letterRings, width, arc: { cx, cy: arcCy, radius, start, halfAngle: parsed.ancho / (2 * radius) } };
}

function createNameField(name, radius, box, step, clip) {
  const field = new Reticula(box, step);
  if (name.arc) {
    const { cx, cy, radius: r, start, halfAngle } = name.arc;
    field.unionFunction((x, y) => {
      const dx = x - cx, dy = y - cy;
      let angle = Math.atan2(dy, dx) - start;
      angle = Math.atan2(Math.sin(angle), Math.cos(angle));
      if (Math.abs(angle) <= halfAngle) return Math.abs(Math.hypot(dx, dy) - r) - radius;
      const cap = start + Math.sign(angle) * halfAngle;
      return Math.hypot(x - cx - r * Math.cos(cap), y - cy - r * Math.sin(cap)) - radius;
    });
  } else field.unionPrimitive({ ...name.tape, radius });
  if (clip) field.unionMask(clip);
  return field;
}

function addTextLayer(name, box, step, clip, P, warnings) {
  if (!name) return [];
  const layers = [];
  const hasTape = P.nfondo === 'cinta' || P.nfondo === 'borde';
  if (hasTape) {
    const outer = createNameField(name, name.width + (P.nfondo === 'borde' ? GROSOR_MIN : 0), box, step, clip);
    const inner = P.nfondo === 'borde' ? createNameField(name, name.width, box, step, clip) : outer;
    if (P.nfondo === 'borde') layers.push({ nombre: 'cinta-borde', color: 'figura', anillos: extractContours(outer) });
    layers.push({ nombre: 'cinta', color: 'fondo', anillos: extractContours(inner) });
  }

  const letterField = new Reticula(box, step);
  for (const glyph of name.letters) {
    for (let j = 0; j < letterField.height; j++) for (let i = 0; i < letterField.width; i++) {
      const [x, y] = letterField.coordinates(i, j), index = letterField.at(i, j);
      let edge = Infinity, inside = false;
      for (const ring of glyph) {
        const distance = polygonDistance(ring, x, y);
        if (distance < 0) inside = !inside;
        edge = Math.min(edge, Math.abs(distance));
      }
      const signed = inside ? -edge : edge;
      if (signed < letterField.data[index]) letterField.data[index] = signed;
    }
  }
  const raw = letterField.data.slice();
  if (clip) letterField.unionMask(clip);
  if (raw.some((value, index) => value < -step && letterField.data[index] >= 0)) warnings.push('nombre-sale');
  if (finite(P.ntam, 0) < NOMBRE_MIN) warnings.push('nombre-chico');
  const contours = extractContours(letterField);
  if (contours.length) layers.push({ nombre: 'nombre', color: 'nombre', anillos: contours });
  return layers;
}
function makeFieldForLayer(layer, box, step, clip) {
  const field = rasterLayer(layer, box, step);
  if (clip) field.unionMask(clip);
  return field;
}

export function generar(input, { paso = PASO, fuente = null } = {}) {
  const P = { ...PREDEFINIDO, ...(input || {}) }, warnings = [];
  P.tam = clamp(finite(P.tam, PREDEFINIDO.tam), 10, 500);
  P.ramas = clamp(Math.round(finite(P.ramas, PREDEFINIDO.ramas)), 3, 24);
  P.gros = finite(P.gros, PREDEFINIDO.gros);
  if (P.gros < GROSOR_MIN) { P.gros = GROSOR_MIN; warnings.push('grosor'); }
  P.fgros = finite(P.fgros, PREDEFINIDO.fgros);
  if (P.fgros < GROSOR_MIN) { if (P.fondo !== 'no') warnings.push('grosor-fondo'); P.fgros = GROSOR_MIN; }
  P.aro = Math.max(0, finite(P.aro, 0));
  paso = clamp(finite(paso, PASO), 0.12, 1.5);
  const center = centroForma(P), hasFrame = !!P.marco, innerRadius = center.radio - (hasFrame ? P.aro : 0);
  const effectiveRadius = hasFrame && P.tocar && P.modo !== 'calado' ? innerRadius + P.aro * 0.5 - P.gros / 2 : innerRadius * clamp(P.escala, 10, 120) / 100 - P.gros / 2;
  const scene = new EscenaPatron();
  if (P.fondo === 'panal' || P.fondo === 'espiro') backgroundGeometry(scene, P, center.radio);
  if (P.gen === 'copo') {
    scene.push(); scene.move(0, center.cy); scene.turn((finite(P.giro, 0) * Math.PI) / 180); snowflake(scene, P, effectiveRadius); scene.pop();
  } else if (P.gen === 'mandala') {
    scene.push(); scene.move(0, center.cy); scene.turn((finite(P.giro, 0) * Math.PI) / 180); mandala(scene, P, effectiveRadius, rng(P.semilla)); scene.pop();
  } else if (P.gen === 'franjas') {
    scene.push(); scene.turn((finite(P.giro, 0) * Math.PI) / 180); stripePattern(scene, P, center.radio, rng(P.semilla * 3 + 5)); scene.pop();
  }
  const mainLayers = [...scene.layers.values()];
  const needsCircleClip = !hasFrame && (P.gen === 'franjas' || P.fondo !== 'no');
  const outline = hasFrame || needsCircleClip ? (hasFrame ? formaBase(P) : formaBase({ ...P, forma: 'circulo' })) : null;
  let box = outline ? {
    x0: Math.min(...outline.map((p) => p[0])), y0: Math.min(...outline.map((p) => p[1])),
    x1: Math.max(...outline.map((p) => p[0])), y1: Math.max(...outline.map((p) => p[1])),
  } : boundsFromShapes(mainLayers);
  if (!box) return { capas: [], caja: null, argolla: false, avisos: warnings };
  const margin = Math.max(paso * 3, P.aro + P.fgros + 2);
  box = { x0: box.x0 - margin, y0: box.y0 - margin, x1: box.x1 + margin, y1: box.y1 + margin };
  const clip = outline ? polygonField(outline, box, paso) : null;
  const layers = [];
  const cutout = hasFrame && P.modo === 'calado';
  if (hasFrame && P.modo !== 'aro') layers.push({ nombre: 'fondo', color: cutout ? 'figura' : 'fondo', anillos: clip ? extractContours(clip) : [] });

  const background = (P.fondo === 'giroide' || P.fondo === 'voronoi') ? scene.layer('patron') : null;
  const sceneLayers = [...scene.layers.values()];
  if (background && !sceneLayers.includes(background)) sceneLayers.push(background);
  const generatedFields = new Map();
  for (const layer of sceneLayers) {
    const field = makeFieldForLayer(layer, box, paso, clip);
    generatedFields.set(layer, field);
  }
  if (background) {
    const field = generatedFields.get(background);
    field.unionFunction(backgroundField(P, center.radio));
    if (clip) field.unionMask(clip);
  }

  const figureFields = sceneLayers.filter((layer) => layer.color === 'figura' || layer.color === 'figura2');
  if (background) {
    const field = generatedFields.get(background);
    if (hasFrame && P.modo !== 'aro') {
      for (let i = 0; i < field.data.length; i++) field.data[i] = Math.max(field.data[i], clip.data[i] + P.aro + GROSOR_MIN);
    }
    if (P.modo !== 'aro') for (const figure of figureFields) {
      const source = generatedFields.get(figure).data;
      for (let i = 0; i < field.data.length; i++) field.data[i] = Math.max(field.data[i], GROSOR_MIN - source[i]);
    }
  }

  let nameResult = null;
  const name = buildName(P, center, innerRadius, fuente);
  if (name) {
    // Subtract a clean tape zone from printable art layers before lettering is laid on top.
    if (P.nfondo !== 'no') {
      const tapeField = createNameField(name, name.width + (P.nfondo === 'borde' ? GROSOR_MIN : 0), box, paso, clip);
      for (const field of generatedFields.values()) for (let i = 0; i < field.data.length; i++) field.data[i] = Math.max(field.data[i], -tapeField.data[i]);
    }
    nameResult = addTextLayer(name, box, paso, clip, P, warnings);
  } else if (String(P.nombre || '').trim() && !fuente) warnings.push('nombre-fuente');

  for (const layer of sceneLayers) {
    const field = generatedFields.get(layer);
    if (!field) continue;
    const rings = extractContours(field);
    if (rings.length) layers.push({ nombre: layer.nombre, color: cutout && layer.color === 'figura' ? 'fondo' : layer.color, anillos: rings });
  }
  if (nameResult?.length) layers.push(...nameResult);
  if (hasFrame && P.aro > 0 && clip) {
    const borderField = new Reticula(box, paso);
    for (let i = 0; i < borderField.data.length; i++) borderField.data[i] = Math.max(clip.data[i], -clip.data[i] - P.aro);
    const rings = extractContours(borderField);
    if (rings.length) layers.push({ nombre: 'borde', color: 'borde', anillos: rings });
  }
  return { capas: layers, caja: { x0: box.x0 + margin, y0: box.y0 + margin, x1: box.x1 - margin, y1: box.y1 - margin }, argolla: hasFrame && !!P.tapa, avisos: [...new Set(warnings)] };
}

export function elementosDeGenerador(result, colours = {}, { x = 0, y = 0, giro = 0 } = {}) {
  const palette = { ...COLORES_GEN, ...colours };
  return (result?.capas || []).map((layer) => ({
    tipo: 'trazo', anillos: layer.anillos, x, y, giro,
    color: layer.color === 'borde' ? (palette.borde || palette.figura) : palette[layer.color], capa: layer.nombre,
  }));
}

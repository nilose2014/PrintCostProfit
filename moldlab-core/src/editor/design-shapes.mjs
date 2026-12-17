/**
 * Core-owned 2D design primitives for PCP/MoldLab.
 * Coordinates are millimetres, with screen-style positive Y pointing down.
 * This module is deliberately DOM-free and deterministic.
 */
export const DESIGN_CURVE_TOLERANCE_MM = 0.02;

export const DESIGN_SHAPES = Object.freeze({
  cuadrado: Object.freeze({ nombre: 'Cuadrado', ancho: 30, alto: 30, radio: 3 }),
  circulo: Object.freeze({ nombre: 'Círculo', ancho: 30, alto: 30 }),
  ovalo: Object.freeze({ nombre: 'Óvalo', ancho: 40, alto: 26 }),
  corazon: Object.freeze({ nombre: 'Corazón', ancho: 34, alto: 30 }),
  estrella: Object.freeze({ nombre: 'Estrella', ancho: 34, alto: 32, puntas: 5, interior: 0.45 }),
  hexagono: Object.freeze({ nombre: 'Hexágono', ancho: 34, alto: 30, lados: 6 }),
  escudo: Object.freeze({ nombre: 'Escudo', ancho: 40, alto: 48 }),
  triangulo: Object.freeze({ nombre: 'Triángulo', ancho: 34, alto: 30, lados: 3 }),
  pentagono: Object.freeze({ nombre: 'Pentágono', ancho: 34, alto: 32, lados: 5 }),
  rombo: Object.freeze({ nombre: 'Rombo', ancho: 34, alto: 34, lados: 4 }),
  capsula: Object.freeze({ nombre: 'Cápsula', ancho: 42, alto: 20, radio: 10 }),
  trapecio: Object.freeze({ nombre: 'Trapecio', ancho: 38, alto: 30, interior: 0.62 }),
  engranaje: Object.freeze({ nombre: 'Engranaje', ancho: 40, alto: 40, puntas: 12, interior: 0.82 }),
  flecha: Object.freeze({ nombre: 'Flecha', ancho: 42, alto: 24 }),
  octogono: Object.freeze({ nombre: 'Octógono', ancho: 34, alto: 34, interior: 0.22 }),
  paralelogramo: Object.freeze({ nombre: 'Paralelogramo', ancho: 42, alto: 28, interior: 0.24 }),
  cruz: Object.freeze({ nombre: 'Cruz', ancho: 36, alto: 36, interior: 0.34 }),
  dobleFlecha: Object.freeze({ nombre: 'Doble flecha', ancho: 44, alto: 24, interior: 0.35 }),
});
// Backwards-compatible API name used by the existing UI.
export const DESIGN_SHAPE_IDS = Object.freeze(Object.keys(DESIGN_SHAPES));
export const FORMAS = DESIGN_SHAPES;
export const TOLERANCIA = DESIGN_CURVE_TOLERANCE_MM;

export function quitarRepetidos(points, epsilon = 1e-9) {
  if (!Array.isArray(points)) return [];
  const result = [];
  for (const point of points) {
    if (!Array.isArray(point) || point.length < 2) continue;
    const x = Number(point[0]), y = Number(point[1]);
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    const last = result[result.length - 1];
    if (!last || Math.abs(last[0] - x) > epsilon || Math.abs(last[1] - y) > epsilon) result.push([x, y]);
  }
  if (result.length > 1) {
    const first = result[0], last = result[result.length - 1];
    if (Math.abs(first[0] - last[0]) <= epsilon && Math.abs(first[1] - last[1]) <= epsilon) result.pop();
  }
  return result;
}

export function cajaDe(rings) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const ring of rings || []) for (const point of ring || []) {
    const x = Number(point?.[0]), y = Number(point?.[1]);
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
  }
  if (!Number.isFinite(x0)) return { x0: 0, y0: 0, x1: 0, y1: 0 };
  return { x0, y0, x1, y1 };
}

export function areaAnillo(ring) {
  if (!Array.isArray(ring) || ring.length < 3) return 0;
  let twiceArea = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    twiceArea += Number(ring[j][0]) * Number(ring[i][1]) - Number(ring[i][0]) * Number(ring[j][1]);
  }
  return twiceArea / 2;
}

function arcSegments(radius, angle, tolerance = DESIGN_CURVE_TOLERANCE_MM) {
  if (!(radius > tolerance)) return 2;
  const cosine = Math.max(-1, Math.min(1, 1 - tolerance / radius));
  const step = 2 * Math.acos(cosine);
  return Math.max(2, Math.ceil(Math.abs(angle) / (step || Math.PI / 16)));
}

function scaleToBox(points, width, height) {
  const bounds = cajaDe([points]);
  const sourceWidth = bounds.x1 - bounds.x0 || 1;
  const sourceHeight = bounds.y1 - bounds.y0 || 1;
  const cx = (bounds.x0 + bounds.x1) / 2, cy = (bounds.y0 + bounds.y1) / 2;
  return points.map(([x, y]) => [(x - cx) * width / sourceWidth, (y - cy) * height / sourceHeight]);
}

function rectangle(width, height, radius = 0) {
  const hw = width / 2, hh = height / 2;
  const r = Math.max(0, Math.min(Number(radius) || 0, hw, hh));
  if (r <= 1e-7) return [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]];
  const corners = [
    [hw - r, -hh + r, -Math.PI / 2], [hw - r, hh - r, 0],
    [-hw + r, hh - r, Math.PI / 2], [-hw + r, -hh + r, Math.PI],
  ];
  const n = arcSegments(r, Math.PI / 2);
  const points = [];
  for (const [cx, cy, start] of corners) for (let i = 0; i <= n; i++) {
    const a = start + Math.PI * i / (2 * n);
    points.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
  }
  return quitarRepetidos(points);
}

function ellipse(width, height) {
  const radius = Math.max(width, height) / 2;
  const count = Math.max(48, Math.ceil(2 * Math.PI / Math.max(0.01, 2 * Math.acos(Math.max(-1, Math.min(1, 1 - DESIGN_CURVE_TOLERANCE_MM / radius))))));
  const n = Math.min(1024, Math.ceil(count / 4) * 4);
  return Array.from({ length: n }, (_, index) => {
    const angle = 2 * Math.PI * index / n;
    return [width * 0.5 * Math.cos(angle), height * 0.5 * Math.sin(angle)];
  });
}

function heart(width, height) {
  // Parametric heart curve; sampled densely enough for small printed outlines.
  const count = Math.max(160, Math.ceil(Math.max(width, height) * 6));
  const raw = Array.from({ length: count }, (_, index) => {
    const t = 2 * Math.PI * index / count;
    const sine = Math.sin(t);
    const cosine = Math.cos(t);
    const x = 16 * sine * sine * sine;
    // Algebraically reduced form of the standard harmonic heart curve.
    const y = -(19 * cosine - 2 * cosine ** 2 - 8 * cosine ** 3 - 8 * cosine ** 4 + 4);
    return [x, y];
  });
  return scaleToBox(raw, width, height);
}

function star(width, height, points = 5, innerRatio = 0.45) {
  const count = Math.max(3, Math.min(60, Math.round(Number(points) || 5)));
  const inner = Math.max(0.1, Math.min(0.95, Number(innerRatio) || 0.45));
  const raw = Array.from({ length: count * 2 }, (_, index) => {
    const angle = -Math.PI / 2 + Math.PI * index / count;
    const radius = index % 2 ? inner : 1;
    return [radius * Math.cos(angle), radius * Math.sin(angle)];
  });
  return scaleToBox(raw, width, height);
}

function polygon(width, height, sides = 6) {
  const count = Math.max(3, Math.min(60, Math.round(Number(sides) || 6)));
  const start = count % 2 ? -Math.PI / 2 : -Math.PI / 2 + Math.PI / count;
  const raw = Array.from({ length: count }, (_, index) => {
    const angle = start + 2 * Math.PI * index / count;
    return [Math.cos(angle), Math.sin(angle)];
  });
  return scaleToBox(raw, width, height);
}

function capsule(width, height) {
  const radius = Math.min(width, height) / 2;
  const horizontal = width >= height;
  const count = Math.max(12, Math.ceil(arcSegments(radius, Math.PI) / 2) * 2);
  const points = [];
  if (horizontal) {
    const offset = (width - height) / 2;
    for (let index = 0; index <= count; index += 1) {
      const angle = -Math.PI / 2 + Math.PI * index / count;
      points.push([offset + radius * Math.cos(angle), radius * Math.sin(angle)]);
    }
    for (let index = 0; index <= count; index += 1) {
      const angle = Math.PI / 2 + Math.PI * index / count;
      points.push([-offset + radius * Math.cos(angle), radius * Math.sin(angle)]);
    }
  } else {
    const offset = (height - width) / 2;
    for (let index = 0; index <= count; index += 1) {
      const angle = Math.PI * index / count;
      points.push([radius * Math.cos(angle), -offset + radius * Math.sin(angle)]);
    }
    for (let index = 0; index <= count; index += 1) {
      const angle = Math.PI + Math.PI * index / count;
      points.push([radius * Math.cos(angle), offset + radius * Math.sin(angle)]);
    }
  }
  return quitarRepetidos(points);
}

function trapezoid(width, height, topRatio = 0.62) {
  const top = Math.max(0.1, Math.min(1, Number(topRatio) || 0.62)) * width / 2;
  const half = width / 2, hh = height / 2;
  return [[-top, -hh], [top, -hh], [half, hh], [-half, hh]];
}

function gear(width, height, teeth = 12, rootRatio = 0.82) {
  const count = Math.max(4, Math.min(80, Math.round(Number(teeth) || 12)));
  const root = Math.max(0.55, Math.min(0.96, Number(rootRatio) || 0.82));
  const half = Math.max(width, height) / 2;
  const points = [];
  for (let tooth = 0; tooth < count; tooth += 1) {
    const base = -Math.PI / 2 + tooth * Math.PI * 2 / count;
    for (const [fraction, ratio] of [[0, root], [0.22, root], [0.28, 1], [0.72, 1], [0.78, root]]) {
      const angle = base + fraction * Math.PI * 2 / count;
      points.push([half * ratio * Math.cos(angle), half * ratio * Math.sin(angle)]);
    }
  }
  return scaleToBox(points, width, height);
}

function arrow(width, height) {
  const hw = width / 2, hh = height / 2;
  return [[-hw, -hh * 0.35], [hw * 0.05, -hh * 0.35], [hw * 0.05, -hh], [hw, 0], [hw * 0.05, hh], [hw * 0.05, hh * 0.35], [-hw, hh * 0.35]];
}

function octagon(width, height, cutRatio = 0.22) {
  const cut = Math.max(0.05, Math.min(0.45, Number(cutRatio) || 0.22));
  const x = width / 2, y = height / 2, cx = x * cut, cy = y * cut;
  return [[-x + cx, -y], [x - cx, -y], [x, -y + cy], [x, y - cy], [x - cx, y], [-x + cx, y], [-x, y - cy], [-x, -y + cy]];
}

function parallelogram(width, height, skewRatio = 0.24) {
  const half = width / 2, hh = height / 2;
  const skew = Math.max(-0.75, Math.min(0.75, Number(skewRatio) || 0.24)) * width;
  return [[-half + skew, -hh], [half, -hh], [half - skew, hh], [-half, hh]];
}

function cross(width, height, thicknessRatio = 0.34) {
  const halfW = width / 2, halfH = height / 2;
  const barW = halfW * Math.max(0.12, Math.min(0.85, Number(thicknessRatio) || 0.34));
  const barH = halfH * Math.max(0.12, Math.min(0.85, Number(thicknessRatio) || 0.34));
  return [[-barW, -halfH], [barW, -halfH], [barW, -barH], [halfW, -barH], [halfW, barH], [barW, barH], [barW, halfH], [-barW, halfH], [-barW, barH], [-halfW, barH], [-halfW, -barH], [-barW, -barH]];
}

function doubleArrow(width, height, shaftRatio = 0.35) {
  const x = width / 2, y = height / 2, shaft = y * Math.max(0.12, Math.min(0.8, Number(shaftRatio) || 0.35));
  const head = Math.min(x * 0.42, y);
  return [[-x, 0], [-x + head, -y], [-x + head, -shaft], [x - head, -shaft], [x - head, -y], [x, 0], [x - head, y], [x - head, shaft], [-x + head, shaft], [-x + head, y]];
}

function shield(width, height) {
  // Rounded top corners and a tapered lower tip; each half is mirrored for symmetry.
  const half = [];
  const radius = 0.08;
  for (let i = 0; i <= 12; i++) {
    const angle = -Math.PI / 2 - i * Math.PI / 24;
    half.push([-0.5 + radius + radius * Math.cos(angle), radius + radius * Math.sin(angle)]);
  }
  const p0 = [-0.5, 0.42], c1 = [-0.5, 0.76], c2 = [-0.18, 0.9], p3 = [0, 1];
  for (let i = 0; i <= 64; i++) {
    const t = i / 64, u = 1 - t;
    half.push([
      u ** 3 * p0[0] + 3 * u ** 2 * t * c1[0] + 3 * u * t ** 2 * c2[0] + t ** 3 * p3[0],
      u ** 3 * p0[1] + 3 * u ** 2 * t * c1[1] + 3 * u * t ** 2 * c2[1] + t ** 3 * p3[1],
    ]);
  }
  const mirrored = half.map(([x, y]) => [-x, y]);
  return scaleToBox(quitarRepetidos([...mirrored, ...half.slice().reverse()]), width, height);
}

export function contornoForma(shape, params = {}) {
  const defaults = DESIGN_SHAPES[shape];
  if (!defaults) throw new RangeError(`Forma desconocida: ${shape}`);
  const width = Number(params.ancho ?? defaults.ancho), height = Number(params.alto ?? defaults.alto);
  if (!(Number.isFinite(width) && width > 0 && Number.isFinite(height) && height > 0)) return [];
  switch (shape) {
    case 'cuadrado': return rectangle(width, height, params.radio ?? defaults.radio);
    case 'circulo': { const diameter = Math.min(width, height); return ellipse(diameter, diameter); }
    case 'ovalo': return ellipse(width, height);
    case 'corazon': return heart(width, height);
    case 'estrella': return star(width, height, params.puntas ?? defaults.puntas, params.interior ?? defaults.interior);
    case 'hexagono': return polygon(width, height, params.lados ?? defaults.lados);
    case 'triangulo': return polygon(width, height, 3);
    case 'pentagono': return polygon(width, height, 5);
    case 'rombo': return polygon(width, height, 4);
    case 'capsula': return capsule(width, height);
    case 'trapecio': return trapezoid(width, height, params.interior ?? defaults.interior);
    case 'engranaje': return gear(width, height, params.puntas ?? defaults.puntas, params.interior ?? defaults.interior);
    case 'flecha': return arrow(width, height);
    case 'octogono': return octagon(width, height, params.interior ?? defaults.interior);
    case 'paralelogramo': return parallelogram(width, height, params.interior ?? defaults.interior);
    case 'cruz': return cross(width, height, params.interior ?? defaults.interior);
    case 'dobleFlecha': return doubleArrow(width, height, params.interior ?? defaults.interior);
    case 'escudo': return shield(width, height);
    default: return [];
  }
}

export function colocar(rings, { x = 0, y = 0, giro = 0 } = {}) {
  const px = Number(x) || 0, py = Number(y) || 0;
  const angle = (Number(giro) || 0) * Math.PI / 180;
  const cosine = Math.cos(angle), sine = Math.sin(angle);
  return (rings || []).map((ring) => (ring || []).map(([rawX, rawY]) => {
    const mx = Number(rawX), my = Number(rawY);
    return [px + mx * cosine - my * sine, py + mx * sine + my * cosine];
  }));
}

// PCP-native colour-zone planner for thermoform sheet manufacturing.
// This module turns ordered 2D footprints into disjoint slicer modifier regions.
// Geometry primitives remain host-owned (Manifold CrossSection); manufacturing policy lives here.

export const PATRONES = Object.freeze(['honeycomb', 'gyroid']);
export const RELLENO = '40%';
export const RELLENO_LAMINA = '30%';
export const PAREDES_CIMA = 3;
export const PAREDES_BORDE = 3;
export const PRINT_ZONE_MIN_AREA_MM2 = 0.05;
export const PRINT_ZONE_DEFAULT_MARGIN_MM = 0.4;

import { partitionByPriorityCuts } from './priority-zone-partitioner.mjs?build=2.1.0';

const isFiniteNumber = (value) => typeof value === 'number' && Number.isFinite(value);
const sectionArea = (section, label) => {
  if (!section || typeof section.area !== 'function') throw new TypeError(`${label} must expose area()`);
  const area = section.area();
  if (!isFiniteNumber(area) || area < 0) throw new RangeError(`${label} returned an invalid area`);
  return area;
};

function normalizeColourStack(colours, base) {
  if (!Array.isArray(colours)) throw new TypeError('colores must be an array');
  const seen = new Set();
  const normalized = colours.map((entry, order) => {
    if (!entry || entry.k === undefined || entry.k === null) throw new TypeError(`colores[${order}].k is required`);
    if (seen.has(entry.k)) throw new Error(`duplicate colour key: ${String(entry.k)}`);
    seen.add(entry.k);
    if (!isFiniteNumber(entry.alto) || entry.alto < 0) throw new RangeError(`colores[${order}].alto must be a finite non-negative height`);
    const area = sectionArea(entry.sec, `colores[${order}].sec`);
    if (typeof entry.sec.offset !== 'function' || typeof entry.sec.subtract !== 'function' || typeof entry.sec.isEmpty !== 'function') {
      throw new TypeError(`colores[${order}].sec must support offset() and subtract()`);
    }
    return { ...entry, area, sourceOrder: order };
  });

  // Height is the primary physical ordering. On a shared layer, the wider footprint
  // is the supporting sheet and therefore precedes smaller raised colour areas.
  normalized.sort((a, b) => a.alto - b.alto || b.area - a.area || a.sourceOrder - b.sourceOrder);
  if (base !== null) {
    const baseIndex = normalized.findIndex((entry) => entry.k === base);
    if (baseIndex > 0) normalized.unshift(normalized.splice(baseIndex, 1)[0]);
  }
  return normalized;
}

function buildModifierPolicy(stack, { marco, laminaAparte }) {
  const frameKeyPresent = stack.some((entry) => entry.k === marco);
  const decorative = stack.filter((entry) => !frameKeyPresent || entry.k !== marco);
  const sheetKey = laminaAparte ? null : stack[0]?.k ?? null;
  const raised = decorative.filter((entry) => entry.k !== sheetKey);
  const wallCount = new Map();
  const infillPattern = new Map();

  decorative.forEach((entry, index) => infillPattern.set(entry.k, PATRONES[index % PATRONES.length]));
  raised.forEach((entry, index) => {
    const distanceFromTop = raised.length - 1 - index;
    wallCount.set(entry.k, Math.max(1, PAREDES_CIMA - distanceFromTop));
  });
  if (sheetKey !== null && sheetKey !== marco) wallCount.set(sheetKey, 0);
  if (frameKeyPresent) {
    wallCount.set(marco, PAREDES_BORDE);
    infillPattern.set(marco, PATRONES[0]);
  }

  return { sheetKey, wallCount, infillPattern };
}

function partitionFootprints(stack, { llena, margin, keep }) {
  if (!llena || typeof llena.subtract !== 'function' || typeof llena.isEmpty !== 'function') {
    throw new TypeError('llena must be a valid CrossSection silhouette');
  }
  const layers = stack.map((entry, index) => {
    if (index === 0) return { entry, section: llena };
    const expanded = entry.sec.offset(margin, 'Round');
    if (!expanded || typeof expanded.subtract !== 'function' || typeof expanded.area !== 'function' || typeof expanded.isEmpty !== 'function') {
      throw new TypeError(`offset() returned an invalid CrossSection for colour ${String(entry.k)}`);
    }
    return { entry, section: keep(expanded) };
  });
  return partitionByPriorityCuts(layers, {
    keep,
    minimumArea: PRINT_ZONE_MIN_AREA_MM2,
    // Legacy slicer behaviour lets a positive-area sliver reserve its geometry
    // even when that sliver is too small to become a separate modifier.
    minimumClaimArea: 0,
  });
}

/**
 * Build a bottom-to-top set of non-overlapping CrossSection modifier zones.
 *
 * @param {object} wasm Manifold runtime (retained for API compatibility; geometry is injected via sections).
 * @param {(geometry: object) => object} t Lifetime/arena registration callback for generated geometry.
 * @param {{colores: Array, llena: object, marco: number|string|null, base?: number|string|null, margen?: number, laminaAparte?: boolean}} options
 * @returns {Array<{k: number|string, sec: object, paredes: number, patron?: string, lamina?: boolean}>}
 */
export function zonasPorColor(wasm, t, {
  colores = [], llena,
  marco = null,
  base = null,
  margen = PRINT_ZONE_DEFAULT_MARGIN_MM,
  laminaAparte = false,
} = {}) {
  if (!Array.isArray(colores)) throw new TypeError('colores must be an array');
  if (colores.length < 2) return [];
  if (typeof t !== 'function') throw new TypeError('t must be a geometry lifetime callback');
  if (!isFiniteNumber(margen) || margen < 0) throw new RangeError('margen must be a finite non-negative distance');

  const stack = normalizeColourStack(colores, base);
  const policy = buildModifierPolicy(stack, { marco, laminaAparte: Boolean(laminaAparte) });
  const partition = partitionFootprints(stack, { llena, margin: margen, keep: t });

  return partition.filter((zone) => zone.visible).map(({ entry, section }) => ({
    k: entry.k,
    sec: section,
    paredes: policy.wallCount.get(entry.k) ?? 0,
    patron: policy.infillPattern.get(entry.k),
    ...(entry.k === policy.sheetKey && entry.k !== marco ? { lamina: true } : {}),
  }));
}

/** Build slicer overrides from PCP-owned key/value records, preserving slicer field order. */
function crearAjustesDeLaminador(registros) {
  return Object.fromEntries(registros);
}

function ajustesDeCarcasa(superiores, inferiores) {
  return [
    ['top_shell_layers', superiores],
    ['bottom_shell_layers', inferiores],
    ['top_shell_thickness', 0],
    ['bottom_shell_thickness', 0],
  ];
}

/** Return PCP's per-modifier slicer overrides without replacing active machine/process profiles. */
export function ajustesDeZona(config = {}) {
  const { paredes, patron, tipo, lamina } = config || {};
  if (tipo === 'borde') {
    const requestedWalls = Number(paredes);
    return crearAjustesDeLaminador([
      ['wall_loops', Math.max(PAREDES_BORDE, Number.isFinite(requestedWalls) ? requestedWalls : 0)],
      ['sparse_infill_density', RELLENO],
      ...ajustesDeCarcasa(3, 2),
    ]);
  }
  return crearAjustesDeLaminador([
    ['wall_loops', paredes],
    ['sparse_infill_pattern', patron],
    ['sparse_infill_density', tipo === 'lamina' || lamina ? RELLENO_LAMINA : RELLENO],
    ...ajustesDeCarcasa(0, 0),
  ]);
}

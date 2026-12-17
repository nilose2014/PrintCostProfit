// MoldLab Core — native assembly of printable thermoform laminate bodies.
// CrossSections describe the 2D footprints; this module schedules and combines their
// extrusions into flat, multi-colour, or layer-switched filament bodies.

export const LAMINATE_LAYER_EPSILON_MM = 0.005;
export const LAMINATE_EXTRUSION_PRECISION_MM = 0.0001;

const finite = (value) => typeof value === 'number' && Number.isFinite(value);
const quantize = (value) => Number((Math.round(value / LAMINATE_EXTRUSION_PRECISION_MM) * LAMINATE_EXTRUSION_PRECISION_MM).toFixed(4));
const labelFor = (name, key) => {
  const label = typeof name === 'function' ? name(key) : key;
  return String(label ?? key);
};

function validateBuildInputs(wasm, keep, options) {
  if (typeof keep !== 'function') throw new TypeError('t must be a geometry lifetime callback');
  if (!options || typeof options !== 'object') throw new TypeError('laminate build options are required');
  const columns = options.columnas ?? [];
  const extras = options.extras ?? [];
  const levels = options.niveles ?? [];
  if (!Array.isArray(columns) || !Array.isArray(extras) || !Array.isArray(levels)) {
    throw new TypeError('columnas, extras and niveles must be arrays');
  }
  columns.forEach((column, index) => {
    if (!column || column.k === undefined || column.k === null) throw new TypeError(`columnas[${index}].k is required`);
    if (!column.sec || typeof column.sec.extrude !== 'function') throw new TypeError(`columnas[${index}].sec must support extrude()`);
    if (!finite(column.alto) || column.alto < 0) throw new RangeError(`columnas[${index}].alto must be a finite non-negative height`);
  });
  extras.forEach((extra, index) => {
    if (!extra || extra.k === undefined || extra.k === null) throw new TypeError(`extras[${index}].k is required`);
    if (!extra.solido || typeof extra.solido.isEmpty !== 'function' || typeof extra.solido.add !== 'function') throw new TypeError(`extras[${index}].solido must be a union-capable Manifold solid`);
  });
  levels.forEach((level, index) => {
    if (!level || level.k === undefined || level.k === null) throw new TypeError(`niveles[${index}].k is required`);
    if (!finite(level.z) || level.z < 0) throw new RangeError(`niveles[${index}].z must be a finite non-negative height`);
  });
  return { columns, extras, levels };
}

function coalescePrintLevels(levels, name, warnings) {
  const sorted = levels.map((level, index) => ({ ...level, sourceOrder: index }))
    .sort((a, b) => a.z - b.z || a.sourceOrder - b.sourceOrder);
  const schedule = [];
  for (const level of sorted) {
    const last = schedule[schedule.length - 1];
    if (last && Math.abs(level.z - last.z) < LAMINATE_LAYER_EPSILON_MM) {
      if (last.k !== level.k) {
        last.warnedKeys ??= new Set();
        if (!last.warnedKeys.has(level.k)) {
          warnings.push(`«${labelFor(name, level.k)}» y «${labelFor(name, last.k)}» tienen la misma altura de impresión: salen del mismo filamento (${labelFor(name, last.k)}).`);
          last.warnedKeys.add(level.k);
        }
      }
      continue;
    }
    schedule.push({ z: level.z, k: level.k });
  }
  return schedule;
}

function createFilamentBands(schedule) {
  const bands = [];
  let lowerBoundary = 0;
  for (let index = 0; index < schedule.length; index += 1) {
    const level = schedule[index];
    const upperBoundary = index === schedule.length - 1 ? Infinity : level.z;
    const previous = bands[bands.length - 1];
    if (previous && previous.k === level.k) previous.z1 = upperBoundary;
    else bands.push({ k: level.k, z0: lowerBoundary, z1: upperBoundary });
    lowerBoundary = level.z;
  }
  return bands;
}

function addToColourBucket(keep, buckets, colour, solid) {
  if (!solid || solid.isEmpty()) return;
  const current = buckets.get(colour);
  buckets.set(colour, current ? keep(current.add(solid)) : solid);
}

function createColumnSolid(keep, column) {
  if (column.alto <= 0) return null;
  const solid = keep(column.sec.extrude(column.alto));
  return solid && !solid.isEmpty() ? solid : null;
}

function buildFlatBodies(keep, { columns, extras, schedule, stacking }) {
  const buckets = new Map();
  const singleFilament = stacking && schedule.length === 1 ? schedule[0].k : null;
  for (const column of columns) {
    const solid = createColumnSolid(keep, column);
    if (solid) addToColourBucket(keep, buckets, singleFilament ?? column.k, solid);
  }
  for (const extra of extras) {
    if (!extra.solido.isEmpty()) addToColourBucket(keep, buckets, singleFilament ?? extra.k, extra.solido);
  }
  const changes = stacking && schedule.length ? [{ altura: 0, color: schedule[0].k }] : [];
  return { cuerpos: [...buckets].map(([color, manifold]) => ({ color, manifold })), cambios: changes };
}

function extrudeColumnsForBand(wasm, keep, columns, band) {
  const sectionsByHeight = new Map();
  for (const column of columns) {
    if (column.alto <= band.z0 + LAMINATE_LAYER_EPSILON_MM) continue;
    const top = Math.min(column.alto, band.z1);
    const thickness = quantize(top - band.z0);
    if (thickness <= 0) continue;
    const group = sectionsByHeight.get(thickness) ?? [];
    group.push(column.sec);
    sectionsByHeight.set(thickness, group);
  }

  const solids = [];
  for (const [thickness, sections] of sectionsByHeight) {
    const footprint = keep(wasm.CrossSection.union(sections));
    const verticalBody = keep(footprint.extrude(thickness));
    const positionedBody = keep(verticalBody.translate([0, 0, band.z0]));
    if (!positionedBody.isEmpty()) solids.push(positionedBody);
  }
  return solids;
}

function clipExtraToBand(keep, solid, band) {
  let clipped = solid;
  if (band.z0 > 0) clipped = keep(clipped.trimByPlane([0, 0, 1], band.z0));
  if (Number.isFinite(band.z1)) clipped = keep(clipped.trimByPlane([0, 0, -1], -band.z1));
  return clipped && !clipped.isEmpty() ? clipped : null;
}

function buildStackedBodies(wasm, keep, { columns, extras, schedule, base, name, warnings }) {
  if (!wasm?.CrossSection || typeof wasm.CrossSection.union !== 'function' || !wasm?.Manifold || typeof wasm.Manifold.union !== 'function') {
    throw new TypeError('the Manifold runtime must provide CrossSection.union() and Manifold.union() for filament stacking');
  }
  for (const [index, extra] of extras.entries()) {
    if (typeof extra.solido.trimByPlane !== 'function') throw new TypeError(`extras[${index}].solido must support trimByPlane() for filament stacking`);
  }
  const bands = createFilamentBands(schedule);
  const buckets = new Map();
  for (const band of bands) {
    const parts = extrudeColumnsForBand(wasm, keep, columns, band);
    for (const extra of extras) {
      const clipped = clipExtraToBand(keep, extra.solido, band);
      if (clipped) parts.push(clipped);
    }
    if (!parts.length) continue;
    const bandSolid = parts.length > 1 ? keep(wasm.Manifold.union(parts)) : parts[0];
    addToColourBucket(keep, buckets, band.k, bandSolid);
  }

  const changes = bands.map((band) => ({ altura: Number(band.z0.toFixed(2)), color: band.k }));
  const occurrences = new Map();
  for (const band of bands) occurrences.set(band.k, (occurrences.get(band.k) ?? 0) + 1);
  for (const [colour, count] of occurrences) {
    if (colour !== base && count > 1) {
      warnings.push(`«${labelFor(name, colour)}» sale en más de una franja: necesitas una pausa más para volver a ese filamento. Ponle la impresión más alta (el marco es más grueso que la lámina).`);
    }
  }
  return { cuerpos: [...buckets].map(([color, manifold]) => ({ color, manifold })), cambios: changes };
}

/** Construct printable solids for the selected laminate colouring/filament strategy. */
export function buildThermoformLaminateBodies(wasm, t, options = {}) {
  const { columns, extras, levels } = validateBuildInputs(wasm, t, options);
  const { apilado = 'plana', nombre, base = null } = options;
  const avisos = [];
  const schedule = coalescePrintLevels(levels, nombre, avisos);
  const stacking = apilado === 'filamento';

  const built = !stacking || schedule.length < 2
    ? buildFlatBodies(t, { columns, extras, schedule, stacking })
    : buildStackedBodies(wasm, t, { columns, extras, schedule, base, name: nombre, warnings: avisos });

  return { ...built, avisos };
}

// Compatibility export used by the former PCP laminate adapter.
export const repartirLamina = buildThermoformLaminateBodies;

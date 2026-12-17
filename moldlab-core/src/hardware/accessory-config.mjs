/**
 * PCP MoldLab — Configuration and collection rules for thermoform hardware.
 * This module has no dependency on the legacy application UI or runtime.
 */
import { ACCESORIOS } from '../viewer/accessory-placement.mjs';

export const MEDIDAS_BISAGRA = Object.freeze([[2, 'Ø2'], [2.5, 'Ø2,5'], [3, 'Ø3']]);
export const PASADOR_BISAGRA = 2.5;
export const SEPARACION_DEF = 0;
export const ENTRE_DEF = 0.2;
export const LARGOS_BISAGRA = Object.freeze([10, 15, 20]);
// Compass order is a PCP panel convention. Keeping the direction and
// translation token in separate columns avoids coupling interface text to angles.
const ACCESSORY_POSITION_LABELS = Object.freeze([
  ['libre', ''], ['arriba', '90'], ['arriba-der', '45'], ['derecha', '0'],
  ['abajo-der', '315'], ['abajo', '270'], ['abajo-izq', '225'],
  ['izquierda', '180'], ['arriba-izq', '135'],
]);
export const POSICIONES_ACCESORIO = Object.freeze(ACCESSORY_POSITION_LABELS.map(
  ([position, degrees]) => [degrees, `tf.e.lugar.${position}`],
));
const ACCESSORY_LABEL_RECORDS = Object.freeze([
  ['argolla', 'tf.e.acc.argolla'], ['arito', 'tf.e.acc.arito'],
  ['rosca', 'tf.e.acc.rosca'], ['gancho', 'tf.e.acc.gancho'],
  ['cuello', 'tf.e.acc.cuello'], ['bisagra', 'tf.e.acc.bisagra'],
  ['grapa', 'tf.e.acc.grapa'], ['saliente', 'tf.e.acc.saliente'],
]);
export const ACCESSORY_NAME_KEYS = Object.freeze(Object.fromEntries(ACCESSORY_LABEL_RECORDS));
export const ACCESSORY_LENGTH_KEYS = Object.freeze({ afuera: 'tf.e.mas-afuera', separacion: 'tf.e.separacion', sale: 'tf.e.cuanto-sale' });
export const LID_HANDLE_OPTIONS = Object.freeze(['reforzado', 'aro', 'oreja', 'cabeza', 'no']);
export const DEFAULT_LID_HANDLE = 'reforzado';
export const LID_HANDLE_NAME_KEYS = Object.freeze({
  reforzado: 'tf.e.asa-reforzado', aro: 'tf.e.asa-aro', oreja: 'tf.e.asa-oreja',
  cabeza: 'tf.e.asa-cabeza', no: 'tf.e.asa-no',
});
export const ACCESSORY_DIMENSION_DEFAULTS = Object.freeze({
  ringThickness: 2,
  hookBody: 3,
  maximumRingThickness: 5,
  hingeSeparation: 0,
  hingeGap: 0.2,
});
export const ACCESSORY_SIZE_FACTORS = Object.freeze({ chico: 0.75, mediano: 1, grande: 1.3 });

const positive = (value) => (Number.isFinite(+value) && +value > 0 ? +value : null);

/** Resolve ring/eyelet/hook dimensions in millimetres using the same defaults as fabrication. */
export function medidasUnion(accessory = {}) {
  const def = ACCESORIOS[accessory.tipo];
  if (!def || !['argolla', 'arito', 'gancho'].includes(accessory.tipo)) {
    throw new TypeError(`Unsupported union accessory type: ${String(accessory.tipo || '')}`);
  }
  const factor = ACCESSORY_SIZE_FACTORS[accessory.tamano] ?? 1;
  const handDiameter = accessory.tamano === 'mano' ? positive(accessory.diametro) : null;
  if (accessory.tipo === 'gancho') {
    const innerRadius = Math.max(0.5, handDiameter ? handDiameter / 2 : def.interior * factor);
    const width = Math.max(0.8, positive(accessory.cuerpo) ?? ACCESSORY_DIMENSION_DEFAULTS.hookBody * (innerRadius / def.interior));
    return { ri: innerRadius, w: width, R: innerRadius + width, reves: !!accessory.reves };
  }
  const outerRadius = Math.max(1.5, handDiameter ? handDiameter / 2 : def.exterior * factor);
  const innerRadius = Math.max(0.3, Math.min(outerRadius - 0.8,
    positive(accessory.agujero) ? accessory.agujero / 2 : def.interior * (outerRadius / def.exterior)));
  const rounded = accessory.tipo === 'argolla' && accessory.forma !== 'plana';
  return {
    R: outerRadius,
    ri: innerRadius,
    w: outerRadius - innerRadius,
    redonda: rounded,
    h: rounded
      ? Math.min(ACCESSORY_DIMENSION_DEFAULTS.maximumRingThickness,
        Math.max(0.6, positive(accessory.grosor) ?? ACCESSORY_DIMENSION_DEFAULTS.ringThickness))
      : 0,
  };
}

const VALID_ACCESSORY_TYPES = new Set(Object.keys(ACCESORIOS));

/**
 * Pick a stable free perimeter position for an accessory.
 * Existing entries are not mutated.
 */
function accessoryPlacement(items, type, hingePinDiameter = PASADOR_BISAGRA) {
  const current = Array.isArray(items) ? items : [];
  const usedDirections = current.filter((item) => Number.isFinite(item?.dir)).map((item) => Number(item.dir));
  const preferred = type === 'bisagra' || type === 'grapa' ? [270, 90] : [90, 270];
  preferred.push(0, 180, 45, 135, 225, 315);
  const direction = preferred.find((candidate) => !usedDirections.some((used) =>
    Math.abs((((used - candidate) % 360) + 540) % 360 - 180) < 1));
  const placement = direction === undefined
    ? { pos: (0.0625 + 0.125 * current.length) % 1 }
    : { dir: direction };
  return { tipo: type, ...placement, ...(type === 'bisagra' ? { pasador: hingePinDiameter } : {}) };
}

const CONNECTOR_CLOSURES = new Set(['none', 'grapa', 'bisagra']);

/**
 * Configure the optional second closure for an existing threaded neck.
 * Only companions created by this selector are replaced; manually placed
 * accessories are kept intact.
 */
export function updateThermoformConnectorClosure(items, closure = 'none', { hingePinDiameter = PASADOR_BISAGRA } = {}) {
  const current = Array.isArray(items) ? items : [];
  const selected = CONNECTOR_CLOSURES.has(String(closure)) ? String(closure) : 'none';
  const neckIndex = current.findIndex((item) => item?.tipo === 'cuello');
  if (neckIndex < 0) return { ok: false, reason: 'neck-not-found', items: current };

  // Remove only the previous selector-managed companion. If the user had
  // already added the same hardware manually, adopt and reposition that part
  // instead of silently leaving it detached at its old perimeter location.
  const next = current.filter((item) => item?.connectorClosureFor !== 'cuello');
  const nextNeckIndex = next.findIndex((item) => item?.tipo === 'cuello');
  next[nextNeckIndex] = { ...next[nextNeckIndex], connectorComplemento: selected };
  let addedCompanion = false;
  if (selected !== 'none') {
    const existingIndex = next.findIndex((item) => item?.tipo === selected);
    const placementBase = next.filter((item, index) => index !== existingIndex);
    const placement = accessoryPlacement(placementBase, selected, hingePinDiameter);
    if (existingIndex >= 0) {
      const existing = next[existingIndex];
      next[existingIndex] = {
        ...existing,
        ...placement,
        id: existing.id,
        connectorClosureFor: 'cuello',
      };
    } else {
      next.push({ ...placement, connectorClosureFor: 'cuello' });
      addedCompanion = true;
    }
  }
  return { ok: true, reason: null, items: next, closure: selected, addedCompanion };
}

/**
 * Create a new accessory collection using MoldLab's placement policy.
 * A threaded neck is independent by default; its optional closure is selected
 * explicitly as none, a clip (grapa), or a hinge (bisagra).
 */
export function addThermoformAccessory(items, type, { hingePinDiameter = PASADOR_BISAGRA, connectorClosure = 'none' } = {}) {
  const current = Array.isArray(items) ? items : [];
  if (!VALID_ACCESSORY_TYPES.has(type)) return { ok: false, reason: 'unsupported-type', items: current };
  if (type === 'cuello' && current.some((item) => item?.tipo === 'cuello')) {
    return { ok: false, reason: 'neck-already-exists', items: current };
  }
  if (type === 'cuello') {
    const next = [...current, { tipo: 'cuello', dir: 90, connectorComplemento: CONNECTOR_CLOSURES.has(String(connectorClosure)) ? String(connectorClosure) : 'none' }];
    const configured = updateThermoformConnectorClosure(next, connectorClosure, { hingePinDiameter });
    return {
      ok: true, reason: null, items: configured.ok ? configured.items : next,
      addedNeck: true,
      addedHinge: configured.ok && connectorClosure === 'bisagra' && configured.addedCompanion,
      addedClip: configured.ok && connectorClosure === 'grapa' && configured.addedCompanion,
    };
  }
  return { ok: true, reason: null, items: [...current, accessoryPlacement(current, type, hingePinDiameter)], addedNeck: false };
}

export function removeThermoformAccessory(items, index) {
  if (!Array.isArray(items) || !Number.isInteger(index) || index < 0 || index >= items.length) {
    return { ok: false, items };
  }
  const next = items.slice();
  next.splice(index, 1);
  return { ok: true, items: next };
}

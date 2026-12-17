/**
 * PCP / MoldLab Core — validated local frames for edge-mounted accessories.
 * Pure frame mathematics and CrossSection placement; no catalogue or UI state.
 */
export const EDGE_ATTACHMENT_FILLET_MM = 1.5;
export const EDGE_ATTACHMENT_UNDERLAP_MM = 0.5;
export const EDGE_ATTACHMENT_MIN_INSERTION_MM = 0.5;
export const EDGE_ATTACHMENT_MAX_INSERTION_MM = 2;
export const EDGE_ATTACHMENT_INSERTION_FACTOR = 0.8;
export const EDGE_ATTACHMENT_MAX_OUTWARD_OFFSET_MM = 20;
export const EDGE_REINFORCEMENT_INSIDE_MM = 0.8;
export const EDGE_HOOK_TIP_DEGREES = -35;

const EPSILON = 1e-9;
const numberOr = (value, fallback = 0) => Number.isFinite(Number(value)) ? Number(value) : fallback;
const finitePair = (value) => Array.isArray(value) && value.length >= 2 && Number.isFinite(Number(value[0])) && Number.isFinite(Number(value[1]));
const unit = (vector, label) => {
  if (!finitePair(vector)) throw new TypeError(`${label} must be a finite 2D vector.`);
  const length = Math.hypot(Number(vector[0]), Number(vector[1]));
  if (length <= EPSILON) throw new RangeError(`${label} cannot be zero.`);
  return [Number(vector[0]) / length, Number(vector[1]) / length];
};

/**
 * Return a right-handed orthonormal edge frame. The outward normal is
 * authoritative; a supplied tangent is projected onto its perpendicular.
 */
export function normaliseThermoformEdgeFrame({ point, p, normal, n, tangent, tg } = {}) {
  const origin = point ?? p;
  if (!finitePair(origin)) throw new TypeError('An edge frame needs a finite origin point.');
  const outward = unit(normal ?? n, 'Edge normal');
  const suppliedTangent = tangent ?? tg;
  let direction;
  if (finitePair(suppliedTangent)) {
    const raw = unit(suppliedTangent, 'Edge tangent');
    const projection = raw[0] * outward[0] + raw[1] * outward[1];
    const orthogonal = [raw[0] - projection * outward[0], raw[1] - projection * outward[1]];
    direction = Math.hypot(...orthogonal) > EPSILON ? unit(orthogonal, 'Orthogonal edge tangent') : [outward[1], -outward[0]];
  } else {
    direction = [outward[1], -outward[0]];
  }
  return { p: [Number(origin[0]), Number(origin[1])], n: outward, t: direction };
}

/** Preserve the established frame-dependent insertion rule. */
export function calculateEdgeFrameInsertion(frameWidthMm, {
  minimumMm = EDGE_ATTACHMENT_MIN_INSERTION_MM,
  maximumMm = EDGE_ATTACHMENT_MAX_INSERTION_MM,
  factor = EDGE_ATTACHMENT_INSERTION_FACTOR,
} = {}) {
  const min = Math.max(0, numberOr(minimumMm, EDGE_ATTACHMENT_MIN_INSERTION_MM));
  const max = Math.max(min, numberOr(maximumMm, EDGE_ATTACHMENT_MAX_INSERTION_MM));
  const scale = Math.max(0, numberOr(factor, EDGE_ATTACHMENT_INSERTION_FACTOR));
  if (scale <= 0) throw new RangeError('The edge insertion factor must be positive.');
  const width = Math.max(0, numberOr(frameWidthMm, 0));
  const preferred = scale * (width > 0 ? width : max / scale);
  return Math.min(max, Math.max(min, preferred));
}

/** Clamp an outward offset without mutating its saved source value. */
export function clampEdgeAccessoryOutwardOffset(value, maximumMm = EDGE_ATTACHMENT_MAX_OUTWARD_OFFSET_MM) {
  const maximum = Math.max(0, numberOr(maximumMm, EDGE_ATTACHMENT_MAX_OUTWARD_OFFSET_MM));
  return Math.min(maximum, Math.max(0, numberOr(value, 0)));
}

/** Return a bounded rotation only for explicitly rotatable accessory types. */
export function normaliseEdgeAccessoryRotation(accessory, rotatableTypes, maximumDegrees) {
  if (!rotatableTypes?.has?.(accessory?.tipo)) return 0;
  const maximum = Math.max(0, Math.abs(numberOr(maximumDegrees, 0)));
  return Math.min(maximum, Math.max(-maximum, numberOr(accessory?.giro, 0)));
}

/** Rotate a two-dimensional vector by degrees. */
export function rotateEdgeVector2(vector, degrees) {
  if (!finitePair(vector)) throw new TypeError('A finite 2D vector is required.');
  const radians = (numberOr(degrees) * Math.PI) / 180;
  const cosine = Math.cos(radians), sine = Math.sin(radians);
  return [Number(vector[0]) * cosine - Number(vector[1]) * sine, Number(vector[0]) * sine + Number(vector[1]) * cosine];
}

/** Clearance needed to keep a rotated accessory corner outside the sheet. */
export function calculateEdgeRotationClearance(halfWidthMm, degrees) {
  const halfWidth = Math.max(0, numberOr(halfWidthMm));
  const angle = Math.abs(numberOr(degrees));
  if (angle >= 89.9) throw new RangeError('Edge accessory rotation must remain below 89.9 degrees.');
  return halfWidth * Math.tan((angle * Math.PI) / 180);
}

/** Check straightness around an attachment point using a normalised tangent. */
export function isThermoformBoundaryStraight(ring, point, tangent, halfWidthMm, toleranceMm = 0.4) {
  if (!Array.isArray(ring) || !finitePair(point) || !finitePair(tangent)) return false;
  let direction;
  try { direction = unit(tangent, 'Edge tangent'); } catch { return false; }
  const halfWidth = Math.max(0, numberOr(halfWidthMm));
  const tolerance = Math.max(0.4, numberOr(toleranceMm, 0.4));
  return ring.every((vertex) => {
    if (!finitePair(vertex)) return false;
    const dx = Number(vertex[0]) - Number(point[0]), dy = Number(vertex[1]) - Number(point[1]);
    if (Math.hypot(dx, dy) > 2 * halfWidth + 2) return true;
    const along = dx * direction[0] + dy * direction[1];
    const across = dx * direction[1] - dy * direction[0];
    return Math.abs(along) > halfWidth || Math.abs(across) <= tolerance;
  });
}

/** Rotation that places the local +Y axis along an edge's outward normal. */
export function getThermoformEdgeFrameRotation(edge) {
  const tangent = edge?.tangent ?? edge?.tg;
  const direction = unit(tangent, 'Edge tangent');
  return (Math.atan2(-direction[1], -direction[0]) * 180) / Math.PI;
}

/** Create a rectangular CrossSection in a validated local edge frame. */
export function buildThermoformEdgeFrameBox(wasm, register, edge, x0, y0, x1, y1) {
  if (!wasm?.CrossSection || !finitePair(edge?.p)) throw new TypeError('A CrossSection runtime and edge point are required.');
  const values = [x0, y0, x1, y1].map(Number);
  if (!values.every(Number.isFinite) || !(values[2] > values[0]) || !(values[3] > values[1])) {
    throw new RangeError('Edge frame rectangle bounds must be finite and increasing.');
  }
  const keep = (value) => typeof register === 'function' ? register(value) : value;
  const rectangle = [[[values[0], values[1]], [values[2], values[1]], [values[2], values[3]], [values[0], values[3]]]];
  const local = keep(new wasm.CrossSection(rectangle, 'NonZero'));
  const rotated = keep(local.rotate(getThermoformEdgeFrameRotation(edge)));
  return keep(rotated.translate([Number(edge.p[0]), Number(edge.p[1])]));
}

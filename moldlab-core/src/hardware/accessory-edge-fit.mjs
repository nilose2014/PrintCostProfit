/**
 * PCP-authored dimension rules for detachable thermoform edge hardware.
 * All dimensions are millimetres. The 3 mm reference fit is a design input,
 * not a fixed-size mould part: openings and retaining features scale with the
 * measured edge thickness supplied by the active project.
 */

export const GRAPA_REFERENCE_BASE_MM = 3;
export const GRAPA_REFERENCE_CLEARANCE_MM = 1.2;
export const GRAPA_REFERENCE_WALL_MM = 0.8;
export const GRAPA_REFERENCE_ARM_MM = 1.2;
export const GRAPA_REFERENCE_LIP_MM = 0.18;
export const GRAPA_REFERENCE_LIP_DEPTH_MM = 0.65;

const finitePositive = (value, label, fallback = null) => {
  const number = Number(value);
  if (Number.isFinite(number) && number > 0) return number;
  if (fallback !== null) return fallback;
  throw new RangeError(`${label} must be a positive finite number.`);
};
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

/**
 * Resolve a U-clip opening from the actual base thickness.
 * At the 3 mm reference thickness the opening is 4.2 mm (3 mm edge + 1.2 mm
 * clearance). Both the clearance and supporting wall follow the same scale,
 * so a thinner or thicker base does not keep a stale fixed-size clip.
 */
export function resolveGrapaUFit(baseThicknessMm, options = {}) {
  const base = finitePositive(baseThicknessMm, 'baseThicknessMm');
  const referenceBase = finitePositive(options.referenceBaseMm, 'referenceBaseMm', GRAPA_REFERENCE_BASE_MM);
  const referenceClearance = finitePositive(options.referenceClearanceMm, 'referenceClearanceMm', GRAPA_REFERENCE_CLEARANCE_MM);
  const referenceWall = finitePositive(options.referenceWallMm, 'referenceWallMm', GRAPA_REFERENCE_WALL_MM);
  const referenceArm = finitePositive(options.referenceArmMm, 'referenceArmMm', GRAPA_REFERENCE_ARM_MM);
  const referenceLip = finitePositive(options.referenceLipMm, 'referenceLipMm', GRAPA_REFERENCE_LIP_MM);
  const referenceLipDepth = finitePositive(options.referenceLipDepthMm, 'referenceLipDepthMm', GRAPA_REFERENCE_LIP_DEPTH_MM);
  const scale = base / referenceBase;
  const clearance = referenceClearance * scale;
  const opening = base + clearance;
  const wall = referenceWall * scale;
  const arm = referenceArm * scale;
  const lip = referenceLip * scale;
  const lipDepth = referenceLipDepth * scale;
  if (wall < 0.3 || arm < 0.3 || lip < 0.05 || lipDepth < 0.2) {
    throw new RangeError('The selected base is too thin for a printable, proportionally scaled U-clip.');
  }
  return Object.freeze({
    baseThicknessMm: Number(base.toFixed(4)),
    referenceBaseMm: referenceBase,
    scale: Number(scale.toFixed(6)),
    clearanceMm: Number(clearance.toFixed(4)),
    openingMm: Number(opening.toFixed(4)),
    halfOpeningMm: Number((opening / 2).toFixed(4)),
    wallMm: Number(wall.toFixed(4)),
    armMm: Number(arm.toFixed(4)),
    outerHeightMm: Number((opening + 2 * wall).toFixed(4)),
    retainingLipMm: Number(lip.toFixed(4)),
    retainingLipDepthMm: Number(lipDepth.toFixed(4)),
  });
}

/** Clearance opening for a C-clip that receives two mating sheet tabs. */
export function resolveSalienteClipFit(sheetThicknessMm, options = {}) {
  const thickness = finitePositive(sheetThicknessMm, 'sheetThicknessMm');
  const clearance = clamp(Number.isFinite(Number(options.clearanceMm)) ? Number(options.clearanceMm) : 0.8, 0.2, 2.0);
  return Object.freeze({
    sheetThicknessMm: Number(thickness.toFixed(4)),
    totalTabThicknessMm: Number((2 * thickness).toFixed(4)),
    clearanceMm: Number(clearance.toFixed(4)),
    openingMm: Number((2 * thickness + clearance).toFixed(4)),
  });
}

/** Normalize and validate an M3 female-thread profile before constructing WASM geometry. */
export function resolveFemaleThreadDimensions(definition = {}) {
  const height = finitePositive(definition.alto, 'thread height', 6);
  const rootRadius = finitePositive(definition.interior, 'thread root radius', 1.25);
  const outerRadius = finitePositive(definition.exterior, 'thread boss radius', 3);
  const pitch = finitePositive(definition.pitch, 'thread pitch', 0.5);
  const depth = finitePositive(definition.depth, 'thread depth', 0.4);
  const floor = clamp(Number.isFinite(Number(definition.blindFloorMm)) ? Number(definition.blindFloorMm) : 0.8, 0.4, Math.min(2, height * 0.5));
  if (outerRadius <= rootRadius + depth + 0.35) {
    throw new RangeError('The M3 threaded tower needs at least 0.35 mm of material outside the thread crest.');
  }
  const threadLength = height - floor;
  if (threadLength < pitch * 1.5) throw new RangeError('The M3 threaded tower is too short for a stable female thread.');
  return Object.freeze({ height, rootRadius, outerRadius, pitch, depth, blindFloorMm: floor, threadLength });
}

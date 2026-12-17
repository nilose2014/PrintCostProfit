/**
 * MoldLab-owned parametric design rules for Apilado drawer hinges.
 *
 * The resolver centralises print-fit clearances and derives the pin, barrel,
 * carrier, anchor and retainer dimensions from the selected material/wall and
 * the user's fit controls. Geometry builders consume this contract rather than
 * embedding separate magic tolerances in each part builder.
 */
const finitePositive = (value, fallback) => {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : fallback;
};
const clamp = (value, low, high) => Math.min(high, Math.max(low, value));

export const APILADO_HINGE_DESIGN_SCHEMA = 'moldlab.apilado-hinge-design';
export const APILADO_HINGE_DESIGN_VERSION = 1;

export function resolveApiladoHingeDesign(options = {}, { petalHeightMm = options.floorHeightMm } = {}) {
  const wallMm = finitePositive(options.wallMm, 1.6);
  const pinDiameterMm = finitePositive(options.hingePinDiameterMm, 4);
  const radialClearanceMm = finitePositive(options.hingeClearanceMm, 0.2);
  const clipClearanceMm = finitePositive(options.hingeClipClearanceMm, 0.16);
  const retainerInterferenceMm = finitePositive(options.hingeRetainerInterferenceMm, 0.16);
  const heightMm = finitePositive(petalHeightMm, 30);

  const pinRadiusMm = pinDiameterMm / 2;
  const boreRadiusMm = pinRadiusMm + radialClearanceMm;
  const barrelWallMm = Math.max(0.9, wallMm * 0.9);
  const barrelOuterRadiusMm = boreRadiusMm + barrelWallMm;
  const pinLengthMm = Math.max(8, Math.min(heightMm * 0.62, 16));
  const anchorLengthMm = pinLengthMm * 0.36;
  const anchorGapMm = Math.max(0.35, radialClearanceMm * 1.2);
  const leafLengthMm = Math.max(1.4, (pinLengthMm - anchorLengthMm - anchorGapMm * 2) / 2);
  const leafOffsetMm = anchorLengthMm / 2 + anchorGapMm + leafLengthMm / 2;

  const frameThicknessMm = clamp(wallMm * 1.55, 1.4, 2.2);
  const clipTopThicknessMm = Math.max(0.8, wallMm * 0.65);
  const clipLegThicknessMm = Math.max(0.65, wallMm * 0.5);
  const clipRadialSpanMm = 3 + clipClearanceMm * 2;
  const clipRetentionOverlapMm = clipLegThicknessMm - clipClearanceMm;

  const retainerOuterRadiusMm = pinRadiusMm + Math.max(0.9, wallMm * 0.7);
  const retainerBoreRadiusMm = pinRadiusMm - retainerInterferenceMm / 2;
  const retainerWallMm = retainerOuterRadiusMm - retainerBoreRadiusMm;

  if (clipClearanceMm > wallMm * 0.25 + 1e-8) {
    throw new RangeError('La holgura del clip supera el 25 % de la pared disponible y puede perder retención.');
  }
  if (!(clipRetentionOverlapMm > 0.2)) {
    throw new RangeError('El clip no conserva suficiente solape para retener el soporte de bisagra.');
  }
  if (!(retainerBoreRadiusMm >= 0.3 && retainerWallMm >= 0.6)) {
    throw new RangeError('La interferencia de la arandela deja una pared o un taladro no fabricable.');
  }

  return Object.freeze({
    schema: APILADO_HINGE_DESIGN_SCHEMA,
    schemaVersion: APILADO_HINGE_DESIGN_VERSION,
    wallMm, pinDiameterMm, pinRadiusMm, radialClearanceMm,
    boreRadiusMm, boreDiameterMm: boreRadiusMm * 2,
    barrelWallMm, barrelOuterRadiusMm,
    pinLengthMm, anchorLengthMm, anchorGapMm, leafLengthMm, leafOffsetMm,
    frameThicknessMm, clipClearanceMm, clipTopThicknessMm, clipLegThicknessMm,
    clipRadialSpanMm, clipRetentionOverlapMm,
    retainerInterferenceMm, retainerOuterRadiusMm, retainerBoreRadiusMm,
    retainerOuterDiameterMm: retainerOuterRadiusMm * 2,
    retainerBoreDiameterMm: retainerBoreRadiusMm * 2,
    retainerWallMm,
  });
}

/**
 * MoldLab-owned dimensional contract for the Apilado central crown.
 * The crown is the structural ring that supports the drawer hinge carriers
 * and covers the lower telescopic-foot region without constraining the tube.
 */
const finitePositive = (value, fallback) => {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : fallback;
};

export const APILADO_CROWN_DESIGN_SCHEMA = 'moldlab.apilado-crown-design';
export const APILADO_CROWN_DESIGN_VERSION = 1;

export function resolveApiladoCrownDesign(options = {}, hinge = {}, {
  footApothemMm, footHeightMm, drawerInnerRadiusMm,
} = {}) {
  const footApothem = finitePositive(footApothemMm, 11.6);
  const footHeight = finitePositive(footHeightMm, 8);
  const drawerInnerRadius = finitePositive(drawerInnerRadiusMm, footApothem + 4.5);
  const clearance = Math.max(0.1, Number(options.tubeClearanceMm) || 0.3);
  const frameThickness = finitePositive(hinge.frameThicknessMm, 2.2);
  const innerApothemMm = footApothem + clearance;
  const preferredOuter = innerApothemMm + Math.max(2.4, frameThickness * 1.7);
  const outerApothemMm = Math.min(
    drawerInnerRadius - 0.35,
    Math.max(preferredOuter, innerApothemMm + frameThickness * 1.25),
  );
  const bottomOffsetMm = Math.min(1.5, Math.max(0.8, frameThickness * 0.68));
  const topOffsetMm = Math.max(bottomOffsetMm + 0.8, Math.min(8, footHeight));
  if (!(outerApothemMm > innerApothemMm && topOffsetMm > bottomOffsetMm)) {
    throw new RangeError('La corona central no conserva pared ni altura suficiente para apoyar las bisagras.');
  }
  return Object.freeze({
    schema: APILADO_CROWN_DESIGN_SCHEMA,
    schemaVersion: APILADO_CROWN_DESIGN_VERSION,
    sides: 6,
    innerApothemMm,
    outerApothemMm,
    radialWallMm: outerApothemMm - innerApothemMm,
    bottomOffsetMm,
    topOffsetMm,
    heightMm: topOffsetMm - bottomOffsetMm,
    tubeRadialClearanceMm: clearance,
    seatsOnTubeFoot: true,
    supportsHingeCarrier: true,
  });
}

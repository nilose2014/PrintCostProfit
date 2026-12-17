/**
 * Native dimensional contract for Apilado's open-top drawer shells.
 * Wall flare, inner return, side cheeks and internal bearing ledges are derived
 * from the current project dimensions; no legacy application code is used.
 */
const clamp = (value, minimum, maximum) => Math.max(minimum, Math.min(maximum, value));
const finite = (value, fallback) => Number.isFinite(Number(value)) ? Number(value) : fallback;
const toRad = (degrees) => degrees * Math.PI / 180;

export const APILADO_DRAWER_DESIGN_SCHEMA = 'moldlab.apilado-drawer-design';
export const APILADO_DRAWER_DESIGN_VERSION = 1;

export function resolveApiladoDrawerDesign(input = {}) {
  const startAngleRad = finite(input.startAngle, 0);
  const angleWidthRad = finite(input.angleWidth, 0);
  const z0Mm = finite(input.z0, 0);
  const heightMm = finite(input.height, 0);
  const innerRadiusMm = finite(input.innerRadius, 0);
  const outerRadiusMm = finite(input.outerRadius, 0);
  // Respect the actual wall settings, including the 0.8 mm Eco preset.
  const wallThicknessMm = Math.max(0.6, finite(input.wall, 1.6));
  const outerWallThicknessMm = Math.max(0.4, finite(input.outerWallThickness, wallThicknessMm));
  const floorThicknessMm = Math.max(0.8, finite(input.floorThickness, 1.6));
  const hingeBarrelOuterRadiusMm = Math.max(0, finite(input.hingeBarrelOuterRadius, 0));

  const radialSpanMm = outerRadiusMm - innerRadiusMm;
  if (!(Number.isFinite(startAngleRad) && angleWidthRad > toRad(5)
    && heightMm > floorThicknessMm + wallThicknessMm * 2
    && radialSpanMm > wallThicknessMm * 4 && innerRadiusMm > 0)) {
    throw new RangeError('El cajón no tiene espacio suficiente para sus paredes y fondo.');
  }

  const wallBaseOverlapMm = Math.min(0.08, floorThicknessMm * 0.05);
  const outerWallProfile = Object.freeze([
    Object.freeze({ zFraction: 0, radialOffsetMm: -0.275 * outerWallThicknessMm }),
    Object.freeze({ zFraction: 0.22, radialOffsetMm: 0.025 * outerWallThicknessMm }),
    Object.freeze({ zFraction: 0.48, radialOffsetMm: 0.575 * outerWallThicknessMm }),
    Object.freeze({ zFraction: 0.76, radialOffsetMm: 1.075 * outerWallThicknessMm }),
    Object.freeze({ zFraction: 1, radialOffsetMm: 1.375 * outerWallThicknessMm }),
  ]);

  const innerWallHeightMm = Math.min(heightMm * 0.62, 18);
  const innerWallRootRadiusMm = innerRadiusMm + 2 * hingeBarrelOuterRadiusMm + wallThicknessMm;
  const innerWallProfile = Object.freeze([
    Object.freeze({ zFraction: 0, radialOffsetMm: 0.219 * wallThicknessMm }),
    Object.freeze({ zFraction: 0.35, radialOffsetMm: 0.469 * wallThicknessMm }),
    Object.freeze({ zFraction: 1, radialOffsetMm: 0.594 * wallThicknessMm }),
  ]);

  const sideInnerOffsetMm = Math.max(0.7, wallThicknessMm * 0.6875);
  const sideOuterOffsetMm = Math.max(1, outerWallThicknessMm * 1.275);
  const sideTopOuterOffsetMm = outerWallThicknessMm * 1.375;
  const sideTopInnerOffsetMm = Math.max(1.8, wallThicknessMm * 2);
  const sideTopInsetMm = Math.min(5, heightMm * 0.16);
  const sideWallAngleInsetRad = Math.min(toRad(0.45), angleWidthRad * 0.015);

  // Ledges scale with drawer height and available radial span. Their centres
  // are kept close enough to the cheeks for a positive overlap, including Eco.
  const ledgeInnerInsetMm = Math.max(1.25, wallThicknessMm * 1.25);
  const ledgeOuterInsetMm = Math.max(2.5, outerWallThicknessMm * 2.5);
  const ledgeStartRadiusMm = innerRadiusMm + ledgeInnerInsetMm;
  const ledgeEndRadiusMm = outerRadiusMm - ledgeOuterInsetMm;
  const ledgeRadialLengthMm = ledgeEndRadiusMm - ledgeStartRadiusMm;
  if (!(ledgeRadialLengthMm >= Math.max(6, wallThicknessMm * 3))) {
    throw new RangeError('El cajón no deja longitud suficiente para los apoyos interiores.');
  }

  const supportLedgeElevationMm = clamp(heightMm * (4 / 30), 1.2, 4);
  const supportLedgeThicknessMm = clamp(heightMm * (1.8 / 30), 0.8, 1.8);
  const supportLedgeTopMarginMm = Math.max(1.5, heightMm * 0.12);
  const maximumLedgeTopOffsetMm = heightMm - supportLedgeTopMarginMm;
  const supportLedgeBottomOffsetMm = Math.min(
    supportLedgeElevationMm,
    maximumLedgeTopOffsetMm - supportLedgeThicknessMm,
  );
  if (!(supportLedgeBottomOffsetMm >= Math.max(0.6, floorThicknessMm * 0.6))) {
    throw new RangeError('La altura del cajón no permite colocar apoyos interiores resistentes.');
  }

  const supportLedgeHalfThicknessMm = Math.max(0.55, wallThicknessMm * 0.34);
  const supportLedgeCentreRadiusMm = (ledgeStartRadiusMm + ledgeEndRadiusMm) / 2;
  const requiredLedgeOffsetRad = sideWallAngleInsetRad + Math.atan(
    (wallThicknessMm / 2 + supportLedgeHalfThicknessMm * 0.65) / Math.max(1, supportLedgeCentreRadiusMm),
  );
  const supportLedgeAngleInsetRad = Math.min(
    angleWidthRad * 0.12,
    Math.max(toRad(1.2), Math.min(toRad(2), requiredLedgeOffsetRad)),
  );

  const heelRadialWidthMm = Math.max(1.8, wallThicknessMm * 1.6);
  const heelTangentialWidthMm = Math.max(2.2, outerRadiusMm * Math.tan(angleWidthRad / 2) * 0.48);
  const heelHeightMm = floorThicknessMm * 0.52;

  return Object.freeze({
    schema: APILADO_DRAWER_DESIGN_SCHEMA,
    schemaVersion: APILADO_DRAWER_DESIGN_VERSION,
    startAngleRad,
    angleWidthRad,
    z0Mm,
    heightMm,
    innerRadiusMm,
    outerRadiusMm,
    radialSpanMm,
    wallThicknessMm,
    outerWallThicknessMm,
    floorThicknessMm,
    wallBaseOverlapMm,
    outerWallProfile,
    innerWallHeightMm,
    innerWallRootRadiusMm,
    innerWallProfile,
    sideInnerOffsetMm,
    sideOuterOffsetMm,
    sideTopOuterOffsetMm,
    sideTopInnerOffsetMm,
    sideTopInsetMm,
    sideWallAngleInsetRad,
    ledgeStartRadiusMm,
    ledgeEndRadiusMm,
    ledgeRadialLengthMm,
    supportLedgeElevationMm: supportLedgeBottomOffsetMm,
    supportLedgeThicknessMm,
    supportLedgeTopMarginMm,
    supportLedgeHalfThicknessMm,
    supportLedgeAngleInsetRad,
    heelRadialWidthMm,
    heelTangentialWidthMm,
    heelHeightMm,
  });
}

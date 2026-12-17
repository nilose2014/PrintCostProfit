/**
 * Dimensional contract for the Apilado base / first telescopic-stage interface.
 * Apothem is not the radial envelope of a hexagon: its circumradius is
 * apothem / cos(30°). This resolver keeps the real six-flat support inside
 * the first tube bore while preserving the specified 0.6 mm running gap.
 */
export const APILADO_BASE_INTERFACE_SCHEMA = 'moldlab.foldable.apilado-base-interface';
export const APILADO_BASE_INTERFACE_VERSION = '1.1.0';
export const APILADO_BASE_RUNNING_CLEARANCE_MM = 0.6;
export const APILADO_BASE_MIN_SUPPORT_WALL_MM = 0.6;
export const APILADO_BASE_BAYONET_KEEP_OUT_MM = 0.5;
export const APILADO_BASE_PREFERRED_FOOT_ENGAGEMENT_MM = 2.0;
export const APILADO_BASE_MIN_FOOT_ENGAGEMENT_MM = 0.5;

const finitePositive = (value, fallback, label) => {
  const number = Number(value);
  if (!Number.isFinite(number) || number <= 0) {
    if (fallback == null) throw new RangeError(`${label} debe ser mayor que cero.`);
    return fallback;
  }
  return number;
};

/** Resolve all support dimensions from the actual first-stage tube and base. */
export function resolveApiladoBaseInterfaceDesign({
  tubeOuterRadiusMm,
  firstTubeInnerRadiusMm,
  baseInnerRadiusMm,
  centralRodDiameterMm,
  runningClearanceMm = APILADO_BASE_RUNNING_CLEARANCE_MM,
  baseWallTopZMm = null,
  firstTubeFootBaseZMm = null,
  firstTubeFootHeightMm = null,
  firstJointPinAxisZMm = null,
  firstJointPinEnvelopeDiameterMm = null,
  firstJointGrooveStartZMm = null,
  bayonetKeepOutMm = APILADO_BASE_BAYONET_KEEP_OUT_MM,
} = {}) {
  const tubeOuter = finitePositive(tubeOuterRadiusMm, null, 'El radio exterior del tubo fijo');
  const firstTubeInner = finitePositive(firstTubeInnerRadiusMm, null, 'El radio interior del primer tubo');
  const baseInner = finitePositive(baseInnerRadiusMm, null, 'El radio interior de la base');
  const rodDiameter = finitePositive(centralRodDiameterMm, null, 'El diámetro de la varilla central');
  const clearance = Number(runningClearanceMm);
  if (!Number.isFinite(clearance) || clearance < 0.1 || clearance > 1.5) {
    throw new RangeError('La holgura radial del soporte de base debe estar entre 0,1 y 1,5 mm.');
  }

  const cos30 = Math.cos(Math.PI / 6);
  const preferredHubInnerRadius = Math.max(5.2, tubeOuter - 1.8);
  const preferredTopApothem = Math.min(tubeOuter - 0.3, preferredHubInnerRadius + 1.5);
  const maximumSafeCircumradius = firstTubeInner - clearance;
  const maximumSafeApothem = maximumSafeCircumradius * cos30;
  const pedestalTopApothemMm = Math.min(preferredTopApothem, maximumSafeApothem);
  const hubInnerRadiusMm = Math.min(
    preferredHubInnerRadius,
    pedestalTopApothemMm - APILADO_BASE_MIN_SUPPORT_WALL_MM,
  );
  const minimumRodBoreRadius = rodDiameter / 2 + 0.6;

  if (!(maximumSafeCircumradius > 0 && pedestalTopApothemMm > 0)) {
    throw new RangeError('El primer tubo no deja espacio radial para el soporte hexagonal de la base.');
  }
  if (hubInnerRadiusMm < minimumRodBoreRadius) {
    throw new RangeError('El diámetro del tubo fijo no permite conservar la holgura de la varilla y el espesor del soporte hexagonal de la base.');
  }
  if (!(pedestalTopApothemMm > hubInnerRadiusMm)) {
    throw new RangeError('El soporte hexagonal de la base no conserva pared imprimible alrededor de la varilla.');
  }

  const hubOuterRadiusMm = Math.max(baseInner + 1.8, tubeOuter + 5.2);
  const pedestalBottomApothemMm = Math.max(hubOuterRadiusMm + 1.8, tubeOuter + 7);
  const pedestalTopCircumradiusMm = pedestalTopApothemMm / cos30;
  const actualRadialClearanceMm = firstTubeInner - pedestalTopCircumradiusMm;
  const supportWallAtFlatMm = pedestalTopApothemMm - hubInnerRadiusMm;
  const webRootRadiusMm = Math.min(
    Math.max(tubeOuter + 0.6, hubOuterRadiusMm - 3.5),
    pedestalTopApothemMm + 2.0,
  );

  const verticalInputs = [baseWallTopZMm, firstTubeFootBaseZMm, firstTubeFootHeightMm,
    firstJointPinAxisZMm, firstJointPinEnvelopeDiameterMm, firstJointGrooveStartZMm];
  const hasVerticalContract = verticalInputs.every((value) => value != null && Number.isFinite(Number(value)));
  let vertical = null;
  if (verticalInputs.some((value) => value != null) && !hasVerticalContract) {
    throw new TypeError('Faltan cotas verticales para resolver la unión base-pie-pasador de Apilado.');
  }
  if (hasVerticalContract) {
    const baseWallTop = Number(baseWallTopZMm);
    const footBase = Number(firstTubeFootBaseZMm);
    const footHeight = Number(firstTubeFootHeightMm);
    const pinAxis = Number(firstJointPinAxisZMm);
    const pinEnvelope = finitePositive(firstJointPinEnvelopeDiameterMm, null, 'El diámetro de la envolvente del pasador');
    const grooveStart = Number(firstJointGrooveStartZMm);
    const keepOut = Number(bayonetKeepOutMm);
    if (!(footHeight > 0) || !Number.isFinite(keepOut) || keepOut < 0.2 || keepOut > 1.5) {
      throw new RangeError('Las cotas verticales del pie y la holgura de seguridad de la bayoneta no son válidas.');
    }
    const pinBottomZ = pinAxis - pinEnvelope / 2;
    const maximumSafePedestalTopZ = grooveStart - keepOut;
    const preferredEngagement = Math.min(APILADO_BASE_PREFERRED_FOOT_ENGAGEMENT_MM, footHeight * 0.25);
    const preferredTopZ = Math.max(baseWallTop + 0.35, footBase + preferredEngagement);
    const pedestalTopZMm = Math.min(preferredTopZ, maximumSafePedestalTopZ);
    const pedestalFootEngagementMm = pedestalTopZMm - footBase;
    const pedestalTopToGrooveClearanceMm = grooveStart - pedestalTopZMm;
    const pedestalTopToPinBottomClearanceMm = pinBottomZ - pedestalTopZMm;
    const pedestalTopToFootEndClearanceMm = footBase + footHeight - pedestalTopZMm;
    const minimumEngagement = Math.min(APILADO_BASE_MIN_FOOT_ENGAGEMENT_MM, footHeight * 0.12);
    if (pedestalTopZMm <= baseWallTop || pedestalFootEngagementMm < minimumEngagement - 1e-6) {
      throw new RangeError('La base deja un apoyo axial insuficiente para fijar el primer tubo sin invadir el recorrido del pasador.');
    }
    if (pedestalTopToGrooveClearanceMm < keepOut - 1e-6 || pedestalTopToPinBottomClearanceMm <= 0) {
      throw new RangeError('El soporte hexagonal invade la zona de seguridad de la primera ranura bayoneta.');
    }
    if (pedestalTopToFootEndClearanceMm <= 0) {
      throw new RangeError('El soporte hexagonal sobresale del pie del primer tubo telescópico.');
    }
    vertical = {
      baseWallTopZMm: baseWallTop,
      firstTubeFootBaseZMm: footBase,
      firstTubeFootHeightMm: footHeight,
      firstJointPinAxisZMm: pinAxis,
      firstJointPinEnvelopeDiameterMm: pinEnvelope,
      firstJointGrooveStartZMm: grooveStart,
      bayonetKeepOutMm: keepOut,
      pedestalTopZMm,
      pedestalFootEngagementMm,
      pedestalTopToGrooveClearanceMm,
      pedestalTopToPinBottomClearanceMm,
      pedestalTopToFootEndClearanceMm,
      maximumSafePedestalTopZMm: maximumSafePedestalTopZ,
      preferredFootEngagementMm: preferredEngagement,
      minimumFootEngagementMm: minimumEngagement,
    };
  }

  return Object.freeze({
    schema: APILADO_BASE_INTERFACE_SCHEMA,
    version: APILADO_BASE_INTERFACE_VERSION,
    tubeOuterRadiusMm: tubeOuter,
    firstTubeInnerRadiusMm: firstTubeInner,
    runningClearanceMm: clearance,
    preferredHubInnerRadiusMm: preferredHubInnerRadius,
    hubInnerRadiusMm,
    hubOuterRadiusMm,
    pedestalBottomApothemMm,
    pedestalTopApothemMm,
    pedestalTopCircumradiusMm,
    actualRadialClearanceMm,
    supportWallAtFlatMm,
    minimumRodBoreRadiusMm: minimumRodBoreRadius,
    webRootRadiusMm,
    hexCircumradiusFormula: 'apothem/cos(30deg)',
    ...(vertical || {}),
  });
}

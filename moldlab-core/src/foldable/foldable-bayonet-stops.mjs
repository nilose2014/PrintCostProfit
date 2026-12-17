/**
 * Native MoldLab dimensional contract for telescopic bayonet hard stops.
 *
 * The L-track has two finite angular ends. Their remaining wall stock is the
 * bearing section that prevents a radial pin from tearing through the sleeve
 * at the end of the locking turn. This resolver keeps that stock consistent
 * with the requested groove depth for every telescopic architecture.
 */
export const FOLDABLE_BAYONET_STOP_SCHEMA = 'moldlab.foldable-bayonet-hard-stops';
export const FOLDABLE_BAYONET_STOP_VERSION = 1;
export const FOLDABLE_BAYONET_MIN_BACKING_WALL_MM = 0.8;
export const FOLDABLE_BAYONET_MIN_GROOVE_DEPTH_MM = 0.2;

const finitePositive = (value, label) => {
  const number = Number(value);
  if (!Number.isFinite(number) || number <= 0) {
    throw new TypeError(`${label} debe ser un número positivo.`);
  }
  return number;
};

/**
 * Resolve the groove cut depth while preserving backing material at both
 * physical angular stops. `direction` describes the CAD track orientation:
 * Apilado/Compacto turn toward negative angles; Antena turns positive.
 */
export function resolveFoldableBayonetStopDesign(input = {}) {
  const wallMm = finitePositive(input.wallMm, 'El espesor de pared del tubo');
  const requestedGrooveDepthMm = finitePositive(input.requestedGrooveDepthMm ?? input.grooveDepthMm, 'La profundidad solicitada de la ranura');
  const pinDiameterMm = finitePositive(input.pinDiameterMm, 'El diámetro del pasador');
  const lockRotationDeg = finitePositive(input.lockRotationDeg, 'El giro de bloqueo');
  const radialClearanceMm = Math.max(0, Number(input.radialClearanceMm ?? 0));
  const seatDropMm = Math.max(0, Number(input.seatDropMm ?? 0));
  const direction = input.direction === 'inward' ? 'inward' : 'outward';
  if (!Number.isFinite(radialClearanceMm) || !Number.isFinite(seatDropMm)) {
    throw new TypeError('Las holguras de la ranura y del asiento deben ser numéricas.');
  }
  const minimumBackingWallMm = Math.max(FOLDABLE_BAYONET_MIN_BACKING_WALL_MM, pinDiameterMm * 0.2);
  const maximumGrooveDepthMm = wallMm - minimumBackingWallMm;
  if (maximumGrooveDepthMm < FOLDABLE_BAYONET_MIN_GROOVE_DEPTH_MM - 1e-9) {
    throw new RangeError('El espesor del tubo es insuficiente para mantener la pared de refuerzo mínima detrás del tope de bayoneta.');
  }
  const effectiveGrooveDepthMm = Math.round(Math.min(requestedGrooveDepthMm, maximumGrooveDepthMm) * 1e6) / 1e6;
  if (effectiveGrooveDepthMm < FOLDABLE_BAYONET_MIN_GROOVE_DEPTH_MM - 1e-9) {
    throw new RangeError('La ranura de bayoneta necesita al menos 0,2 mm de profundidad efectiva.');
  }
  const stopBackingWallMm = Math.round((wallMm - effectiveGrooveDepthMm) * 1e6) / 1e6;
  const nominalStopBearingAreaMm2 = pinDiameterMm * stopBackingWallMm;
  const minimumStopBearingAreaMm2 = pinDiameterMm * minimumBackingWallMm;
  const lockingStopAngleDeg = direction === 'inward' ? lockRotationDeg : -lockRotationDeg;

  return Object.freeze({
    schema: FOLDABLE_BAYONET_STOP_SCHEMA,
    version: FOLDABLE_BAYONET_STOP_VERSION,
    direction,
    wallMm,
    requestedGrooveDepthMm,
    effectiveGrooveDepthMm,
    maximumGrooveDepthMm,
    radialClearanceMm,
    pinDiameterMm,
    lockRotationDeg,
    seatDropMm,
    minimumBackingWallMm,
    stopBackingWallMm,
    nominalStopBearingAreaMm2,
    minimumStopBearingAreaMm2,
    entryStopAngleDeg: 0,
    lockingStopAngleDeg,
    angularTravelDeg: lockRotationDeg,
    physicalEntryStop: true,
    physicalLockStop: true,
    stopWallRule: 'minimum-backing-wall-stock',
    strengthCertification: false,
  });
}

/**
 * Stable public facade for PCP catalogue accessories. Geometry is delegated to
 * independent component builders; the old import path remains compatible.
 */
import { CATALOGUE, SIZE, UNION } from './accessory-catalogue-shared.mjs?build=2.1.0';
import { buildEyelet } from './accessory-catalogue-rings.mjs?build=2.1.0';
import { buildHook } from './accessory-catalogue-hook.mjs?build=2.1.0';
import { buildThreadTower } from './accessory-catalogue-thread-tower.mjs?build=2.1.0';
import { buildGrapa } from './accessory-catalogue-grapa.mjs?build=2.1.0';
import { buildSalienteTab } from './accessory-catalogue-protrusion.mjs?build=2.1.0';

export { buildEyelet, buildHook, buildThreadTower, buildGrapa, buildSalienteTab };

/** Build native catalogue solids from saved editor properties. */
export function buildCatalogueHardware(runtime, accessory, { sheetThicknessMm = 0.6, baseThicknessMm = 6 } = {}) {
  if (!runtime?.Manifold || !runtime?.CrossSection) throw new TypeError('A MoldLab Manifold runtime is required.');
  if (!accessory || typeof accessory !== 'object' || !accessory.frame?.p) throw new TypeError('A positioned catalogue accessory is required.');
  const type = accessory.tipo;
  if (type === 'argolla' || type === 'arito') return buildEyelet(runtime, accessory, type, sheetThicknessMm);
  if (type === 'gancho') return buildHook(runtime, accessory);
  if (type === 'rosca') return buildThreadTower(runtime, accessory);
  if (type === 'grapa') return buildGrapa(runtime, accessory, sheetThicknessMm, baseThicknessMm);
  if (type === 'saliente') return buildSalienteTab(runtime, accessory, sheetThicknessMm);
  throw new RangeError(`Unsupported catalogue hardware type: ${String(type)}`);
}

export const CATALOGUE_HARDWARE_TYPES = Object.freeze(['argolla', 'arito', 'rosca', 'gancho', 'cuello', 'bisagra', 'grapa', 'saliente']);
export const CATALOGUE_HARDWARE_DEFAULTS = Object.freeze({
  sizes: SIZE,
  union: UNION,
  catalogue: CATALOGUE,
  ring: { argollaRoundedThicknessMm: 2, argollaMaxThicknessMm: 5, argollaFlatUsesSheetThickness: true, aritoUsesSheetThickness: true },
  hook: { defaultHoleRadiusMm: CATALOGUE.gancho.inner, defaultBodyWidthMm: CATALOGUE.gancho.width, tipAngleDeg: -35, maxRotationDeg: 45, maxOutsideOffsetMm: 10 },
  hinge: { pinDiameterMm: 2, radialPlayMm: 0.3, pinClearanceMm: 0.1, knuckleWallMm: 1.2, knuckleLengthMm: 10, separationMm: 0, betweenKnucklesMm: 0.2 },
  neck: { majorDiameterMm: CATALOGUE.cuello.majorDiameter, pitchMm: CATALOGUE.cuello.pitch, threadDepthMm: CATALOGUE.cuello.threadDepth, lengthMm: CATALOGUE.cuello.length },
  fixedConnections: { grapaWidthMm: CATALOGUE.grapa.width, grapaClipLengthMm: CATALOGUE.grapa.clipLength, salienteWidthMm: CATALOGUE.saliente.width, salienteAxleDiameterMm: 2 * CATALOGUE.saliente.axleRadius },
  defaultSheetThicknessMm: 0.6,
});

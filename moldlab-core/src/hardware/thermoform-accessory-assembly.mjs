/**
 * Stable accessory assembly API. Geometry offsets and accessory identity
 * metadata are delegated to independently testable policies.
 */
import { applyAccessorySurfaceElevations } from './accessory-surface-elevation.mjs?build=2.1.0';
import { annotateAccessoryMeshes } from './accessory-mesh-annotations.mjs?build=2.1.0';

export { applyAccessorySurfaceElevations, sampleAccessorySurfaceHeight } from './accessory-surface-elevation.mjs?build=2.1.0';
export { annotateAccessoryMeshes } from './accessory-mesh-annotations.mjs?build=2.1.0';

export function assembleThermoformAccessoryMeshes(parts, accessories, field, plateThickness, placement = {}) {
  return applyAccessorySurfaceElevations(
    annotateAccessoryMeshes(Array.isArray(parts) ? parts : []),
    Array.isArray(accessories) ? accessories : [],
    field,
    plateThickness,
    placement,
  );
}

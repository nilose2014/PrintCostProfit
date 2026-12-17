/**
 * Compatibility facade for the thermoform accessory placement API.
 * Boundary maths, pointer projection and manufacturing-axis resolution are
 * implemented in independent modules with stable public entry points.
 */
export { canonicalizeThermoformBoundaryRing, sampleThermoformBoundaryPoint } from './accessory-boundary-frame.mjs?build=2.1.0';
export { projectThermoformPointerToBoundary } from './accessory-pointer-projection.mjs?build=2.1.0';
export { resolveThermoformAccessoriesAndAxis } from './accessory-axis-resolution.mjs?build=2.1.0';

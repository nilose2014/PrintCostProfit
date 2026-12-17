import { loadManifoldRuntime } from '../../src/geometry/manifold-runtime.mjs';
import { buildFoldableAssembly as buildFoldableAssemblyCore } from '../../src/foldable/foldable-geometry.mjs';
import { createFoldableHingeCalibrationKit as createFoldableHingeCalibrationKitCore } from '../../src/foldable/foldable-calibration.mjs';

// The test suite exercises the same native Manifold geometry runtime as the
// MoldLab Workspace. The runtime loader caches the WASM instance per process.
export const foldableTestManifoldRuntime = await loadManifoldRuntime();

export function buildFoldableAssemblyWithRuntime(input = {}, options = {}) {
  const manifoldRuntime = options.manifoldRuntime ?? foldableTestManifoldRuntime;
  return buildFoldableAssemblyCore(input, { ...options, manifoldRuntime });
}

export function createFoldableHingeCalibrationKitWithRuntime(input = {}, options = {}) {
  const manifoldRuntime = options.manifoldRuntime ?? foldableTestManifoldRuntime;
  return createFoldableHingeCalibrationKitCore(input, { ...options, manifoldRuntime });
}

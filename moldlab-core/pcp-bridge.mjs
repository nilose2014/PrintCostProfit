/**
 * PCP integration bridge for the independent MoldLab core.
 * No UI or legacy-clone files are imported here. PCP can use this module
 * to create validated project records and build real Manifold mould geometry.
 */
export * from './src/index.mjs';

export const PCP_MOLDLAB_CORE_VERSION = '2.1.0';
export const PCP_MOLDLAB_INTEGRATION_VERSION = '2.1.0';

export function getMoldLabCoreStatus() {
  return Object.freeze({
    engine: 'MoldLab Independent Core',
    engineVersion: PCP_MOLDLAB_CORE_VERSION,
    pcpVersion: PCP_MOLDLAB_INTEGRATION_VERSION,
    geometryBackend: 'Manifold',
    capabilities: [
      'validated colour-region projects',
      'real positive/negative mould geometry',
      'registration pins and clearance holes',
      'four native registration-pin modes with separate STL and 3MF delivery',
      'native parametric eight-type Thermoform hardware catalogue',
      'native image protection expander and laminate ramp',
      'native parametric grid-mode tooling conversion',
      'concave mesh-derived print footprints with safe convex fallback',
      'hexagonal anti-rotation split connectors',
      'integrated structural backing ribs',
      'solid boolean operations',
      'mould ventilation and channels',
      'split planning and registration',
      'STL and 3MF export',
      'manufacturing diagnostics',
      'automatic raster palette and connected-region analysis',
      'pixel-to-vector contours with holes',
      'automatic positive and negative mould generation from raster images',
      'browser-native STL, 3MF and complete manufacturing ZIP export',
      'stepped relief height assignment by colour',
      'real drilled vacuum vents and underside distribution channels',
      'parametric tooling settings and geometric manufacturing readiness checks',
      'ray-cast undercut visibility and six-axis pull-direction ranking',
      'configurable inward/outward draft taper on raster-derived reliefs',
      'per-region draft metadata and release diagnostics in manufacturing hand-off',
      'six-way print orientation optimisation for each split part',
      'automatic multi-plate XY packing with collision checks',
      'per-plate 3MF export with print orientation baked into STL/3MF meshes',
      'assembly-interface map and HTML assembly guide',
      'convex mesh-footprint extraction for print nesting',
      'SAT-based polygon-aware multi-plate placement with spacing control',
      'per-part mesh-derived overhang, bed-contact and stability screening',
      'native professional Thermoform two-sided tooling: mirrored, flat and rounded rear modes',
      'native professional Thermoform pressed-part generation from closed vector regions',
      'native professional Thermoform printable laminate with height, thickness and colour field',
      'native professional Thermoform flat and rounded rear-face generation',
      'native Thermoform SVG editor colour-map topology',
      'native vector colour reassignment while preserving empty filament channels',
      'native SVG region stretching and uniform border booleans',
      'visible per-document MoldLab versus compatibility-engine attribution',
      'worker integration with explicit compatibility fallbacks and visible engine attribution',
      'topology preflight for self-intersections, external holes, colour-body overlaps and plate-boundary violations',
      'integrated tool-release risk summary with recommended pull direction',
      'six-axis smart tooling comparison with per-axis undercut, draft risk and selectable re-analysis',
      'parametric external helical neck and internally threaded cap for Thermoform',
      'parametric two-leaf hinge with pin and mounting plates',
      'rear-side hinge duplication on double-sided Thermoform parts',
      'worker-safe transfer of front, rear and accessory mesh buffers',
      'native parametric meshes for all eight original catalogue hardware types included in professional STL and 3MF delivery',
      'catalogue-aware export that keeps integral hardware attached and separates only removable fittings',
      'export preflight blocks missing configured catalogue families, invalid removable meshes, missing ids and duplicate ids instead of silently omitting parts'
    ]
  });
}

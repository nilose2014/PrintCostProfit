/**
 * Core-owned image-expander ramp and annular support-foot construction.
 *
 * The section booleans, ramp stepping, signed-height policy and output roles
 * live in Core. The host injects its Manifold extrusion/mesh adapter so Core
 * does not own the WASM runtime or the caller's object lifetime.
 */
const EPS = 1e-6;
const finite = (value, fallback = 0) => Number.isFinite(Number(value)) ? Number(value) : fallback;

/** Return the signed forming height used by the pressed-part workflow. */
export function thermoformSignedFormedHeight(design, sourceColorIndex) {
  const colour = design?.colores?.[sourceColorIndex] || {};
  const formed = Math.max(0, finite(colour.formado));
  return colour.sentido === 'adentro' ? -formed : formed;
}

/**
 * Build the outward image-protection ramp as individually printable mesh
 * bodies, plus its continuous annular foot at z=0.
 *
 * @param {object} context Section-layout context from buildThermoformSectionLayout.
 * @param {object} design Effective thermoform design.
 * @param {number} baseZ Bottom Z of the pressed part.
 * @param {number} frameColor Colour index used by the structural foot.
 * @param {(section: object, z0: number, z1: number) => object|null} extrudeSection
 *        Host-provided CrossSection-to-mesh adapter. It must return null for
 *        degenerate sections, otherwise the final mesh payload.
 * @returns {Array<object>} Mesh-body descriptors matching the production contract.
 */
export function buildThermoformImageExpanderRamp({
  context,
  design,
  baseZ,
  frameColor,
  extrudeSection,
}) {
  if (!context?.expanderBand || !context?.expanderCore || !(context.expanderWidthMm > EPS)) return [];
  if (!Array.isArray(context.project?.regions) || !Array.isArray(context.sections)) {
    throw new TypeError('Image-expander ramp requires the production project regions and sections.');
  }
  if (typeof extrudeSection !== 'function') {
    throw new TypeError('Image-expander ramp requires a host extrusion adapter.');
  }

  const { arena, expanderCore, expanderBand, expanderWidthMm: width } = context;
  if (typeof arena?.keep !== 'function') throw new TypeError('Image-expander ramp requires the caller-owned Manifold arena.');
  const innerBoundary = arena.keep(expanderCore.offset(-0.06, 'Round', 2, 32));
  const bodies = [];

  for (let index = 0; index < context.project.regions.length; index += 1) {
    const region = context.project.regions[index];
    const height = thermoformSignedFormedHeight(design, region.sourceColorIndex);
    if (!(height > 0.05)) continue;

    const section = context.sections[index];
    if (!section) continue;
    const inside = arena.keep(section.intersect(expanderCore));
    const edge = arena.keep(inside.subtract(innerBoundary));
    if (edge.isEmpty() || edge.area() < 0.01) continue;

    const steps = Math.max(1, Math.min(16, Math.floor(height / 0.06), Math.ceil(width / 0.3)));
    for (let step = 0; step < steps; step += 1) {
      const d0 = width * step / steps;
      const d1 = width * (step + 1) / steps;
      const inner = d0 > EPS ? arena.keep(edge.offset(d0, 'Round', 2, 32)) : edge;
      const outer = arena.keep(edge.offset(d1, 'Round', 2, 32));
      const strip = arena.keep(outer.subtract(inner).intersect(expanderBand));
      const z0 = height * (1 - (step + 1) / steps);
      const z1 = height * (1 - step / steps);
      const mesh = extrudeSection(strip, z0, z1);
      if (mesh) {
        bodies.push({
          color: region.sourceColorIndex,
          malla: mesh,
          solido: true,
          accesorio: 'image-expander-ramp',
          nombre: 'Image protection ramp',
        });
      }
    }
  }

  // The ramp is supported by a continuous, flat annular foot at z=0.
  const foot = extrudeSection(expanderBand, baseZ, 0);
  if (foot) {
    bodies.push({
      color: frameColor,
      malla: foot,
      solido: true,
      accesorio: 'image-expander-foot',
      nombre: 'Image protection foot',
    });
  }
  return bodies;
}

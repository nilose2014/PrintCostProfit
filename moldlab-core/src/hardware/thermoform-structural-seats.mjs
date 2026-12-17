/**
 * MoldLab-owned structural perimeter seat and anchor-wall groove geometry.
 * The PCP integration bridge creates the design context and supplies the
 * caller-owned Manifold arena; Core owns the dimensions and boolean cuts.
 */
import { resolveThermoformPerimeterHeightMm, resolveThermoformMeshTopHeightMm } from '../fabrication/laminate-border-geometry.mjs?build=2.1.0';
import { measureThermoformFemaleSurfaceRange } from './thermoform-grid-seat-geometry.mjs?build=2.1.0';

const EPS = 1e-6;
const finite = (value, fallback = 0) => Number.isFinite(Number(value)) ? Number(value) : fallback;
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

/**
 * Resolve the real structural envelope that an attached hinge is allowed to
 * occupy. Coloured artwork can be taller than the outside rim; it must never
 * be used as the hinge height reference when a structural wall exists.
 */
export function resolveThermoformHingePlacementEnvelope(ctx, design, sheetThicknessMm, {
  mode = 'printed-sheet', bedPlaneZ = 0,
} = {}) {
  const op = design?.opciones || {};
  if (mode === 'pressed') {
    const contourTopZ = ctx?.wallBand
      ? resolveThermoformPerimeterHeightMm(finite(op.grosor, sheetThicknessMm), finite(op.pared?.alto, 0))
      : 0;
    return {
      mode, bedPlaneZ: finite(bedPlaneZ, 0), contourTopZ,
      contourHeightMm: Math.max(0, contourTopZ - finite(bedPlaneZ, 0)),
    };
  }
  const thickness = Math.max(0.4, finite(sheetThicknessMm, 1));
  const frameTopZ = ctx?.frameBand
    ? resolveThermoformMeshTopHeightMm(design, thickness) : thickness;
  const wallTopZ = ctx?.wallBand
    ? resolveThermoformPerimeterHeightMm(thickness, finite(op.pared?.alto, 0)) : thickness;
  const contourTopZ = ctx?.wallBand
    ? wallTopZ
    : ctx?.frameBand
      ? Math.max(thickness, frameTopZ)
      : Math.max(thickness, ctx?.designBorderBand ? resolveThermoformPerimeterHeightMm(thickness) : thickness);
  return {
    mode, bedPlaneZ: finite(bedPlaneZ, 0), contourTopZ,
    contourHeightMm: Math.max(0, contourTopZ - finite(bedPlaneZ, 0)),
  };
}


export function cutThermoformStructuralSeatsFromContext({ ctx, design, female, femaleSurface, clearance = 0, arena, field }) {
  if (!ctx?.supported) return { female, seats: [], reviewed: [{ role: 'structural-seat', status: 'unsupported', reason: ctx?.reason || 'missing-context' }] };
  if (!arena || typeof arena.keep !== 'function') throw new TypeError('MoldLab structural-seat cuts require an arena keep() callback.');
    const op = design.opciones || {};
    const thickness = clamp(finite(op.grosor, 1), 0.4, 20);
    const frameHeight = resolveThermoformMeshTopHeightMm(design, thickness);
    const wallHeight = resolveThermoformPerimeterHeightMm(thickness, finite(op.pared?.alto, 0));
    const definitions = [
      { role: 'perimeter-seat', section: ctx.frameBand, depthMm: frameHeight + 0.5 },
      { role: 'anchor-wall-groove', section: ctx.wallBand, depthMm: wallHeight + 0.5 },
    ];
    const seats = [], reviewed = [];
    let current = female;
    for (const definition of definitions) {
      if (!definition.section || definition.section.isEmpty() || definition.section.area() < 0.05) {
        reviewed.push({ role: definition.role, status: 'not-required-no-band' });
        continue;
      }
      let section = definition.section;
      if (clearance > EPS) section = arena.keep(section.offset(clearance, 'Round', 2, 24));
      const faceRange = measureThermoformFemaleSurfaceRange(section, field, femaleSurface);
      if (!faceRange) {
        reviewed.push({ role: definition.role, status: 'no-grid-contact-samples' });
        continue;
      }
      const cutBottom = faceRange.min - 0.05;
      // Keep the seat depth referenced to the lowest undisturbed contact
      // face; dilation from nearby relief must not turn a shallow perimeter
      // seat into a several-millimetre trench.
      const cutTop = faceRange.min + definition.depthMm;
      const cutter = arena.keep(section.extrude(Math.max(0.1, cutTop - cutBottom)).translate([0, 0, cutBottom]));
      const overlap = arena.keep(current.intersect(cutter));
      const removedVolumeMm3 = overlap.volume();
      if (!(removedVolumeMm3 > 1e-5)) {
        reviewed.push({ role: definition.role, status: 'no-female-intersection', faceRangeMm: faceRange, depthMm: definition.depthMm });
        continue;
      }
      const next = arena.keep(current.subtract(cutter));
      if (next.status() !== 'NoError' || next.isEmpty() || !(next.volume() > 0)) {
        const error = new Error(`The female grid tool became invalid while cutting the ${definition.role}.`);
        error.code = 'GRID_STRUCTURAL_SEAT_BOOLEAN_FAILED';
        error.details = { role: definition.role, removedVolumeMm3 };
        throw error;
      }
      current = next;
      seats.push({ role: definition.role, status: 'cut', clearanceMm: clearance,
        depthMm: Number(definition.depthMm.toFixed(3)), areaMm2: Number(section.area().toFixed(3)),
        removedVolumeMm3: Number(removedVolumeMm3.toFixed(3)),
        cutBoundsMm: { minZ: Number(cutBottom.toFixed(3)), maxZ: Number(cutTop.toFixed(3)) } });
      reviewed.push({ role: definition.role, status: 'cut' });
    }
    return { female: current, seats, reviewed };
}


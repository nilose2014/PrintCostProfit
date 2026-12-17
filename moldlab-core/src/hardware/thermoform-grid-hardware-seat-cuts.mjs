/**
 * Core-owned boolean construction of negative accessory seats in native grid
 * tooling. The host supplies accessory meshes, Manifold objects and lifetime
 * callbacks; this module owns the projection-to-cut decisions and metadata.
 * Front/rear policies deliberately retain their historical depth/tolerance differences.
 */
import { triangleMeshVerticalBounds } from '../geometry/manifold-mesh.mjs?build=2.1.0';
import {
  THERMOFORM_FRONT_GRID_SEAT_ROLES,
  THERMOFORM_REAR_GRID_SEAT_ROLES,
  projectThermoformAccessoryFootprint,
  measureThermoformFemaleSurfaceRange,
} from './thermoform-grid-seat-geometry.mjs?build=2.1.0';

const FRONT_EPS = 1e-6;
const REAR_EPS = 1e-7;

/**
 * Cut seats for accessories attached to the front sheet. `keep` registers all
 * transient CrossSections and Manifold solids in the caller's arena.
 */
export function cutThermoformFrontGridHardwareSeats(runtime, {
  female, femaleSurface, clearance, accessories = [], field = null,
  keep = (value) => value,
} = {}) {
  if (!female || typeof keep !== 'function') throw new TypeError('Front grid hardware seats require a female solid and a keep callback.');
  const attached = accessories.filter((item) => THERMOFORM_FRONT_GRID_SEAT_ROLES.includes(item.role));
  if (!attached.length) return { female, seats: [], reviewed: [] };
  let surfaceFloor = Infinity;
  for (const value of femaleSurface || []) surfaceFloor = Math.min(surfaceFloor, value);
  const cutBottom = surfaceFloor - 0.05;
  const seats = [], reviewed = [];
  let currentFemale = female;
  for (const item of attached) {
    const z = triangleMeshVerticalBounds(item.malla);
    const cutTop = z.maxZ + clearance + 0.08;
    if (!Number.isFinite(z.maxZ) || cutTop <= cutBottom + 0.05) {
      reviewed.push({ id: item.id, role: item.role, type: item.tipo, status: 'not-required-below-contact-face', reason: 'accessory-bounds-do-not-reach-female-contact-face', clearanceMm: clearance, accessoryBoundsMm: z, cutBoundsMm: { minZ: Number(cutBottom.toFixed(3)), maxZ: Number(cutTop.toFixed(3)) } });
      continue;
    }
    const footprintData = projectThermoformAccessoryFootprint(runtime, item.malla, clearance, { keep });
    if (!footprintData) {
      const error = new Error(`Could not derive the MoldLab negative seat for ${item.id || item.role}.`);
      error.code = 'GRID_HARDWARE_FOOTPRINT_FAILED';
      error.details = { id: item.id, role: item.role, type: item.tipo };
      throw error;
    }
    const footprint = footprintData.section;
    const faceRange = measureThermoformFemaleSurfaceRange(footprint, field, femaleSurface);
    // The threaded-neck foot is a support that lies against the underside of
    // the sheet. It is intentionally not recessed into the female cavity: the
    // female mould only receives the formed neck half above the contact face.
    const isUndersideNeckFoot = item.role === 'neck-foot'
      && Number.isFinite(Number(item.metadata?.sheetThicknessMm))
      && z.minZ <= 0.05
      && z.maxZ <= Number(item.metadata.sheetThicknessMm) + 0.05;
    if (isUndersideNeckFoot) {
      reviewed.push({ id: item.id, role: item.role, type: item.tipo,
        status: 'not-required-below-contact-face', reason: 'neck-foot-supports-sheet-underside',
        clearanceMm: clearance, femaleFaceRangeMm: faceRange ? { min: Number(faceRange.min.toFixed(3)), max: Number(faceRange.max.toFixed(3)), samples: faceRange.samples } : null,
        accessoryBoundsMm: z, accessoryBounds3dMm: item.metadata?.boundsMm || null });
      continue;
    }
    if (faceRange && cutTop <= faceRange.min + 1e-4) {
      reviewed.push({ id: item.id, role: item.role, type: item.tipo, status: 'not-required-below-contact-face', clearanceMm: clearance,
        clearanceToFemaleFaceMm: Number((faceRange.min - cutTop).toFixed(3)), femaleFaceRangeMm: { min: Number(faceRange.min.toFixed(3)), max: Number(faceRange.max.toFixed(3)), samples: faceRange.samples },
        footprintAreaMm2: Number(footprintData.expandedAreaMm2.toFixed(3)), accessoryBoundsMm: z, accessoryBounds3dMm: item.metadata?.boundsMm || null });
      continue;
    }
    const cutterDepthMm = Math.max(0.1, cutTop - cutBottom);
    const cutter = keep(footprint.extrude(cutterDepthMm).translate([0, 0, cutBottom]));
    const overlap = keep(currentFemale.intersect(cutter));
    const overlapVolumeMm3 = overlap.volume();
    if (overlapVolumeMm3 <= 1e-5) {
      const externalNoCollision = !faceRange && Number(item.metadata?.minimumMeasuredOutsideProjectionMm) >= 0.049;
      reviewed.push({ id: item.id, role: item.role, type: item.tipo,
        status: externalNoCollision ? 'not-required-no-female-collision' : 'no-intersection-with-female-face',
        reason: externalNoCollision ? 'external-hardware-does-not-contact-female-tool' : 'expected-female-contact-not-found',
        clearanceMm: clearance,
        femaleFaceRangeMm: faceRange ? { min: Number(faceRange.min.toFixed(3)), max: Number(faceRange.max.toFixed(3)), samples: faceRange.samples } : null,
        footprintAreaMm2: Number(footprintData.expandedAreaMm2.toFixed(3)), accessoryBoundsMm: z, accessoryBounds3dMm: item.metadata?.boundsMm || null });
      continue;
    }
    const next = keep(currentFemale.subtract(cutter));
    if (next.status() !== 'NoError' || next.isEmpty()) {
      const error = new Error(`The native female grid tool became invalid while cutting ${item.role}.`);
      error.code = 'GRID_HARDWARE_SEAT_BOOLEAN_FAILED';
      error.details = { id: item.id, role: item.role, overlapVolumeMm3 };
      throw error;
    }
    currentFemale = next;
    seats.push({
      id: item.id, role: item.role, type: item.tipo,
      clearanceMm: clearance, radialClearanceMm: clearance, axialOvercutMm: Number((clearance + 0.08).toFixed(3)), footprintAreaMm2: Number(footprintData.expandedAreaMm2.toFixed(3)),
      rawFootprintAreaMm2: Number(footprintData.rawAreaMm2.toFixed(3)),
      clearanceAddedAreaMm2: Number(Math.max(0, footprintData.expandedAreaMm2 - footprintData.rawAreaMm2).toFixed(3)),
      clearanceGrowthPercent: Number((footprintData.rawAreaMm2 > FRONT_EPS ? (footprintData.expandedAreaMm2 / footprintData.rawAreaMm2 - 1) * 100 : 0).toFixed(2)),
      cutDepthMm: Number(cutterDepthMm.toFixed(3)),
      seatCutBoundsMm: { minZ: Number(cutBottom.toFixed(3)), maxZ: Number(cutTop.toFixed(3)) },
      removedVolumeMm3: Number(overlapVolumeMm3.toFixed(3)),
      opening: 'female-tool-contact-face', status: 'cut',
      projectedContours: footprint.toPolygons().length,
      accessoryBoundsMm: z,
    });
    reviewed.push({ id: item.id, role: item.role, type: item.tipo, status: 'cut' });
  }
  return { female: currentFemale, seats, reviewed };
}

/**
 * Cut seats into an independently generated rear female tool. Any returned
 * replacement solid is caller-owned; temporary CrossSections/boolean results
 * are disposed here. This preserves the rear tooling's stricter 1e-7 policy.
 */
export function cutThermoformRearGridHardwareSeats(runtime, {
  female, accessories = [], clearance,
} = {}) {
  if (!female) throw new TypeError('Rear grid hardware seats require a female solid.');
  const attached = accessories.filter((item) => THERMOFORM_REAR_GRID_SEAT_ROLES.includes(item.role));
  if (!attached.length) return { solid: female, owned: false, seats: [], reviewed: [] };
  const femaleBounds = female.boundingBox();
  const topZ = Number(femaleBounds.max[2]);
  const seats = [], reviewed = [];
  let current = female;
  let currentOwned = false;
  const transient = [];
  const keep = (value) => { if (value) transient.push(value); return value; };
  try {
    for (const item of attached) {
      const z = triangleMeshVerticalBounds(item.malla);
      const height = z.maxZ - Math.min(0, z.minZ);
      if (!Number.isFinite(height) || height <= 0.1) {
        reviewed.push({ id: item.id, role: item.role, type: item.tipo, side: 'rear', status: 'invalid-accessory-bounds' });
        continue;
      }
      const depth = height + clearance + 0.08;
      const bottomZ = topZ - depth;
      if (bottomZ <= 0.25) {
        const error = new Error(`The rear female block is too thin to seat ${item.role} without weakening its backing.`);
        error.code = 'REAR_GRID_HARDWARE_SEAT_BASE_TOO_THIN';
        error.details = { id: item.id, role: item.role, requestedDepthMm: depth, bottomZ };
        throw error;
      }
      const footprintData = projectThermoformAccessoryFootprint(runtime, item.malla, clearance, { keep, epsilon: REAR_EPS });
      if (!footprintData) {
        const error = new Error(`Could not derive the rear MoldLab negative seat for ${item.id || item.role}.`);
        error.code = 'REAR_GRID_HARDWARE_FOOTPRINT_FAILED';
        error.details = { id: item.id, role: item.role, type: item.tipo };
        throw error;
      }
      const footprint = footprintData.section;
      const extrusion = keep(footprint.extrude(depth + 0.16));
      const cutter = keep(extrusion.translate([0, 0, bottomZ - 0.04]));
      const overlap = keep(current.intersect(cutter));
      const overlapVolumeMm3 = overlap.volume();
      if (overlapVolumeMm3 <= 1e-5) {
        reviewed.push({ id: item.id, role: item.role, type: item.tipo, side: 'rear', status: 'not-required-no-female-collision', reason: 'accessory-volume-does-not-intersect-rear-female-solid', clearanceMm: clearance, footprintAreaMm2: Number(footprintData.expandedAreaMm2.toFixed(3)), accessoryBoundsMm: z, accessoryBounds3dMm: item.metadata?.boundsMm || null, femaleBoundsMm: { min: femaleBounds.min.map(Number), max: femaleBounds.max.map(Number) }, cutterBoundsMm: { minZ: Number(bottomZ.toFixed(3)), maxZ: Number(topZ.toFixed(3)) } });
        continue;
      }
      const next = current.subtract(cutter);
      if (next.status() !== 'NoError' || next.isEmpty()) {
        next.delete?.();
        const error = new Error(`The native rear female tool became invalid while cutting ${item.role}.`);
        error.code = 'REAR_GRID_HARDWARE_SEAT_BOOLEAN_FAILED';
        error.details = { id: item.id, role: item.role, overlapVolumeMm3 };
        throw error;
      }
      if (currentOwned) current.delete?.();
      current = next;
      currentOwned = true;
      seats.push({
        id: item.id, role: item.role, type: item.tipo, side: 'rear',
        clearanceMm: clearance, radialClearanceMm: clearance, axialOvercutMm: Number((clearance + 0.08).toFixed(3)), footprintAreaMm2: Number(footprintData.expandedAreaMm2.toFixed(3)),
        rawFootprintAreaMm2: Number(footprintData.rawAreaMm2.toFixed(3)),
        clearanceAddedAreaMm2: Number(Math.max(0, footprintData.expandedAreaMm2 - footprintData.rawAreaMm2).toFixed(3)),
        clearanceGrowthPercent: Number((footprintData.rawAreaMm2 > REAR_EPS ? (footprintData.expandedAreaMm2 / footprintData.rawAreaMm2 - 1) * 100 : 0).toFixed(2)),
        cutDepthMm: Number(depth.toFixed(3)), seatCutBoundsMm: { minZ: Number(bottomZ.toFixed(3)), maxZ: Number(topZ.toFixed(3)) },
        removedVolumeMm3: Number(overlapVolumeMm3.toFixed(3)),
        opening: 'rear-female-tool-contact-face', projectedContours: footprint.toPolygons().length, status: 'cut',
      });
      reviewed.push({ id: item.id, role: item.role, type: item.tipo, side: 'rear', status: 'cut' });
    }
    for (const value of transient) { try { value.delete?.(); } catch { /* best effort */ } }
    return { solid: current, owned: currentOwned, seats, reviewed };
  } catch (error) {
    for (const value of transient) { try { value.delete?.(); } catch { /* best effort */ } }
    if (currentOwned) { try { current.delete?.(); } catch { /* best effort */ } }
    throw error;
  }
}

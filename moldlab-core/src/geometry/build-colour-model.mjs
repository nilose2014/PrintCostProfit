/**
 * Build a non-overlapping multicolour relief from PCP's neutral project schema.
 * A region is an XY polygon that owns its complete local column through the base.
 * The remaining base polygon becomes the unpainted/base-colour body.
 */
import { ringWithinRectangle } from './polygon.mjs';
import { createRegionCrossSection } from './region-shape.mjs?build=2.1.0';
import { validateProject } from '../domain/project-schema.mjs';

const AREA_EPSILON = 1e-6;

function extrudeRegion(runtime, section, region, totalHeight) {
  const profile = region.profile ?? 'flat';
  if (profile === 'flat') return section.extrude(totalHeight);
  if (profile === 'draft-in') {
    const scale = Number(region.topScale ?? 0.92);
    return section.extrude(totalHeight, 1, 0, [scale, scale]);
  }
  if (profile === 'draft-out') {
    const scale = Number(region.topScale ?? 1.08);
    return section.extrude(totalHeight, 1, 0, [scale, scale]);
  }
  if (profile === 'soft-crown') {
    const scale = Number(region.topScale ?? 0.94);
    return section.extrude(totalHeight, 12, 0, [scale, scale]);
  }
  if (profile === 'twist') {
    const degrees = Number(region.twistDegrees ?? 12);
    return section.extrude(totalHeight, 16, degrees, [1, 1]);
  }
  const error = new Error(`Unsupported relief profile: ${profile}`);
  error.code = 'RELIEF_PROFILE_UNSUPPORTED';
  error.details = { regionId: region.id, profile };
  throw error;
}

export function buildColourModel(runtime, project) {
  const validation = validateProject(project);
  if (!validation.ok) {
    const error = new Error('The design data is not valid.');
    error.code = 'INVALID_PROJECT';
    error.details = validation.errors;
    throw error;
  }
  const wasm = runtime;
  const { CrossSection, Manifold } = wasm;
  const { width, depth, thickness } = project.plate;
  const rings = project.regions.map((region, index) => {
    const contours = [region.contour, ...(Array.isArray(region.holes) ? region.holes : [])];
    if (!contours.every((contour) => Array.isArray(contour) && ringWithinRectangle(contour, width, depth, 1e-4))) {
      const error = new Error(`Region ${region.id} extends beyond the plate boundary (after 0.0001 mm serialization tolerance).`);
      error.code = 'REGION_OUTSIDE_PLATE';
      error.details = { regionId: region.id, index };
      throw error;
    }
    return region;
  });

  const arena = [];
  const own = (value) => {
    if (value && typeof value.delete === 'function') arena.push(value);
    return value;
  };
  try {
    const plateSection = own(CrossSection.square([width, depth], true));
    const regionSections = rings.map((region) => own(createRegionCrossSection(wasm, region)));

    // Raster-label regions are an exclusive pixel partition. Their components
    // cannot cover the same source pixels, so avoid pairwise WASM booleans here.
    if (project.metadata?.rasterLabelPartition !== true) {
      for (let i = 0; i < regionSections.length; i += 1) {
        for (let j = i + 1; j < regionSections.length; j += 1) {
          const overlap = own(regionSections[i].intersect(regionSections[j]));
          const area = overlap.area();
          if (area > AREA_EPSILON) {
            const error = new Error(`Regions ${rings[i].id} and ${rings[j].id} overlap.`);
            error.code = 'REGION_OVERLAP';
            error.details = { regionA: rings[i].id, regionB: rings[j].id, overlapAreaMm2: area };
            throw error;
          }
        }
      }
    }

    let occupied = null;
    if (regionSections.length === 1) {
      occupied = regionSections[0];
    } else if (regionSections.length > 1) {
      occupied = own(CrossSection.union(regionSections));
    }

    const contourWidth = Math.max(0, Number(project.metadata?.automaticContourMm) || 0);
    // Raster thermoform uses the actual silhouette as the sheet perimeter,
    // not the rectangular image canvas. The union is offset once, then only
    // the perimeter band is retained as the base body.
    const silhouette = occupied && contourWidth > AREA_EPSILON
      ? own(occupied.offset(contourWidth, 'Round', 2, 32))
      : plateSection;
    const baseSection = occupied ? own(silhouette.subtract(occupied)) : silhouette;
    const bodies = [];
    if (!baseSection.isEmpty() && baseSection.area() > AREA_EPSILON) {
      const solid = own(baseSection.extrude(thickness));
      bodies.push({ id: 'base', name: 'Base', color: project.baseColor ?? '#d9dfe5', channel: 0, solid });
    }
    for (let i = 0; i < rings.length; i += 1) {
      const region = rings[i];
      const solid = own(extrudeRegion(runtime, regionSections[i], region, thickness + Number(region.height)));
      bodies.push({
        id: region.id,
        name: region.name ?? `Region ${i + 1}`,
        color: region.color,
        channel: project.printMode === 'monocolor' ? 0 : Number(region.channel ?? 0),
        heightMm: Number(region.height),
        profile: region.profile ?? 'flat',
        solid,
      });
    }

    if (!bodies.length) throw new Error('The design has no printable area.');
    const summary = bodies.map(({ id, name, color, channel, heightMm, solid }) => ({
      id,
      name,
      color,
      channel,
      ...(heightMm === undefined ? {} : { heightMm }),
      triangles: solid.numTri(),
      volumeMm3: solid.volume(),
    }));

    // Ownership transfers to the result. Dispose explicitly when the caller finishes preview/export.
    const result = {
      bodies,
      summary,
      dispose() {
        for (let i = bodies.length - 1; i >= 0; i -= 1) {
          try { bodies[i].solid.delete(); } catch { /* idempotent cleanup */ }
        }
      },
    };
    for (const handle of arena) {
      if (bodies.some((body) => body.solid === handle)) continue;
      try { handle.delete(); } catch { /* idempotent cleanup */ }
    }
    arena.length = 0;
    return result;
  } catch (error) {
    for (let i = arena.length - 1; i >= 0; i -= 1) {
      try { arena[i].delete(); } catch { /* best effort */ }
    }
    throw error;
  }
}

export function joinBodies(runtime, model) {
  if (!model?.bodies?.length) throw new TypeError('A built colour model is required.');
  const solids = model.bodies.map((body) => body.solid);
  return runtime.Manifold.union(solids);
}

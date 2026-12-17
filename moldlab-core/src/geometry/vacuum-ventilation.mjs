/**
 * Clean-room vacuum ventilation planner for PCP MoldLab.
 * Points are placed only inside formed regions, away from every contour edge.
 * Horizontal underside channels are aligned to the vent rows so every planned
 * vent opens into the vacuum-distribution network.
 */
import { boundsOfRing, pointInRing } from './polygon.mjs';
import { normaliseRegionContours } from './region-shape.mjs?build=2.1.0';

const finite = (value, name, min, max) => {
  const n = Number(value);
  if (!Number.isFinite(n) || n < min || n > max) throw new RangeError(`${name} must be between ${min} and ${max}`);
  return n;
};

function distanceToSegment(point, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const length2 = dx * dx + dy * dy;
  if (length2 <= 1e-12) return Math.hypot(point[0] - a[0], point[1] - a[1]);
  const t = Math.max(0, Math.min(1, ((point[0] - a[0]) * dx + (point[1] - a[1]) * dy) / length2));
  return Math.hypot(point[0] - (a[0] + t * dx), point[1] - (a[1] + t * dy));
}

function distanceToContours(point, rings) {
  let min = Infinity;
  for (const ring of rings) {
    for (let i = 0; i < ring.length; i += 1) {
      min = Math.min(min, distanceToSegment(point, ring[i], ring[(i + 1) % ring.length]));
      if (min <= 0) return 0;
    }
  }
  return min;
}

function insideRegion(point, rings) {
  if (!pointInRing(point, rings[0], { includeBoundary: false })) return false;
  for (let i = 1; i < rings.length; i += 1) {
    if (pointInRing(point, rings[i], { includeBoundary: true })) return false;
  }
  return true;
}

/**
 * Plan vent holes and matching horizontal vacuum channels.
 * @param {object} project PCP MoldLab project in millimetres.
 * @param {object} options ventilation settings.
 */
export function planVacuumVentilation(project, options = {}) {
  if (!project?.plate || !Array.isArray(project.regions)) throw new TypeError('A valid MoldLab project is required.');
  const width = finite(project.plate.width, 'plate.width', 1, 1000);
  const depth = finite(project.plate.depth, 'plate.depth', 1, 1000);
  const diameter = finite(options.ventDiameterMm ?? project.tooling?.ventDiameter ?? 0.8, 'ventDiameterMm', 0.25, 3);
  const spacingX = finite(options.ventSpacingMm ?? project.tooling?.ventSpacing ?? 10, 'ventSpacingMm', 3, 60);
  const spacingY = finite(options.channelSpacingMm ?? project.tooling?.channelSpacing ?? 20, 'channelSpacingMm', 6, 80);
  const edgeOffset = finite(options.edgeOffsetMm ?? project.tooling?.ventEdgeOffset ?? 2, 'edgeOffsetMm', 0.5, 20);
  const channelEdgeInset = finite(options.channelEdgeInsetMm ?? project.tooling?.channelEdgeInset ?? 7, 'channelEdgeInsetMm', 1, Math.min(width, depth) / 3);
  const maxVents = Math.floor(finite(options.maxVents ?? project.tooling?.maxVents ?? 1200, 'maxVents', 1, 5000));
  const channelDiameter = finite(options.channelDiameterMm ?? project.tooling?.channelDiameter ?? 2.4, 'channelDiameterMm', 0.8, 5);
  const wall = Number(project.tooling?.wall ?? 8);
  const portDiameter = finite(options.portDiameterMm ?? project.tooling?.vacuumPortDiameter ?? Math.min(6, Math.max(channelDiameter + 0.4, wall * 0.7)), 'portDiameterMm', channelDiameter + 0.2, 8);
  const plateBounds = { minX: -width / 2, minY: -depth / 2, maxX: width / 2, maxY: depth / 2 };
  const originX = plateBounds.minX + channelEdgeInset;
  const originY = plateBounds.minY + channelEdgeInset;
  const skippedInvalidRegions = [];
  const regions = [];
  for (const region of project.regions) {
    try {
      const rings = normaliseRegionContours(region, { allowTouchingHoles: true, allowOverlappingHoles: true, allowHolesOutside: true });
      regions.push({ region, rings, bounds: boundsOfRing(rings[0]) });
    } catch (error) {
      // A malformed raster pinch must not abort creation of both mould halves.
      // Keep the affected cavity, but do not drill vents into an uncertain region.
      skippedInvalidRegions.push({ regionId: String(region.id ?? ''), code: error?.code ?? 'INVALID_REGION_CONTOUR' });
    }
  }
  const allRings = regions.flatMap((entry) => entry.rings);
  const vents = [];
  const channelRows = new Set();
  const skippedForEdge = { count: 0 };
  const minSafeDistance = Math.max(edgeOffset, diameter * 1.35);
  const base = Number(project.tooling?.base ?? 8);
  const maxRelief = Math.max(0, ...project.regions.map((region) => Number(region.height) || 0));

  for (const entry of regions) {
    const { region, rings, bounds } = entry;
    const startX = originX + Math.ceil((bounds.minX - originX) / spacingX) * spacingX;
    const startY = originY + Math.ceil((bounds.minY - originY) / spacingY) * spacingY;
    const floorZ = base + maxRelief - Number(region.height || 0);
    // Leave enough material between the cavity floor and the underside vacuum channel.
    const minimumFloor = channelDiameter - 0.12 + 2.0;
    if (floorZ < minimumFloor) continue;
    for (let y = startY; y <= bounds.maxY - minSafeDistance + 1e-7; y += spacingY) {
      if (y > plateBounds.maxY - channelEdgeInset) continue;
      for (let x = startX; x <= bounds.maxX - minSafeDistance + 1e-7; x += spacingX) {
        if (x < plateBounds.minX + channelEdgeInset || x > plateBounds.maxX - channelEdgeInset) continue;
        const point = [Number(x.toFixed(4)), Number(y.toFixed(4))];
        if (!insideRegion(point, rings)) continue;
        if (distanceToContours(point, allRings) < minSafeDistance) { skippedForEdge.count += 1; continue; }
        vents.push({
          id: `vent-${vents.length + 1}`,
          regionId: String(region.id),
          x: point[0], y: point[1],
          diameterMm: diameter,
          floorZMm: Number(floorZ.toFixed(4)),
        });
        channelRows.add(point[1]);
        if (vents.length >= maxVents) break;
      }
      if (vents.length >= maxVents) break;
    }
    if (vents.length >= maxVents) break;
  }

  const rows = [...channelRows].sort((a, b) => a - b);
  const trunkX = Number((-width / 2 + channelEdgeInset).toFixed(4));
  const channelEndX = Number((width / 2 - channelEdgeInset).toFixed(4));
  const channels = rows.map((y, index) => ({
    id: `vacuum-channel-${index + 1}`,
    axis: 'x',
    start: [trunkX, y],
    end: [channelEndX, y],
    diameterMm: channelDiameter,
  }));
  // Join the horizontal rows into one distribution trunk and add a side access
  // bore for a vacuum hose. Without this connector, parallel grooves could be
  // isolated and the negative tool would have no defined vacuum inlet.
  let port = null;
  if (rows.length) {
    const portY = rows[0] <= 0 && rows[rows.length - 1] >= 0 ? 0 : rows[Math.floor(rows.length / 2)];
    if (rows.length > 1 && rows[rows.length - 1] - rows[0] > 1e-5) {
      channels.push({
        id: 'vacuum-distribution-trunk', axis: 'y',
        start: [trunkX, rows[0]], end: [trunkX, rows[rows.length - 1]],
        diameterMm: channelDiameter,
      });
    }
    const outerLeft = -width / 2 - wall;
    channels.push({
      id: 'vacuum-side-feed', axis: 'x',
      start: [Number((outerLeft - 0.2).toFixed(4)), portY], end: [trunkX, portY],
      diameterMm: channelDiameter,
    });
    port = {
      side: 'left', axis: 'x', x: Number(outerLeft.toFixed(4)), y: Number(portY.toFixed(4)),
      zMm: Number((channelDiameter / 2 - 0.12).toFixed(4)), diameterMm: portDiameter,
      connectedChannelId: 'vacuum-side-feed',
    };
  }

  const warnings = [];
  if (skippedInvalidRegions.length) warnings.push({ code: 'VENT_REGIONS_SKIPPED_INVALID_CONTOUR', regions: skippedInvalidRegions });
  if (!vents.length) warnings.push({ code: 'NO_SAFE_VENT_LOCATIONS', message: 'No vent locations met the minimum edge and floor-thickness clearances.' });
  if (vents.length >= maxVents) warnings.push({ code: 'VENT_LIMIT_REACHED', maximum: maxVents });
  if (skippedForEdge.count) warnings.push({ code: 'VENTS_SKIPPED_NEAR_EDGES', count: skippedForEdge.count });
  if (project.regions.length && !channels.length) warnings.push({ code: 'NO_VACUUM_CHANNELS', message: 'No channels were needed because no safe vents were generated.' });

  return {
    vents,
    channels,
    port,
    warnings,
    stats: {
      ventCount: vents.length,
      channelCount: channels.length,
      ventDiameterMm: diameter,
      ventSpacingMm: spacingX,
      channelSpacingMm: spacingY,
      channelDiameterMm: channelDiameter,
      vacuumPortDiameterMm: portDiameter,
      minimumEdgeOffsetMm: minSafeDistance,
      maxVents,
      skippedNearEdges: skippedForEdge.count,
      skippedInvalidRegionCount: skippedInvalidRegions.length,
      cavityFloorHeightRangeMm: vents.length ? (() => {
        let min = Infinity, max = -Infinity;
        for (const vent of vents) { min = Math.min(min, vent.floorZMm); max = Math.max(max, vent.floorZMm); }
        return { min, max };
      })() : { min: null, max: null },
      minimumWebThicknessAboveChannelsMm: vents.length ? Number((vents.reduce((min, vent) => Math.min(min, vent.floorZMm), Infinity) - (channelDiameter - 0.12)).toFixed(4)) : null,
    },
  };
}

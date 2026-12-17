/** Manufacturing diagnostics that are deterministic and explainable. */
import { boundsOfRing, normaliseRing, findSelfIntersections, ringWithinRectangle } from '../geometry/polygon.mjs';
import { normaliseRegionContours } from '../geometry/region-shape.mjs?build=2.1.0';
import { validateProject } from '../domain/project-schema.mjs';

export function inspectManufacturingReadiness(project, { nozzleWidthMm = 0.4, minimumWallMm = 1.2 } = {}) {
  const errors = [];
  const warnings = [];
  const issue = (target, code, path, details = {}) => target.push({ code, path, ...details });
  const projectResult = validateProject(project);
  for (const error of projectResult.errors) issue(errors, error.code, error.path, error);
  if (!projectResult.ok) return { ok: false, errors, warnings };

  const { width, depth, thickness } = project.plate;
  const tooling = { wall: 8, base: 8, clearance: 0.25, alignmentPins: true, pinDiameter: 4, fastenersEnabled: true, screwBossDiameter: 6, ventilationEnabled: false, ventDiameter: 0.8, ventSpacing: 10, vacuumChannelsEnabled: false, channelDiameter: 2.4, vacuumPortDiameter: 4, ...project.tooling };
  if (thickness < nozzleWidthMm * 2) issue(warnings, 'THIN_BASE_LAYER_COUNT', 'plate.thickness', { thicknessMm: thickness, nozzleWidthMm, suggestedThicknessMm: nozzleWidthMm * 4 });
  if (tooling.wall < minimumWallMm) issue(errors, 'TOOLING_WALL_BELOW_MINIMUM', 'tooling.wall', { wallMm: tooling.wall, minimumWallMm });
  const alignmentPinMode = tooling.alignmentPins === false
    ? 'none'
    : (tooling.alignmentPinMode ?? 'integrated');
  const requiredPinFlange = alignmentPinMode === 'none'
    ? 0
    : (Number(tooling.pinDiameter) / 2 + Number(tooling.pinClearance ?? tooling.clearance)) / 0.45;
  const availablePinFlange = Number(tooling.pinFlangeWidthMm ?? tooling.wall);
  if (alignmentPinMode !== 'none' && availablePinFlange + 1e-7 < requiredPinFlange) {
    issue(errors, 'PIN_FLANGE_INSUFFICIENT', 'tooling.pinFlangeWidthMm', {
      wallMm: tooling.wall,
      availableFlangeMm: availablePinFlange,
      requiredWallMm: requiredPinFlange,
      pinMode: alignmentPinMode,
    });
  }
  const availableFastenerFlange = Number(tooling.fastenerFlangeWidthMm ?? tooling.wall);
  if (tooling.fastenersEnabled && availableFastenerFlange + 1e-7 < tooling.screwBossDiameter + 2) {
    issue(errors, 'SCREW_BOSS_FLANGE_INSUFFICIENT', 'tooling.fastenerFlangeWidthMm', {
      wallMm: tooling.wall,
      availableFlangeMm: availableFastenerFlange,
      bossDiameterMm: tooling.screwBossDiameter,
      requiredWallMm: tooling.screwBossDiameter + 2,
    });
  }
  if (tooling.clearance < 0.12) {
    issue(warnings, 'LOW_RELEASE_CLEARANCE', 'tooling.clearance', { clearanceMm: tooling.clearance, suggestedMinimumMm: 0.15, note: 'Check with a calibrated fit coupon before full production.' });
  } else if (tooling.clearance > 0.6) {
    issue(warnings, 'HIGH_RELEASE_CLEARANCE', 'tooling.clearance', { clearanceMm: tooling.clearance, suggestedMaximumMm: 0.5, note: 'A large offset may noticeably change the formed part.' });
  }
  if (tooling.ventilationEnabled !== false) {
    if (tooling.ventDiameter < nozzleWidthMm * 1.5) issue(warnings, 'VENT_DIAMETER_SMALL', 'tooling.ventDiameter', { diameterMm: tooling.ventDiameter, suggestedMinimumMm: nozzleWidthMm * 1.5 });
    if (tooling.ventSpacing < tooling.ventDiameter * 3) issue(warnings, 'VENT_SPACING_DENSE', 'tooling.ventSpacing', { spacingMm: tooling.ventSpacing, diameterMm: tooling.ventDiameter });
    if (tooling.vacuumChannelsEnabled !== false && tooling.vacuumPortDiameter > tooling.wall) issue(warnings, 'VACUUM_PORT_NEAR_WALL_LIMIT', 'tooling.vacuumPortDiameter', { portDiameterMm: tooling.vacuumPortDiameter, wallMm: tooling.wall });
    let maxRelief = 0;
    for (const region of project.regions) maxRelief = Math.max(maxRelief, Number(region.height) || 0);
    let minimumFloorZ = Infinity;
    for (const region of project.regions) minimumFloorZ = Math.min(minimumFloorZ, Number(tooling.base) + maxRelief - Number(region.height || 0));
    const channelRoofZ = tooling.vacuumChannelsEnabled === false ? 0 : Math.max(0, Number(tooling.channelDiameter) - 0.12);
    const remainingFloor = minimumFloorZ - channelRoofZ;
    if (remainingFloor < 2) issue(errors, 'VENT_FLOOR_TOO_THIN', 'tooling.base', { remainingFloorMm: remainingFloor, minimumMm: 2 });
    else if (remainingFloor < 3) issue(warnings, 'VENT_FLOOR_NEAR_MINIMUM', 'tooling.base', { remainingFloorMm: remainingFloor, recommendedMm: 3 });
  }

  const rasterEvenOdd = project.metadata?.rasterLabelPartition === true;
  for (let index = 0; index < project.regions.length; index += 1) {
    const region = project.regions[index];
    let ring;
    try {
      const contours = normaliseRegionContours(region, { allowEvenOddRaster: rasterEvenOdd });
      ring = contours[0];
      for (let contourIndex = 0; contourIndex < contours.length; contourIndex += 1) {
        if (!ringWithinRectangle(contours[contourIndex], width, depth)) {
          issue(errors, 'REGION_CONTOUR_OUTSIDE_PLATE', `regions[${index}]${contourIndex ? `.holes[${contourIndex - 1}]` : '.contour'}`);
        }
      }
    } catch (error) {
      issue(errors, 'REGION_CONTOURS_INVALID', `regions[${index}]`, { message: error.message });
      continue;
    }
    const intersections = findSelfIntersections(ring);
    if (intersections.length) {
      issue(rasterEvenOdd ? warnings : errors, 'REGION_SELF_INTERSECTION', `regions[${index}].contour`, {
        intersections, ...(rasterEvenOdd ? { repair: 'manifold-even-odd' } : {}),
      });
    }
    const bounds = boundsOfRing(ring);
    const featureWidth = bounds.maxX - bounds.minX;
    const featureDepth = bounds.maxY - bounds.minY;
    const narrowLimit = nozzleWidthMm * 2;
    if (Math.min(featureWidth, featureDepth) < narrowLimit) {
      issue(warnings, 'NARROW_REGION_FEATURE', `regions[${index}]`, { regionId: region.id, minDimensionMm: Math.min(featureWidth, featureDepth), recommendedMm: narrowLimit });
    }
    if (Number(region.height) > 0 && Number(region.height) < nozzleWidthMm) {
      issue(warnings, 'LOW_RELIEF_HEIGHT', `regions[${index}].height`, { regionId: region.id, heightMm: Number(region.height), nozzleWidthMm });
    }
  }

  return { ok: errors.length === 0, errors, warnings, summary: { regionCount: project.regions.length, plateAreaMm2: width * depth, plateThicknessMm: thickness, toolingWallMm: tooling.wall, pinFlangeWidthMm: availablePinFlange, requiredPinFlangeMm: requiredPinFlange, ventilationEnabled: tooling.ventilationEnabled !== false, ventDiameterMm: tooling.ventDiameter, ventSpacingMm: tooling.ventSpacing, vacuumChannelsEnabled: tooling.vacuumChannelsEnabled !== false, vacuumPortDiameterMm: tooling.vacuumPortDiameter, printMode: project.printMode, channelCount: project.printMode === 'monocolor' ? 1 : Number(project.channelCount), channelsUsed: [...new Set(project.regions.map((region) => Number(region.channel ?? 0) + 1))].sort((a, b) => a - b) } };
}

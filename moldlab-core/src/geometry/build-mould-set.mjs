/**
 * Parametric two-part thermoforming toolset built from PCP MoldLab project data.
 * Female block is cut from the top using per-region depth; male side carries
 * the positive master on a backing plate and registration pins.
 */
import { ringWithinRectangle } from './polygon.mjs';
import { createRegionCrossSection } from './region-shape.mjs?build=2.1.0';
import { validateProject } from '../domain/project-schema.mjs';
import { buildColourModel, joinBodies } from './build-colour-model.mjs?build=2.1.0';
import { buildThreadedBoss } from '../hardware/parametric-components.mjs?build=2.1.0';
import { planVacuumVentilation } from './vacuum-ventilation.mjs?build=2.1.0';
import { createVacuumChannelCutters } from './tooling-operations.mjs';
import { planBackingRibs, buildBackingRibs, summariseBackingReinforcement } from '../fabrication/structural-reinforcement.mjs';

const EPS_AREA = 1e-5;

function fail(code, message, details = {}) {
  const error = new Error(message);
  error.code = code;
  error.details = details;
  throw error;
}

function registrationPoints(width, depth, wall) {
  const x = width / 2 + wall * 0.55;
  const y = depth / 2 + wall * 0.55;
  return [[-x, -y], [x, -y], [x, y], [-x, y]];
}

function makeSections(runtime, project, own, wall = 8) {
  const { width, depth } = project.plate;
  const regions = project.regions.map((region) => {
    const contours = [region.contour, ...(Array.isArray(region.holes) ? region.holes : [])];
    if (!contours.every((ring) => Array.isArray(ring) && ringWithinRectangle(ring, width, depth, 1e-4))) {
      fail('REGION_OUTSIDE_PLATE', `Region ${region.id} extends beyond the plate.`, { regionId: region.id });
    }
    return { ...region, section: own(createRegionCrossSection(runtime, region)) };
  });
  // Contours and plate dimensions are rounded at different precisions by the Thermoform adapter.
    // A 0.0001 mm boundary epsilon absorbs serialization rounding only; it is not a printable overhang allowance.
    // Raster labels are an exclusive pixel partition by construction: each pixel
  // is assigned to exactly one palette label and each connected component is
  // traced independently. Avoid thousands of redundant Manifold boolean
  // intersections for image-derived designs (96 regions would mean 4,560 cuts).
  // Vector/user-authored projects keep the full pairwise safety check.
  if (project.metadata?.rasterLabelPartition !== true) {
    for (let i = 0; i < regions.length; i += 1) {
      for (let j = i + 1; j < regions.length; j += 1) {
        const a = regions[i].section, b = regions[j].section;
        const overlap = own(a.intersect(b));
        const area = overlap.area();
        if (area > EPS_AREA) fail('REGION_OVERLAP', `Regions ${regions[i].id} and ${regions[j].id} overlap.`, { regionA: regions[i].id, regionB: regions[j].id, overlapAreaMm2: area });
      }
    }
  }
  let occupied = null;
  if (regions.length === 1) occupied = regions[0].section;
  else if (regions.length > 1) occupied = own(runtime.CrossSection.union(regions.map((r) => r.section)));
  // Build the printable backing from the actual silhouette, not the full
  // rectangular design canvas. The rounded offset creates a compact flange
  // around the connected design contours and avoids printing empty plate area.
  const plate = occupied
    ? own(occupied.offset(Math.max(1, Number(wall) || 8), 'Round', 2, 24))
    : own(runtime.CrossSection.square([width, depth], true));
  const base = occupied ? own(plate.subtract(occupied)) : plate;
  return { plate, regions, base };
}

/**
 * Build positive and negative printable tooling halves.
 * @returns {{male, female, metadata, dispose()}}
 */
export function buildMouldSet(runtime, project, options = {}) {
  const validation = validateProject(project);
  if (!validation.ok) fail('INVALID_PROJECT', 'The design data is not valid.', validation.errors);

  const tooling = {
    wall: 8, base: 8, clearance: 0.25, alignmentPins: true, alignmentPinMode: 'integrated', alignmentPinClearance: 0.3, pinDiameter: 4, pinHeight: 6,
    fastenersEnabled: true, screwDiameter: 3, screwPitch: 0.5, screwThreadDepth: 0.32, screwThreadClearance: 0.08,
    screwBossDiameter: 6, screwBossHeight: 5,
    ventilationEnabled: false, ventDiameter: 0.8, ventSpacing: 10, ventEdgeOffset: 2, maxVents: 1200,
    vacuumChannelsEnabled: false, channelSpacing: 20, channelDiameter: 2.4, vacuumPortDiameter: 4.0, channelEdgeInset: 7,
    reinforcementEnabled: false, reinforcementPattern: 'cross', reinforcementRibHeightMm: 4, reinforcementRibThicknessMm: 2.4, reinforcementSpacingMm: 30, reinforcementEdgeInsetMm: 12,
    ...project.tooling, ...options,
  };
  const { width, depth, thickness } = project.plate;
  const wall = Number(tooling.wall);
  const baseThickness = Number(tooling.base);
  const clearance = Number(tooling.clearance);
  const pinModeInput = tooling.alignmentPins === false ? 'none' : (tooling.alignmentPinMode ?? 'integrated');
  const pinMode = ['none', 'separate', 'integrated', 'filament'].includes(pinModeInput) ? pinModeInput : 'integrated';
  const configuredPinDiameter = Number(tooling.pinDiameter ?? 4);
  const pinDiameter = pinMode === 'filament' ? 1.75 : configuredPinDiameter;
  const pinHeight = Number(tooling.pinHeight ?? 6);
  const pinClearance = Math.max(0, Number(tooling.alignmentPinClearance ?? clearance));
  const fastenersEnabled = tooling.fastenersEnabled !== false;
  const screwDiameter = Number(tooling.screwDiameter ?? 3);
  const screwPitch = Number(tooling.screwPitch ?? 0.5);
  const screwThreadDepth = Number(tooling.screwThreadDepth ?? 0.32);
  const screwThreadClearance = Number(tooling.screwThreadClearance ?? 0.08);
  const screwBossDiameter = Number(tooling.screwBossDiameter ?? 6);
  const screwBossHeight = Number(tooling.screwBossHeight ?? 5);
  const pinRadius = pinDiameter / 2;
  const outerWidth = width + 2 * wall;
  const outerDepth = depth + 2 * wall;
  if (pinMode !== 'none' && pinMode === 'integrated' && pinRadius + pinClearance > wall * 0.45) {
    fail('PIN_WALL_TOO_THIN', 'The flange is too narrow for the selected alignment pins and clearance.', { wall, pinDiameter, pinClearance, requiredWall: (pinRadius + pinClearance) / 0.45 });
  }
  if (fastenersEnabled && screwBossDiameter > wall - 2) {
    fail('SCREW_BOSS_WALL_TOO_THIN', 'The flange needs at least 1 mm of material outside each screw boss.', { wall, screwBossDiameter, requiredWall: screwBossDiameter + 2 });
  }

  const handles = [];
  const own = (value) => { if (value?.delete) handles.push(value); return value; };
  let colourModel;
  let maleSolid;
  let femaleSolid;
  let maleFrame;
  let loosePinsSolid = null;
  let backingReinforcementPlan = { enabled: false, ribCount: 0, estimatedAddedVolumeMm3: 0 };
  let multicolorComponents = [];
  try {
    const parts = makeSections(runtime, project, own, wall);
    colourModel = buildColourModel(runtime, project);
    const master = joinBodies(runtime, colourModel);
    own(master);

    const maxRelief = Math.max(0, ...project.regions.map((r) => Number(r.height) || 0));
    const cavityTop = baseThickness + thickness + maxRelief;
    const blockHeight = cavityTop;

    // Male half: backing block + positive master + four independent registration pins.
    const maleBaseSection = parts.plate;
    const maleBase = own(maleBaseSection.extrude(baseThickness));
    const raisedMaster = own(master.translate([0, 0, baseThickness]));
    const maleParts = [maleBase, raisedMaster];
    const points = pinMode === 'none' ? [] : registrationPoints(width, depth, wall);
    const screwPoints = fastenersEnabled ? [
      [-width / 2 - wall / 2, 0], [width / 2 + wall / 2, 0],
      [0, -depth / 2 - wall / 2], [0, depth / 2 + wall / 2],
    ] : [];
    for (const [x, y] of points) {
      if (pinMode === 'integrated') {
        const pin = own(runtime.Manifold.cylinder(pinHeight, pinRadius, pinRadius, 32).translate([x, y, baseThickness]));
        maleParts.push(pin);
      }
    }
    for (const [x, y] of screwPoints) {
      const boss = buildThreadedBoss(runtime, { outerDiameter: screwBossDiameter, height: screwBossHeight, nominalDiameter: screwDiameter, pitch: screwPitch, threadDepth: screwThreadDepth, clearance: screwThreadClearance });
      own(boss.solid);
      const placedBoss = own(boss.solid.translate([x, y, baseThickness]));
      maleParts.push(placedBoss);
    }
    if (tooling.reinforcementEnabled === true) {
      backingReinforcementPlan = planBackingRibs({
        widthMm: outerWidth, depthMm: outerDepth,
        edgeInsetMm: tooling.reinforcementEdgeInsetMm ?? 12,
        spacingMm: tooling.reinforcementSpacingMm ?? 30,
        ribThicknessMm: tooling.reinforcementRibThicknessMm ?? 2.4,
        ribHeightMm: tooling.reinforcementRibHeightMm ?? 4,
        pattern: tooling.reinforcementPattern ?? 'cross',
      });
      maleParts.push(own(buildBackingRibs(runtime, backingReinforcementPlan)));
    }
    const maleWithBosses = own(runtime.Manifold.union(maleParts));
    // Preserve the backing frame and each colour body as independent solids for
    // a genuinely multibody, colour-aware 3MF. The STL remains a single unified part.
    const frameParts = maleParts.filter((part) => part !== raisedMaster);
    const maleFrameWithBosses = own(runtime.Manifold.union(frameParts));
    // The plate itself ends exactly where the colour bodies begin. Only the
    // protruding hardware/reinforcement needs to be carved from those bodies.
    // Carving the full frame included a coincident coplanar plate interface and
    // could leave numerical slivers on complex raster silhouettes.
    const maleRaisedFrame = own(maleFrameWithBosses.subtract(maleBase));
    let maleWork = maleWithBosses;
    let maleFrameWork = maleFrameWithBosses;
    if (screwPoints.length) {
      const minorRadius = Math.max(0.5, (screwDiameter + 2 * screwThreadClearance - 2 * screwThreadDepth) / 2);
      const pilotHoles = screwPoints.map(([x, y]) => own(runtime.Manifold.cylinder(baseThickness + 0.2, minorRadius, minorRadius, 48).translate([x, y, -0.1])));
      const pilotGroup = own(runtime.Manifold.union(pilotHoles));
      maleWork = own(maleWork.subtract(pilotGroup));
      maleFrameWork = own(maleFrameWork.subtract(pilotGroup));
    }
    // Loose pins and 1.75 mm filament both use matching blind seats in the two
    // mould halves. Integrated pins remain moulded into the male half.
    if (pinMode === 'separate' || pinMode === 'filament') {
      const maleSeats = points.map(([x, y]) => own(runtime.Manifold.cylinder(pinHeight + 0.2, pinRadius + pinClearance, pinRadius + pinClearance, 40).translate([x, y, baseThickness - pinHeight])));
      const maleSeatGroup = own(runtime.Manifold.union(maleSeats));
      maleWork = own(maleWork.subtract(maleSeatGroup));
      maleFrameWork = own(maleFrameWork.subtract(maleSeatGroup));
      if (pinMode === 'separate') {
        const looseLength = Math.max(2, 2 * pinHeight - 1);
        const looseParts = points.map((_, index) => own(runtime.Manifold.cylinder(looseLength, pinRadius, pinRadius, 40).translate([index * (pinDiameter + 4), 0, 0])));
        loosePinsSolid = own(runtime.Manifold.union(looseParts));
        if (loosePinsSolid.status() !== 'NoError' || loosePinsSolid.isEmpty()) fail('LOOSE_PINS_INVALID', 'The separate registration pins could not be generated.');
      }
    }
    maleSolid = maleWork;
    maleFrame = maleFrameWork;
    multicolorComponents = colourModel.bodies.map((body) => {
      const positioned = own(body.solid.translate([0, 0, baseThickness]));
      // Only remove the portions that actually rise above the backing plate:
      // the plate top and the colour body's underside are a designed face
      // contact, not a volumetric collision. This also avoids a full-frame
      // boolean for every colour region in high-detail raster projects.
      let frameTrimmed = positioned;
      if (!maleRaisedFrame.isEmpty()) {
        const bodyBox = positioned.boundingBox();
        const frameBox = maleRaisedFrame.boundingBox();
        const overlaps = [0, 1, 2].every((axis) =>
          Math.min(Number(bodyBox.max[axis]), Number(frameBox.max[axis]))
            - Math.max(Number(bodyBox.min[axis]), Number(frameBox.min[axis])) > 1e-5);
        if (overlaps) frameTrimmed = own(positioned.subtract(maleRaisedFrame));
      }
      if (frameTrimmed.status() !== 'NoError' || frameTrimmed.isEmpty()) {
        fail('MULTICOLOUR_FRAME_TRIM_FAILED', `Could not separate ${body.name ?? body.id} from the backing frame.`, { componentId: body.id, status: frameTrimmed.status() });
      }
      return {
        id: body.id,
        name: body.name,
        color: body.color,
        channel: body.channel,
        heightMm: body.heightMm ?? thickness,
        solid: frameTrimmed,
      };
    });

    // Female half: a solid flange with an open-top cavity whose local depth follows each relief height.
    const femaleSection = parts.plate;
    const femaleBlank = own(femaleSection.extrude(blockHeight));
    const cutters = [];
    const clearanceForCavity = clearance > 0 ? clearance : 0;
    const baseExpanded = own(parts.base.offset(clearanceForCavity, 'Round', 2, 24));
    if (!baseExpanded.isEmpty() && baseExpanded.area() > EPS_AREA) {
      const depthMm = thickness;
      const cutter = own(baseExpanded.extrude(depthMm).translate([0, 0, blockHeight - depthMm]));
      cutters.push(cutter);
    }
    for (const region of parts.regions) {
      const expanded = own(region.section.offset(clearanceForCavity, 'Round', 2, 24));
      const depthMm = thickness + Number(region.height);
      const cutter = own(expanded.extrude(depthMm).translate([0, 0, blockHeight - depthMm]));
      cutters.push(cutter);
    }
    if (!cutters.length) fail('EMPTY_MOULD_CAVITY', 'No cavity sections were generated.');
    const cavityCutter = own(runtime.Manifold.union(cutters));
    let femaleCut = own(femaleBlank.subtract(cavityCutter));
    const femaleHoles = [];
    for (const [x, y] of points) {
      const holeDepth = pinMode === 'integrated' ? blockHeight + 0.2 : pinHeight + 0.2;
      const holeStart = pinMode === 'integrated' ? -0.1 : -0.1;
      femaleHoles.push(own(runtime.Manifold.cylinder(holeDepth, pinRadius + pinClearance, pinRadius + pinClearance, 40).translate([x, y, holeStart])));
    }
    for (const [x, y] of screwPoints) {
      femaleHoles.push(own(runtime.Manifold.cylinder(blockHeight + 0.2, screwDiameter / 2 + clearance, screwDiameter / 2 + clearance, 48).translate([x, y, -0.1])));
    }
    let femaleWork = femaleCut;
    if (femaleHoles.length) {
      const holeGroup = own(runtime.Manifold.union(femaleHoles));
      femaleWork = own(femaleWork.subtract(holeGroup));
    }

    // Real vacuum path: vents are drilled from each cavity floor through the
    // female tool and aligned with shallow underside distribution channels.
    let ventilation = { vents: [], channels: [], warnings: [], stats: { ventCount: 0, channelCount: 0 } };
    if (tooling.ventilationEnabled !== false) {
      ventilation = planVacuumVentilation(project, {
        ventDiameterMm: tooling.ventDiameter,
        ventSpacingMm: tooling.ventSpacing,
        edgeOffsetMm: tooling.ventEdgeOffset,
        maxVents: tooling.maxVents,
        channelSpacingMm: tooling.channelSpacing,
        channelDiameterMm: tooling.channelDiameter,
        portDiameterMm: tooling.vacuumPortDiameter,
        channelEdgeInsetMm: tooling.channelEdgeInset,
      });
      if (ventilation.vents.length) {
        const ventCutters = ventilation.vents.map((vent) => own(runtime.Manifold.cylinder(
          vent.floorZMm + 0.2,
          vent.diameterMm / 2,
          vent.diameterMm / 2,
          24,
        ).translate([vent.x, vent.y, -0.1])));
        const ventGroup = own(runtime.Manifold.union(ventCutters));
        femaleWork = own(femaleWork.subtract(ventGroup));
      }
      if (tooling.vacuumChannelsEnabled !== false && ventilation.channels.length) {
        const channelGroup = own(createVacuumChannelCutters(runtime, ventilation.channels, {
          diameter: tooling.channelDiameter,
          segments: 24,
          // Open the channel slightly through the underside while preserving
          // a continuous roof beneath the cavity floor.
          z: Math.max(0.25, Number(tooling.channelDiameter) / 2 - 0.12),
        }));
        femaleWork = own(femaleWork.subtract(channelGroup));
      }
      if (tooling.vacuumChannelsEnabled !== false && ventilation.port) {
        const port = ventilation.port;
        const outerLeft = -outerWidth / 2;
        const trunkX = -width / 2 + Number(tooling.channelEdgeInset ?? 7);
        const portLength = Math.max(0.5, trunkX - outerLeft + 0.4);
        const portCutter = own(runtime.Manifold.cylinder(portLength, port.diameterMm / 2, port.diameterMm / 2, 36)
          .translate([0, 0, -portLength / 2])
          .rotate([0, 90, 0])
          .translate([(outerLeft + trunkX) / 2, port.y, port.zMm]));
        femaleWork = own(femaleWork.subtract(portCutter));
      }
    }
    femaleSolid = femaleWork;

    const maleDescription = describeStatus(maleSolid);
    const femaleDescription = describeStatus(femaleSolid);
    if (maleDescription.status !== 'NoError') fail('MALE_TOOLING_INVALID', 'The positive former is not a valid Manifold solid.', maleDescription);
    if (femaleDescription.status !== 'NoError') fail('FEMALE_TOOLING_INVALID', 'The negative cavity is not a valid Manifold solid.', femaleDescription);
    if (femaleDescription.volumeMm3 >= describeStatus(femaleBlank).volumeMm3) fail('CAVITY_NOT_CUT', 'The female block was not reduced by the cavity operation.');

    const result = {
      male: { id: 'male-former', name: 'Positive former', color: '#6F9B89', solid: maleSolid, summary: maleDescription },
      female: { id: 'female-cavity', name: 'Negative cavity', color: '#9F5952', solid: femaleSolid, summary: femaleDescription },
      maleFrame: { id: 'male-frame', name: 'Backing frame with fasteners', color: '#AAB4BE', solid: maleFrame, summary: describeStatus(maleFrame) },
      loosePinsSolid,
      multicolorComponents: multicolorComponents.map((component) => ({ ...component, summary: describeStatus(component.solid) })),
      metadata: {
        units: 'mm',
        outerWidthMm: outerWidth,
        outerDepthMm: outerDepth,
        baseThicknessMm: baseThickness,
        cavityDepthMm: thickness + maxRelief,
        clearanceMm: clearance,
        vacuumVentilation: { ...ventilation.stats, ventilationEnabled: tooling.ventilationEnabled !== false, ventCount: ventilation.vents.length, channelCount: tooling.ventilationEnabled !== false && tooling.vacuumChannelsEnabled !== false ? ventilation.channels.length : 0, vents: ventilation.vents, channels: tooling.ventilationEnabled === false || tooling.vacuumChannelsEnabled === false ? [] : ventilation.channels, port: tooling.ventilationEnabled === false || tooling.vacuumChannelsEnabled === false ? null : ventilation.port, warnings: ventilation.warnings, channelsEnabled: tooling.ventilationEnabled !== false && tooling.vacuumChannelsEnabled !== false },
        alignmentPinMode: pinMode,
        alignmentPinClearanceMm: pinClearance,
        alignmentPins: points.map(([x, y], index) => ({ id: `pin-${index + 1}`, x, y, diameterMm: pinDiameter, heightMm: pinHeight, mode: pinMode })),
        loosePins: loosePinsSolid ? { count: points.length, diameterMm: pinDiameter, lengthMm: Math.max(2, 2 * pinHeight - 1), separateMesh: true } : null,
        screwBosses: screwPoints.map(([x, y], index) => ({ id: `screw-boss-${index + 1}`, x, y, bossDiameterMm: screwBossDiameter, screwDiameterMm: screwDiameter, pitchMm: screwPitch, threadDepthMm: screwThreadDepth, threadClearanceMm: screwThreadClearance, bossHeightMm: screwBossHeight })),
        backingReinforcement: summariseBackingReinforcement(backingReinforcementPlan),
        suggestedExportLayout: { maleTranslationMm: [0, 0, 0], femaleTranslationMm: [outerWidth + 12, 0, 0] },
      },
      dispose() {
        try { maleSolid.delete(); } catch { /* idempotent */ }
        try { femaleSolid.delete(); } catch { /* idempotent */ }
        try { maleFrame?.delete(); } catch { /* idempotent */ }
        try { loosePinsSolid?.delete(); } catch { /* idempotent */ }
        for (const component of multicolorComponents) { try { component.solid.delete(); } catch { /* idempotent */ } }
      },
    };

    // Transfer ownership of the two final solids; free all intermediates.
    for (const handle of handles) {
      if (handle === maleSolid || handle === femaleSolid || handle === maleFrame || handle === loosePinsSolid || multicolorComponents.some((component) => component.solid === handle)) continue;
      try { handle.delete(); } catch { /* best effort */ }
    }
    handles.length = 0;
    if (colourModel) { colourModel.dispose(); colourModel = undefined; }
    return result;
  } catch (error) {
    for (let i = handles.length - 1; i >= 0; i -= 1) {
      try { handles[i].delete(); } catch { /* best effort */ }
    }
    if (colourModel) { try { colourModel.dispose(); } catch { /* best effort */ } }
    throw error;
  }
}

function describeStatus(solid) {
  const bounds = solid.boundingBox();
  return {
    status: solid.status(),
    triangles: solid.numTri(),
    vertices: solid.numVert(),
    volumeMm3: solid.volume(),
    surfaceAreaMm2: solid.surfaceArea(),
    boundsMm: { min: [...bounds.min], max: [...bounds.max] },
  };
}

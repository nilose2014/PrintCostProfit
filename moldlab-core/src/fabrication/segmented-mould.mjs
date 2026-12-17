/**
 * Real Manifold segmentation for printer-envelope manufacturing.
 * Produces closed solids split on axis-aligned planes and optionally adds
 * male registration pins plus matching female clearance sockets at every seam.
 * The source solids remain owned by the caller; every returned solid is owned
 * by the segmentation result and must be disposed with result.dispose().
 */
import { attachSplitRegistration } from '../advanced/manufacturing-suite.mjs';
import { describeSolid } from '../geometry/manifold-runtime.mjs';
import { choosePrintOrientation, createSolidPrintFootprint, planPrintPlates } from './print-layout.mjs';
import { analyzePrintability } from '../analysis/printability-analysis.mjs';
import { createSolidConcavePrintFootprint } from './concave-footprint.mjs';

const AXES = ['x', 'y', 'z'];
const AXIS_INDEX = { x: 0, y: 1, z: 2 };
const finite = (value, name, min = 0) => {
  const number = Number(value);
  if (!Number.isFinite(number) || number < min) throw new RangeError(`${name} must be finite and >= ${min}.`);
  return number;
};
const boundsOf = (solid) => {
  const box = solid.boundingBox();
  return { min: [...box.min], max: [...box.max] };
};
const extentsOf = (bounds) => bounds.max.map((value, index) => value - bounds.min[index]);
const nearly = (a, b, epsilon = 1e-5) => Math.abs(a - b) <= epsilon;
const overlap = (aMin, aMax, bMin, bMax) => Math.max(0, Math.min(aMax, bMax) - Math.max(aMin, bMin));

function splitCoordinates(bounds, bed, margin, connectorLength, useConnectors) {
  const extents = extentsOf(bounds);
  const usable = bed.map((value) => value - 2 * margin);
  if (usable.some((value) => value <= 0)) throw new RangeError('Bed margin leaves no usable print volume.');
  // Avoid unnecessary cut seams when a right-angle printer orientation already fits.
  const initialOrientation = choosePrintOrientation(extents, { printerBedMm: bed, marginMm: margin });
  if (initialOrientation.fits) return { extents, usable, counts: [1, 1, 1], steps: extents, cuts: [[], [], []], initialOrientation };
  // Reserve room for the pin nose extending across a split face. If a dimension
  // fits without splitting, it uses the whole usable envelope.
  const counts = extents.map((extent, index) => {
    if (extent <= usable[index] + 1e-8) return 1;
    const splitUsable = usable[index] - (useConnectors ? connectorLength : 0);
    if (splitUsable <= 1) throw new RangeError(`Printer bed axis ${AXES[index].toUpperCase()} is too small for the connector reserve.`);
    return Math.max(2, Math.ceil(extent / splitUsable));
  });
  const steps = extents.map((extent, index) => extent / counts[index]);
  const cuts = AXES.map((axis, index) => Array.from({ length: Math.max(0, counts[index] - 1) }, (_, i) => bounds.min[index] + steps[index] * (i + 1)));
  return { extents, usable, counts, steps, cuts, initialOrientation };
}

function makeConnectorSpecs(face, axis, options) {
  const axisIndex = AXIS_INDEX[axis];
  const transverse = [0, 1, 2].filter((index) => index !== axisIndex);
  const spans = transverse.map((index) => face.max[index] - face.min[index]);
  const diameter = options.connectorDiameterMm;
  const wall = options.minimumConnectorWallMm;
  const maxDepth = Math.min(face.lowerDepthMm, face.upperDepthMm) - 2.5;
  const pinLength = Math.min(options.connectorPinLengthMm, maxDepth);
  if (pinLength < 2 || spans.some((span) => span < diameter + 2 * wall)) return [];
  const longIndex = spans[0] >= spans[1] ? 0 : 1;
  const shortIndex = 1 - longIndex;
  const longSpan = spans[longIndex];
  const shortSpan = spans[shortIndex];
  const inset = Math.min(options.connectorEdgeInsetMm, Math.max(0, (longSpan - diameter) / 2));
  const available = Math.max(0, longSpan - 2 * inset);
  const count = Math.max(1, Math.min(options.connectorCount, Math.floor(available / (diameter * 2.5)) + 1));
  const seam = face.coordinate;
  const specs = [];
  for (let index = 0; index < count; index += 1) {
    const t = (index + 1) / (count + 1);
    const center = [0, 0, 0];
    center[axisIndex] = seam;
    center[transverse[longIndex]] = face.min[transverse[longIndex]] + inset + t * available;
    center[transverse[shortIndex]] = face.min[transverse[shortIndex]] + shortSpan / 2;
    specs.push({
      id: `${axis}-registration-${index + 1}`,
      axis,
      profile: options.connectorProfile,
      direction: 1,
      center,
      diameterMm: diameter,
      pinLengthMm: pinLength,
      holeDiameterMm: diameter + options.connectorClearanceMm,
      clearanceMm: options.connectorClearanceMm,
    });
  }
  return specs;
}

function neighbourFace(a, b, epsilon = 1e-5) {
  const A = a.boundsMm;
  const B = b.boundsMm;
  for (const axis of AXES) {
    const i = AXIS_INDEX[axis];
    let lower; let upper; let coordinate;
    if (nearly(A.max[i], B.min[i], epsilon)) { lower = a; upper = b; coordinate = (A.max[i] + B.min[i]) / 2; }
    else if (nearly(B.max[i], A.min[i], epsilon)) { lower = b; upper = a; coordinate = (B.max[i] + A.min[i]) / 2; }
    else continue;
    const transverse = [0, 1, 2].filter((index) => index !== i);
    const min = [0, 0, 0]; const max = [0, 0, 0];
    min[i] = coordinate; max[i] = coordinate;
    let faceArea = 1;
    for (const j of transverse) {
      min[j] = Math.max(lower.boundsMm.min[j], upper.boundsMm.min[j]);
      max[j] = Math.min(lower.boundsMm.max[j], upper.boundsMm.max[j]);
      const span = max[j] - min[j];
      if (span <= epsilon) { faceArea = 0; break; }
      faceArea *= span;
    }
    if (faceArea > 0) return { axis, coordinate, min, max, lower, upper, faceArea, lowerDepthMm: lower.boundsMm.max[i] - lower.boundsMm.min[i], upperDepthMm: upper.boundsMm.max[i] - upper.boundsMm.min[i] };
  }
  return null;
}

/**
 * Split one solid into pieces that fit a selected printer volume.
 * Cuts are actual Manifold splitByPlane operations, not just planning boxes.
 */
export function splitSolidToPrinterBed(runtime, solid, {
  printerBedMm = [220, 220, 250],
  marginMm = 5,
  addRegistration = true,
  connectorCount = 2,
  connectorDiameterMm = 5,
  connectorPinLengthMm = 10,
  connectorClearanceMm = 0.3,
  connectorProfile = 'round',
  connectorEdgeInsetMm = 8,
  minimumConnectorWallMm = 2,
  maxParts = 128,
} = {}) {
  if (!runtime?.Manifold || !solid || typeof solid.splitByPlane !== 'function') throw new TypeError('A Manifold runtime and solid are required.');
  if (!Array.isArray(printerBedMm) || printerBedMm.length !== 3) throw new TypeError('printerBedMm must be [x, y, z].');
  const bed = printerBedMm.map((value, index) => finite(value, `printerBedMm[${index}]`, 1));
  const margin = finite(marginMm, 'marginMm', 0);
  const options = {
    connectorCount: Math.max(1, Math.floor(finite(connectorCount, 'connectorCount', 1))),
    connectorDiameterMm: finite(connectorDiameterMm, 'connectorDiameterMm', 1),
    connectorPinLengthMm: finite(connectorPinLengthMm, 'connectorPinLengthMm', 1),
    connectorClearanceMm: finite(connectorClearanceMm, 'connectorClearanceMm', 0),
    connectorProfile: connectorProfile === 'hex' ? 'hex' : 'round',
    connectorEdgeInsetMm: finite(connectorEdgeInsetMm, 'connectorEdgeInsetMm', 0),
    minimumConnectorWallMm: finite(minimumConnectorWallMm, 'minimumConnectorWallMm', 0),
  };
  const partLimit = Math.floor(finite(maxParts, 'maxParts', 1));
  const sourceBounds = boundsOf(solid);
  const plan = splitCoordinates(sourceBounds, bed, margin, options.connectorPinLengthMm, addRegistration);
  const warnings = [];
  let current = [solid.translate([0, 0, 0])];
  const owned = new Set(current);
  try {
    for (let axisIndex = 0; axisIndex < 3; axisIndex += 1) {
      const axis = AXES[axisIndex];
      const normal = [0, 0, 0]; normal[axisIndex] = 1;
      for (const coordinate of plan.cuts[axisIndex]) {
        const next = [];
        for (const entry of current) {
          const bounds = boundsOf(entry);
          if (coordinate > bounds.min[axisIndex] + 1e-5 && coordinate < bounds.max[axisIndex] - 1e-5) {
            const pieces = entry.splitByPlane(normal, coordinate);
            if (!Array.isArray(pieces) || pieces.length !== 2 || pieces.some((piece) => piece.status() !== 'NoError' || piece.volume() <= 1e-8)) {
              pieces?.forEach((piece) => { try { piece.delete(); } catch { /* cleanup */ } });
              throw new Error(`Manifold could not split the model at ${axis.toUpperCase()}=${coordinate.toFixed(3)} mm.`);
            }
            entry.delete();
            owned.delete(entry);
            next.push(...pieces);
            pieces.forEach((piece) => owned.add(piece));
          } else next.push(entry);
        }
        current = next;
        if (current.length > partLimit) throw new RangeError(`Segmentation exceeds the safety limit of ${partLimit} parts.`);
      }
    }

    let parts = current.map((piece) => {
      const boundsMm = boundsOf(piece);
      const center = boundsMm.min.map((value, index) => (value + boundsMm.max[index]) / 2);
      const grid = center.map((value, index) => Math.min(plan.counts[index] - 1, Math.max(0, Math.floor((value - sourceBounds.min[index]) / plan.steps[index]))));
      const report = describeSolid(piece);
      const sizeMm = extentsOf(boundsMm);
      const printOrientation = choosePrintOrientation(sizeMm, { printerBedMm: bed, marginMm: margin });
      return { id: `segment-${grid[0] + 1}-${grid[1] + 1}-${grid[2] + 1}`, grid, boundsMm, sizeMm, solid: piece, report, printOrientation, fitBed: printOrientation.fits, assemblyBoundsFitBed: sizeMm.every((size, index) => size <= bed[index] - 2 * margin + 1e-4) };
    }).sort((a, b) => a.grid[2] - b.grid[2] || a.grid[1] - b.grid[1] || a.grid[0] - b.grid[0]);

    let connectorInterfaces = 0;
    let connectorCountBuilt = 0;
    const interfaces = [];
    if (addRegistration && parts.length > 1) {
      for (let aIndex = 0; aIndex < parts.length; aIndex += 1) {
        for (let bIndex = aIndex + 1; bIndex < parts.length; bIndex += 1) {
          const face = neighbourFace(parts[aIndex], parts[bIndex]);
          if (!face) continue;
          const specs = makeConnectorSpecs(face, face.axis, options);
          if (!specs.length) {
            warnings.push({ code: 'CONNECTOR_FACE_TOO_SMALL', parts: [face.lower.id, face.upper.id], axis: face.axis, message: 'The shared face is too small for the selected registration diameter and wall.' });
            continue;
          }
          try {
            const registered = attachSplitRegistration(runtime, face.lower.solid, face.upper.solid, specs, { overlap: 0.8, segments: 32 });
            if (registered.partA.status() !== 'NoError' || registered.partB.status() !== 'NoError') {
              registered.partA.delete(); registered.partB.delete();
              throw new Error('Registration booleans returned invalid solids.');
            }
            const oldLower = face.lower.solid; const oldUpper = face.upper.solid;
            oldLower.delete(); oldUpper.delete(); owned.delete(oldLower); owned.delete(oldUpper);
            face.lower.solid = registered.partA; face.upper.solid = registered.partB;
            owned.add(registered.partA); owned.add(registered.partB);
            face.lower.report = describeSolid(face.lower.solid); face.upper.report = describeSolid(face.upper.solid);
            face.lower.boundsMm = face.lower.report.boundsMm; face.upper.boundsMm = face.upper.report.boundsMm;
            face.lower.sizeMm = extentsOf(face.lower.boundsMm); face.upper.sizeMm = extentsOf(face.upper.boundsMm);
            const interfaceId = `${face.lower.id}__${face.upper.id}`;
            face.lower.printOrientation = choosePrintOrientation(face.lower.sizeMm, { printerBedMm: bed, marginMm: margin });
            face.upper.printOrientation = choosePrintOrientation(face.upper.sizeMm, { printerBedMm: bed, marginMm: margin });
            face.lower.connectors = [...(face.lower.connectors ?? []), ...specs.map((spec) => ({ ...spec, interfaceId, matingPartId: face.upper.id, role: 'pin' }))];
            face.upper.connectors = [...(face.upper.connectors ?? []), ...specs.map((spec) => ({ ...spec, interfaceId, matingPartId: face.lower.id, role: 'socket' }))];
            interfaces.push({ id: interfaceId, partA: face.lower.id, partB: face.upper.id, axis: face.axis, coordinateMm: face.coordinate, sharedFaceAreaMm2: face.faceArea, connectorCount: specs.length, connectorProfile: specs[0].profile ?? 'round', diameterMm: specs[0].diameterMm, clearanceMm: specs[0].clearanceMm, assemblyAction: 'Align pin side with matching clearance sockets and press together.' });
            connectorInterfaces += 1; connectorCountBuilt += specs.length;
          } catch (error) {
            warnings.push({ code: 'CONNECTOR_BOOLEAN_FAILED', parts: [face.lower.id, face.upper.id], axis: face.axis, message: error.message });
          }
        }
      }
    }
    parts = parts.map((part, index) => {
      const printOrientation = choosePrintOrientation(part.sizeMm, { printerBedMm: bed, marginMm: margin });
      return { ...part, index: index + 1, printOrientation, fitBed: printOrientation.fits };
    });
    const oversized = parts.filter((part) => !part.fitBed);
    if (oversized.length) warnings.push({ code: 'SEGMENT_OVER_BED', parts: oversized.map((part) => part.id), message: 'One or more segmented solids exceed the usable printer envelope.' });
    const result = {
      schema: 'pcp-moldlab-segmented-solid-1.0',
      printerBedMm: bed,
      marginMm: margin,
      usableBedMm: plan.usable,
      originalBoundsMm: sourceBounds,
      splitCounts: plan.counts,
      totalParts: parts.length,
      connectorInterfaces,
      connectorCount: connectorCountBuilt,
      interfaces,
      parts,
      warnings,
      complete: oversized.length === 0,
      dispose() { for (const part of parts) { try { part.solid.delete(); } catch { /* already disposed */ } } },
    };
    owned.clear(); // Ownership of all surviving solids transfers to the returned segmentation.
    return result;
  } catch (error) {
    for (const piece of owned) { try { piece.delete(); } catch { /* cleanup */ } }
    throw error;
  }
}

/** Segment both mold halves and optional multicolour positive regions as actual solids. */
export function segmentRasterMouldSet(runtime, mould, options = {}) {
  if (!mould?.male?.solid || !mould?.female?.solid) throw new TypeError('A complete raster mould set is required.');
  const created = [];
  try {
    // Keep the backing frame and raised colour bodies separate. This preserves
    // the true multibody layout in 3MF instead of duplicating the already-unioned
    // positive former on top of its colour components.
    const positiveSource = mould.maleFrame?.solid ?? mould.male.solid;
    const male = splitSolidToPrinterBed(runtime, positiveSource, options); created.push(male);
    const female = splitSolidToPrinterBed(runtime, mould.female.solid, options); created.push(female);
    const colourComponents = [];
    for (const component of mould.multicolorComponents ?? []) {
      const segmentation = splitSolidToPrinterBed(runtime, component.solid, options);
      created.push(segmentation);
      colourComponents.push({ id: component.id, name: component.name, color: component.color, channel: component.channel, segmentation });
    }
    const allParts = [
      ...male.parts.map((part) => ({ part, group: 'positive-frame', color: mould.maleFrame?.color ?? '#AAB4BE', name: `Backing frame ${part.index}` })),
      ...female.parts.map((part) => ({ part, group: 'negative', color: '#9F5952', name: `Negative ${part.index}` })),
      ...colourComponents.flatMap((component) => component.segmentation.parts.map((part) => ({ part, group: `colour:${component.id}`, color: component.color, name: `${component.name} ${part.index}` }))),
    ];
    for (const item of allParts) item.part.printLayoutId = `${item.group}:${item.part.id}`;
    for (const item of allParts) {
      try {
        const concave = createSolidConcavePrintFootprint(item.part.solid, item.part.printOrientation, { resolutionMm: options.footprintResolutionMm ?? 0.5 });
        item.part.footprintPolygonMm = concave.polygon;
        item.part.footprintMode = concave.metadata.mode;
        item.part.footprintMetadata = concave.metadata;
      } catch (error) {
        item.part.footprintPolygonMm = createSolidPrintFootprint(item.part.solid, item.part.printOrientation);
        item.part.footprintMode = 'convex-hull-fallback';
        item.part.footprintMetadata = { mode: item.part.footprintMode, warning: error.message };
      }
      item.part.printability = analyzePrintability(item.part.solid, {
        orientation: item.part.printOrientation,
        minimumOverhangAngleDeg: options.minimumOverhangAngleDeg ?? 45,
      });
    }
    const printLayout = planPrintPlates(allParts.map(({ part }) => ({ ...part, id: part.printLayoutId })), {
      printerBedMm: male.printerBedMm, marginMm: options.marginMm ?? options.segmentMarginMm ?? male.marginMm,
      spacingMm: options.printSpacingMm ?? 3, maxPlates: options.maxPrintPlates ?? 64,
    });
    const printability = allParts.map(({ part, group }) => ({ id: part.printLayoutId, group, ...part.printability }));
    const totalPrintSurface = printability.reduce((sum, item) => sum + item.surfaceAreaMm2, 0);
    const totalOverhangArea = printability.reduce((sum, item) => sum + item.overhangAreaMm2, 0);
    const supportParts = printability.filter((item) => item.supportRecommended);
    const lowStabilityParts = printability.filter((item) => item.stability === 'low');
    const printabilitySummary = {
      analyzedPartCount: printability.length,
      supportRecommendedParts: supportParts.length,
      lowStabilityParts: lowStabilityParts.length,
      totalSurfaceAreaMm2: Number(totalPrintSurface.toFixed(2)),
      totalOverhangAreaMm2: Number(totalOverhangArea.toFixed(2)),
      weightedOverhangRiskPercent: totalPrintSurface ? Number((totalOverhangArea / totalPrintSurface * 100).toFixed(2)) : 0,
      warnings: printability.flatMap((item) => item.warnings.map((warning) => ({ ...warning, partId: item.id, group: item.group }))),
      accuracy: 'Geometric screening from mesh triangles; confirm supports, adhesion and strength in the slicer and with test prints.',
    };
    for (const item of allParts) {
      const placement = printLayout.placements[item.part.printLayoutId];
      item.part.printGroup = item.group; item.part.printColor = item.color; item.part.printName = item.name;
      if (placement) { item.part.printPlate = placement.plateIndex; item.part.printPlateId = placement.plateId; item.part.printPlacement = placement; }
      else { item.part.printPlate = null; item.part.printPlateId = null; item.part.printPlacement = null; }
    }
    return {
      schema: 'pcp-moldlab-segmented-mould-set-1.0',
      enabled: true,
      male, female, colourComponents,
      summary: {
        positivePartCount: male.totalParts + colourComponents.reduce((sum, component) => sum + component.segmentation.totalParts, 0),
        negativePartCount: female.totalParts,
        colourPartCount: colourComponents.reduce((sum, component) => sum + component.segmentation.totalParts, 0),
        totalParts: allParts.length,
        connectorInterfaces: [male, female, ...colourComponents.map((component) => component.segmentation)].reduce((sum, item) => sum + item.connectorInterfaces, 0),
        connectorCount: [male, female, ...colourComponents.map((component) => component.segmentation)].reduce((sum, item) => sum + item.connectorCount, 0),
        allFitBed: allParts.every(({ part }) => part.fitBed),
        printPlateCount: printLayout.plateCount,
        printPlacedCount: printLayout.placedCount,
        printUnplacedCount: printLayout.unplacedCount,
        nestingMode: printLayout.nestingMode,
        concaveFootprints: allParts.filter(({ part }) => part.footprintMode === 'raster-concave-outline').length,
        convexFallbackFootprints: allParts.filter(({ part }) => part.footprintMode === 'convex-hull-fallback').length,
        printability: printabilitySummary,
      },
      printLayout,
      printability,
      warnings: [...created.flatMap((item) => item.warnings), ...printLayout.unplaced.map((item) => ({ code: 'PRINT_PLATE_UNPLACED', ...item })), ...printabilitySummary.warnings],
      dispose() { for (const item of created) item.dispose(); },
    };
  } catch (error) {
    for (const item of created) item.dispose();
    throw error;
  }
}

/** Build a compact machine-readable split specification for reports and hand-off. */
export function summariseSegmentation(segmentation) {
  if (!segmentation?.enabled) return { enabled: false, totalParts: 0, connectorInterfaces: 0, connectorCount: 0, allFitBed: true, parts: [] };
  const groups = [
    ['positive', segmentation.male],
    ['negative', segmentation.female],
    ...segmentation.colourComponents.map((component) => [`colour:${component.id}`, component.segmentation]),
  ];
  const parts = groups.flatMap(([group, item]) => item.parts.map((part) => ({
    id: part.id, layoutId: part.printLayoutId ?? `${group}:${part.id}`, group, index: part.index, grid: part.grid, sizeMm: part.sizeMm,
    volumeMm3: part.report.volumeMm3, triangles: part.report.triangles,
    status: part.report.status, printability: part.printability ?? null, footprintPolygonMm: part.footprintPolygonMm ?? null, footprintMode: part.footprintMode ?? 'unknown', footprintMetadata: part.footprintMetadata ?? null, fitBed: part.fitBed, assemblyBoundsFitBed: part.assemblyBoundsFitBed ?? part.fitBed,
    printOrientation: part.printOrientation ?? null, printPlate: part.printPlate ?? null, printPlateId: part.printPlateId ?? null, printPlacement: part.printPlacement ?? null,
    connectors: part.connectors ?? [],
  })));
  const interfaces = [
    ...segmentation.male.interfaces.map((item) => ({ ...item, group: 'positive-frame' })),
    ...segmentation.female.interfaces.map((item) => ({ ...item, group: 'negative' })),
    ...segmentation.colourComponents.flatMap((component) => component.segmentation.interfaces.map((item) => ({ ...item, group: `colour:${component.id}` }))),
  ].map((item, index) => ({ ...item, assemblySequence: index + 1 }));
  return { enabled: true, printerBedMm: segmentation.male.printerBedMm, marginMm: segmentation.male.marginMm, totalParts: parts.length, connectorInterfaces: segmentation.summary.connectorInterfaces, connectorCount: segmentation.summary.connectorCount, allFitBed: segmentation.summary.allFitBed, printPlateCount: segmentation.summary.printPlateCount ?? 0, printPlacedCount: segmentation.summary.printPlacedCount ?? 0, printUnplacedCount: segmentation.summary.printUnplacedCount ?? 0, concaveFootprints: segmentation.summary.concaveFootprints ?? 0, convexFallbackFootprints: segmentation.summary.convexFallbackFootprints ?? 0, nestingMode: segmentation.summary.nestingMode ?? segmentation.printLayout?.nestingMode ?? 'rectangular-fallback', printability: segmentation.summary.printability ?? null, printLayout: segmentation.printLayout ?? null, interfaces, warnings: segmentation.warnings, parts };
}

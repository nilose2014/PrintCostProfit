import { inspectFoldableMesh } from './foldable-geometry.mjs';

const clamp = (value, min, max, fallback = min) => {
  const number = Number(value);
  return Math.min(max, Math.max(min, Number.isFinite(number) ? number : fallback));
};

function meshFromSolid(solid) {
  const source = solid.getMesh();
  const stride = Number(source.numProp || 3);
  if (!source.vertProperties?.length || stride < 3 || source.vertProperties.length % stride) {
    throw new Error('Manifold devolvió una malla inválida para el organizador acordeón.');
  }
  const vert = new Float32Array(source.vertProperties.length / stride * 3);
  for (let i = 0, j = 0; i < source.vertProperties.length; i += stride, j += 3) {
    vert[j] = source.vertProperties[i]; vert[j + 1] = source.vertProperties[i + 1]; vert[j + 2] = source.vertProperties[i + 2];
  }
  const tri = Uint32Array.from(source.triVerts || []);
  if (!tri.length || tri.length % 3) throw new Error('Manifold no ha producido triángulos para una pieza del acordeón.');
  return { vert, tri };
}

function meshBounds(mesh) {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < mesh.vert.length; i += 3) for (let a = 0; a < 3; a += 1) {
    min[a] = Math.min(min[a], mesh.vert[i + a]); max[a] = Math.max(max[a], mesh.vert[i + a]);
  }
  return { min, max, width: max[0] - min[0], depth: max[1] - min[1], height: max[2] - min[2] };
}

function addPart(parts, id, name, color, solid, group, metadata = {}) {
  if (!solid || solid.status?.() !== 'NoError' || !(solid.volume?.() > 0)) {
    throw new Error(`Manifold ha rechazado la pieza ${name}: status=${solid?.status?.() ?? 'null'}, volume=${solid?.volume?.() ?? 'null'}.`);
  }
  const mesh = meshFromSolid(solid);
  const audit = inspectFoldableMesh(mesh);
  if (!audit.closed || audit.boundaryEdges || audit.nonManifoldEdges || !(audit.signedVolumeMm3 > 0)) {
    throw new Error(`La pieza ${name} no es un sólido cerrado imprimible.`);
  }
  parts.push({ id, name, color, mesh, group, bounds: meshBounds(mesh), metadata: { ...metadata, solidValidation: solid.status(), volumeMm3: solid.volume() }, audit });
}

function withOwned(runtime, callback) {
  const owned = [];
  const own = (solid) => { if (solid && typeof solid.delete === 'function') owned.push(solid); return solid; };
  try { return callback(own); }
  finally { for (let i = owned.length - 1; i >= 0; i -= 1) { try { owned[i].delete(); } catch { /* dispose remaining WASM handles */ } } }
}

function roundedRectPrism(M, width, depth, height, radius, x, y, z, own) {
  const r = clamp(radius, 0.8, Math.min(width, depth) / 2 - 0.1, 1);
  const solids = [
    own(M.cube([width - 2 * r, depth, height], false).translate([x + r, y, z])),
    own(M.cube([width, depth - 2 * r, height], false).translate([x, y + r, z])),
  ];
  for (const [cx, cy] of [[x + r, y + r], [x + width - r, y + r], [x + r, y + depth - r], [x + width - r, y + depth - r]]) {
    solids.push(own(M.cylinder(height, r, r, 32).translate([cx, cy, z])));
  }
  return own(M.union(solids));
}


function trapezoidPrism(M, width, depth, height, taper, x, y, z, own) {
  const inset = clamp(taper, 2, Math.min(width * 0.22, depth * 0.3), 8);
  const points = [
    [x, y], [x + width, y],
    [x + width - inset, y + depth], [x + inset, y + depth],
  ];
  return own(M.extrude([points], height).translate([0, 0, z]));
}

function accordionSwingSide(index, pattern = 'alternating') {
  if (pattern === 'left') return -1;
  if (pattern === 'right') return 1;
  if (pattern === 'pairs') return Math.floor(index / 2) % 2 === 0 ? -1 : 1;
  return index % 2 === 0 ? -1 : 1;
}

function annularSector(M, innerRadius, outerRadius, startDeg, endDeg, z, height, centerX, centerY, own) {
  if (!(outerRadius > innerRadius && innerRadius > 0 && height > 0 && Math.abs(endDeg - startDeg) > 0.1)) {
    throw new RangeError('El recorrido del tope de bisagra no es válido.');
  }
  // Manifold expects each outer contour with a consistent counter-clockwise
  // winding. Normalise the angular bounds instead of allowing the right-side
  // hinges (whose travel is clockwise) to create a reversed/self-invalid loop.
  const minDeg = Math.min(startDeg, endDeg);
  const maxDeg = Math.max(startDeg, endDeg);
  const steps = Math.max(3, Math.ceil((maxDeg - minDeg) / 3));
  const outer = [], inner = [];
  for (let index = 0; index <= steps; index += 1) {
    const angle = (minDeg + (maxDeg - minDeg) * index / steps) * Math.PI / 180;
    outer.push([outerRadius * Math.cos(angle), outerRadius * Math.sin(angle)]);
    inner.push([innerRadius * Math.cos(angle), innerRadius * Math.sin(angle)]);
  }
  return own(M.extrude([[...outer, ...inner.reverse()]], height).translate([centerX, centerY, z]));
}

function buildHingeStopTrack(M, { hingeX, hingeY, side, openingAngleDeg, z, clearanceMm, followerDiameterMm }, own) {
  const start = side < 0 ? 0 : 180;
  const end = start - side * openingAngleDeg;
  const direction = Math.sign(end - start) || 1;
  // Two concentric tracks share the same hinge axis. Their followers are
  // separated along a reinforced arm, reducing tray twist under eccentric load.
  const followerRadii = [18.5, 27];
  const trackBands = [
    { inner: 14.1, outer: 22.4, radius: followerRadii[0] },
    { inner: 22.9, outer: 31.2, radius: followerRadii[1] },
  ];
  const followerDiameter = clamp(followerDiameterMm, 2.4, 4.2, 3.2);
  const grooveWidth = followerDiameter + 2 * clearanceMm;
  const tracks = [];
  const followers = [];
  for (const [index, band] of trackBands.entries()) {
    const outerTrack = annularSector(M, band.inner, band.outer,
      start - direction * 5, end + direction * 5, z, 2.8, hingeX, hingeY, own);
    const groove = annularSector(M, band.radius - grooveWidth / 2, band.radius + grooveWidth / 2,
      start, end, z - 0.1, 3.0, hingeX, hingeY, own);
    tracks.push(own(outerTrack.subtract(groove)));
    const angle = start * Math.PI / 180;
    followers.push({
      index,
      radiusMm: band.radius,
      x: hingeX + band.radius * Math.cos(angle),
      y: hingeY + band.radius * Math.sin(angle),
      trackInnerRadiusMm: band.inner,
      trackOuterRadiusMm: band.outer,
    });
  }
  return {
    track: own(M.union(tracks)),
    followers,
    followerDiameterMm: followerDiameter,
    grooveWidthMm: grooveWidth,
    startAngleDeg: start,
    endAngleDeg: end,
    hardStops: ['closed', 'deployed'],
    trackCount: tracks.length,
  };
}

export function resolveFoldableAccordionDimensions(input = {}) {
  const trays = Math.round(clamp(input.accordionTrayCount, 2, 6, 4));
  const width = clamp(input.accordionTrayWidthMm, 70, 220, 132);
  const depth = clamp(input.accordionTrayDepthMm, 45, 160, 82);
  const height = clamp(input.accordionTrayHeightMm, 14, 42, 24);
  const pitch = Math.max(height + 8, clamp(input.accordionLevelPitchMm, height + 8, 70, height + 12));
  const spineWidth = width + 18;
  const spineHeight = 8 + trays * pitch + 18;
  const openAngle = clamp(input.accordionOpeningAngleDeg, 20, 85, 62);
  const baseWidth = spineWidth + clamp(input.accordionBaseWidthExtraMm, 20, 70, 36);
  const baseDepth = clamp(input.accordionBaseDepthMm, 42, 100, 62);
  const stabilizerMode = ['outriggers', 'none'].includes(input.accordionStabilizerMode) ? input.accordionStabilizerMode : 'outriggers';
  const openRad = openAngle * Math.PI / 180;
  const hingeAnchorX = Math.min((spineWidth + clamp(input.accordionBaseWidthExtraMm, 20, 70, 36)) / 2 - 12, spineWidth / 2 + 11);
  const hingeAnchorY = Math.max(0, clamp(input.accordionBaseDepthMm, 52, 120, 62) / 2 - 12);
  // The foot line must extend beyond the most distant tray corner at full swing,
  // not merely beyond the compact base plate. Add 18 mm of stability margin.
  const trayEnvelopeX = width * Math.cos(openRad) + depth * Math.sin(openRad);
  const trayEnvelopeY = width * Math.sin(openRad) + depth * Math.cos(openRad);
  const requiredStabilizerReach = Math.max(80,
    (trayEnvelopeX + 18 - hingeAnchorX) / 0.58,
    (trayEnvelopeY + 18 - hingeAnchorY) / 0.815);
  const stabilizerReach = Math.max(requiredStabilizerReach, clamp(input.accordionStabilizerReachMm, 80, 400, requiredStabilizerReach));
  const stabilizerX = stabilizerReach * 0.58;
  const stabilizerY = stabilizerReach * 0.815;
  const stabilizerFootprintWidth = stabilizerMode === 'outriggers'
    ? 2 * (Math.min(baseWidth / 2 - 12, spineWidth / 2 + 11) + stabilizerX + 9.5)
    : baseWidth;
  const stabilizerFootprintDepth = stabilizerMode === 'outriggers'
    ? 2 * (baseDepth / 2 - 12 + stabilizerY + 9.5)
    : baseDepth;
  const openEnvelope = Math.hypot(width, depth);
  const trayProfile = ['redondeada', 'trapezoidal'].includes(input.accordionTrayProfile) ? input.accordionTrayProfile : 'redondeada';
  const swingPattern = ['alternating', 'left', 'right', 'pairs'].includes(input.accordionSwingPattern) ? input.accordionSwingPattern : 'alternating';
  const carryHandleHeight = clamp(input.accordionHandleHeightMm, 24, 50, 32);
  const carryHandleWidth = clamp(input.accordionHandleWidthMm, 40, Math.min(100, spineWidth - 24), 72);
  return Object.freeze({
    architecture: 'side-hinged-open-ladder-accordion-v3', trayCount: trays,
    trayWidthMm: width, trayDepthMm: depth, trayHeightMm: height, levelPitchMm: pitch,
    spineWidthMm: spineWidth, spineThicknessMm: 8, spineHeightMm: spineHeight,
    openingAngleDeg: openAngle, totalClosedHeightMm: spineHeight, totalHeightMm: spineHeight + 34,
    maxDeployedHeightMm: spineHeight + 34, totalAvailableTravelMm: 0,
    closedWidthMm: baseWidth, closedDepthMm: depth + 12,
    deployedWidthMm: width + baseWidth + 18, deployedDepthMm: depth + 12,
    baseWidthMm: baseWidth, baseDepthMm: baseDepth,
    stabilizerMode, stabilizerReachMm: stabilizerReach,
    stabilizerRequiredReachMm: requiredStabilizerReach,
    stabilizerFootprintWidthMm: stabilizerFootprintWidth,
    stabilizerFootprintDepthMm: stabilizerFootprintDepth,
    carryHandleHeightMm: carryHandleHeight, carryHandleWidthMm: carryHandleWidth,
    trayProfile, swingPattern, frameRailCount: 2, frameCrossbarCount: trays + 1,
    verticalClearanceMm: pitch - height,
    stopTrackCount: trays,
    estimatedOuterDiameterMm: openEnvelope,
  });
}

/**
 * MoldLab's independent open-ladder side-hinged architecture v3. Each tray can
 * be rounded or trapezoidal and carries two captive followers in concentric
 * printed sector tracks. Track end walls are physical closed/open stops, not
 * merely preview-angle limits. The rear frame has two uprights and cross-braces;
 * removable label plates, TPU feet and a folding carry handle are separate parts.
 */
export function buildFoldableAccordionAssembly(input = {}, { manifoldRuntime = null } = {}) {
  if (!manifoldRuntime?.Manifold) throw new TypeError('El organizador Acordeón necesita el motor Manifold de MoldLab.');
  const M = manifoldRuntime.Manifold;
  const dimensions = resolveFoldableAccordionDimensions(input);
  const trayCount = dimensions.trayCount;
  const width = dimensions.trayWidthMm, depth = dimensions.trayDepthMm, trayHeight = dimensions.trayHeightMm;
  const wall = clamp(input.accordionWallMm, 1.2, 4, 2);
  const floor = clamp(input.accordionFloorMm, 1.4, 4, 2.2);
  const pinDiameter = clamp(input.accordionPinDiameterMm, 2.4, 5, 3.2);
  const clearance = clamp(input.accordionHingeClearanceMm, 0.12, 0.55, 0.25);
  const axialClearance = clamp(input.accordionHingeAxialClearanceMm, 0.15, 0.8, 0.4);
  const trackClearance = clamp(input.accordionStopTrackClearanceMm, 0.15, 0.8, 0.35);
  const followerDiameter = clamp(input.accordionFollowerDiameterMm, 2.4, 4.2, 3.2);
  const followerArmThickness = clamp(input.accordionFollowerArmThicknessMm, 4, 8, 5.6);
  const bearingOuter = Math.max(pinDiameter / 2 + clearance + 1.5, 3.8);
  const bearingInner = pinDiameter / 2 + clearance;
  const spineWidth = dimensions.spineWidthMm, spineHeight = dimensions.spineHeightMm;
  const trayProfile = dimensions.trayProfile;
  const swingPattern = dimensions.swingPattern;
  // Resolve the carry-handle envelope before creating the frame so its
  // replaceable bearing ears can seat in real keyed mortises, not overlap the
  // top crossbar as separate exported solids.
  const handleWidth = clamp(input.accordionHandleWidthMm, 40, Math.min(100, spineWidth - 24), 72);
  const handleHeight = clamp(input.accordionHandleHeightMm, 24, 50, 32);
  const handleThickness = clamp(input.accordionHandleThicknessMm, 4, 9, 6);
  const handleAxleDiameter = clamp(input.accordionHandleAxleDiameterMm, 3.2, 6, 4);
  const handleAxleClearance = clamp(input.accordionHandleAxleClearanceMm, 0.15, 0.6, 0.2);
  const handleBoreRadius = handleAxleDiameter / 2 + handleAxleClearance;
  const handlePivot = [0, -4, spineHeight + 1];
  const handleSupportCentres = [-1, 1].map((side) => side * (handleWidth / 2 + 4));
  const supportTenonWidth = 4.2;
  const supportTenonDepth = 6;
  const supportTenonHeight = 2.8;
  const supportMountClearance = 0.25;
  const parts = [];
  const stabilizerMode = dimensions.stabilizerMode;
  const stabilizerReach = dimensions.stabilizerReachMm;
  const baseThickness = clamp(input.accordionBaseThicknessMm, 4, 12, 6);
  const baseWidth = dimensions.baseWidthMm, baseDepth = dimensions.baseDepthMm;
  const cornerRadius = clamp(input.accordionCornerRadiusMm, 2, 12, 6);
  // Front wall is deliberately full-height, matching the rear and side walls.
  // accordionFrontLipMm remains accepted in saved projects for compatibility,
  // but no longer changes manufacturing geometry.
  const frontWallHeight = trayHeight;
  // In outrigger mode the four existing base bores become structural sockets.
  // Keep a minimum 4.5 mm bore so the arm's keyed retaining studs cannot be
  // weakened by importing an old project with the mounting holes disabled.
  const requestedBaseHoleDiameter = clamp(input.accordionMountingHoleDiameterMm, 0, 8, 4.5);
  const baseHoleDiameter = stabilizerMode === 'outriggers' ? Math.max(4.5, requestedBaseHoleDiameter) : requestedBaseHoleDiameter;
  const z0 = baseThickness + 6;
  const bearingLength = 3.2;
  const bearingBarrelLength = Math.max(3, trayHeight - 2 * (1 + bearingLength + axialClearance));
  const compartmentCount = Math.round(clamp(input.accordionCompartments, 1, 4, 2));
  const dividerLayout = ['ninguna', 'transversal', 'longitudinal', 'cuadricula'].includes(input.accordionDividerLayout)
    ? input.accordionDividerLayout : 'transversal';
  const lidMode = input.accordionLidMode === 'sin-tapas' ? 'sin-tapas' : 'articulada';
  const lidThickness = clamp(input.accordionLidThicknessMm, 1.4, 3, 1.8);
  const lidHingePinDiameter = clamp(input.accordionLidHingePinDiameterMm, 2.0, 3.2, 2.4);
  const lidHingeClearance = clamp(input.accordionLidHingeClearanceMm, 0.18, 0.5, 0.3);
  const lidLatchThickness = clamp(input.accordionLidLatchThicknessMm, 1.0, 2.0, 1.4);
  const lidClipCountPerTray = 0;
  const followerSpecs = [];

  withOwned(manifoldRuntime, (own) => {
    // Open ladder frame: two independent uprights and short cross-braces.
    // This replaces the previous solid rear wall, reduces material and leaves
    // the rear of the trays visible while preserving a rigid hinge support.
    const railCentre = width / 2 + 4;
    const railWidth = 10;
    const railDepth = 12;
    const railHeight = spineHeight - baseThickness + 0.6;
    const railZ = baseThickness - 0.5;
    const braceWidth = spineWidth - 2;
    const spinePieces = [
      roundedRectPrism(M, baseWidth, baseDepth, baseThickness, 8, -baseWidth / 2, -baseDepth / 2, 0, own),
      own(M.cube([railWidth, railDepth, railHeight], false).translate([-railCentre - railWidth / 2, -10, railZ])),
      own(M.cube([railWidth, railDepth, railHeight], false).translate([railCentre - railWidth / 2, -10, railZ])),
      // Top beam ties the uprights and carries the folding-handle supports.
      own(M.cube([spineWidth, 12, 6], false).translate([-spineWidth / 2, -10, spineHeight - 7])),
    ];
    // Each replaceable handle support uses a rectangular anti-rotation tenon.
    // The matching mortise is cut into the beam with 0.25 mm nominal clearance
    // per side, eliminating the 3 mm volumetric interference of the old stack.
    const supportMortises = handleSupportCentres.map((supportX) => own(M.cube([
      supportTenonWidth + supportMountClearance * 2,
      supportTenonDepth + supportMountClearance * 2,
      supportTenonHeight + 0.4,
    ], false).translate([
      supportX - (supportTenonWidth + supportMountClearance * 2) / 2,
      -4 - (supportTenonDepth + supportMountClearance * 2) / 2,
      spineHeight - 4,
    ])));
    spinePieces[3] = own(spinePieces[3].subtract(own(M.union(supportMortises))));
    // One brace in each inter-tray gap plus a lower tie. Braces deliberately
    // sit between bearing/track zones so they cannot fill the follower grooves.
    const frameBraceZ = [baseThickness + 1];
    for (let index = 0; index < trayCount - 1; index += 1) {
      const levelZ = z0 + index * dimensions.levelPitchMm;
      frameBraceZ.push(levelZ + trayHeight + 2);
    }
    frameBraceZ.push(spineHeight - 14);
    for (const braceZ of [...new Set(frameBraceZ)]) {
      spinePieces.push(own(M.cube([braceWidth, 8, 4], false)
        .translate([-braceWidth / 2, -8, braceZ])));
    }

    const mountingHoleCentres = [];
    const holeRadius = baseHoleDiameter / 2;
    const holeInsetX = Math.min(baseWidth / 2 - 12, spineWidth / 2 + 11);
    const holeInsetY = baseDepth / 2 - 12;
    if (baseHoleDiameter >= 1.2) {
      const cutters = [];
      for (const x of [-holeInsetX, holeInsetX]) for (const y of [-holeInsetY, holeInsetY]) {
        mountingHoleCentres.push([x, y]);
        cutters.push(own(M.cylinder(baseThickness + 1, holeRadius, holeRadius, 32).translate([x, y, -0.5])));
        cutters.push(own(M.cylinder(1.5, holeRadius + 1.5, holeRadius + 1.5, 40).translate([x, y, baseThickness - 1.5])));
        if (stabilizerMode === 'outriggers') {
          cutters.push(own(M.cylinder(1.7, 5.15, 5.15, 40).translate([x, y, -0.05])));
        }
      }
      // Cut the actual base plate (the first solid), not the left upright.
      // Keeping the holes in the plate is essential: the TPU feet are retained
      // through these bores and must never weaken either ladder rail.
      spinePieces[0] = own(spinePieces[0].subtract(own(M.union(cutters))));
    }

    const hingePivots = [];
    for (let index = 0; index < trayCount; index += 1) {
      const side = accordionSwingSide(index, swingPattern);
      const hingeX = side * width / 2;
      const hingeY = -2.5;
      const levelZ = z0 + index * dimensions.levelPitchMm;
      const lowerH = bearingLength, upperH = bearingLength;
      const bearingSegments = [[levelZ + 1, lowerH], [levelZ + trayHeight - upperH - 1, upperH]];
      for (const [bearingZ, bearingH] of bearingSegments) {
        const outer = own(M.cylinder(bearingH, bearingOuter, bearingOuter, 32).translate([hingeX, hingeY, bearingZ]));
        const bore = own(M.cylinder(bearingH + 1, bearingInner, bearingInner, 32).translate([hingeX, hingeY, bearingZ - 0.5]));
        const ring = own(outer.subtract(bore));
        const bridgeX = side < 0 ? hingeX : hingeX - 8;
        const bridge = own(M.cube([8, 8, bearingH], false).translate([bridgeX, -7, bearingZ]));
        spinePieces.push(own(M.union([ring, bridge])));
      }

      const stop = buildHingeStopTrack(M, {
        hingeX, hingeY, side, openingAngleDeg: dimensions.openingAngleDeg,
        z: levelZ - 4.2, clearanceMm: trackClearance, followerDiameterMm: followerDiameter,
      }, own);
      spinePieces.push(stop.track);
      hingePivots.push({ index, side, hingeX, hingeY, levelZ, axis: [0, 0, 1], stop });
    }

    const spine = own(M.union(spinePieces));
    addPart(parts, 'accordion-spine-base', 'Bastidor abierto y base con sockets de estabilizadores', '#526A78', spine, 'base', {
      fixedStage: true, architecture: 'side-hinged-open-ladder-accordion-v3', frameType: 'open-ladder',
      frameRailCount: 2, frameCrossbarCount: dimensions.frameCrossbarCount, spineWidthMm: spineWidth,
      spineHeightMm: spineHeight, baseThicknessMm: baseThickness, baseWidthMm: baseWidth, baseDepthMm: baseDepth,
      mountingHoleDiameterMm: baseHoleDiameter, mountingHoleCentresMm: mountingHoleCentres.map((point) => [...point]),
      mountingHoleCounterboreDiameterMm: baseHoleDiameter >= 1.2 ? baseHoleDiameter + 3 : 0,
      mountingHoleCounterboreDepthMm: baseHoleDiameter >= 1.2 ? 1.5 : 0,
      hingeCount: trayCount, integratedStopTracks: trayCount,
      antiTipBase: stabilizerMode === 'outriggers', stabilizerMode,
      stabilizerSocketCount: stabilizerMode === 'outriggers' ? 4 : 0,
      stabilizerReachMm: stabilizerReach,
      stabilizerRequiredReachMm: dimensions.stabilizerRequiredReachMm,
      stabilityFootprintWidthMm: dimensions.stabilizerFootprintWidthMm,
      stabilityFootprintDepthMm: dimensions.stabilizerFootprintDepthMm,
      stabilityClaim: 'expanded-four-point-support-footprint-not-a-physical-tip-test',
      rearPanel: false, materialSavingComparedWithSolidBackMm3: Math.max(0, spineWidth * 8 * spineHeight - (2 * railWidth * railDepth * railHeight + braceWidth * 8 * 4 * (dimensions.frameCrossbarCount - 1))),

    });

    if (stabilizerMode === 'outriggers') {
      const armWidth = 24;
      const armThickness = 12;
      const rootStudDiameter = baseHoleDiameter - 0.4;
      const rootHeadDiameter = 9.8;
      const tipSocketRadius = 2.45;
      for (const [armIndex, [startX, startY]] of mountingHoleCentres.entries()) {
        const signX = Math.sign(startX) || 1;
        const signY = Math.sign(startY) || 1;
        const dx = signX * stabilizerReach * 0.58;
        const dy = signY * stabilizerReach * 0.815;
        const length = Math.hypot(dx, dy);
        const angle = Math.atan2(dy, dx) * 180 / Math.PI;
        const endX = startX + dx;
        const endY = startY + dy;
        const beam = own(M.cube([length, armWidth, armThickness], false)
          .translate([0, -armWidth / 2, -armThickness])
          .rotate([0, 0, angle])
          .translate([startX, startY, 0]));
        const rootStud = own(M.cylinder(baseThickness + 1.5, rootStudDiameter / 2, rootStudDiameter / 2, 40)
          .translate([startX, startY, -1.5]));
        // A broad underside shoulder seats flush into the base counterbore. It
        // blocks upward pull while the split collar on top prevents walk-out.
        const rootHead = own(M.cylinder(1.5, rootHeadDiameter / 2, rootHeadDiameter / 2, 40)
          .translate([startX, startY, -1.5]));
        const rootGusset = own(M.cube([34, 30, 5], false)
          .translate([startX - 17, startY - 15, -5]));
        const tipSocket = own(M.cylinder(armThickness + 1, tipSocketRadius, tipSocketRadius, 32)
          .translate([endX, endY, -armThickness - 0.5]));
        const armSolid = own(M.union([beam, rootStud, rootHead, rootGusset]).subtract(tipSocket));
        addPart(parts, `accordion-stabilizer-arm-${armIndex + 1}`, `Brazo estabilizador diagonal ${armIndex + 1}`, '#526A78', armSolid, 'accordion-stabilizer', {
          armIndex: armIndex + 1, startMm: [startX, startY], endMm: [endX, endY],
          reachMm: stabilizerReach, projectedReachMm: [Math.abs(dx), Math.abs(dy)],
          beamWidthMm: armWidth, beamThicknessMm: armThickness,
          attachment: 'underside-countersunk-shoulder-through-base-and-top-split-lock-collar',
          socketDiameterMm: baseHoleDiameter, studDiameterMm: rootStudDiameter,
          nominalRadialClearanceMm: 0.2, retainingHeadDiameterMm: rootHeadDiameter,
          undersideSeatDiameterMm: 10.3, rootGussetMm: [34, 30, 5],
          tipPadSocketDiameterMm: tipSocketRadius * 2, printOrientation: 'flat-with-stud-up',
          materialRecommendation: 'PETG-or-ASA',
          optionalWorktopFixing: false,
        });
        const padStem = own(M.cylinder(6.5, 2.15, 2.15, 32).translate([endX, endY, -armThickness + 0.2]));
        const padDisc = own(M.cylinder(2.5, 9.5, 9.5, 40).translate([endX, endY, -armThickness - 2.5]));
        const collarOuter = own(M.cylinder(1.3, 3.45, 3.45, 40).translate([startX, startY, baseThickness - 1.3]));
        const collarBore = own(M.cylinder(1.5, rootStudDiameter / 2 + 0.12, rootStudDiameter / 2 + 0.12, 40).translate([startX, startY, baseThickness - 1.4]));
        const collarSplit = own(M.cube([1.25, 4.0, 1.5], false).translate([startX - 0.625, startY - 4.0, baseThickness - 1.35]));
        const collar = own(collarOuter.subtract(own(M.union([collarBore, collarSplit]))));
        addPart(parts, `accordion-stabilizer-lock-${armIndex + 1}`, `Collar partido de bloqueo del brazo ${armIndex + 1}`, '#D09A4D', collar, 'accordion-stabilizer-lock', {
          armId: `accordion-stabilizer-arm-${armIndex + 1}`, outerDiameterMm: 6.9,
          boreDiameterMm: rootStudDiameter + 0.24, materialRecommendation: 'PETG',
          insertion: 'press-fit-into-top-counterbore', removable: true,
        });
        addPart(parts, `accordion-stabilizer-foot-${armIndex + 1}`, `Pata antideslizante TPU del estabilizador ${armIndex + 1}`, '#343C42', own(M.union([padStem, padDisc])), 'accordion-stabilizer-foot', {
          armId: `accordion-stabilizer-arm-${armIndex + 1}`, diameterMm: 19, padThicknessMm: 2.5,
          stemDiameterMm: 4.3, socketDiameterMm: tipSocketRadius * 2,
          stemClearanceMm: 0.3, materialRecommendation: 'TPU 95A', printableAsSeparatePart: true,
          printOrientation: 'pad-down',
        });
      }
    } else {
      const footCount = baseHoleDiameter >= 3 ? 4 : 0;
      if (footCount) {
        for (const [footIndex, [x, y]] of mountingHoleCentres.entries()) {
          const stem = own(M.cylinder(baseThickness + 1.0, Math.max(0.8, holeRadius - 0.2), Math.max(0.8, holeRadius - 0.2), 32)
            .translate([x, y, -0.5]));
          const lowerPad = own(M.cylinder(2.2, holeRadius + 2.4, holeRadius + 2.4, 40).translate([x, y, -2.7]));
          const upperShoulder = own(M.cylinder(1.0, holeRadius + 0.45, holeRadius + 0.45, 32).translate([x, y, baseThickness]));
          addPart(parts, `accordion-foot-${footIndex + 1}`, `Pata antideslizante TPU ${footIndex + 1}`, '#343C42', own(M.union([stem, lowerPad, upperShoulder])), 'accordion-foot', {
            positionMm: [x, y, 0], footIndex: footIndex + 1, mountingHoleDiameterMm: baseHoleDiameter,
            stemDiameterMm: Math.max(1.6, baseHoleDiameter - 0.4), fitClearanceMm: 0.2,
            padDiameterMm: 2 * (holeRadius + 2.4), materialRecommendation: 'TPU 95A', printableAsSeparatePart: true,
            printOrientation: 'pad-down',
          });
        }
      }
    }

    for (const pivot of hingePivots) {
      const { index, side, hingeX, hingeY, levelZ, stop } = pivot;
      const x0 = -width / 2, y0 = 0;
      const trayTaper = Math.min(14, depth * 0.16, width * 0.12);
      const outer = trayProfile === 'trapezoidal'
        ? trapezoidPrism(M, width, depth, trayHeight, trayTaper, x0, y0, levelZ, own)
        : roundedRectPrism(M, width, depth, trayHeight, cornerRadius, x0, y0, levelZ, own);
      const innerRadius = Math.max(0.8, cornerRadius - wall);
      const inner = trayProfile === 'trapezoidal'
        ? trapezoidPrism(M, width - 2 * wall, depth - 2 * wall, trayHeight - floor + 1,
          Math.max(2, trayTaper - wall), x0 + wall, y0 + wall, levelZ + floor, own)
        : roundedRectPrism(M, width - 2 * wall, depth - 2 * wall, trayHeight - floor + 1,
          innerRadius, x0 + wall, y0 + wall, levelZ + floor, own);
      let tray = own(outer.subtract(inner));

      // Do not notch or lower the front perimeter: all four tray walls share
      // the same top plane. The removable label is the only front attachment.

      // Removable front label: two press-fit locating bores are cut through
      // the front wall; the label and its locating pegs are printed separately.
      const labelWidth = Math.min(34, width - 2 * wall - 12);
      const labelHeight = 8;
      const labelPegRadius = 1.2;
      const labelPegOffset = labelWidth / 2 - 4;
      const labelZ = levelZ + Math.max(floor + 1, (frontWallHeight - labelHeight) / 2);
      const labelBores = [-labelPegOffset, labelPegOffset].map((x) => own(
        M.cylinder(wall + 2, labelPegRadius + 0.18, labelPegRadius + 0.18, 24)
          .rotate([90, 0, 0]).translate([x, depth + 0.7, labelZ + labelHeight / 2]),
      ));
      tray = own(tray.subtract(own(M.union(labelBores))));

      // The cover is hinged at the rear edge and retained by one releasable
      // front latch. A shallow internal receiver is cut below the full-height
      // front rim; the outside face and its complete top edge remain intact.
      const lidLatchWidth = 14;
      const lidLatchPocketDepth = Math.min(1.15, Math.max(0.8, wall - 0.55));
      const lidLatchPocketHeight = 1.7;
      const topZ = levelZ + trayHeight;
      const lidLatchPocket = own(M.cube([lidLatchWidth + 0.8, lidLatchPocketDepth + 0.15, lidLatchPocketHeight], false)
        .translate([-lidLatchWidth / 2 - 0.4, depth - wall - 0.05, topZ - 5.2]));
      tray = own(tray.subtract(lidLatchPocket));

      const removableDividerParts = [];
      if (dividerLayout !== 'ninguna' && compartmentCount > 1) {
        const dividerThickness = Math.max(0.9, wall - 0.1);
        const grooveWidth = dividerThickness + 0.35;
        const dividerBaseZ = levelZ + floor - 1.0;
        const dividerHeight = trayHeight - floor - 1.5;
        const xPositions = Array.from({ length: compartmentCount - 1 }, (_, divider) => x0 + width * (divider + 1) / compartmentCount);
        const yPositions = Array.from({ length: compartmentCount - 1 }, (_, divider) => y0 + depth * (divider + 1) / compartmentCount);
        const grooveCutters = [];
        if (dividerLayout === 'transversal' || dividerLayout === 'cuadricula') {
          for (let divider = 0; divider < xPositions.length; divider += 1) {
            const dividerX = xPositions[divider];
            grooveCutters.push(own(M.cube([grooveWidth, depth - 2 * wall, 1.6], false)
              .translate([dividerX - grooveWidth / 2, wall, dividerBaseZ])));
            let panel = own(M.cube([dividerThickness, depth - 2 * wall, dividerHeight], false)
              .translate([dividerX - dividerThickness / 2, wall, dividerBaseZ]));
            // In a grid, the transverse wall receives top-down half-depth slots
            // so the crossing longitudinal walls interlock without merged solids.
            if (dividerLayout === 'cuadricula') {
              for (const crossingY of yPositions) {
                const notch = own(M.cube([dividerThickness + 0.2, grooveWidth, dividerHeight / 2 + 0.05], false)
                  .translate([dividerX - dividerThickness / 2 - 0.1, crossingY - grooveWidth / 2, dividerBaseZ + dividerHeight / 2]));
                panel = own(panel.subtract(notch));
              }
            }
            removableDividerParts.push({
              id: `accordion-divider-${index + 1}-x-${divider + 1}`,
              name: `Separador extraíble transversal ${index + 1}.${divider + 1}`,
              solid: panel,
              metadata: { floor: index + 1, axis: 'x', index: divider + 1, removable: true, tongueHeightMm: 1, grooveClearanceMm: 0.175, interlock: dividerLayout === 'cuadricula' },
            });
          }
        }
        if (dividerLayout === 'longitudinal' || dividerLayout === 'cuadricula') {
          for (let divider = 0; divider < yPositions.length; divider += 1) {
            const dividerY = yPositions[divider];
            grooveCutters.push(own(M.cube([width - 2 * wall, grooveWidth, 1.6], false)
              .translate([x0 + wall, dividerY - grooveWidth / 2, dividerBaseZ])));
            let panel = own(M.cube([width - 2 * wall, dividerThickness, dividerHeight], false)
              .translate([x0 + wall, dividerY - dividerThickness / 2, dividerBaseZ]));
            // The orthogonal walls receive bottom-up slots, forming a removable
            // half-lap grid instead of overlapping fused dividers.
            if (dividerLayout === 'cuadricula') {
              for (const crossingX of xPositions) {
                const notch = own(M.cube([grooveWidth, dividerThickness + 0.2, dividerHeight / 2 + 0.05], false)
                  .translate([crossingX - grooveWidth / 2, dividerY - dividerThickness / 2 - 0.1, dividerBaseZ]));
                panel = own(panel.subtract(notch));
              }
            }
            removableDividerParts.push({
              id: `accordion-divider-${index + 1}-y-${divider + 1}`,
              name: `Separador extraíble longitudinal ${index + 1}.${divider + 1}`,
              solid: panel,
              metadata: { floor: index + 1, axis: 'y', index: divider + 1, removable: true, tongueHeightMm: 1, grooveClearanceMm: 0.175, interlock: dividerLayout === 'cuadricula' },
            });
          }
        }
        tray = own(tray.subtract(own(M.union(grooveCutters))));
      }

      const lugX = side < 0 ? hingeX : hingeX - 8;
      const barrelZ = levelZ + 1 + bearingLength + axialClearance;
      const lug = own(M.cube([8, 9, bearingBarrelLength], false)
        .translate([lugX, -6, barrelZ]));
      const barrelOuter = own(M.cylinder(bearingBarrelLength, bearingOuter, bearingOuter, 32).translate([hingeX, hingeY, barrelZ]));
      const barrelBore = own(M.cylinder(bearingBarrelLength + 1, bearingInner, bearingInner, 32).translate([hingeX, hingeY, barrelZ - 0.5]));
      const barrel = own(barrelOuter.subtract(barrelBore));

      // Captive follower pin runs below the tray in the fixed annular sector
      // track. Its end walls define real closed and deployed mechanical stops.
      const outerFollower = stop.followers[stop.followers.length - 1];
      const armLength = outerFollower.radiusMm + 1.5;
      const armX = side < 0 ? hingeX - 0.5 : hingeX - armLength + 0.5;
      const followerArm = own(M.cube([armLength, followerArmThickness, 5], false)
        .translate([armX, hingeY - followerArmThickness / 2, levelZ - 2.4]));
      const followerPins = stop.followers.map((follower) => own(
        M.cylinder(7, stop.followerDiameterMm / 2, stop.followerDiameterMm / 2, 32)
          .translate([follower.x, follower.y, levelZ - 5.4]),
      ));
      const lidHingeAxisY = -3.5;
      const lidHingeAxisZ = levelZ + trayHeight + 3.5;
      const lidHingeOuterRadius = 3.0;
      const lidHingeInnerRadius = lidHingePinDiameter / 2 + lidHingeClearance;
      const fixedLidKnuckles = [];
      if (lidMode === 'articulada') {
        for (const knuckleStart of [-20, 10]) {
          const outerKnuckle = own(M.cylinder(10, lidHingeOuterRadius, lidHingeOuterRadius, 36)
            .rotate([0, 90, 0]).translate([knuckleStart, lidHingeAxisY, lidHingeAxisZ]));
          const innerBore = own(M.cylinder(11, lidHingeInnerRadius, lidHingeInnerRadius, 36)
            .rotate([0, 90, 0]).translate([knuckleStart - 0.5, lidHingeAxisY, lidHingeAxisZ]));
          const anchor = own(M.cube([10, wall + 5.9, 4.8], false)
            .translate([knuckleStart, -6.5, levelZ + trayHeight - 1.2]));
          const anchoredKnuckle = own(M.union([outerKnuckle, anchor]));
          // Drill after fusing the anchor; otherwise its bridge fills the bore.
          fixedLidKnuckles.push(own(anchoredKnuckle.subtract(innerBore)));
        }
      }
      tray = own(M.union([tray, lug, barrel, followerArm, ...followerPins, ...fixedLidKnuckles]));

      addPart(parts, `accordion-tray-${index + 1}`, `Bandeja ${trayProfile === 'trapezoidal' ? 'trapezoidal' : 'redondeada'} con doble guía ${index + 1}`, ['#5C9B89', '#D09A4D', '#648AC1', '#A27AB7', '#C0785F', '#5C9DA8'][index % 6], tray, 'accordion-tray', {
        floor: index + 1, trayIndex: index, trayProfile, hingeSide: side < 0 ? 'left' : 'right', hingePivot: [hingeX, hingeY, levelZ + trayHeight / 2],
        hingeAxis: [0, 0, 1], hingeAxialClearanceMm: axialClearance, hingeKnuckleStartMm: barrelZ, hingeKnuckleLengthMm: bearingBarrelLength, openingAngleDeg: -side * dimensions.openingAngleDeg, motionType: 'accordion-tray',
        motionDescription: 'Sequential side-hinged tray with two concentric captive followers running in reinforced sector stop tracks',
        trayWidthMm: width, trayDepthMm: depth, trayHeightMm: trayHeight, wallMm: wall, floorMm: floor,
        frontLipMm: frontWallHeight, frontWallHeightMm: frontWallHeight, frontWallMode: 'full-height-perimeter', cornerRadiusMm: cornerRadius, dividerLayout, dividerCount: compartmentCount,
        trayDeckBoundsZ: [levelZ, levelZ + trayHeight],
        hingePinDiameterMm: pinDiameter, hingeClearanceMm: clearance, hingeAxialClearanceMm: axialClearance,
        lidHinge: lidMode === 'articulada' ? {
          knuckleCount: 2, axis: [1, 0, 0], axisPoint: [0, lidHingeAxisY, lidHingeAxisZ],
          outerRadiusMm: lidHingeOuterRadius, boreDiameterMm: lidHingeInnerRadius * 2,
          axialSegmentsMm: [[-20, -10], [10, 20]], frontLatchPocket: true,
        } : null,
        stopTrack: {
          followerCount: stop.followers.length, followers: stop.followers.map((follower) => ({ ...follower })),
          followerDiameterMm: stop.followerDiameterMm, grooveWidthMm: stop.grooveWidthMm,
          followerArmThicknessMm: followerArmThickness, startAngleDeg: stop.startAngleDeg, endAngleDeg: stop.endAngleDeg,
          trackCount: stop.trackCount, hardStops: [...stop.hardStops],
        },
        printOrientation: 'base-on-build-plate', removableDividers: true,
        dividerPartCount: removableDividerParts.length, labelPlateId: `accordion-label-${index + 1}`,
      });

      const labelPlate = own(M.cube([labelWidth, 1.8, labelHeight], false)
        .translate([-labelWidth / 2, depth - 0.35, labelZ]));
      const labelPegs = [-labelPegOffset, labelPegOffset].map((x) => own(
        M.cylinder(wall + 1.5, labelPegRadius, labelPegRadius, 24)
          .rotate([90, 0, 0]).translate([x, depth + 0.65, labelZ + labelHeight / 2]),
      ));
      addPart(parts, `accordion-label-${index + 1}`, `Placa frontal extraíble ${index + 1}`, '#D8C99D', own(M.union([labelPlate, ...labelPegs])), 'accordion-label', {
        floor: index + 1, trayId: `accordion-tray-${index + 1}`, widthMm: labelWidth, heightMm: labelHeight,
        pegDiameterMm: labelPegRadius * 2, pegClearanceMm: 0.18, removable: true, printOrientation: 'face-down',
        trayIndex: index, hingeSide: side < 0 ? 'left' : 'right', hingePivot: [hingeX, hingeY, levelZ + trayHeight / 2],
        hingeAxis: [0, 0, 1], hingeAxialClearanceMm: axialClearance, hingeKnuckleStartMm: barrelZ, hingeKnuckleLengthMm: bearingBarrelLength, openingAngleDeg: -side * dimensions.openingAngleDeg, motionType: 'accordion-tray',
      });

      for (const dividerPart of removableDividerParts) {
        addPart(parts, dividerPart.id, dividerPart.name, '#D7B778', dividerPart.solid, 'accordion-divider', {
          ...dividerPart.metadata, trayId: `accordion-tray-${index + 1}`, printOrientation: 'base-on-edge',
          trayIndex: index, hingeSide: side < 0 ? 'left' : 'right', hingePivot: [hingeX, hingeY, levelZ + trayHeight / 2],
          hingeAxis: [0, 0, 1], hingeAxialClearanceMm: axialClearance, hingeKnuckleStartMm: barrelZ, hingeKnuckleLengthMm: bearingBarrelLength, openingAngleDeg: -side * dimensions.openingAngleDeg, motionType: 'accordion-tray',
        });
      }

      if (lidMode === 'articulada') {
        const topZ = levelZ + trayHeight;
        const plateInset = 0.9;
        const plateWidth = width - 2 * plateInset;
        const plateDepth = depth - wall - 0.5;
        const plateX = x0 + plateInset;
        const plateY = wall - 0.4;
        const lidPlate = trayProfile === 'trapezoidal'
          ? trapezoidPrism(M, plateWidth, plateDepth, lidThickness, Math.max(2, trayTaper - plateInset), plateX, plateY, topZ + 0.3, own)
          : roundedRectPrism(M, plateWidth, plateDepth, lidThickness, Math.max(1, cornerRadius - plateInset), plateX, plateY, topZ + 0.3, own);

        // The moving central knuckle occupies the axial gap between two fixed
        // tray knuckles. A through-pin and a split retaining collar make the
        // lid physically captive; it is no longer a loose snap-on cover.
        const hingeOuter = own(M.cylinder(12, 3.0, 3.0, 36)
          .rotate([0, 90, 0]).translate([-6, lidHingeAxisY, lidHingeAxisZ]));
        const hingeBore = own(M.cylinder(13, lidHingeInnerRadius, lidHingeInnerRadius, 36)
          .rotate([0, 90, 0]).translate([-6.5, lidHingeAxisY, lidHingeAxisZ]));
        const hingeBridge = own(M.cube([12, 9.6, 3.3], false)
          .translate([-6, lidHingeAxisY - 4.1, topZ + 0.45]));
        const movingKnuckleAndBridge = own(M.union([hingeOuter, hingeBridge]));
        // Keep the entire swept pin tunnel clear through both barrel and bridge.
        const movingKnuckle = own(movingKnuckleAndBridge.subtract(hingeBore));

        // Single central flexure latch. Its nose seats in a recessed pocket on
        // the inside of the front rim, and the exposed thumb tab releases it.
        // Cantilever stays entirely inside the tray; only the narrow nose enters
        // the recessed receiver in the front wall. This avoids solid collision.
        const latchBeam = own(M.cube([lidLatchWidth, 6.5, 5.8], false)
          .translate([-lidLatchWidth / 2, depth - wall - 8.7, topZ - 5.3]));
        const latchNose = own(M.cube([lidLatchWidth - 1.2, lidLatchPocketDepth - 0.28, 1.25], false)
          .translate([-(lidLatchWidth - 1.2) / 2, depth - wall - 0.22, topZ - 5.0]));
        const thumbTab = own(M.cube([18, 5.5, 1.9], false)
          .translate([-9, depth - 4.8, topZ + lidThickness - 0.15]));
        const lidSolid = own(M.union([lidPlate, movingKnuckle, latchBeam, latchNose, thumbTab]));
        addPart(parts, `accordion-lid-${index + 1}`, `Tapa protectora articulada ${index + 1}`, '#D9E5E8', lidSolid, 'accordion-lid', {
          floor: index + 1, trayId: `accordion-tray-${index + 1}`, trayIndex: index,
          trayProfile, lidMode, topThicknessMm: lidThickness,
          retention: 'rear-through-pin-hinge-and-single-front-release-latch',
          hingePinId: `accordion-lid-hinge-pin-${index + 1}`,
          hingeRetainerId: `accordion-lid-hinge-retainer-${index + 1}`,
          hingeAxis: [0, 0, 1], hingePivot: [hingeX, hingeY, levelZ + trayHeight / 2],
          coverHingeAxis: [1, 0, 0], coverHingePivot: [0, lidHingeAxisY, lidHingeAxisZ],
          hingeBoreDiameterMm: lidHingeInnerRadius * 2, hingePinDiameterMm: lidHingePinDiameter,
          hingeRadialClearanceMm: lidHingeClearance, fixedKnuckleSegmentsMm: [[-20, -10], [10, 20]], movingKnuckleSegmentMm: [-6, 6],
          frontLatchCount: 1, frontLatchWidthMm: lidLatchWidth, frontLatchThicknessMm: lidLatchThickness,
          frontLatchEngagementMm: lidLatchPocketDepth, release: 'press-front-thumb-tab-forward-and-lift',
          clipCount: 0, removable: false, captiveHinged: true,
          followsTrayKinematics: true, hingeSide: 'rear',
          openingAngleDeg: -side * dimensions.openingAngleDeg,
          motionType: 'accordion-tray', printOrientation: 'roof-face-down',
          materialRecommendation: 'PETG-for-flexure-latch',
        });

        const pinLength = 47;
        const pinRadius = lidHingePinDiameter / 2;
        const pinShaft = own(M.cylinder(pinLength, pinRadius, pinRadius, 32)
          .rotate([0, 90, 0]).translate([-23.5, lidHingeAxisY, lidHingeAxisZ]));
        const pinHead = own(M.cylinder(1.8, 2.1, 2.1, 32)
          .rotate([0, 90, 0]).translate([-25.3, lidHingeAxisY, lidHingeAxisZ]));
        addPart(parts, `accordion-lid-hinge-pin-${index + 1}`, `Pasador de bisagra de tapa ${index + 1}`, '#B8BEC4', own(M.union([pinShaft, pinHead])), 'accordion-lid-hardware', {
          trayId: `accordion-tray-${index + 1}`, lidId: `accordion-lid-${index + 1}`,
          diameterMm: lidHingePinDiameter, lengthMm: pinLength + 1.8,
          clearanceMm: lidHingeClearance, axis: [1, 0, 0], removable: true,
          printOrientation: 'flat-horizontal',
        });
        const retainerOuter = own(M.cylinder(2.1, 2.0, 2.0, 32).rotate([0, 90, 0])
          .translate([23.5, lidHingeAxisY, lidHingeAxisZ]));
        const retainerInner = own(M.cylinder(2.3, Math.max(0.85, pinRadius - 0.12), Math.max(0.85, pinRadius - 0.12), 32).rotate([0, 90, 0])
          .translate([23.4, lidHingeAxisY, lidHingeAxisZ]));
        const retainerSlot = own(M.cube([2.4, 0.7, 5], false).translate([23.35, lidHingeAxisY - 0.35, lidHingeAxisZ - 2.5]));
        const retainerRing = own(retainerOuter.subtract(own(M.union([retainerInner, retainerSlot]))));
        addPart(parts, `accordion-lid-hinge-retainer-${index + 1}`, `Anillo elástico del pasador de tapa ${index + 1}`, '#D0A14E', retainerRing, 'accordion-lid-hardware', {
          trayId: `accordion-tray-${index + 1}`, lidId: `accordion-lid-${index + 1}`,
          retention: 'split-snap-ring', pinDiameterMm: lidHingePinDiameter,
          materialRecommendation: 'PETG', printableAsSeparatePart: true,
        });
      }

      const pinLength = trayHeight + 2;
      const retainerDiameter = Math.max(1.0, Math.min(1.4, pinDiameter * 0.35));
      const retainerZ = levelZ - 0.2;
      const shaft = own(M.cylinder(pinLength, pinDiameter / 2, pinDiameter / 2, 40).translate([hingeX, hingeY, levelZ - 1]));
      // A transverse retention hole below the lower bearing prevents the pin
      // from walking out under repeated tray movement. The upper head prevents
      // downward loss; the removable cross-pin prevents upward withdrawal.
      const crossHole = own(M.cylinder(pinDiameter + 2, retainerDiameter / 2 + 0.08, retainerDiameter / 2 + 0.08, 32)
        .rotate([0, 90, 0]).translate([hingeX - (pinDiameter + 2) / 2, hingeY, retainerZ]));
      const drilledShaft = own(shaft.subtract(crossHole));
      const head = own(M.cylinder(1.4, pinDiameter / 2 + 1.2, pinDiameter / 2 + 1.2, 40).translate([hingeX, hingeY, levelZ + trayHeight]));
      const pin = own(M.union([drilledShaft, head]));
      addPart(parts, `accordion-hinge-pin-${index + 1}`, `Pasador vertical de bisagra ${index + 1}`, '#D8B66A', pin, 'hinge', {
        floor: index + 1, hingeAxis: [0, 0, 1], hingePivot: [hingeX, hingeY, levelZ + trayHeight / 2],
        diameterMm: pinDiameter, bearingClearanceMm: clearance, retainerHoleDiameterMm: retainerDiameter + 0.16,
        retainerType: 'transverse-removable-cross-pin', printableAsSeparatePart: true,
      });
      const retainerBar = own(M.cylinder(7, retainerDiameter / 2, retainerDiameter / 2, 32)
        .rotate([0, 90, 0]).translate([hingeX - 3.5, hingeY, retainerZ]));
      const retainerHeadLeft = own(M.cylinder(1.2, 1.2, 1.2, 24)
        .rotate([0, 90, 0]).translate([hingeX - 4.1, hingeY, retainerZ]));
      const retainerHeadRight = own(M.cylinder(1.2, 1.2, 1.2, 24)
        .rotate([0, 90, 0]).translate([hingeX + 2.9, hingeY, retainerZ]));
      addPart(parts, `accordion-hinge-retainer-${index + 1}`, `Retén transversal del pasador ${index + 1}`, '#AEB8C0',
        own(M.union([retainerBar, retainerHeadLeft, retainerHeadRight])), 'hinge-retainer', {
          floor: index + 1, diameterMm: retainerDiameter, endStopDiameterMm: 2.4,
          retention: 'removable-cross-pin-with-integral-stops', preventsAxialWithdrawal: true,
          printableAsSeparatePart: true, printOrientation: 'flat',
        });
      followerSpecs.push({ trayIndex: index, followerCount: stop.followers.length, radiiMm: stop.followers.map((follower) => follower.radiusMm), trackStartDeg: stop.startAngleDeg, trackEndDeg: stop.endAngleDeg, grooveWidthMm: stop.grooveWidthMm });
    }

    // Fold-down carry handle: a rigid loop on a transverse axle, not a cosmetic
    // quarter-turn cam. It folds backward over the spine for transport.
    const handleInnerWidth = Math.max(12, handleWidth - 3 * handleThickness);
    const handleInnerHeight = Math.max(4, handleHeight - 3 * handleThickness);
    const handleInnerOffsetZ = (handleHeight - handleInnerHeight) / 2;
    const handleOuter = own(M.cube([handleWidth, handleThickness, handleHeight], false)
      .translate([-handleWidth / 2, -4 - handleThickness / 2, spineHeight - 1]));
    const handleInner = own(M.cube([handleInnerWidth, handleThickness + 2, handleInnerHeight], false)
      .translate([-handleInnerWidth / 2, -5 - handleThickness / 2, spineHeight - 1 + handleInnerOffsetZ]));
    let handle = own(handleOuter.subtract(handleInner));
    const handleBore = own(M.cylinder(handleWidth + 2, handleBoreRadius, handleBoreRadius, 40).rotate([0, 90, 0])
      .translate([-handleWidth / 2 - 1, -4, handlePivot[2]]));
    handle = own(handle.subtract(handleBore));
    const handleBosses = [];
    const supportBlocks = [];
    for (const [supportIndex, side] of [-1, 1].entries()) {
      const supportX = handleSupportCentres[supportIndex];
      const supportBody = own(M.cube([8, 12, 10], false)
        .translate([supportX - 4, -10, spineHeight - 1]));
      const supportTenon = own(M.cube([supportTenonWidth, supportTenonDepth, supportTenonHeight], false)
        .translate([supportX - supportTenonWidth / 2, -4 - supportTenonDepth / 2, spineHeight - 1 - supportTenonHeight]));
      const keyedSupport = own(M.union([supportBody, supportTenon]));
      const bore = own(M.cylinder(10, handleBoreRadius, handleBoreRadius, 40)
        .rotate([0, 90, 0]).translate([supportX - 5, -4, handlePivot[2]]));
      supportBlocks.push(own(keyedSupport.subtract(bore)));
      handleBosses.push(own(M.cylinder(8, handleBoreRadius + 1.8, handleBoreRadius + 1.8, 40)
        .rotate([0, 90, 0]).translate([side * (handleWidth / 2 - 4) - 4, -4, handlePivot[2]])));
    }
    const handleAssemblyRaw = own(M.union([handle, ...handleBosses]));
    const handleAssemblyBore = own(M.cylinder(handleWidth + 4, handleBoreRadius, handleBoreRadius, 40).rotate([0, 90, 0])
      .translate([-handleWidth / 2 - 2, -4, handlePivot[2]]));
    const handleAssembly = own(handleAssemblyRaw.subtract(handleAssemblyBore));
    const handlePinShaft = own(M.cylinder(handleWidth + 18, handleAxleDiameter / 2, handleAxleDiameter / 2, 40).rotate([0, 90, 0])
      .translate([-handleWidth / 2 - 9, -4, handlePivot[2]]));
    const handlePinHeads = [
      own(M.cylinder(2, handleAxleDiameter / 2 + 1.4, handleAxleDiameter / 2 + 1.4, 40).rotate([0, 90, 0]).translate([-handleWidth / 2 - 10, -4, handlePivot[2]])),
      own(M.cylinder(2, handleAxleDiameter / 2 + 1.4, handleAxleDiameter / 2 + 1.4, 40).rotate([0, 90, 0]).translate([handleWidth / 2 + 8, -4, handlePivot[2]])),
    ];
    // The two bearing ears are separate replaceable pieces fixed to the spine.
    const handleSupportMetadata = {
      fixedStage: true, pivot: handlePivot, axis: [1, 0, 0],
      mountingInterface: 'keyed-rectangular-tenon-and-mortise',
      tenonDimensionsMm: [supportTenonWidth, supportTenonDepth, supportTenonHeight],
      nominalClearanceMmPerSide: supportMountClearance,
      axleBoreDiameterMm: handleBoreRadius * 2,
      replaceable: true,
    };
    addPart(parts, 'accordion-handle-support-left', 'Soporte izquierdo del asa', '#647987', supportBlocks[0], 'base', handleSupportMetadata);
    addPart(parts, 'accordion-handle-support-right', 'Soporte derecho del asa', '#647987', supportBlocks[1], 'base', handleSupportMetadata);
    addPart(parts, 'accordion-carry-handle', 'Asa rígida abatible de transporte', '#D0A14E', handleAssembly, 'handle', {
      motionType: 'accordion-handle', hingePivot: handlePivot, hingeAxis: [1, 0, 0], foldAngleDeg: 90,
      handleWidthMm: handleWidth, handleHeightMm: handleHeight, handleThicknessMm: handleThickness,
      axleDiameterMm: handleAxleDiameter, axleClearanceMm: handleAxleClearance, printOrientation: 'lay-flat-on-side',
    });
    addPart(parts, 'accordion-handle-axle', 'Eje transversal del asa', '#8A9AA4', own(M.union([handlePinShaft, ...handlePinHeads])), 'handle-hardware', {
      diameterMm: handleAxleDiameter, clearanceMm: handleAxleClearance, axis: [1, 0, 0], printableAsSeparatePart: true,
    });
  });

  const triangleCount = parts.reduce((sum, part) => sum + part.mesh.tri.length / 3, 0);
  const compartmentsPerTray = dividerLayout === 'ninguna' ? 1 : dividerLayout === 'cuadricula' ? compartmentCount * compartmentCount : compartmentCount;
  const totalCompartments = trayCount * compartmentsPerTray;
  const handleProgress = clamp(input.accordionHandleProgress ?? input.accordionLockProgress, 0, 100, 0);
  return Object.freeze({
    schema: 'moldlab.foldable-assembly', schemaVersion: 2, model: 'acordeon',
    options: Object.freeze({ ...input, model: 'acordeon', accordionHandleProgress: handleProgress, accordionLockProgress: handleProgress }), dimensions,
    parts: Object.freeze(parts), warnings: Object.freeze([]),
    summary: Object.freeze({
      partCount: parts.length, floorCount: trayCount, trayCount, compartmentCount: totalCompartments,
      movingCompartmentCount: trayCount, baseCompartmentCount: 0, hingeCount: trayCount,
      hingePinCount: trayCount, hingeRetainerCount: trayCount, stopTrackCount: trayCount * 2, stopTrackPairCount: trayCount, followerCount: trayCount * 2,
      removableDividerCount: parts.filter((part) => part.group === 'accordion-divider').length,
      labelPlateCount: parts.filter((part) => part.group === 'accordion-label').length,
      antiSlipFootCount: parts.filter((part) => part.group === 'accordion-foot' || part.group === 'accordion-stabilizer-foot').length,
      stabilizerCount: parts.filter((part) => part.group === 'accordion-stabilizer').length,
      stabilizerFootCount: parts.filter((part) => part.group === 'accordion-stabilizer-foot').length,
      stabilizerMode, stabilizerReachMm: stabilizerReach,
      stabilizerRequiredReachMm: dimensions.stabilizerRequiredReachMm,
      supportFootprintWidthMm: dimensions.stabilizerFootprintWidthMm,
      supportFootprintDepthMm: dimensions.stabilizerFootprintDepthMm,
      stabilityClaim: 'expanded-four-point-support-footprint-not-a-physical-tip-test',
      frameRailCount: 2, frameCrossbarCount: dimensions.frameCrossbarCount,
      handleCount: 1, handleAxleCount: 1, handleSupportCount: 2,
      handleSupportTenonCount: 2, handleSupportMountingInterface: 'keyed-rectangular-tenon-and-mortise',
      handleSupportClearanceMmPerSide: supportMountClearance,
      telescopicGuideCount: 0, telescopicLockPinCount: 0, centralRodCount: 0,
      lidCount: parts.filter((part) => part.group === 'accordion-lid').length, lidMode,
      lidClipCount: 0,
      stabilizerLockCount: parts.filter((part) => part.group === 'accordion-stabilizer-lock').length,
      lidHingePinCount: parts.filter((part) => part.id.startsWith('accordion-lid-hinge-pin-')).length,
      lidHingeRetainerCount: parts.filter((part) => part.id.startsWith('accordion-lid-hinge-retainer-')).length,
      lidFrontLatchCount: parts.filter((part) => part.group === 'accordion-lid').reduce((sum, part) => sum + Number(part.metadata.frontLatchCount || 0), 0),
      totalHeightMm: dimensions.totalHeightMm, maxDeployedHeightMm: dimensions.maxDeployedHeightMm,
      maxOuterDiameterMm: dimensions.estimatedOuterDiameterMm, triangleCount,
      architecture: 'side-hinged-open-ladder-accordion-v3', radialStages: 0,
      frameType: 'open-ladder', trayProfile, swingPattern, verticalClearanceMm: dimensions.verticalClearanceMm,
      dividerLayout, compartmentsPerTray, baseWidthMm: baseWidth, baseDepthMm: baseDepth,
      mountingHoleCount: baseHoleDiameter >= 1.2 ? 4 : 0,
      followerSpecs: Object.freeze(followerSpecs),
    }),
  });
}

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { FOLDABLE_DEFAULTS } from '../../src/foldable/foldable-options.mjs';
import { loadManifoldRuntime } from '../../src/geometry/manifold-runtime.mjs';
import { buildFoldableAssembly as buildFoldableAssemblyCore, inspectFoldableMesh, layoutFoldablePartsForPrint } from '../../src/foldable/foldable-geometry.mjs';
import { buildFoldableAssemblyWithRuntime as buildFoldableAssembly } from './foldable-test-runtime.mjs';

function edgeHistogram(mesh) {
  const counts = new Map();
  for (let i = 0; i < mesh.tri.length; i += 3) {
    const ids = [mesh.tri[i], mesh.tri[i + 1], mesh.tri[i + 2]];
    for (const [a0, b0] of [[ids[0], ids[1]], [ids[1], ids[2]], [ids[2], ids[0]]]) {
      const a = Math.min(a0, b0), b = Math.max(a0, b0), key = `${a}:${b}`;
      counts.set(key, (counts.get(key) || 0) + 1);
    }
  }
  const histogram = {};
  for (const count of counts.values()) histogram[count] = (histogram[count] || 0) + 1;
  return histogram;
}

test('foldable assembly creates the expected base, floors, petals, hinges and lid', () => {
  const assembly = buildFoldableAssembly(FOLDABLE_DEFAULTS);
  assert.equal(assembly.schema, 'moldlab.foldable-assembly');
  assert.equal(assembly.summary.floorCount, 3);
  assert.equal(assembly.summary.petalCount, 18);
  assert.equal(assembly.summary.baseCompartmentCount, 6);
  assert.equal(assembly.summary.movingCompartmentCount, 18);
  assert.equal(assembly.summary.compartmentCount, 24);
  assert.ok(assembly.parts.some((part) => part.id === 'base'));
  assert.equal(assembly.parts.some((part) => part.id === 'central-shaft'), false, 'the fixed shaft is integrated into the base manufacturing part');
  assert.ok(assembly.parts.some((part) => part.id === 'lid'));
  assert.ok(assembly.parts.some((part) => part.id === 'handle'));
  const base = assembly.parts.find((part) => part.id === 'base');
  assert.equal(base.metadata.fixedStorageCompartmentCount, 6);
  assert.equal(base.metadata.integratedFixedStorage, true);
  assert.equal(base.metadata.fixedTubeIntegrated, true);
  assert.equal(base.metadata.taperedHexPedestal, true);
  assert.ok(base.metadata.fixedTubeTopZMm >= 113);
  assert.equal(assembly.parts.filter((part) => part.metadata.fixedStorageCompartment === true).length, 0);
});

test('Apilado base controls alter the native rear wall, separator lead-in, outer rim and support ledges', () => {
  const standard = buildFoldableAssembly({
    ...FOLDABLE_DEFAULTS,
    baseRearWallHeightMm: 40,
    baseDividerTaperDeg: 30,
    baseRimTaperDeg: 0,
    baseShelfWidthMm: 8,
  });
  const adjusted = buildFoldableAssembly({
    ...FOLDABLE_DEFAULTS,
    baseRearWallHeightMm: 0,
    baseDividerTaperDeg: 0,
    baseRimTaperDeg: 18,
    baseShelfWidthMm: 0,
  });
  const baseA = standard.parts.find((part) => part.id === 'base');
  const baseB = adjusted.parts.find((part) => part.id === 'base');
  assert.ok(baseA && baseB);
  assert.equal(baseA.metadata.rearWallHeightMm, 13);
  assert.equal(baseA.metadata.dividerEntryTaperDeg, 30);
  assert.equal(baseA.metadata.outerRimOpeningAngleDeg, 0);
  assert.equal(baseA.metadata.supportShelfWidthMm, 8);
  assert.equal(baseB.metadata.rearWallHeightMm, 0);
  assert.equal(baseB.metadata.dividerEntryTaperDeg, 0);
  assert.equal(baseB.metadata.outerRimOpeningAngleDeg, 18);
  assert.equal(baseB.metadata.supportShelfWidthMm, 0);
  assert.notDeepEqual(baseA.mesh.vert, baseB.mesh.vert, 'changed base controls must change the generated vertices');
  assert.equal(inspectFoldableMesh(baseA.mesh).closed, true);
  assert.equal(inspectFoldableMesh(baseB.mesh).closed, true);
});

test('Apilado drawer outer walls use a denser smooth radial profile without changing their design envelope', () => {
  const assembly = buildFoldableAssembly();
  const drawers = assembly.parts.filter((part) => part.group === 'petal');
  assert.equal(drawers.length, 18);
  for (const drawer of drawers) {
    assert.equal(drawer.metadata.outerWallProfileStations, 5);
    assert.equal(drawer.metadata.outerWallSplineSubdivisions, 4);
    assert.equal(drawer.metadata.outerWallSmoothSamples, 17);
    const audit = inspectFoldableMesh(drawer.mesh);
    assert.equal(audit.closed, true, drawer.id);
    assert.ok(audit.bounds.max[2] - audit.bounds.min[2] >= assembly.options.floorHeightMm - 0.01, drawer.id);
  }
});


test('each curved drawer outer wall reaches the full top rim across the centre of its arc', () => {
  const assembly = buildFoldableAssembly({ ...FOLDABLE_DEFAULTS, openingProgress: 0 });
  const outerRimRadius = assembly.dimensions.compartmentOuterRadiusMm + 2.75;
  for (const drawer of assembly.parts.filter((part) => part.group === 'petal')) {
    const floorIndex = drawer.metadata.floor - 1;
    const topZ = assembly.dimensions.floorBaseZsMm[floorIndex] + assembly.options.floorHeightMm;
    const centreAngle = drawer.metadata.drawerCentreAngleDeg * Math.PI / 180;
    let topRimVertices = 0;
    for (let index = 0; index < drawer.mesh.vert.length; index += 3) {
      const x = drawer.mesh.vert[index], y = drawer.mesh.vert[index + 1], z = drawer.mesh.vert[index + 2];
      if (Math.abs(z - topZ) > 1e-4) continue;
      const radius = Math.hypot(x, y);
      if (radius < outerRimRadius - 0.08) continue;
      const angle = Math.atan2(y, x);
      let delta = angle - centreAngle;
      while (delta > Math.PI) delta -= 2 * Math.PI;
      while (delta < -Math.PI) delta += 2 * Math.PI;
      if (Math.abs(delta) < Math.PI / 12) topRimVertices += 1;
    }
    assert.ok(topRimVertices >= 20, `${drawer.id}: expected a continuous curved outer rim at the top, found ${topRimVertices} vertices`);
  }
});

test('every generated component is finite, closed, manifold by edge incidence and positive-volume', () => {
  const assembly = buildFoldableAssembly();
  for (const part of assembly.parts) {
    const audit = inspectFoldableMesh(part.mesh);
    assert.equal(audit.closed, true, part.id);
    assert.equal(audit.boundaryEdges, 0, part.id);
    assert.equal(audit.nonManifoldEdges, 0, part.id);
    assert.ok(audit.signedVolumeMm3 > 0, part.id);
    assert.deepEqual(edgeHistogram(part.mesh), audit.edgeHistogram, part.id);
  }
});

test('opening progress uses 0–100 percent and changes the derived deployed radius', () => {
  const closed = buildFoldableAssembly({ ...FOLDABLE_DEFAULTS, openingProgress: 0 });
  const open = buildFoldableAssembly({ ...FOLDABLE_DEFAULTS, openingProgress: 100 });
  assert.equal(closed.dimensions.openRiseMm, 0);
  assert.ok(open.dimensions.openRiseMm > closed.dimensions.openRiseMm);
  assert.ok(open.summary.maxOuterDiameterMm > closed.summary.maxOuterDiameterMm);
});

test('print layout keeps all parts and places fitting parts on the configured bed', () => {
  const assembly = buildFoldableAssembly();
  const layout = layoutFoldablePartsForPrint(assembly, 256);
  assert.equal(layout.placements.length, assembly.parts.length);
  for (const item of layout.placements.filter((entry) => entry.fits)) {
    const audit = inspectFoldableMesh(item.mesh);
    assert.equal(audit.bounds.min[2], 0);
    assert.ok(audit.bounds.max[0] <= 256.001);
    assert.ok(audit.bounds.max[1] <= 256.001);
  }
});

test('legacy stacked model alias resolves to the supported Apilado product architecture', () => {
  const assembly = buildFoldableAssembly({ ...FOLDABLE_DEFAULTS, model: 'stacked', floors: 4, floorHeightMm: 25 });
  assert.equal(assembly.summary.floorCount, 4);
  assert.equal(assembly.dimensions.floorPitchMm, 25);
  assert.equal(assembly.options.model, 'apilado');
  assert.ok(assembly.parts.some((part) => part.id === 'petal-4-6'));
});


test('telescopic tube sections keep the configured clearance without intersections', () => {
  const assembly = buildFoldableAssembly({ floors: 5, tubeWallMm: 1.6, tubeClearanceMm: 0.4 });
  const sections = assembly.dimensions.tubeSections;
  assert.equal(sections.length, 5);
  for (let index = 0; index < sections.length; index += 1) {
    const lowerOuterRadius = index === 0 ? assembly.dimensions.tubeOuterRadiusMm : sections[index - 1].outerRadiusMm;
    const gap = sections[index].innerRadiusMm - lowerOuterRadius;
    assert.ok(Math.abs(gap - assembly.dimensions.tubeGuideRadialHeightMm - assembly.options.tubeClearanceMm) < 1e-8);
  }
});

test('print layout assigns every fitting component to a real plate and isolates only truly oversized parts', () => {
  const assembly = buildFoldableAssembly({ floors: 2, petalCount: 6 });
  const bed = 100;
  const layout = layoutFoldablePartsForPrint(assembly, bed, 10, bed);
  const assigned = layout.placements.filter((item) => item.fits);
  const oversized = layout.placements.filter((item) => item.oversize);
  assert.ok(layout.plateCount > 1, 'a small bed should produce several numbered plates');
  assert.ok(assigned.length > 0);
  assert.ok(oversized.length > 0, 'the integrated base should be reported as individually oversized');
  assert.equal(assigned.length + oversized.length, assembly.parts.length);
  for (const item of assigned) {
    assert.ok(Number.isInteger(item.plateIndex) && item.plateIndex >= 0, item.part.id);
    const audit = inspectFoldableMesh(item.mesh);
    assert.ok(audit.bounds.min[0] >= -1e-5, item.part.id);
    assert.ok(audit.bounds.min[1] >= -1e-5, item.part.id);
    assert.ok(audit.bounds.max[0] <= bed + 1e-5, item.part.id);
    assert.ok(audit.bounds.max[1] <= bed + 1e-5, item.part.id);
    assert.ok(Math.abs(audit.bounds.min[2]) < 1e-5, item.part.id);
  }
  for (const item of oversized) {
    assert.equal(item.plateIndex, null, item.part.id);
    const audit = inspectFoldableMesh(item.mesh);
    assert.ok(Math.abs(audit.bounds.min[0]) < 1e-5, item.part.id);
    assert.ok(Math.abs(audit.bounds.min[1]) < 1e-5, item.part.id);
    assert.ok(Math.abs(audit.bounds.min[2]) < 1e-5, item.part.id);
  }
});

test('parts on the same print plate never overlap and retain the configured clearance', () => {
  const assembly = buildFoldableAssembly({ floors: 2, petalCount: 4, includeLid: false });
  const gap = 6;
  const layout = layoutFoldablePartsForPrint(assembly, 150, gap, 130);
  for (const plate of layout.plates) {
    for (let leftIndex = 0; leftIndex < plate.placements.length; leftIndex += 1) {
      const left = plate.placements[leftIndex];
      const leftWidth = left.part.bounds.width;
      const leftDepth = left.part.bounds.depth;
      for (let rightIndex = leftIndex + 1; rightIndex < plate.placements.length; rightIndex += 1) {
        const right = plate.placements[rightIndex];
        const rightWidth = right.part.bounds.width;
        const rightDepth = right.part.bounds.depth;
        const separationX = Math.max(left.x - (right.x + rightWidth), right.x - (left.x + leftWidth), 0);
        const separationY = Math.max(left.y - (right.y + rightDepth), right.y - (left.y + leftDepth), 0);
        assert.ok(separationX >= gap - 1e-5 || separationY >= gap - 1e-5, `${left.part.id} overlaps ${right.part.id} on ${plate.name}`);
      }
    }
  }
});


test('print layout observes distinct bed width and depth limits', () => {
  const assembly = buildFoldableAssembly({ floors: 1, petalCount: 4, includeLid: false, bedWidthMm: 220, bedDepthMm: 120 });
  const layout = layoutFoldablePartsForPrint(assembly, 220, 6, 120);
  assert.equal(layout.bedWidthMm, 220);
  assert.equal(layout.bedDepthMm, 120);
  for (const item of layout.placements.filter((entry) => entry.fits)) {
    assert.ok(item.x >= 0 && item.y >= 0);
    assert.ok(item.x + item.part.bounds.width <= 220 + 1e-6);
    assert.ok(item.y + item.part.bounds.depth <= 120 + 1e-6);
  }
});


test('each foldable tier is made from real open-top storage compartments, not curved panels', () => {
  const assembly = buildFoldableAssembly({ ...FOLDABLE_DEFAULTS, openingProgress: 0 });
  const compartments = assembly.parts.filter((part) => part.metadata.storageCompartment === true && !part.metadata.fixedStorageCompartment);
  assert.equal(compartments.length, FOLDABLE_DEFAULTS.floors * FOLDABLE_DEFAULTS.petalCount);
  for (const part of compartments) {
    assert.equal(part.metadata.openTop, true, part.id);
    assert.equal(part.metadata.hasFloor, true, part.id);
    assert.equal(part.metadata.sideWallCount, 2, part.id);
    assert.equal(part.metadata.innerWall, true, part.id);
    assert.equal(part.metadata.outerWall, true, part.id);
    assert.ok(part.bounds.width > 35 && part.bounds.depth > 25, part.id);
    assert.ok(part.bounds.height >= FOLDABLE_DEFAULTS.floorHeightMm - 0.01, part.id);
    assert.equal(part.audit.closed, true, part.id);
    assert.ok(part.audit.signedVolumeMm3 > 0, part.id);
  }
  const cover = assembly.parts.find((part) => part.id === 'lid');
  assert.ok(cover.metadata.continuous);
  assert.ok(cover.metadata.assembledDiameterMm >= 140);
  assert.ok(cover.metadata.centralClearanceDiameterMm > 0);
  assert.equal(cover.metadata.printableSegment, false);
  assert.equal(cover.metadata.segmentCount, 1);
  assert.equal(cover.metadata.integratedTubeSleeve, true);
  assert.equal(cover.metadata.integratedRaisedRoof, true);
  assert.equal(cover.audit.closed, true);
  assert.ok(cover.audit.signedVolumeMm3 > 0);
  assert.equal(assembly.parts.some((part) => part.id === 'lid-collar'), false);
  assert.equal(assembly.parts.some((part) => part.id.startsWith('lid-segment-')), false);
  assert.equal(assembly.summary.lidCount, 1);
  assert.equal(assembly.summary.lidSegmentCount, 1);
  assert.equal(assembly.summary.compartmentCount, compartments.length + FOLDABLE_DEFAULTS.petalCount);
});


test('six fixed base storage cells are integrated into one shared printable housing', () => {
  const assembly = buildFoldableAssembly();
  const base = assembly.parts.find((part) => part.id === 'base');
  assert.ok(base);
  assert.equal(base.metadata.fixedStorageCompartmentCount, 6);
  assert.equal(base.metadata.radialDividerCount, 6);
  assert.deepEqual(base.metadata.dividerCentreAnglesDeg, [30, 90, 150, 210, 270, 330]);
  assert.equal(base.metadata.integratedFixedStorage, true);
  assert.equal(base.metadata.onePieceHousing, true);
  assert.equal(base.audit.closed, true);
  assert.equal(base.audit.boundaryEdges, 0);
  assert.ok(base.metadata.storageDepthMm >= 8);
  assert.ok(base.bounds.min[2] <= -15.9);
  assert.ok(Math.abs(base.bounds.max[2] - base.metadata.fixedTubeTopZMm) < 0.05, 'integrated mast bounds must agree with the generated tube datum');
  assert.equal(assembly.parts.filter((part) => part.id.startsWith('base-compartment-')).length, 0);
});

test('the base STL contains the fixed centre tube and tapered hex pedestal as one manufacturing part', () => {
  const assembly = buildFoldableAssembly();
  const base = assembly.parts.find((part) => part.id === 'base');
  assert.ok(base);
  assert.equal(base.group, 'base');
  assert.equal(base.metadata.fixedTubeIntegrated, true);
  assert.ok(Math.abs(base.metadata.fixedTubeStartZMm) < 1e-8);
  assert.ok(base.metadata.fixedTubeTopZMm > 110);
  assert.ok(base.bounds.max[2] >= base.metadata.fixedTubeTopZMm - 0.1);
  assert.equal(assembly.parts.some((part) => part.id === 'central-shaft'), false);
  assert.equal(inspectFoldableMesh(base.mesh).closed, true);
  assert.equal(inspectFoldableMesh(base.mesh).nonManifoldEdges, 0);
});





test('the first telescopic hex foot clears the tapered base pedestal while the support webs remain tied into its root', () => {
  const assembly = buildFoldableAssembly();
  const base = assembly.parts.find((part) => part.id === 'base');
  const firstTube = assembly.parts.find((part) => part.id === 'tube-1');
  const pedestal = base.metadata;
  const z = firstTube.metadata.baseZMm;
  const zRatio = (z - pedestal.pedestalStartZMm) / (pedestal.pedestalTopZMm - pedestal.pedestalStartZMm);
  const pedestalApothemAtFoot = pedestal.pedestalBottomApothemMm
    + (pedestal.pedestalTopApothemMm - pedestal.pedestalBottomApothemMm) * zRatio;
  const firstFootInnerApothem = firstTube.metadata.innerRadiusMm - 0.05;
  assert.ok(firstFootInnerApothem - pedestalApothemAtFoot >= assembly.options.tubeClearanceMm - 0.01);
  const webZ = -2.5;
  const webRatio = (webZ - pedestal.pedestalStartZMm) / (pedestal.pedestalTopZMm - pedestal.pedestalStartZMm);
  const pedestalAtWeb = pedestal.pedestalBottomApothemMm
    + (pedestal.pedestalTopApothemMm - pedestal.pedestalBottomApothemMm) * webRatio;
  assert.ok(pedestal.pedestalWebRootRadiusMm < pedestalAtWeb, 'the radial support webs must overlap the pedestal root');
});

test('native L-shaped bayonet tracks are cut into the fixed mast and lower telescopic sleeves', () => {
  const assembly = buildFoldableAssembly();
  const base = assembly.parts.find((part) => part.id === 'base');
  const tubes = assembly.parts.filter((part) => part.group === 'tube');
  const grooves = [base?.metadata?.fixedTubeBayonetGroove, ...tubes.map((part) => part.metadata?.bayonetGroove)].filter(Boolean);
  assert.equal(tubes.length, 3);
  assert.equal(grooves.length, 3, 'one native L track is required for each telescopic joint');
  assert.equal(assembly.parts.some((part) => part.group === 'tube-guide'), false, 'preview-only external guide meshes must not be manufactured');
  for (const groove of grooves) {
    assert.ok(groove.axialEndMm > groove.axialStartMm, 'the axial entry path must have positive travel');
    assert.ok(groove.radialSlotRangeMm[1] > groove.radialSlotRangeMm[0]);
    assert.equal(groove.lockRotationDeg, 90);
    assert.ok(groove.stopDesign?.stopBackingWallMm > 0);
    assert.equal(groove.mechanicalStops?.entryStop, 'closed-end-wall');
    assert.equal(groove.mechanicalStops?.lockStop, 'reinforced-closed-end-wall');
    assert.equal(groove.mechanicalStops?.physical, true);
  }
});





test('the lid handle has a symmetric two-ear pivot with two through-pins', async () => {
  const manifoldRuntime = await loadManifoldRuntime();
  const assembly = buildFoldableAssembly(FOLDABLE_DEFAULTS, { manifoldRuntime });
  const lid = assembly.parts.find((part) => part.id === 'lid');
  const handle = assembly.parts.find((part) => part.id === 'handle');
  const pins = assembly.parts.filter((part) => part.id.startsWith('handle-pivot-pin-'));
  assert.equal(lid.metadata.handleHingeLayout, 'two-fixed-perforated-ears-two-through-pins');
  assert.equal(lid.metadata.handleMountCount, 2);
  assert.equal(handle.metadata.hingeEyeLayout, 'two-fixed-perforated-ears-two-through-pins');
  assert.equal(handle.metadata.hingeEyeCount, 2);
  assert.equal(pins.length, 2);
  for (const pin of pins) {
    assert.equal(pin.metadata.diameterMm, 4);
    assert.equal(pin.audit.closed, true, pin.id);
    assert.equal(pin.audit.nonManifoldEdges, 0, pin.id);
    assert.equal(pin.audit.nonManifoldEdges, 0, pin.id);
  }
  assert.equal(handle.metadata.motionType, 'hinged-handle');
  assert.deepEqual(handle.metadata.hingeAxis, [0, 1, 0]);
});

test('the one-piece lid collar maintains the specified running clearance over the third telescopic tube', () => {
  const assembly = buildFoldableAssembly();
  const thirdTube = assembly.parts.find((part) => part.id === 'tube-3');
  const lid = assembly.parts.find((part) => part.id === 'lid');
  const collarInnerRadius = lid.metadata.tubeFitDiameterMm / 2;
  assert.ok(Math.abs(collarInnerRadius - thirdTube.metadata.outerRadiusMm - assembly.options.tubeClearanceMm) < 1e-6);
  assert.ok(lid.metadata.collarHeightMm >= 20);
  assert.equal(lid.metadata.continuous, true);
});

test('native bayonet pins engage MoldLab recessed L-shaped sleeve grooves as opposed pairs', async () => {
  const manifoldRuntime = await loadManifoldRuntime();
  const assembly = buildFoldableAssembly(FOLDABLE_DEFAULTS, { manifoldRuntime });
  const pins = assembly.parts.filter((part) => part.group === 'tube-lock-pin');
  assert.equal(pins.length, 6);
  assert.equal(assembly.parts.filter((part) => part.group === 'tube-guide').length, 0);
  for (const pin of pins) {
    assert.equal(pin.metadata.retention, 'opposed-radial-pins-in-native-L-grooves');
    assert.equal(pin.metadata.opposedPair, true);
    assert.equal(pin.metadata.grooveDepthMm, 1.2);
    assert.equal(pin.metadata.grooveSeatDropMm, 2.4);
    assert.equal(pin.audit.closed, true, pin.id);
    assert.equal(pin.audit.nonManifoldEdges, 0, pin.id);
  }
});

test('Apilado telescopic sleeves satisfy radial, axial and support clearances', () => {
  const assembly = buildFoldableAssembly();
  const tubes = assembly.parts.filter((part) => part.group === 'tube').sort((a, b) => a.metadata.floor - b.metadata.floor);
  assert.equal(tubes.length, assembly.options.floors);
  for (let index = 0; index < tubes.length; index += 1) {
    const tube = tubes[index];
    assert.ok(tube.metadata.lengthMm > 0);
    assert.ok(tube.metadata.topZMm > tube.metadata.baseZMm);
    assert.ok(tube.metadata.outerRadiusMm > tube.metadata.innerRadiusMm);
    assert.ok(Math.abs((tube.metadata.outerRadiusMm - tube.metadata.innerRadiusMm) - assembly.options.tubeWallMm) < 1e-6);
    assert.equal(tube.metadata.crossSection, 'round-sleeve-with-hexagonal-foot');
    assert.equal(tube.metadata.solidValidation, 'NoError');
    if (index > 0) {
      assert.ok(Math.abs(tube.metadata.innerRadiusMm - tubes[index - 1].metadata.outerRadiusMm - assembly.options.tubeClearanceMm) < 1e-6);
      assert.ok(tube.metadata.footApothemMm > tube.metadata.outerRadiusMm);
    }
  }
  const crowns = assembly.parts.filter((part) => part.group === 'crown');
  assert.equal(crowns.length, assembly.options.floors);
  assert.ok(crowns.every((part) => part.metadata.carrierShape === 'hexagonal-six-flat'));
});



test('Apilado drawer and divider angles are derived from the configured compartment count', () => {
  const assembly = buildFoldableAssembly();
  const count = assembly.options.petalCount;
  const step = 360 / count;
  const drawers = assembly.parts.filter((part) => part.group === 'petal' && part.metadata.floor === 1)
    .sort((a, b) => a.metadata.drawerIndex - b.metadata.drawerIndex);
  assert.equal(drawers.length, count);
  drawers.forEach((part, index) => assert.ok(Math.abs(part.metadata.drawerCentreAngleDeg - index * step) < 1e-6));
  const base = assembly.parts.find((part) => part.id === 'base');
  assert.equal(base.metadata.dividerCentreAnglesDeg.length, count);
  base.metadata.dividerCentreAnglesDeg.forEach((angle, index) => {
    assert.ok(Math.abs(angle - (index + 0.5) * step) < 1e-6);
  });
});

test('default Apilado starts assembled and closed with the native MoldLab side-latch closure', () => {
  const assembly = buildFoldableAssembly(FOLDABLE_DEFAULTS);
  assert.equal(assembly.options.openingProgress, 0);
  assert.equal(assembly.options.telescopicProgress, 0);
  assert.ok(assembly.dimensions.totalHeightMm > 0);
  assert.ok(assembly.dimensions.maxDeployedHeightMm > assembly.dimensions.totalHeightMm);
  assert.ok(Math.abs(assembly.dimensions.maxDeployedHeightMm - assembly.dimensions.totalHeightMm - assembly.dimensions.maxTelescopicTravelMm) < 1e-6);
  const lid = assembly.parts.find((part) => part.id === 'lid');
  assert.ok(Math.abs(lid.bounds.min[2] - assembly.dimensions.lidSeatZMm) < 0.05);
  assert.ok(Math.abs(lid.bounds.max[2] - assembly.dimensions.lidRoofTopZMm) < 0.05);
  const rod = assembly.parts.find((part) => part.id === 'central-rod');
  const cap = assembly.parts.find((part) => part.id === 'lid-closure-cap');
  assert.ok(Math.abs(rod.bounds.max[2] - assembly.dimensions.centralRodTipZMm) < 0.05);
  assert.equal(rod.metadata.upperRetainerSeat, 'radial-through-hole-in-fixed-rod');
  assert.ok(Math.abs(rod.metadata.retainerHoleCentreZMm - assembly.dimensions.centralRodHoleZMm) < 0.05);
  assert.equal(cap.metadata.removable, true);
  assert.equal(cap.metadata.motionType, 'removable-retainer');
  assert.ok(cap.metadata.releaseTravelMm > 0);
  assert.equal(inspectFoldableMesh(cap.mesh).closed, true);
  const handle = assembly.parts.find((part) => part.id === 'handle');
  assert.equal(handle.metadata.hingeEyeCount, 2);
  assert.equal(handle.metadata.motionType, 'hinged-handle');
  assert.deepEqual(lid.metadata.handleMountAxis, [0, 1, 0]);
  assert.equal(lid.metadata.handleMountCount, 2);
});

test('the fixed-rod MoldLab side-latch cap stays manufacturable at supported rod diameters', () => {
  for (const floors of [1, 3]) {
    for (const centralRodDiameterMm of [6, 9]) {
      const assembly = buildFoldableAssembly({ floors, centralRodDiameterMm, includeLid: true });
      const rod = assembly.parts.find((part) => part.id === 'central-rod');
      const cap = assembly.parts.find((part) => part.id === 'lid-closure-cap');
      const lid = assembly.parts.find((part) => part.id === 'lid');
      assert.ok(rod && cap && lid);
      assert.ok(centralRodDiameterMm > assembly.options.tubeLockPinDiameterMm + 0.8);
      assert.equal(rod.metadata.upperRetainerSeat, 'radial-through-hole-in-fixed-rod');
      assert.equal(cap.metadata.removable, true);
      assert.ok(centralRodDiameterMm > rod.metadata.retainerHoleDiameterMm + 0.8);
      assert.equal(inspectFoldableMesh(rod.mesh).closed, true);
      assert.equal(inspectFoldableMesh(cap.mesh).closed, true);
      assert.equal(inspectFoldableMesh(lid.mesh).closed, true);
    }
  }
});

test('the new transversal-pin washer label is registered for all eight application languages', () => {
  const source = readFileSync(new URL('../../../js/traducciones.js', import.meta.url), 'utf8');
  const match = source.match(/'Arandela retenedora del pasador transversal':\[([^\]]+)\]/);
  assert.ok(match, 'the Spanish component label must be present in traducciones.js');
  const translatedValues = [...match[1].matchAll(/'((?:[^'\\]|\\.)*)'/g)];
  assert.equal(translatedValues.length, 7, 'Spanish plus seven translated values covers eight languages');
});

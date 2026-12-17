import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FOLDABLE_DEFAULTS,
  ACCORDION_FIELDS,
  buildFoldableAccordionAssembly,
  buildFoldableAssemblyGuide,
  createFoldableExplodedTransforms,
  normaliseFoldableOptions,
  validateFoldableOptions,
} from '../../src/foldable/index.mjs';
import { loadManifoldRuntime } from '../../src/geometry/manifold-runtime.mjs';
import { createFoldable3MF, createFoldableStlKit } from '../../src/foldable/foldable-export.mjs';

const runtime = await loadManifoldRuntime();
const baseOptions = normaliseFoldableOptions({
  ...FOLDABLE_DEFAULTS,
  model: 'acordeon',
  name: 'Organizador Acordeón lateral PRO',
  includeLid: false,
});


function readStoredZipEntry(bytes, expectedName) {
  let offset = 0;
  while (offset + 30 <= bytes.length) {
    if (bytes[offset] !== 0x50 || bytes[offset + 1] !== 0x4b || bytes[offset + 2] !== 0x03 || bytes[offset + 3] !== 0x04) break;
    const view = new DataView(bytes.buffer, bytes.byteOffset + offset, bytes.byteLength - offset);
    const method = view.getUint16(8, true);
    const size = view.getUint32(18, true);
    const nameLength = view.getUint16(26, true);
    const extraLength = view.getUint16(28, true);
    const nameStart = offset + 30;
    const name = new TextDecoder().decode(bytes.slice(nameStart, nameStart + nameLength));
    const dataStart = nameStart + nameLength + extraLength;
    if (name === expectedName) {
      assert.equal(method, 0, `${expectedName} should be stored without compression`);
      return new TextDecoder().decode(bytes.slice(dataStart, dataStart + size));
    }
    offset = dataStart + size;
  }
  throw new Error(`Missing ZIP entry ${expectedName}`);
}

function assertValidClosedParts(assembly) {
  for (const part of assembly.parts) {
    assert.ok(part.mesh.vert.length > 0, `${part.id} must have vertices`);
    assert.ok(part.mesh.tri.length > 0, `${part.id} must have triangles`);
    assert.equal(part.audit.closed, true, `${part.id} must be a closed solid`);
    assert.equal(part.audit.boundaryEdges, 0, `${part.id} must not have boundary edges`);
    assert.equal(part.audit.nonManifoldEdges, 0, `${part.id} must not have non-manifold edges`);
    assert.ok(part.audit.signedVolumeMm3 > 0, `${part.id} must have positive volume`);
  }
}

test('Acordeón lateral is a distinct rectangular side-hinged architecture, not a radial or telescopic tower', () => {
  const assembly = buildFoldableAccordionAssembly(baseOptions, { manifoldRuntime: runtime });
  assert.equal(assembly.model, 'acordeon');
  assert.equal(assembly.dimensions.architecture, 'side-hinged-open-ladder-accordion-v3');
  assert.equal(assembly.summary.architecture, 'side-hinged-open-ladder-accordion-v3');
  assert.equal(assembly.summary.frameType, 'open-ladder');
  assert.equal(assembly.summary.frameRailCount, 2);
  assert.equal(assembly.summary.frameCrossbarCount, 5);
  assert.equal(assembly.parts.find((part) => part.id === 'accordion-spine-base').metadata.rearPanel, false);
  assert.equal(assembly.summary.radialStages, 0);
  assert.equal(assembly.summary.centralRodCount, 0);
  assert.equal(assembly.summary.telescopicGuideCount, 0);
  assert.equal(assembly.summary.telescopicLockPinCount, 0);
  assert.equal(assembly.parts.filter((part) => part.group === 'accordion-tray').length, 4);
  assert.equal(assembly.parts.filter((part) => part.group === 'hinge').length, 4);
  assert.equal(assembly.parts.filter((part) => part.group === 'hinge-retainer').length, 4);
  assert.equal(assembly.summary.hingeRetainerCount, 4);
  assert.equal(assembly.parts.filter((part) => part.id === 'accordion-spine-base').length, 1);
  assert.equal(assembly.parts.filter((part) => part.id === 'accordion-carry-handle').length, 1);
  assert.equal(assembly.parts.filter((part) => part.id === 'accordion-handle-axle').length, 1);
  assert.equal(assembly.parts.filter((part) => part.id.startsWith('accordion-handle-support-')).length, 2);
  assert.equal(assembly.summary.stopTrackCount, 8);
  assert.equal(assembly.summary.stopTrackPairCount, 4);
  assert.equal(assembly.summary.followerCount, 8);
  assert.equal(assembly.parts.filter((part) => part.group === 'accordion-divider').length, 4);
  assert.equal(assembly.parts.filter((part) => part.group === 'accordion-label').length, 4);
  assert.equal(assembly.parts.filter((part) => part.group === 'accordion-stabilizer-foot').length, 4);
  assert.equal(assembly.parts.filter((part) => part.group === 'accordion-stabilizer').length, 4);
  assert.equal(assembly.parts.filter((part) => part.group === 'accordion-stabilizer-lock').length, 4);
  assert.equal(assembly.summary.stabilizerLockCount, 4);
  assert.ok(assembly.summary.stabilizerReachMm >= assembly.summary.stabilizerRequiredReachMm);
  const lids = assembly.parts.filter((part) => part.group === 'accordion-lid');
  assert.equal(lids.length, 4);
  assert.equal(assembly.summary.lidCount, 4);
  assert.equal(assembly.summary.lidClipCount, 0);
  assert.equal(assembly.summary.lidHingePinCount, 4);
  assert.equal(assembly.summary.lidHingeRetainerCount, 4);
  assert.ok(lids.every((part) => part.metadata.clipCount === 0 && part.metadata.captiveHinged && !part.metadata.removable && part.metadata.followsTrayKinematics));
  const trays = assembly.parts.filter((part) => part.group === 'accordion-tray');
  assert.ok(trays.slice(1).every((part, index) => trays[index].metadata.trayDeckBoundsZ[1] < part.metadata.trayDeckBoundsZ[0]), 'tray decks occupy independent vertical levels');
  assert.ok(Math.abs((trays[1].metadata.trayDeckBoundsZ[0] - trays[0].metadata.trayDeckBoundsZ[1]) - assembly.summary.verticalClearanceMm) < 1e-6);
  assert.equal(assembly.summary.labelPlateCount, 4);
  assert.equal(assembly.summary.antiSlipFootCount, 4);
  assert.ok(assembly.parts.filter((part) => part.group === 'accordion-tray').every((part) => part.metadata.stopTrack.followerCount === 2));
  assert.equal(assembly.summary.mountingHoleCount, 4);
  assert.equal(assembly.parts.length, 49);
  assert.deepEqual(assembly.parts.filter((part) => part.group === 'accordion-tray').map((part) => part.metadata.hingeSide), ['left', 'right', 'left', 'right']);
  assertValidClosedParts(assembly);
});

test('Acordeón protective lids are hinged with through-pins, split retainers and a front release latch', () => {
  const assembly = buildFoldableAccordionAssembly(baseOptions, { manifoldRuntime: runtime });
  const lids = assembly.parts.filter((part) => part.group === 'accordion-lid');
  const trays = assembly.parts.filter((part) => part.group === 'accordion-tray');
  assert.equal(lids.length, trays.length);
  for (const lid of lids) {
    assert.equal(lid.metadata.clipCount, 0);
    assert.equal(lid.metadata.retention, 'rear-through-pin-hinge-and-single-front-release-latch');
    assert.equal(lid.metadata.removable, false);
    assert.equal(lid.metadata.captiveHinged, true);
    assert.equal(lid.metadata.followsTrayKinematics, true);
    assert.ok(lid.metadata.topThicknessMm >= 1.4 && lid.metadata.topThicknessMm <= 3);
    assert.equal(lid.audit.closed, true);
    assert.ok(assembly.parts.some((part) => part.id === lid.metadata.hingePinId));
    assert.ok(assembly.parts.some((part) => part.id === lid.metadata.hingeRetainerId));
  }
  // Lid, tray and through-pin are separate manufactured components: no
  // positive-volume interference is allowed. The front latch nose must seat
  // inside its receiver pocket without intersecting the tray solid.
  const trayById = new Map(trays.map((part) => [part.id, part]));
  for (const lid of lids) {
    const tray = trayById.get(lid.metadata.trayId);
    assert.ok(tray, `${lid.id} must refer to its tray`);
    const lidSolid = runtime.Manifold.ofMesh({ numProp: 3, vertProperties: lid.mesh.vert, triVerts: lid.mesh.tri });
    const traySolid = runtime.Manifold.ofMesh({ numProp: 3, vertProperties: tray.mesh.vert, triVerts: tray.mesh.tri });
    const engagement = lidSolid.intersect(traySolid);
    const overlapVolume = engagement.volume();
    assert.ok(overlapVolume < 1e-4, `${lid.id} must not interpenetrate its tray (${overlapVolume} mm³)`);
    const pin = assembly.parts.find((part) => part.id === lid.metadata.hingePinId);
    const pinSolid = runtime.Manifold.ofMesh({ numProp: 3, vertProperties: pin.mesh.vert, triVerts: pin.mesh.tri });
    const pinIntersection = lidSolid.intersect(pinSolid);
    assert.ok(pinIntersection.volume() < 1e-4, `${lid.id} hinge bore must clear the physical pin`);
    pinIntersection.delete(); pinSolid.delete();
    lidSolid.delete(); traySolid.delete(); engagement.delete();
  }
  const openOptions = normaliseFoldableOptions({ ...baseOptions, accordionLidMode: 'sin-tapas' });
  const openAssembly = buildFoldableAccordionAssembly(openOptions, { manifoldRuntime: runtime });
  assert.equal(openAssembly.summary.lidCount, 0);
  assert.equal(openAssembly.summary.lidClipCount, 0);
  assert.equal(openAssembly.parts.filter((part) => part.group === 'accordion-lid').length, 0);
  assert.equal(openAssembly.parts.length, 37);
  assertValidClosedParts(openAssembly);
});

test('Acordeón front wall reaches the same full top height as the side and rear walls', () => {
  const cases = [
    { ...baseOptions, accordionTrayProfile: 'redondeada', accordionTrayHeightMm: 14 },
    { ...baseOptions, accordionTrayProfile: 'redondeada', accordionTrayHeightMm: 32 },
    { ...baseOptions, accordionTrayProfile: 'trapezoidal', accordionTrayHeightMm: 18 },
    { ...baseOptions, accordionTrayProfile: 'trapezoidal', accordionTrayHeightMm: 42 },
  ];
  for (const rawOptions of cases) {
    const options = normaliseFoldableOptions(rawOptions);
    const assembly = buildFoldableAccordionAssembly(options, { manifoldRuntime: runtime });
    const trayHeight = Number(options.accordionTrayHeightMm);
    const trayDepth = Number(options.accordionTrayDepthMm);
    const trays = assembly.parts.filter((part) => part.group === 'accordion-tray');
    assert.equal(trays.length, Number(options.accordionTrayCount));
    for (const tray of trays) {
      assert.equal(tray.metadata.frontWallMode, 'full-height-perimeter');
      assert.equal(tray.metadata.frontWallHeightMm, trayHeight);
      const deckTop = tray.metadata.trayDeckBoundsZ[1];
      const frontTopEdge = [];
      for (let index = 0; index < tray.mesh.vert.length; index += 3) {
        const x = tray.mesh.vert[index];
        const y = tray.mesh.vert[index + 1];
        const z = tray.mesh.vert[index + 2];
        if (Math.abs(y - trayDepth) <= 0.02 && z >= deckTop - 0.02) frontTopEdge.push([x, y, z]);
      }
      assert.ok(frontTopEdge.length >= 2, `${tray.id} must retain a continuous full-height front top edge`);
      assert.ok(frontTopEdge.every((vertex) => Math.abs(vertex[2] - deckTop) <= 0.02), `${tray.id} front edge must finish at the tray's top plane`);
    }
    assertValidClosedParts(assembly);
  }
});

test('Legacy lowered-front setting is ignored and cannot reintroduce a short front wall', () => {
  assert.equal(ACCORDION_FIELDS.some((field) => field.key === 'accordionFrontLipMm'), false,
    'the obsolete lowered-front setting must no longer appear in the configurable fields');
  const shallowLegacy = buildFoldableAccordionAssembly(normaliseFoldableOptions({
    ...baseOptions, accordionFrontLipMm: 4,
  }), { manifoldRuntime: runtime });
  const tallLegacy = buildFoldableAccordionAssembly(normaliseFoldableOptions({
    ...baseOptions, accordionFrontLipMm: 16,
  }), { manifoldRuntime: runtime });
  const shallowTrays = shallowLegacy.parts.filter((part) => part.group === 'accordion-tray');
  const tallTrays = tallLegacy.parts.filter((part) => part.group === 'accordion-tray');
  assert.equal(shallowTrays.length, tallTrays.length);
  for (let index = 0; index < shallowTrays.length; index += 1) {
    assert.equal(shallowTrays[index].metadata.frontWallMode, 'full-height-perimeter');
    assert.equal(tallTrays[index].metadata.frontWallMode, 'full-height-perimeter');
    assert.equal(shallowTrays[index].metadata.volumeMm3, tallTrays[index].metadata.volumeMm3,
      'legacy values must not change manufactured tray volume');
  }
});

test('Acordeón hinge pins have lower transverse retainers and non-overlapping axial knuckles', () => {
  const assembly = buildFoldableAccordionAssembly(baseOptions, { manifoldRuntime: runtime });
  const trays = assembly.parts.filter((part) => part.group === 'accordion-tray');
  const retainers = assembly.parts.filter((part) => part.group === 'hinge-retainer');
  assert.equal(retainers.length, trays.length);
  for (const tray of trays) {
    const levelZ = tray.metadata.hingePivot[2] - tray.metadata.trayHeightMm / 2;
    const barrelStart = tray.metadata.hingeKnuckleStartMm;
    const barrelEnd = barrelStart + tray.metadata.hingeKnuckleLengthMm;
    const lowerBearingEnd = levelZ + 1 + 3.2;
    const upperBearingStart = levelZ + tray.metadata.trayHeightMm - 4.2;
    assert.ok(barrelStart - lowerBearingEnd >= tray.metadata.hingeAxialClearanceMm - 1e-6);
    assert.ok(upperBearingStart - barrelEnd >= tray.metadata.hingeAxialClearanceMm - 1e-6);
  }
  for (const retainer of retainers) {
    assert.equal(retainer.metadata.preventsAxialWithdrawal, true);
    assert.equal(retainer.metadata.retention, 'removable-cross-pin-with-integral-stops');
    assert.equal(retainer.audit.closed, true);
  }
});

test('Acordeón handle supports seat in keyed mortises without intersecting the frame', () => {
  const variants = [
    baseOptions,
    normaliseFoldableOptions({ ...baseOptions, accordionHandleWidthMm: 40 }),
    normaliseFoldableOptions({ ...baseOptions, accordionHandleWidthMm: 100 }),
  ];
  for (const options of variants) {
    const assembly = buildFoldableAccordionAssembly(options, { manifoldRuntime: runtime });
    const frame = assembly.parts.find((part) => part.id === 'accordion-spine-base');
    const supports = assembly.parts.filter((part) => part.id.startsWith('accordion-handle-support-'));
    assert.equal(supports.length, 2);
    assert.equal(assembly.summary.handleSupportTenonCount, 2);
    assert.equal(assembly.summary.handleSupportMountingInterface, 'keyed-rectangular-tenon-and-mortise');
    for (const support of supports) {
      assert.equal(support.metadata.mountingInterface, 'keyed-rectangular-tenon-and-mortise');
      assert.equal(support.metadata.nominalClearanceMmPerSide, 0.25);
      assert.deepEqual(support.metadata.tenonDimensionsMm, [4.2, 6, 2.8]);
      const frameSolid = runtime.Manifold.ofMesh({ numProp: 3, vertProperties: frame.mesh.vert, triVerts: frame.mesh.tri });
      const supportSolid = runtime.Manifold.ofMesh({ numProp: 3, vertProperties: support.mesh.vert, triVerts: support.mesh.tri });
      const overlap = frameSolid.intersect(supportSolid);
      try {
        assert.ok(overlap.volume() < 1e-4, `${support.id} must not interpenetrate the spine (overlap=${overlap.volume()} mm³)`);
      } finally {
        overlap.delete(); supportSolid.delete(); frameSolid.delete();
      }
    }
    assertValidClosedParts(assembly);
  }
});

test('Acordeón four stabiliser arms lock into the base with seated shoulders, split collars and TPU end pads', () => {
  const withStabilizers = buildFoldableAccordionAssembly(baseOptions, { manifoldRuntime: runtime });
  const withoutMounts = buildFoldableAccordionAssembly(normaliseFoldableOptions({
    ...baseOptions, accordionStabilizerMode: 'none', accordionMountingHoleDiameterMm: 0,
  }), { manifoldRuntime: runtime });
  const base = withStabilizers.parts.find((part) => part.id === 'accordion-spine-base');
  const plainBase = withoutMounts.parts.find((part) => part.id === 'accordion-spine-base');
  assert.equal(base.metadata.mountingHoleCentresMm.length, 4);
  assert.ok(base.metadata.volumeMm3 < plainBase.metadata.volumeMm3 - 100,
    'base plate volume must decrease when through-bores and both shoulder/collar seats are cut');
  const arms = withStabilizers.parts.filter((part) => part.group === 'accordion-stabilizer');
  const locks = withStabilizers.parts.filter((part) => part.group === 'accordion-stabilizer-lock');
  const pads = withStabilizers.parts.filter((part) => part.group === 'accordion-stabilizer-foot');
  assert.equal(arms.length, 4);
  assert.equal(locks.length, 4);
  assert.equal(pads.length, 4);
  for (let index = 1; index <= 4; index += 1) {
    const arm = withStabilizers.parts.find((part) => part.id === `accordion-stabilizer-arm-${index}`);
    const lock = withStabilizers.parts.find((part) => part.id === `accordion-stabilizer-lock-${index}`);
    const pad = withStabilizers.parts.find((part) => part.id === `accordion-stabilizer-foot-${index}`);
    assert.equal(lock.metadata.armId, arm.id);
    assert.equal(pad.metadata.armId, arm.id);
    assert.ok(arm.metadata.beamWidthMm >= 22 && arm.metadata.beamThicknessMm >= 10);
    assert.ok(arm.metadata.retainingHeadDiameterMm > arm.metadata.socketDiameterMm);
    assert.equal(arm.metadata.attachment, 'underside-countersunk-shoulder-through-base-and-top-split-lock-collar');
    const baseSolid = runtime.Manifold.ofMesh({ numProp: 3, vertProperties: base.mesh.vert, triVerts: base.mesh.tri });
    const armSolid = runtime.Manifold.ofMesh({ numProp: 3, vertProperties: arm.mesh.vert, triVerts: arm.mesh.tri });
    const lockSolid = runtime.Manifold.ofMesh({ numProp: 3, vertProperties: lock.mesh.vert, triVerts: lock.mesh.tri });
    const padSolid = runtime.Manifold.ofMesh({ numProp: 3, vertProperties: pad.mesh.vert, triVerts: pad.mesh.tri });
    const armBase = armSolid.intersect(baseSolid);
    const lockBase = lockSolid.intersect(baseSolid);
    const armLock = armSolid.intersect(lockSolid);
    const armPad = armSolid.intersect(padSolid);
    assert.ok(armBase.volume() < 1e-4, `arm ${index} must seat without collision in the base socket`);
    assert.ok(lockBase.volume() < 1e-4, `lock ${index} must fit in the upper counterbore`);
    assert.ok(armLock.volume() < 1e-4, `lock ${index} must not collide with the arm stud`);
    assert.ok(armPad.volume() < 1e-4, `pad ${index} stem must fit the arm tip socket`);
    for (const solid of [armBase, lockBase, armLock, armPad, baseSolid, armSolid, lockSolid, padSolid]) solid.delete();
  }
  assert.ok(withStabilizers.summary.stabilizerReachMm >= withStabilizers.summary.stabilizerRequiredReachMm);
  assert.ok(withStabilizers.summary.supportFootprintDepthMm >= 2 * (withStabilizers.dimensions.trayWidthMm * Math.sin(withStabilizers.dimensions.openingAngleDeg * Math.PI / 180) + withStabilizers.dimensions.trayDepthMm * Math.cos(withStabilizers.dimensions.openingAngleDeg * Math.PI / 180) + 18) - 1e-4);
  assertValidClosedParts(withStabilizers);
});

test('Acordeón lateral dimensions remain parametric and compartment count follows tray count', () => {
  const options = normaliseFoldableOptions({
    ...baseOptions,
    accordionTrayCount: 6,
    accordionTrayWidthMm: 150,
    accordionTrayDepthMm: 92,
    accordionTrayHeightMm: 26,
    accordionLevelPitchMm: 38,
    accordionCompartments: 4,
  });
  const assembly = buildFoldableAccordionAssembly(options, { manifoldRuntime: runtime });
  assert.equal(assembly.summary.trayCount, 6);
  assert.equal(assembly.summary.compartmentCount, 24);
  assert.equal(assembly.parts.filter((part) => part.group === 'accordion-tray').length, 6);
  assert.equal(assembly.parts.filter((part) => part.group === 'hinge').length, 6);
  assert.equal(assembly.parts.filter((part) => part.group === 'accordion-divider').length, 18);
  assert.equal(assembly.parts.length, 77);
  assert.equal(assembly.dimensions.trayWidthMm, 150);
  assert.equal(assembly.dimensions.trayDepthMm, 92);
  assert.equal(assembly.dimensions.trayHeightMm, 26);
  assert.equal(assembly.dimensions.levelPitchMm, 38);
  assert.equal(assembly.parts.filter((part) => part.group === 'accordion-label').length, 6);
  assert.equal(assembly.parts.filter((part) => part.group === 'accordion-stabilizer-foot').length, 4);
  assert.equal(assembly.parts.filter((part) => part.group === 'accordion-stabilizer').length, 4);
  assert.equal(assembly.parts.filter((part) => part.group === 'accordion-stabilizer-lock').length, 4);
  assert.equal(assembly.summary.stabilizerLockCount, 4);
  assert.ok(assembly.summary.stabilizerReachMm >= assembly.summary.stabilizerRequiredReachMm);
  assertValidClosedParts(assembly);
});

test('Acordeón carry handle dimensions and axle fit are parametric', () => {
  const options = normaliseFoldableOptions({ ...baseOptions, accordionHandleWidthMm: 84,
    accordionHandleHeightMm: 40, accordionHandleThicknessMm: 7,
    accordionHandleAxleDiameterMm: 5, accordionHandleAxleClearanceMm: 0.3 });
  const assembly = buildFoldableAccordionAssembly(options, { manifoldRuntime: runtime });
  const handle = assembly.parts.find((part) => part.id === 'accordion-carry-handle');
  const axle = assembly.parts.find((part) => part.id === 'accordion-handle-axle');
  assert.equal(handle.metadata.handleWidthMm, 84);
  assert.equal(handle.metadata.handleHeightMm, 40);
  assert.equal(handle.metadata.handleThicknessMm, 7);
  assert.equal(handle.metadata.axleDiameterMm, 5);
  assert.equal(handle.metadata.axleClearanceMm, 0.3);
  assert.equal(axle.metadata.diameterMm, 5);
  assertValidClosedParts(assembly);

  const compact = buildFoldableAccordionAssembly(normaliseFoldableOptions({ ...baseOptions,
    accordionTrayHeightMm: 14, accordionLevelPitchMm: 22, accordionHingeAxialClearanceMm: 0.8,
    accordionHandleWidthMm: 40, accordionHandleHeightMm: 24, accordionHandleThicknessMm: 9,
    accordionHandleAxleDiameterMm: 3.2, accordionHandleAxleClearanceMm: 0.6,
  }), { manifoldRuntime: runtime });
  assert.ok(compact.parts.find((part) => part.id === 'accordion-carry-handle'));
  assert.ok(compact.parts.filter((part) => part.group === 'hinge-retainer').length === 4);
  assertValidClosedParts(compact);
});

test('Acordeón lids remain manufacturable at minimum and maximum tray envelopes', () => {
  const variants = [
    { accordionTrayCount: 2, accordionTrayWidthMm: 70, accordionTrayDepthMm: 45, accordionTrayHeightMm: 14, accordionLevelPitchMm: 22, accordionTrayProfile: 'redondeada' },
    { accordionTrayCount: 2, accordionTrayWidthMm: 70, accordionTrayDepthMm: 45, accordionTrayHeightMm: 14, accordionLevelPitchMm: 22, accordionTrayProfile: 'trapezoidal' },
    { accordionTrayCount: 6, accordionTrayWidthMm: 220, accordionTrayDepthMm: 160, accordionTrayHeightMm: 42, accordionLevelPitchMm: 70, accordionTrayProfile: 'redondeada', accordionLidClearanceMm: 0.45 },
    { accordionTrayCount: 6, accordionTrayWidthMm: 220, accordionTrayDepthMm: 160, accordionTrayHeightMm: 42, accordionLevelPitchMm: 70, accordionTrayProfile: 'trapezoidal', accordionLidClearanceMm: 0.15 },
  ];
  for (const variant of variants) {
    const options = normaliseFoldableOptions({ ...baseOptions, ...variant });
    assert.equal(validateFoldableOptions(options).valid, true);
    const assembly = buildFoldableAccordionAssembly(options, { manifoldRuntime: runtime });
    const lids = assembly.parts.filter((part) => part.group === 'accordion-lid');
    assert.equal(lids.length, variant.accordionTrayCount);
    assert.ok(lids.every((lid) => lid.audit.closed && lid.audit.signedVolumeMm3 > 0 && lid.metadata.captiveHinged && lid.metadata.clipCount === 0));
    assertValidClosedParts(assembly);
  }
});

test('Acordeón lateral options clamp imported values to safe mechanical ranges', () => {
  const clamped = normaliseFoldableOptions({
    ...baseOptions,
    accordionTrayCount: 99,
    accordionCompartments: 0,
    accordionLidMode: 'invalid-mode',
    accordionHandleProgress: undefined,
    accordionLockProgress: 150,
  });
  assert.equal(clamped.accordionTrayCount, 6);
  assert.equal(clamped.accordionCompartments, 1);
  assert.equal(clamped.accordionLidMode, 'articulada');
  assert.equal(clamped.accordionLockProgress, 100);
  assert.equal(validateFoldableOptions(clamped).valid, true);

  const invalid = normaliseFoldableOptions({
    ...baseOptions,
    accordionWallMm: 99,
    accordionTrayWidthMm: 1,
    accordionFloorMm: 99,
    accordionTrayHeightMm: 1,
    accordionLevelPitchMm: 1,
  });
  const validation = validateFoldableOptions(invalid);
  assert.equal(validation.valid, false);
  for (const field of ['accordionWallMm', 'accordionTrayWidthMm', 'accordionFloorMm', 'accordionTrayHeightMm', 'accordionLevelPitchMm']) {
    assert.ok(validation.errors.some((entry) => entry.field === field), `${field} must fail validation when outside the supported range`);
  }
});

test('Acordeón v3 exposes selectable tray profiles and independent left/right swing patterns', () => {
  const fieldProfile = ACCORDION_FIELDS.find((field) => field.key === 'accordionTrayProfile');
  const fieldPattern = ACCORDION_FIELDS.find((field) => field.key === 'accordionSwingPattern');
  assert.deepEqual(fieldProfile.choices.map((choice) => choice.value), ['redondeada', 'trapezoidal']);
  assert.deepEqual(fieldPattern.choices.map((choice) => choice.value), ['alternating', 'left', 'right', 'pairs']);

  const trapezoid = buildFoldableAccordionAssembly(normaliseFoldableOptions({
    ...baseOptions, accordionTrayProfile: 'trapezoidal', accordionSwingPattern: 'pairs',
  }), { manifoldRuntime: runtime });
  assert.equal(trapezoid.summary.trayProfile, 'trapezoidal');
  assert.equal(trapezoid.summary.swingPattern, 'pairs');
  assert.deepEqual(trapezoid.parts.filter((part) => part.group === 'accordion-tray').map((part) => part.metadata.hingeSide), ['left', 'left', 'right', 'right']);
  assert.ok(trapezoid.parts.filter((part) => part.group === 'accordion-tray').every((part) => part.metadata.trayProfile === 'trapezoidal'));
  assertValidClosedParts(trapezoid);

  for (const [pattern, expected] of [['left', ['left', 'left', 'left', 'left']], ['right', ['right', 'right', 'right', 'right']]]) {
    const assembly = buildFoldableAccordionAssembly(normaliseFoldableOptions({ ...baseOptions, accordionSwingPattern: pattern }), { manifoldRuntime: runtime });
    assert.deepEqual(assembly.parts.filter((part) => part.group === 'accordion-tray').map((part) => part.metadata.hingeSide), expected);
    assertValidClosedParts(assembly);
  }
});

test('Acordeón modular interlocking grid dividers remain separate printable parts with half-lap slots', () => {
  const options = normaliseFoldableOptions({ ...baseOptions, accordionTrayCount: 3, accordionCompartments: 3, accordionDividerLayout: 'cuadricula' });
  const assembly = buildFoldableAccordionAssembly(options, { manifoldRuntime: runtime });
  const dividers = assembly.parts.filter((part) => part.group === 'accordion-divider');
  assert.equal(dividers.length, 12);
  assert.ok(dividers.every((part) => part.metadata.removable && part.metadata.interlock));
  assert.deepEqual(new Set(dividers.map((part) => part.metadata.axis)), new Set(['x', 'y']));
  assertValidClosedParts(assembly);
  const guide = buildFoldableAssemblyGuide(assembly);
  assert.equal(guide.steps.filter((step) => step.id.startsWith('accordion-dividers-')).length, 3);
});

test('Acordeón lateral assembly guide accounts for every printable component and exploded view keeps all parts identifiable', () => {
  const assembly = buildFoldableAccordionAssembly(baseOptions, { manifoldRuntime: runtime });
  const guide = buildFoldableAssemblyGuide(assembly);
  assert.equal(guide.model, 'acordeon');
  assert.equal(guide.partCount, assembly.parts.length);
  const guidedIds = guide.steps.flatMap((step) => step.partIds);
  assert.equal(guidedIds.length, assembly.parts.length);
  assert.deepEqual([...guidedIds].sort(), assembly.parts.map((part) => part.id).sort());
  assert.ok(guide.steps.some((step) => step.id === 'accordion-spine'));
  assert.ok(guide.steps.some((step) => step.id === 'accordion-carry-handle'));
  assert.ok(guide.steps.some((step) => step.id === 'accordion-handle-supports'));
  assert.ok(guide.steps.some((step) => step.id === 'accordion-stabilizers'));
  assert.ok(guide.steps.some((step) => step.id === 'accordion-lid-1'));
  assert.equal(assembly.parts.filter((part) => part.group === 'accordion-stabilizer-lock').length, 4);
  assert.ok(guide.steps.some((step) => step.id === 'accordion-label-1'));
  assert.ok(guide.steps.some((step) => step.id === 'accordion-lid-1'));
  assert.equal(guide.steps.filter((step) => step.id.startsWith('accordion-lid-')).length, 4);
  const exploded = createFoldableExplodedTransforms(assembly);
  assert.ok(Object.keys(exploded).length >= assembly.parts.length - 1);
  assert.ok(exploded['accordion-tray-1']);
  assert.ok(exploded['accordion-tray-2']);
  assert.ok(exploded['accordion-label-1']);
  assert.ok(exploded['accordion-lid-1']);
  assert.ok(exploded['accordion-stabilizer-arm-1']);
  assert.ok(exploded['accordion-stabilizer-lock-1']);
});

test('Acordeón lateral exports all real components to separate STL files and a native slicer-compatible 3MF', () => {
  const assembly = buildFoldableAccordionAssembly(baseOptions, { manifoldRuntime: runtime });
  const stlKit = createFoldableStlKit(assembly, { bedWidthMm: 256, bedDepthMm: 256, targetSlicer: 'snapmaker' });
  assert.ok(stlKit.data instanceof Uint8Array);
  assert.equal(stlKit.data[0], 0x50);
  assert.equal(stlKit.files.filter((name) => name.endsWith('.stl')).length, assembly.parts.length);
  assert.ok(stlKit.files.includes('proyecto/moldlab-foldable.json'));
  assert.equal(stlKit.layout.placements.length, assembly.parts.length);
  assert.equal(stlKit.layout.warnings.length, 0);
  const manifest = JSON.parse(readStoredZipEntry(stlKit.data, 'proyecto/moldlab-foldable.json'));
  const readme = readStoredZipEntry(stlKit.data, 'LEEME.txt');
  assert.equal(manifest.options.model, 'acordeon');
  assert.equal(manifest.parts.length, assembly.parts.length);
  assert.match(readme, /Acordeón lateral modular PRO/i);
  assert.match(readme, /bastidor abierto tipo escalera/i);
  assert.match(readme, /placas frontales/i);
  assert.match(readme, /patas TPU/i);
  assert.match(readme, /dos seguidores cautivos/i);
  assert.match(readme, /separadores extraíbles/i);
  assert.match(readme, /tapas protectoras articuladas/i);
  assert.match(readme, /bisagra de tres nudillos/i);
  assert.match(readme, /pasador horizontal/i);
  assert.match(readme, /cierre frontal flexible/i);
  assert.match(readme, /cuatro brazos diagonales/i);
  assert.doesNotMatch(readme, /cuatro clips/i);
  assert.match(readme, /PETG/i);
  assert.match(readme, /asa abatible/i);
  assert.doesNotMatch(readme, /varilla central/i);

  const project = createFoldable3MF(assembly, { bedWidthMm: 256, bedDepthMm: 256, targetSlicer: 'snapmaker' });
  assert.ok(project.data instanceof Uint8Array);
  assert.equal(project.data[0], 0x50);
  assert.equal(project.layout.placements.length, assembly.parts.length);
  assert.equal(project.layout.warnings.length, 0);
});

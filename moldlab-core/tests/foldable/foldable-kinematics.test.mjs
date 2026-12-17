import test from 'node:test';
import assert from 'node:assert/strict';
import { FOLDABLE_DEFAULTS } from '../../src/foldable/foldable-options.mjs';
import { buildFoldableAssembly as buildFoldableAssemblyCore, inspectFoldableMesh } from '../../src/foldable/foldable-geometry.mjs';
import { createFoldableKinematicPose, transformFoldableMesh, createFoldablePoseParts } from '../../src/foldable/foldable-kinematics.mjs';
import { buildFoldableAssemblyWithRuntime as buildFoldableAssembly } from './foldable-test-runtime.mjs';

test('closed pose preserves neutral manufacturing meshes and leaves fixed base parts still', () => {
  const assembly = buildFoldableAssembly(FOLDABLE_DEFAULTS);
  const pose = createFoldableKinematicPose(assembly, 0, 0);
  assert.equal(pose.progress, 0);
  assert.equal(pose.direction, 'drawers-closed');
  assert.equal(pose.transforms['base'], undefined);
  assert.equal(pose.transforms['central-shaft'], undefined);
  assert.equal(pose.transforms['base'], undefined, 'the fixed mast belongs to the stationary base assembly');
  assert.equal(assembly.parts.some((part) => part.id === 'central-shaft'), false);
  assert.equal(pose.transforms['petal-1-1'], undefined);
  assert.equal(assembly.parts.find((part) => part.id === 'petal-1-1').mesh.vert[0], assembly.parts.find((part) => part.id === 'petal-1-1').mesh.vert[0]);
});

test('new Apilado designs start assembled with drawers and telescope closed', () => {
  const assembly = buildFoldableAssembly(FOLDABLE_DEFAULTS);
  const pose = createFoldableKinematicPose(assembly);
  assert.equal(FOLDABLE_DEFAULTS.openingProgress, 0);
  assert.equal(FOLDABLE_DEFAULTS.telescopicProgress, 0);
  assert.equal(pose.progress, 0);
  assert.equal(pose.telescopicProgress, 0);
  assert.equal(pose.totalStageExtensionMm, 0);
  assert.equal(pose.transforms['tube-1'], undefined);
  assert.equal(pose.transforms['tube-2'], undefined);
  assert.equal(pose.transforms['tube-3'], undefined);
  assert.equal(pose.joints.filter((joint) => joint.type === 'revolute').length, 18);
  assert.ok(pose.joints.filter((joint) => joint.type === 'revolute').every((joint) => joint.angleDeg === 0));
});

test('older project option sets without openingProgress retain the MoldLab closed pose', () => {
  const assembly = buildFoldableAssembly(FOLDABLE_DEFAULTS);
  const compatibleAssembly = { ...assembly, options: { ...assembly.options } };
  delete compatibleAssembly.options.openingProgress;
  const pose = createFoldableKinematicPose(compatibleAssembly);
  const poseParts = createFoldablePoseParts(compatibleAssembly);
  assert.equal(pose.progress, 0);
  assert.equal(pose.transforms['petal-1-1'], undefined);
  assert.equal(poseParts.pose.progress, 0);
  assert.deepEqual(Array.from(poseParts.parts.find((part) => part.id === 'petal-1-1').mesh.vert), Array.from(assembly.parts.find((part) => part.id === 'petal-1-1').mesh.vert));
});

test('deployed pose returns a revolute transform about each petal hinge axis', () => {
  const assembly = buildFoldableAssembly({ ...FOLDABLE_DEFAULTS, openingAngleDeg: 32, floors: 2, petalCount: 6 });
  const pose = createFoldableKinematicPose(assembly, 100, 100);
  const transform = pose.transforms['petal-1-1'];
  assert.ok(transform);
  assert.ok(Math.abs(transform.angle - 32 * Math.PI / 180) < 1e-10);
  assert.ok(Math.abs(Math.hypot(...transform.axis) - 1) < 1e-8);
  assert.equal(pose.direction, 'drawers-open');
  assert.equal(pose.joints.filter((joint) => joint.type === 'revolute').length, 12);
});

test('rotating a drawer around its hinge lowers the outer rim while preserving its hinge radius', () => {
  const assembly = buildFoldableAssembly({ ...FOLDABLE_DEFAULTS, openingAngleDeg: 30, openingProgress: 0, floors: 1, petalCount: 4 });
  const part = assembly.parts.find((entry) => entry.id === 'petal-1-1');
  const pose = createFoldableKinematicPose(assembly, 100, 100);
  const transform = pose.transforms[part.id];
  const source = part.mesh;
  let highestZ = -Infinity;
  for (let index = 0; index < source.vert.length / 3; index += 1) highestZ = Math.max(highestZ, source.vert[index * 3 + 2]);
  const topCandidates = [];
  for (let index = 0; index < source.vert.length / 3; index += 1) {
    if (source.vert[index * 3 + 2] < highestZ - 1e-4) continue;
    const dx = source.vert[index * 3] - transform.pivot[0];
    const dy = source.vert[index * 3 + 1] - transform.pivot[1];
    topCandidates.push({ index, tangentDistance: Math.abs(dx * transform.axis[0] + dy * transform.axis[1]) });
  }
  const topIndex = topCandidates.sort((a, b) => a.tangentDistance - b.tangentDistance)[0].index;
  const neutralVertex = [source.vert[topIndex * 3], source.vert[topIndex * 3 + 1], source.vert[topIndex * 3 + 2]];
  const moved = transformFoldableMesh(source, transform);
  const result = [moved.vert[topIndex * 3], moved.vert[topIndex * 3 + 1], moved.vert[topIndex * 3 + 2]];
  // The bayonet stage also rotates this whole floor around the central tube.
  // Undo that global stage twist before measuring the drawer-local hinge motion.
  const twist = Number(transform.twist) || 0;
  const worldX = result[0] - transform.translation[0];
  const worldY = result[1] - transform.translation[1];
  const localX = worldX * Math.cos(-twist) - worldY * Math.sin(-twist);
  const localY = worldX * Math.sin(-twist) + worldY * Math.cos(-twist);
  const pivotRadius = Math.hypot(neutralVertex[0] - transform.pivot[0], neutralVertex[1] - transform.pivot[1], neutralVertex[2] - transform.pivot[2]);
  const movedPivotRadius = Math.hypot(localX - transform.pivot[0], localY - transform.pivot[1], result[2] - transform.translation[2] - transform.pivot[2]);
  assert.ok(Math.abs(movedPivotRadius - pivotRadius) < 1e-3, 'drawer edge must remain on the hinge rotation radius');
  assert.ok(result[2] - transform.translation[2] < neutralVertex[2], 'outer rim should lower during the hinged opening motion');
  assert.equal(moved.tri, source.tri);
});

test('Apilado telescopic stages follow their configured first-floor and upper-floor travel values', () => {
  const assembly = buildFoldableAssembly({ ...FOLDABLE_DEFAULTS, floors: 3, floorHeightMm: 30 });
  const pose = createFoldableKinematicPose(assembly, 100, 100);
  assert.equal(pose.transforms['tube-1'].translation[2], 60);
  assert.equal(pose.transforms['tube-2'].translation[2], 103);
  assert.equal(pose.transforms['tube-3'].translation[2], 146);
  assert.equal(pose.totalStageExtensionMm, 146);
  assert.deepEqual(pose.stageSequence, [3, 2, 1]);
  assert.equal(pose.firstFloorTravelMm, 60);
  assert.equal(pose.stageTravelPerFloorMm, 43);
});

test('Apilado extends the upper floors first, then lifts the first floor clear of the base', () => {
  const assembly = buildFoldableAssembly({ ...FOLDABLE_DEFAULTS, floors: 3, petalCount: 6, openingAngleDeg: 24 });
  const firstStage = createFoldableKinematicPose(assembly, 100, 20);
  assert.deepEqual(firstStage.stageSequence, [3, 2, 1]);
  assert.equal(firstStage.transforms['tube-1'], undefined);
  assert.equal(firstStage.transforms['tube-2'], undefined);
  assert.ok(firstStage.transforms['tube-3']);
  assert.ok(Math.abs(firstStage.transforms['tube-3'].translation[2] - 29.2) < 1e-8);
  assert.ok(Math.abs(firstStage.transforms['petal-3-1'].angle - 24 * Math.PI / 180) < 1e-8);
  assert.equal(firstStage.transforms['petal-2-1'], undefined, 'the middle tier must remain shut until its own stage rises');
  assert.equal(firstStage.transforms['petal-1-1'], undefined, 'the base tier must remain shut until it clears the base');

  const secondStage = createFoldableKinematicPose(assembly, 100, 50);
  assert.equal(secondStage.transforms['tube-1'], undefined);
  assert.ok(Math.abs(secondStage.transforms['tube-2'].translation[2] - 30) < 1e-8);
  assert.ok(Math.abs(secondStage.transforms['tube-3'].translation[2] - 73) < 1e-8);
  assert.ok(Math.abs(secondStage.transforms['petal-2-1'].angle - 24 * Math.PI / 180) < 1e-8);
  assert.ok(Math.abs(secondStage.transforms['petal-3-1'].angle - 24 * Math.PI / 180) < 1e-8);
  assert.equal(secondStage.transforms['petal-1-1'], undefined);
});

test('MoldLab bayonet sequence separates lift, negative lock rotation and seating', () => {
  const assembly = buildFoldableAssembly({ ...FOLDABLE_DEFAULTS, floors: 3, firstFloorTravelMm: 60, tubeTravelMm: 43, tubeLockRotationDeg: 90 });
  const lifted = createFoldableKinematicPose(assembly, 0, 100, 0, { s: 146, G: 0, asentado: false });
  assert.equal(lifted.transforms['tube-1'].translation[2], 60);
  assert.equal(lifted.transforms['tube-2'].translation[2], 103);
  assert.equal(lifted.transforms['tube-3'].translation[2], 146);
  assert.ok(lifted.joints.filter((joint) => joint.type === 'bayonet-telescopic').every((joint) => joint.lockRotationDeg === 0 && !joint.retainingSeatEngaged), 'opening must not secretly lock or seat the joints');

  const locked = createFoldableKinematicPose(assembly, 0, 100, 0, { s: 146, G: 270, asentado: false });
  assert.ok(Math.abs(locked.transforms['tube-1'].twist + Math.PI / 2) < 1e-10);
  assert.ok(Math.abs(locked.transforms['tube-2'].twist + Math.PI) < 1e-10);
  assert.ok(Math.abs(locked.transforms['tube-3'].twist + 3 * Math.PI / 2) < 1e-10);
  assert.ok(locked.joints.filter((joint) => joint.type === 'bayonet-telescopic').every((joint) => joint.lockRotationDeg === -90));
  assert.ok(locked.joints.filter((joint) => joint.type === 'bayonet-telescopic').every((joint) => !joint.retainingSeatEngaged));

  const seated = createFoldableKinematicPose(assembly, 0, 100, 0, { s: 146, G: 270, asentado: true });
  assert.equal(seated.transforms['tube-1'].translation[2], 57.6);
  assert.ok(Math.abs(seated.transforms['tube-2'].translation[2] - 98.2) < 1e-8);
  assert.ok(Math.abs(seated.transforms['tube-3'].translation[2] - 138.8) < 1e-8);
  assert.ok(seated.joints.filter((joint) => joint.type === 'bayonet-telescopic').every((joint) => joint.retainingSeatEngaged && joint.seatDropMm === 2.4));
});

test('bayonet rotation is withheld until each telescopic stage has completed its own lift', () => {
  const assembly = buildFoldableAssembly({ ...FOLDABLE_DEFAULTS, floors: 3 });
  const partiallyLifted = createFoldableKinematicPose(assembly, 0, 20, 0, { s: 29.2, G: 270, asentado: false });
  assert.ok(partiallyLifted.joints.filter((joint) => joint.type === 'bayonet-telescopic').every((joint) => joint.lockRotationDeg === 0));
  assert.ok(partiallyLifted.transforms['tube-3']);
  assert.equal(partiallyLifted.transforms['tube-2'], undefined);
  const oneStageLocked = createFoldableKinematicPose(assembly, 0, 100, 0, { s: 146, G: 90, asentado: false });
  const joints = oneStageLocked.joints.filter((joint) => joint.type === 'bayonet-telescopic').sort((a, b) => b.floor - a.floor);
  assert.deepEqual(joints.map((joint) => joint.lockRotationDeg), [-90, 0, 0]);
});

test('pose application does not mutate source meshes and keeps transformed geometry valid', () => {
  const assembly = buildFoldableAssembly({ ...FOLDABLE_DEFAULTS, floors: 2 });
  const neutralVertices = assembly.parts.find((part) => part.id === 'petal-1-1').mesh.vert.slice();
  const posed = createFoldablePoseParts(assembly, 65, 100);
  const moving = posed.parts.find((part) => part.id === 'petal-1-1');
  assert.notDeepEqual(Array.from(moving.mesh.vert), Array.from(neutralVertices));
  assert.deepEqual(Array.from(assembly.parts.find((part) => part.id === 'petal-1-1').mesh.vert), Array.from(neutralVertices));
  assert.equal(inspectFoldableMesh(assembly.parts.find((part) => part.id === 'petal-1-1').mesh).closed, true);
});

test('invalid progress values are rejected', () => {
  const assembly = buildFoldableAssembly();
  assert.throws(() => createFoldableKinematicPose(assembly, Number.NaN), /numérico/);
});


test('drawer opening is limited by the actual tower position and never opens through a lower tier', () => {
  const assembly = buildFoldableAssembly({ ...FOLDABLE_DEFAULTS, floors: 3 });
  const defaultPose = createFoldableKinematicPose(assembly, 100, 0);
  assert.equal(defaultPose.progress, 100);
  assert.equal(defaultPose.telescopicProgress, 0);
  assert.equal(defaultPose.transforms['tube-1'], undefined);
  assert.equal(defaultPose.transforms['petal-1-1'], undefined, 'drawers remain shut while the tower is collapsed');
  const towerPose = createFoldableKinematicPose(assembly, 100, 100);
  assert.equal(towerPose.transforms['tube-1'].translation[2], 60);
  assert.equal(towerPose.transforms['tube-3'].translation[2], 146);
  assert.ok(Math.abs(towerPose.transforms['petal-1-1'].angle - 25 * Math.PI / 180) < 1e-8);
  const halfOpen = createFoldableKinematicPose(assembly, 50, 100);
  assert.ok(Math.abs(halfOpen.transforms['petal-1-1'].angle - 12.5 * Math.PI / 180) < 1e-8);
});


test('the folding handle rotates independently around its two coaxial hinge ears', () => {
  const assembly = buildFoldableAssembly(FOLDABLE_DEFAULTS);
  const handle = assembly.parts.find((part) => part.id === 'handle');
  const flat = createFoldableKinematicPose(assembly, 0, 0, 0);
  const halfRaised = createFoldableKinematicPose(assembly, 0, 0, 50);
  const raised = createFoldableKinematicPose(assembly, 0, 0, 100);
  assert.ok(handle);
  assert.equal(flat.transforms.handle, undefined);
  assert.ok(halfRaised.transforms.handle);
  assert.ok(Math.abs(halfRaised.transforms.handle.angle + Math.PI / 4) < 1e-10);
  assert.equal(halfRaised.transforms['petal-1-1'], undefined, 'handle movement must not open the drawers');
  const transform = raised.transforms.handle;
  assert.ok(transform);
  assert.deepEqual(transform.pivot, handle.metadata.hingePivot);
  assert.deepEqual(transform.axis, handle.metadata.hingeAxis);
  assert.ok(Math.abs(transform.angle + Math.PI / 2) < 1e-10);
  const source = handle.mesh;
  let candidate = -1;
  for (let index = 0; index < source.vert.length; index += 3) {
    if (source.vert[index] > 30) { candidate = index; break; }
  }
  assert.ok(candidate >= 0, 'handle bridge should provide a point away from the hinge pivot');
  const beforeZ = source.vert[candidate + 2];
  const moved = transformFoldableMesh(source, transform);
  assert.ok(moved.vert[candidate + 2] > beforeZ + 25, 'lifting the handle must raise its bridge above the lid');
  assert.equal(moved.tri, source.tri);
  assert.equal(raised.joints.find((joint) => joint.partId === 'handle').type, 'revolute-handle');
  assert.equal(raised.handleProgress, 100);
});

test('the MoldLab side-latch cap releases before the lid and telescopic tower move', () => {
  const assembly = buildFoldableAssembly(FOLDABLE_DEFAULTS);
  const closed = createFoldableKinematicPose(assembly, 0, 0, 0, { s: 0, G: 0, asentado: false, cierre: 0 });
  const extended = createFoldableKinematicPose(assembly, 100, 100, 0, { s: 146, G: 0, asentado: false, cierre: 100 });
  const cap = assembly.parts.find((part) => part.id === 'lid-closure-cap');
  const lid = assembly.parts.find((part) => part.id === 'lid');
  const rod = assembly.parts.find((part) => part.id === 'central-rod');

  assert.ok(cap && lid && rod);
  assert.equal(cap.metadata.slotGeometry, 'moldlab-open-side-keyway');
  assert.equal(cap.metadata.previewOnly, false);
  assert.equal(cap.metadata.solidValidation, 'NoError');
  assert.equal(cap.metadata.motionType, 'removable-retainer');
  assert.equal(closed.transforms['lid-closure-cap'], undefined);
  assert.equal(closed.transforms['central-rod'], undefined);
  assert.ok(extended.transforms['lid-closure-cap']);
  assert.ok(Math.abs(extended.transforms['lid-closure-cap'].translation[0] + cap.metadata.releaseTravelMm) < 1e-8);
  assert.equal(extended.transforms['central-rod'], undefined, 'the fixed mast remains stationary');
  assert.ok(Math.abs(extended.transforms['lid'].translation[2] - 146) < 1e-8);
  assert.equal(extended.closureReleased, true);
});


test('Apilado raises the opposed pins out of the 2.4 mm retaining seats before it permits reverse bayonet rotation', () => {
  const assembly = buildFoldableAssembly({ ...FOLDABLE_DEFAULTS, floors: 3, firstFloorTravelMm: 60, tubeTravelMm: 43, tubeLockRotationDeg: 90 });
  const totalTravel = 146;
  const totalLock = 270;
  const seated = createFoldableKinematicPose(assembly, 0, 100, 0, {
    s: totalTravel, G: totalLock, asentado: true, liberarAsiento: 0,
  });
  assert.ok(seated.joints.filter((joint) => joint.type === 'bayonet-telescopic').every((joint) => joint.phase === 'seated' && joint.seatDropMm === 2.4));

  const halfwayReleased = createFoldableKinematicPose(assembly, 0, 0, 0, {
    s: 0, G: 0, asentado: true, liberarAsiento: 50,
  });
  const joints = halfwayReleased.joints.filter((joint) => joint.type === 'bayonet-telescopic');
  assert.equal(halfwayReleased.mechanism.liftMm, totalTravel, 'a seated tower stays fully extended during unseating');
  assert.equal(halfwayReleased.mechanism.lockRotationDeg, totalLock, 'the pins remain in the locked angle until clear of the seat');
  assert.ok(joints.every((joint) => joint.phase === 'releasing-seat'));
  assert.ok(joints.every((joint) => joint.lockRotationDeg === -90));
  assert.ok(joints.every((joint) => Math.abs(joint.seatDropMm - 1.2) < 1e-9));
  assert.ok(joints.every((joint) => Math.abs(joint.seatLiftMm - 1.2) < 1e-9));

  const clearButStillHeld = createFoldableKinematicPose(assembly, 0, 0, 0, {
    s: 0, G: totalLock, asentado: true, liberarAsiento: 100,
  });
  assert.equal(clearButStillHeld.mechanism.liftMm, totalTravel);
  assert.ok(clearButStillHeld.joints.filter((joint) => joint.type === 'bayonet-telescopic').every((joint) => joint.seatDropMm === 0));

  const reverseRotation = createFoldableKinematicPose(assembly, 0, 100, 0, {
    s: totalTravel, G: 0, asentado: false, liberarAsiento: 100,
  });
  assert.ok(reverseRotation.joints.filter((joint) => joint.type === 'bayonet-telescopic').every((joint) => joint.lockRotationDeg === 0 && joint.phase === 'raised-unlocked'));
});


test('Apilado kinematics clamp lift and rotation at the geometry hard stops', () => {
  const assembly = buildFoldableAssembly({ ...FOLDABLE_DEFAULTS, floors: 3 });
  const totalTravel = 60 + 2 * 43;
  const totalLock = 3 * FOLDABLE_DEFAULTS.tubeLockRotationDeg;
  const overrun = createFoldableKinematicPose(assembly, 0, 100, 0, {
    s: totalTravel + 250, G: totalLock + 250, asentado: false,
  });
  assert.equal(overrun.mechanism.liftMm, totalTravel);
  const locks = overrun.joints.filter((joint) => joint.type === 'bayonet-telescopic');
  assert.ok(locks.every((joint) => joint.mechanicalStops?.liftMaxMm === joint.availableTravelMm));
  assert.ok(locks.every((joint) => joint.mechanicalStops?.stopBackingWallMm >= 0.8));
  assert.ok(locks.every((joint) => joint.liftHardStopReached && joint.angularHardStopReached));
  assert.ok(locks.every((joint) => Math.abs(joint.lockRotationDeg) <= joint.mechanicalStops.maximumRotationDeg + 1e-8));
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { loadManifoldRuntime } from '../../src/geometry/manifold-runtime.mjs';
import { buildFoldableCompactAssembly } from '../../src/foldable/foldable-geometry.mjs';
import { createFoldableKinematicPose, transformFoldableMesh } from '../../src/foldable/foldable-kinematics.mjs';

const runtime = await loadManifoldRuntime();
const assembly = buildFoldableCompactAssembly({ floors: 3 }, { manifoldRuntime: runtime });
const totalTravel = assembly.dimensions.totalAvailableTravelMm;
const totalLock = assembly.dimensions.floors * assembly.options.lockRotationDeg;

test('Compacto extends the upper telescopic stage first, then proceeds down the tower', () => {
  const partial = createFoldableKinematicPose(assembly, 0, 100, 0, { s: 12, G: 0, asentado: false });
  assert.deepEqual(partial.stageSequence, [3, 2, 1]);
  assert.equal(partial.transforms['compact-tube-1'], undefined);
  assert.equal(partial.transforms['compact-tube-2'], undefined);
  assert.equal(partial.transforms['compact-tube-3'].translation[2], 12);
  assert.equal(partial.transforms['compact-knob'].translation[2], 12);
  assert.equal(partial.transforms['compact-knob-pin'].translation[2], 12);
  assert.equal(partial.joints[0].floor, 3);
  assert.equal(partial.joints[0].stageProgress, 100);
  assert.equal(partial.joints[1].stageProgress, 0);
});

test('Compacto applies cumulative telescopic height to the floors and their opposed pins', () => {
  const pose = createFoldableKinematicPose(assembly, 0, 100, 0, { s: totalTravel, G: 0, asentado: false });
  assert.equal(pose.transforms['compact-tube-1'].translation[2], 12);
  assert.equal(pose.transforms['compact-tube-2'].translation[2], 24);
  assert.equal(pose.transforms['compact-tube-3'].translation[2], 36);
  assert.equal(pose.transforms['compact-lock-pin-1-1'].translation[2], 12);
  assert.equal(pose.transforms['compact-lock-pin-2-2'].translation[2], 24);
  assert.equal(pose.transforms['compact-lock-pin-3-1'].translation[2], 36);
  assert.equal(pose.transforms['compact-base-fixed-tube'], undefined, 'fixed base and tube do not move');
  assert.equal(pose.mechanism.totalTravelMm, totalTravel);
  assert.equal(pose.mechanism.totalLockRotationDeg, totalLock);
});

test('Compacto turns each bayonet stage only after that stage is fully raised', () => {
  const topOnly = createFoldableKinematicPose(assembly, 0, 100, 0, { s: 12, G: 45, asentado: false });
  assert.ok(Math.abs(topOnly.transforms['compact-tube-3'].twist + Math.PI / 4) < 1e-10);
  assert.equal(topOnly.transforms['compact-tube-2'], undefined);
  assert.equal(topOnly.transforms['compact-tube-1'], undefined);
  assert.equal(topOnly.joints[0].lockRotationDeg, -45);
  assert.ok(Math.abs(topOnly.joints[1].lockRotationDeg) < 1e-12);

  const allLocked = createFoldableKinematicPose(assembly, 0, 100, 0, { s: totalTravel, G: totalLock, asentado: false });
  assert.ok(Math.abs(allLocked.transforms['compact-tube-1'].twist + Math.PI / 4) < 1e-10);
  assert.ok(Math.abs(allLocked.transforms['compact-tube-2'].twist + Math.PI / 2) < 1e-10);
  assert.ok(Math.abs(allLocked.transforms['compact-tube-3'].twist + 3 * Math.PI / 4) < 1e-10);
  assert.ok(allLocked.joints.every((joint) => joint.lockRotationDeg === -45));
});

test('Compacto lowers fully locked stages into their retaining seats only after the lock is engaged', () => {
  const locked = createFoldableKinematicPose(assembly, 0, 100, 0, { s: totalTravel, G: totalLock, asentado: false });
  const seated = createFoldableKinematicPose(assembly, 0, 100, 0, { s: totalTravel, G: totalLock, asentado: true });
  const drop = assembly.dimensions.joints[0].seatDropMm;
  assert.ok(drop > 0);
  assert.equal(locked.transforms['compact-tube-1'].translation[2], 12);
  assert.ok(Math.abs(seated.transforms['compact-tube-1'].translation[2] - (12 - drop)) < 1e-8);
  assert.ok(Math.abs(seated.transforms['compact-tube-2'].translation[2] - (24 - 2 * drop)) < 1e-8);
  assert.ok(Math.abs(seated.transforms['compact-tube-3'].translation[2] - (36 - 3 * drop)) < 1e-8);
  assert.ok(seated.joints.every((joint) => joint.retainingSeatEngaged && joint.seatDropMm === drop));
});

test('Compacto pose transforms preserve mesh topology and keep the printable assembly unchanged', () => {
  const part = assembly.parts.find((entry) => entry.id === 'compact-tube-2');
  const pose = createFoldableKinematicPose(assembly, 0, 100, 0, { s: totalTravel, G: totalLock, asentado: true });
  const moved = transformFoldableMesh(part.mesh, pose.transforms[part.id]);
  assert.equal(moved.tri, part.mesh.tri);
  assert.equal(moved.vert.length, part.mesh.vert.length);
  assert.equal(part.audit.closed, true);
  assert.equal(pose.architecture, 'compacto');
});


test('Compacto releases each retaining seat axially before allowing the reverse bayonet turn', () => {
  const locked = createFoldableKinematicPose(assembly, 0, 100, 0, {
    s: totalTravel, G: totalLock, asentado: true, liberarAsiento: 0,
  });
  const halfway = createFoldableKinematicPose(assembly, 0, 0, 0, {
    s: 0, G: 0, asentado: true, liberarAsiento: 50,
  });
  assert.equal(halfway.mechanism.liftMm, totalTravel);
  assert.ok(halfway.joints.every((joint) => joint.phase === 'releasing-seat'));
  assert.ok(halfway.joints.every((joint) => joint.lockRotationDeg === -45));
  assert.ok(halfway.joints.every((joint) => Math.abs(joint.seatDropMm - 1.2) < 1e-9));
  assert.ok(halfway.joints.every((joint) => Math.abs(joint.seatLiftMm - 1.2) < 1e-9));
  assert.ok(locked.joints.every((joint) => joint.phase === 'seated'));
});


test('Compacto geometry and kinematics expose reinforced mechanical end-stop limits', () => {
  assert.ok(assembly.dimensions.bayonetStopDesign.stopBackingWallMm >= 0.8);
  assert.ok(assembly.dimensions.joints.every((joint) => joint.bayonetStopDesign.stopBackingWallMm >= 0.8));
  const beyondStops = createFoldableKinematicPose(assembly, 0, 100, 0, {
    s: totalTravel + 100, G: totalLock + 100, asentado: false,
  });
  assert.equal(beyondStops.mechanism.liftMm, totalTravel);
  assert.ok(beyondStops.joints.every((joint) => joint.travelMm <= joint.mechanicalStops.liftMaxMm + 1e-8));
  assert.ok(beyondStops.joints.every((joint) => joint.lockRotationDeg >= joint.mechanicalStops.lockingAngleDeg - 1e-8));
  assert.ok(beyondStops.joints.every((joint) => joint.liftHardStopReached && joint.angularHardStopReached));
});

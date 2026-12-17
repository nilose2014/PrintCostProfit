import test from 'node:test';
import assert from 'node:assert/strict';
import { loadManifoldRuntime } from '../../src/geometry/manifold-runtime.mjs';
import { buildFoldableAntennaAssembly } from '../../src/foldable/foldable-geometry.mjs';
import { createFoldableKinematicPose, createFoldablePoseParts } from '../../src/foldable/foldable-kinematics.mjs';

const runtime = await loadManifoldRuntime();
const assembly = buildFoldableAntennaAssembly({}, { manifoldRuntime: runtime });

 test('Antena extends from the narrowest inner tube outward, then locks each joint clockwise', () => {
  const pose = createFoldableKinematicPose(assembly, 0, 100, 0, {
    s: assembly.dimensions.totalAvailableTravelMm,
    G: assembly.dimensions.floors * 45,
    asentado: true,
  });
  assert.deepEqual(pose.stageSequence, [3, 2, 1]);
  assert.equal(pose.direction, 'tower-raised');
  assert.equal(pose.mechanism.totalTravelMm, 36);
  assert.equal(pose.mechanism.totalLockRotationDeg, 135);
  assert.deepEqual(pose.joints.map((joint) => joint.floor), [3, 2, 1]);
  assert.ok(pose.joints.every((joint) => joint.lockRotationDeg === -45 && joint.retainingSeatEngaged && joint.seatDropMm === 2.4));
  assert.equal(pose.transforms['antenna-tube-1'].translation[2], 9.6);
  assert.ok(Math.abs(pose.transforms['antenna-tube-2'].translation[2] - 19.2) < 1e-9);
  assert.ok(Math.abs(pose.transforms['antenna-tube-3'].translation[2] - 28.8) < 1e-9);
  assert.ok(Math.abs(pose.transforms['antenna-tube-3'].twist + (135 * Math.PI / 180)) < 1e-9);
});

test('Antena cannot rotate an inner stage before that stage completes its lift', () => {
  const pose = createFoldableKinematicPose(assembly, 0, 33.3333333333, 0, {
    s: 12, G: 135, asentado: false,
  });
  assert.equal(pose.joints[0].floor, 3);
  assert.equal(pose.joints[0].stageProgress, 100);
  assert.equal(pose.joints[0].lockRotationDeg, -45);
  assert.equal(pose.joints[1].stageProgress, 0);
  assert.ok(Math.abs(pose.joints[1].lockRotationDeg) < 1e-9);
  assert.ok(Math.abs(pose.joints[2].lockRotationDeg) < 1e-9);
});

test('Antena unlock removes the retaining drop and reverses the tube twist without changing printable source meshes', () => {
  const locked = createFoldableKinematicPose(assembly, 0, 100, 0, {
    s: 36, G: 135, asentado: true,
  });
  const unlocked = createFoldableKinematicPose(assembly, 0, 100, 0, {
    s: 36, G: 0, asentado: false,
  });
  assert.ok(locked.transforms['antenna-tube-3'].twist < 0);
  assert.ok(Math.abs(unlocked.transforms['antenna-tube-3'].twist) < 1e-9);
  assert.equal(unlocked.transforms['antenna-tube-3'].translation[2], 36);
  const posed = createFoldablePoseParts(assembly, 0, 100, 0, { s: 36, G: 135, asentado: true });
  assert.notDeepEqual(posed.parts.find((part) => part.id === 'antenna-tube-3').mesh.vert, assembly.parts.find((part) => part.id === 'antenna-tube-3').mesh.vert);
  assert.equal(assembly.parts.find((part) => part.id === 'antenna-tube-3').mesh.vert.length, posed.parts.find((part) => part.id === 'antenna-tube-3').mesh.vert.length);
});


test('Antena lifts the pin pair out of the retaining seat before reversing the inward bayonet track', () => {
  const fullTravel = assembly.dimensions.totalAvailableTravelMm;
  const totalLock = assembly.dimensions.floors * assembly.options.lockRotationDeg;
  const halfway = createFoldableKinematicPose(assembly, 0, 0, 0, {
    s: 0, G: 0, asentado: true, liberarAsiento: 50,
  });
  assert.equal(halfway.mechanism.liftMm, fullTravel);
  assert.ok(halfway.joints.every((joint) => joint.phase === 'releasing-seat'));
  assert.ok(halfway.joints.every((joint) => joint.lockRotationDeg === -45));
  assert.ok(halfway.joints.every((joint) => Math.abs(joint.seatDropMm - 1.2) < 1e-9));
  const released = createFoldableKinematicPose(assembly, 0, 100, 0, {
    s: fullTravel, G: totalLock, asentado: true, liberarAsiento: 100,
  });
  assert.ok(released.joints.every((joint) => joint.seatDropMm === 0));
  assert.equal(released.mechanism.liftMm, fullTravel);
});


test('Antena retains reinforced stop stock and reports its positive inward-track locking end', () => {
  assert.ok(assembly.dimensions.bayonetStopDesign.stopBackingWallMm >= 0.8);
  assert.ok(assembly.dimensions.joints.every((joint) => joint.bayonetStopDesign.lockingStopAngleDeg === 45));
  assert.ok(assembly.parts.filter((part) => part.group === 'tube').every((part) =>
    part.metadata.bayonetGroove?.mechanicalStops?.physical === true
    && part.metadata.bayonetGroove.remainingStopWallMm >= 0.8,
  ));
});

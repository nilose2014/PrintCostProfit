import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FOLDABLE_DEFAULTS,
  buildFoldableAccordionAssembly,
  createFoldableKinematicPose,
  transformFoldableMesh,
} from '../../src/foldable/index.mjs';
import { loadManifoldRuntime } from '../../src/geometry/manifold-runtime.mjs';

const runtime = await loadManifoldRuntime();
const assembly = buildFoldableAccordionAssembly({
  ...FOLDABLE_DEFAULTS,
  model: 'acordeon',
}, { manifoldRuntime: runtime });

function near(actual, expected, tolerance = 1e-8) {
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} should be within ${tolerance} of ${expected}`);
}

test('Acordeón lateral starts folded with all tray hinges at their own vertical pivots', () => {
  const pose = createFoldableKinematicPose(assembly, 0, 0, 0, { G: 0 });
  assert.equal(pose.architecture, 'acordeon');
  assert.equal(pose.direction, 'folded');
  assert.equal(pose.transforms['accordion-spine-base'], undefined);
  for (const tray of assembly.parts.filter((part) => part.group === 'accordion-tray')) {
    const transform = pose.transforms[tray.id];
    assert.ok(transform, `${tray.id} must have a hinge transform`);
    assert.deepEqual(transform.pivot, tray.metadata.hingePivot);
    assert.deepEqual(transform.axis, [0, 0, 1]);
    near(transform.angle, 0);
    assert.deepEqual(transform.translation, [0, 0, 0]);
  }
  assert.equal(pose.transforms['accordion-carry-handle'].angle, 0);
  for (const child of assembly.parts.filter((part) => ['accordion-divider', 'accordion-label', 'accordion-lid'].includes(part.group))) {
    assert.ok(pose.transforms[child.id], `${child.id} must follow its tray`);
    assert.deepEqual(pose.transforms[child.id].pivot, child.metadata.hingePivot);
  }
});

test('Acordeón lateral opens trays in a cascade while the carry handle remains raised', () => {
  const pose = createFoldableKinematicPose(assembly, 100, 0, 0, { G: 0 });
  assert.equal(pose.direction, 'deployed');
  const trayJoints = pose.joints.filter((joint) => joint.type === 'side-hinge-revolute');
  assert.equal(trayJoints.length, 4);
  assert.deepEqual(trayJoints.map((joint) => joint.side), ['left', 'right', 'left', 'right']);
  assert.deepEqual(trayJoints.map((joint) => Math.round(joint.angleDeg)), [62, -62, 62, -62]);
  assert.ok(trayJoints.every((joint) => joint.followerCount === 2), 'each tray uses a paired follower track');
  for (const child of assembly.parts.filter((part) => ['accordion-divider', 'accordion-label', 'accordion-lid'].includes(part.group))) {
    const trayTransform = pose.transforms[`accordion-tray-${child.metadata.floor}`];
    const childTransform = pose.transforms[child.id];
    assert.deepEqual(childTransform.pivot, trayTransform.pivot, `${child.id} shares its tray pivot`);
    near(childTransform.angle, trayTransform.angle);
  }
  assert.equal(pose.mechanism.handleFolded, false);
  assert.equal(pose.mechanism.carryHandleFolded, false);
  near(pose.mechanism.handleFoldRotationDeg, 0);
  near(pose.transforms['accordion-carry-handle'].angle, 0);
  for (const joint of trayJoints) {
    const transform = pose.transforms[joint.partId];
    assert.deepEqual(transform.translation, [0, 0, 0]);
    assert.ok(Math.abs(transform.angle) > 0.5);
  }
});

test('Acordeón carry handle folds only when trays are fully closed', () => {
  const closed = createFoldableKinematicPose(assembly, 0, 0, 0, { G: 90 });
  assert.equal(closed.mechanism.handleFolded, true);
  near(closed.mechanism.handleFoldRotationDeg, 90);
  near(closed.transforms['accordion-carry-handle'].angle, Math.PI / 2);
  assert.equal(closed.mechanism.handleFoldInterlocked, false);

  const openRequest = createFoldableKinematicPose(assembly, 100, 0, 0, { G: 90 });
  assert.equal(openRequest.mechanism.handleFolded, false);
  assert.equal(openRequest.mechanism.handleFoldInterlocked, true);
  near(openRequest.transforms['accordion-carry-handle'].angle, 0);
});

test('Acordeón lateral opens from the lowest tray upwards and folds in reverse order', () => {
  const early = createFoldableKinematicPose(assembly, 15, 0, 0, { G: 0 });
  const earlyJoints = early.joints.filter((joint) => joint.type === 'side-hinge-revolute');
  assert.ok(earlyJoints[0].progress > 0);
  assert.equal(earlyJoints[earlyJoints.length - 1].progress, 0);
  const nearlyClosed = createFoldableKinematicPose(assembly, 85, 0, 0, { G: 0 });
  const lateJoints = nearlyClosed.joints.filter((joint) => joint.type === 'side-hinge-revolute');
  assert.ok(lateJoints[lateJoints.length - 1].progress > 0);
  assert.ok(lateJoints[0].progress >= lateJoints[lateJoints.length - 1].progress);
  const handleRaised = createFoldableKinematicPose(assembly, 0, 0, 0, { G: 0 });
  assert.equal(handleRaised.mechanism.handleFolded, false);
});

test('Acordeón lateral kinematic transforms never alter the source manufacturing mesh', () => {
  const part = assembly.parts.find((entry) => entry.id === 'accordion-tray-1');
  const pose = createFoldableKinematicPose(assembly, 100, 0, 0, { G: 90 });
  const moved = transformFoldableMesh(part.mesh, pose.transforms[part.id]);
  assert.equal(moved.tri, part.mesh.tri);
  assert.equal(moved.vert.length, part.mesh.vert.length);
  assert.deepEqual(moved.tri, part.mesh.tri);
  assert.equal(part.audit.closed, true);
});

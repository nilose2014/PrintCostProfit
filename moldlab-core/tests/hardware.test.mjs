import test from 'node:test';
import assert from 'node:assert/strict';
import { loadManifoldRuntime, describeSolid } from '../src/geometry/manifold-runtime.mjs';
import { buildScrewBoss, buildThreadedStud, buildThreadedBoss, buildHingeAssembly } from '../src/hardware/parametric-components.mjs';

let runtime;
test('creates a valid external helical M3-like thread', async () => {
  runtime ??= await loadManifoldRuntime();
  const stud = buildThreadedStud(runtime, { majorDiameter: 3, pitch: 0.5, length: 8, depth: 0.3 });
  try {
    const detail = describeSolid(stud.solid);
    assert.equal(detail.status, 'NoError');
    assert.ok(detail.triangles > 1000);
    assert.ok(Math.abs(stud.metadata.turns - 16) < 1e-9);
    assert.ok(detail.boundsMm.max[2] - detail.boundsMm.min[2] >= 8);
  } finally { stud.solid.delete(); }
});

test('creates a female helical boss with a real thread groove', async () => {
  runtime ??= await loadManifoldRuntime();
  const boss = buildThreadedBoss(runtime, { outerDiameter: 7, height: 6, nominalDiameter: 3, pitch: 0.5, threadDepth: 0.3 });
  try {
    assert.equal(boss.solid.status(), 'NoError');
    assert.ok(boss.solid.volume() > 0);
    assert.equal(boss.metadata.threadTurns, 12);
    assert.ok(boss.metadata.minorDiameterMm < boss.metadata.nominalDiameterMm);
  } finally { boss.solid.delete(); }
});

test('creates a through-bored countersunk screw boss', async () => {
  runtime ??= await loadManifoldRuntime();
  const boss = buildScrewBoss(runtime, { outerDiameter: 8, height: 6, screwDiameter: 3.2 });
  try {
    assert.equal(boss.solid.status(), 'NoError');
    assert.ok(boss.solid.volume() > 0);
  } finally { boss.solid.delete(); }
});

test('creates an interleaved five-knuckle hinge with a separate pin', async () => {
  runtime ??= await loadManifoldRuntime();
  const hinge = buildHingeAssembly(runtime, { axisLength: 30, outerDiameter: 8, pinDiameter: 3, knuckleCount: 5 });
  try {
    assert.equal(hinge.sideA.status(), 'NoError');
    assert.equal(hinge.sideB.status(), 'NoError');
    assert.equal(hinge.pin.status(), 'NoError');
    assert.equal(hinge.metadata.knuckleCount, 5);
    assert.ok(hinge.sideA.volume() > hinge.sideB.volume());
    const pinBounds = hinge.pin.boundingBox();
    assert.ok(Math.abs(pinBounds.min[0] + 1.5) < 0.01);
    assert.ok(Math.abs(pinBounds.max[0] - 1.5) < 0.01);
    assert.ok(Math.abs(pinBounds.min[1] + 15) < 0.01);
  } finally { hinge.dispose(); }
});

test('rejects a hinge whose pin leaves insufficient barrel wall', async () => {
  runtime ??= await loadManifoldRuntime();
  assert.throws(() => buildHingeAssembly(runtime, { outerDiameter: 5, pinDiameter: 3.8, clearance: 0.5 }), /wall around the pin/i);
});

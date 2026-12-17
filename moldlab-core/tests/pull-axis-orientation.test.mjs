import test from 'node:test';
import assert from 'node:assert/strict';
import { loadManifoldRuntime, describeSolid } from '../src/geometry/manifold-runtime.mjs';
import { applyPhysicalPullAxisOrientation, transformSolidForPullAxis, pullAxisRotation } from '../src/geometry/pull-axis-orientation.mjs';

let runtime;
const boundsSize = (solid) => {
  const box = solid.boundingBox();
  return box.max.map((value, axis) => value - box.min[axis]);
};

test('physical pull-axis orientation maps each of the six source axes to +Z and rests all groups at Z=0', async () => {
  runtime ??= await loadManifoldRuntime();
  const cases = [
    ['x+', [3, 20, 10]],
    ['x-', [3, 20, 10]],
    ['y+', [10, 3, 20]],
    ['y-', [10, 3, 20]],
    ['z+', [10, 20, 3]],
    ['z-', [10, 20, 3]],
  ];
  for (const [axis, expectedSize] of cases) {
    const originalMale = runtime.Manifold.cube([10, 20, 30], true);
    const originalFrame = runtime.Manifold.cube([10, 20, 4], true);
    const originalComponent = runtime.Manifold.cube([4, 8, 12], true);
    const originalFemale = runtime.Manifold.cube([10, 20, 30], true);
    const originalFormed = runtime.Manifold.cube([10, 20, 3], true);
    const original = [originalMale, originalFrame, originalComponent, originalFemale, originalFormed];
    const mould = {
      male: { solid: originalMale },
      maleFrame: { solid: originalFrame },
      multicolorComponents: [{ solid: originalComponent, id: 'region-a', name: 'Region A', color: '#ff0000', channel: 0 }],
      female: { solid: originalFemale },
      loosePinsSolid: null,
      project: { metadata: {} },
      metadata: {},
      dispose() { for (const solid of original) try { solid.delete(); } catch {} },
    };
    const formedModel = {
      bodies: [{ id: 'formed', name: 'Formed', color: '#ffffff', channel: 0, solid: originalFormed }],
      summary: [],
      dispose() { for (const body of this.bodies) try { body.solid.delete(); } catch {} },
    };
    const ownership = applyPhysicalPullAxisOrientation(mould, formedModel, axis);
    try {
      assert.equal(mould.pullAxisOrientation.sourceAxis, axis);
      assert.equal(mould.metadata.pullAxisOrientation.sourceAxis, axis);
      assert.equal(mould.metadata.pullAxisOrientation.targetAxis, 'z+');
      assert.ok(Math.abs(mould.male.solid.boundingBox().min[2]) < 1e-5, `${axis} male tooling bed contact`);
      assert.ok(Math.abs(mould.female.solid.boundingBox().min[2]) < 1e-5, `${axis} female tooling bed contact`);
      assert.ok(Math.abs(formedModel.bodies[0].solid.boundingBox().min[2]) < 1e-5, `${axis} formed body bed contact`);
      const actual = boundsSize(formedModel.bodies[0].solid);
      expectedSize.forEach((value, index) => assert.ok(Math.abs(actual[index] - value) < 1e-4, `${axis} dimension ${index}: ${actual[index]} vs ${value}`));
      assert.ok(Math.abs(describeSolid(mould.male.solid).volumeMm3 - 6000) < 1e-4);
    } finally {
      ownership.dispose();
    }
  }
});


test('3MF modifier solids reuse the formed-part rotation and shared bed offset', async () => {
  runtime ??= await loadManifoldRuntime();
  const source = runtime.Manifold.cube([10, 20, 3], true);
  const modifier = runtime.Manifold.cube([10, 20, 30], true);
  let oriented = null;
  try {
    const rotationDegrees = pullAxisRotation('x+');
    const sourceRotated = source.rotate(rotationDegrees);
    const formedGroupZOffsetMm = -sourceRotated.boundingBox().min[2];
    sourceRotated.delete();
    oriented = transformSolidForPullAxis(modifier, { rotationDegrees, formedGroupZOffsetMm });
    assert.ok(Math.abs(oriented.boundingBox().min[2]) < 1e-5);
    assert.ok(Math.abs(oriented.boundingBox().max[2] - 10) < 1e-5);
    assert.ok(Math.abs(oriented.volume() - modifier.volume()) < 1e-5);
  } finally {
    oriented?.delete();
    source.delete();
    modifier.delete();
  }
});

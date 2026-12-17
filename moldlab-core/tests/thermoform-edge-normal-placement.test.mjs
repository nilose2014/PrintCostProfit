import test from 'node:test';
import assert from 'node:assert/strict';
import { loadManifoldRuntime } from '../src/geometry/manifold-runtime.mjs';
import { buildThermoformHinge } from '../src/hardware/thermoform-hinge.mjs';
import { buildThermoformNeck } from '../src/hardware/thermoform-neck.mjs';

let runtime;
const boundsCentre = (bounds) => bounds.min.map((value, index) => (value + bounds.max[index]) / 2);
const dot2 = (a, b) => a[0] * b[0] + a[1] * b[1];
const frames = [
  { n: [0, 1], t: [1, 0] },
  { n: [1, 0], t: [0, -1] },
  { n: [0, -1], t: [-1, 0] },
  { n: [-1, 0], t: [0, 1] },
];

async function compareContourWindings(builder, accessory, roleSelector) {
  runtime ??= await loadManifoldRuntime();
  for (const { n, t } of frames) {
    const base = { p: [7, -3], t, n };
    const reversed = { p: [7, -3], t: [-t[0], -t[1]], n };
    const first = builder(runtime, { ...accessory, frame: base });
    const second = builder(runtime, { ...accessory, frame: reversed });
    try {
      const selectedA = first.filter(roleSelector);
      const selectedB = second.filter(roleSelector);
      assert.equal(selectedA.length, selectedB.length);
      for (let index = 0; index < selectedA.length; index += 1) {
        const boundsA = selectedA[index].metadata.boundsMm;
        const boundsB = selectedB[index].metadata.boundsMm;
        assert.deepEqual(boundsA, boundsB, 'reversing contour tangent must not rotate hardware through the sheet');
        const centre = boundsCentre(boundsA);
        assert.ok(dot2([centre[0] - base.p[0], centre[1] - base.p[1]], n) > 0.25,
          `${selectedA[index].role} must project outwards along the sampled normal`);
      }
    } finally {
      // Builders return plain mesh arrays, not live Manifold solids.
    }
  }
}

test('native hinge knuckle and removable parts always follow the outward edge normal', async () => {
  await compareContourWindings(
    buildThermoformHinge,
    { id: 'hinge-edge-normal', tipo: 'bisagra', giro: 0, largo: 18 },
    (part) => ['hinge', 'hinge-pin', 'hinge-coupler'].includes(part.role),
  );
});

test('native split neck, inboard thread-relieved foot, rear half and cap follow the edge frame', async () => {
  runtime ??= await loadManifoldRuntime();
  for (const { n, t } of frames) {
    const base = { p: [7, -3], t, n };
    const reversed = { p: [7, -3], t: [-t[0], -t[1]], n };
    const build = (frame) => buildThermoformNeck(runtime,
      { id: 'neck-edge-normal', tipo: 'cuello', giro: 0, afuera: 2, frame }, { includeRear: true });
    const first = build(base), second = build(reversed);
    try {
      for (const role of ['neck-front', 'neck-foot', 'neck-rear', 'neck-cap']) {
        const a = first.find((part) => part.role === role);
        const b = second.find((part) => part.role === role);
        assert.ok(a && b, `missing ${role}`);
        assert.deepEqual(a.metadata.boundsMm, b.metadata.boundsMm, `${role} must not flip when contour winding reverses`);
        if (role === 'neck-foot') {
          assert.ok(a.metadata.footMaximumMeasuredOutsideProjectionMm <= -0.05,
            'thread-relieved continuation foot must remain on the inboard side of the rim');
          assert.equal(a.metadata.threadClearanceVerified, true, 'the foot must preserve full axial thread clearance');
        } else {
          const centre = boundsCentre(a.metadata.boundsMm);
          assert.ok(dot2([centre[0] - base.p[0], centre[1] - base.p[1]], n) > 0.25,
            `${role} must project outwards along the sampled normal`);
        }
      }
    } finally { /* parts are detached mesh records */ }
  }
});

test('hinge foot rests on the build plate and stays outside the contour', async () => {
  runtime ??= await loadManifoldRuntime();
  const parts = buildThermoformHinge(runtime, {
    id: 'hinge-configured-embed', tipo: 'bisagra', giro: 0, largo: 18,
    mountingDropBelowBaseMm: 3.25, frame: { p: [0, 0], t: [1, 0], n: [0, 1] },
  });
  const hinge = parts.find((part) => part.role === 'hinge');
  assert.equal(hinge.metadata.mountingDropBelowBaseMm, 0);
  assert.ok(hinge.metadata.boundsMm.min[2] >= -1e-4, 'hinge foot must not extend below the build plate');
  assert.ok(hinge.metadata.minimumMeasuredOutsideProjectionMm < 0, 'hinge foot keeps its controlled overlap with the outer rim');
  assert.equal(hinge.metadata.edgeEmbedMm, undefined);
  assert.equal(hinge.metadata.sheetOverlapMm, undefined);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { loadManifoldRuntime } from '../src/geometry/manifold-runtime.mjs';
import {
  buildThermoformGrapaClip,
  createThermoformGrapaClipProfile,
  resolveThermoformGrapaClipDimensions,
} from '../src/hardware/thermoform-grapa-clip.mjs';

const area = (ring) => ring.reduce((sum, point, index) => {
  const next = ring[(index + 1) % ring.length];
  return sum + point[0] * next[1] - next[0] * point[1];
}, 0) / 2;

function boundsOfSolid(solid) {
  const bounds = solid.boundingBox();
  return bounds.max.map((value, index) => Number((value - bounds.min[index]).toFixed(4)));
}

test('PCP grapa fit scales the clip body and D-seat together from the 3 mm reference', () => {
  for (const [base, scale] of [[1.5, 0.5], [3, 1], [4.5, 1.5]]) {
    const dimensions = resolveThermoformGrapaClipDimensions({ baseThicknessMm: base, profileHeightPerLaminateMm: 3.4 });
    assert.equal(dimensions.baseScale, scale);
    assert.equal(dimensions.meshSeatWidthMm, Number((11.1544 * scale).toFixed(4)));
    assert.equal(dimensions.meshSeatDepthMm, Number((6.0098 * scale).toFixed(4)));
    assert.equal(dimensions.clipLengthMm, Number((5 * scale).toFixed(4)));
    assert.equal(dimensions.wallMm, Number((1.05 * scale).toFixed(4)));
    assert.equal(dimensions.mouthOpeningMm, Number((1.2 * scale).toFixed(4)));
    assert.equal(dimensions.outerWebMm, Number((1.9901 * scale).toFixed(4)));
    assert.equal(dimensions.clipDepthMm, Number((5.9298 * scale).toFixed(4)));
    assert.equal(dimensions.innerChannelHeightMm, 7.1);
    assert.ok(dimensions.clipOuterHeightMm > dimensions.innerChannelHeightMm);
    assert.ok(dimensions.mouthOpeningMm < dimensions.innerChannelHeightMm);
  }
});

test('PCP grapa C profile is generated from a rounded perimeter, a hollow channel and a narrower axial throat', () => {
  const dimensions = resolveThermoformGrapaClipDimensions({ baseThicknessMm: 3, profileHeightPerLaminateMm: 3.4 });
  const profile = createThermoformGrapaClipProfile(dimensions);
  assert.ok(profile.outer.length >= 24);
  assert.ok(profile.cavity.length >= 16);
  assert.ok(profile.throat.length >= 12);
  assert.ok(area(profile.outer) > 0);
  assert.ok(area(profile.cavity) > 0);
  assert.ok(area(profile.throat) > 0);
  const maxOuterX = Math.max(...profile.outer.map(([x]) => x));
  const minThroatX = Math.min(...profile.throat.map(([x]) => x));
  assert.ok(minThroatX < maxOuterX, 'the entry throat overlaps the inner cavity and opens through the outside wall');
  assert.equal(profile.winding, 'counter-clockwise');
});

test('Manifold builds printable grapas for thin, reference and thick bases with the computed dimensions', async () => {
  const runtime = await loadManifoldRuntime();
  for (const baseThicknessMm of [1.5, 3, 4.5]) {
    const built = buildThermoformGrapaClip(runtime, { baseThicknessMm, profileHeightPerLaminateMm: 3.4 });
    try {
      for (const solid of [built.assemblySolid, built.printSolid]) {
        assert.equal(solid.status(), 'NoError');
        assert.ok(solid.volume() > 0);
      }
      const printBounds = boundsOfSolid(built.printSolid);
      assert.deepEqual(printBounds, [built.dimensions.clipDepthMm, built.dimensions.clipOuterHeightMm, built.dimensions.clipLengthMm]);
      const boxVolume = printBounds.reduce((product, value) => product * value, 1);
      assert.ok(built.printSolid.volume() < boxVolume * 0.7, 'the C-channel has a real open hollow section');
    } finally {
      built.assemblySolid.delete();
      built.printSolid.delete();
    }
  }
});

test('catalogue grapa contains no fixed external profile or foreign project attribution', async () => {
  const source = await readFile(new URL('../src/hardware/accessory-catalogue-grapa.mjs', import.meta.url), 'utf8');
  assert.match(source, /buildThermoformGrapaClip/);
  assert.match(source, /export function buildGrapaC/);
  assert.match(source, /export function buildGrapa\(/);
  assert.match(source, /pcp-authored-parametric-c-channel-v1/);
  assert.doesNotMatch(source, new RegExp('HINGE_PIN_REFERENCE_PROFILE|' + 'Snowman_' + 'Classic|reference Hinge pin', 'i'));
  assert.doesNotMatch(source, /\[-3\.000000, -3\.400000\]/);
});

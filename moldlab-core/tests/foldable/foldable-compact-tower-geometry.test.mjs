import test from 'node:test';
import assert from 'node:assert/strict';
import { loadManifoldRuntime } from '../../src/geometry/manifold-runtime.mjs';
import { buildFoldableCompactTower, layoutFoldablePartsForPrint } from '../../src/foldable/foldable-geometry.mjs';
import { meshToBinaryStl } from '../../src/export/stl-mesh.mjs';

const runtime = await loadManifoldRuntime();
const assembly = buildFoldableCompactTower({}, { manifoldRuntime: runtime });

function near(actual, expected, tolerance = 1e-5) {
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} should be within ${tolerance} of ${expected}`);
}

test('Compacto emits a native central tower, not the Apilado tube-and-stop-ring architecture', () => {
  assert.equal(assembly.model, 'compacto');
  assert.equal('sourceModel' in assembly, false);
  assert.equal(assembly.summary.partCount, 12);
  assert.equal(assembly.parts.filter((part) => part.group === 'tube').length, 3);
  assert.equal(assembly.parts.filter((part) => part.group === 'tube-lock-pin').length, 6);
  assert.equal(assembly.parts.filter((part) => part.group === 'tube-guide').length, 0);
  assert.equal(assembly.parts.some((part) => part.group === 'lid'), false);
  assert.equal(assembly.parts.some((part) => part.id.includes('stop-ring')), false);
});

test('Compacto tube shells use the calculated radial fit and hexagonal support datums', () => {
  const base = assembly.parts.find((part) => part.id === 'compact-base-fixed-tube');
  assert.equal(base.metadata.fixedTubeIntegrated, true);
  near(base.metadata.fixedTubeInnerRadiusMm, 5);
  near(base.metadata.fixedTubeOuterRadiusMm, 7);
  near(base.metadata.fixedTubeClosedBottomMm, 0.6);
  const tubes = assembly.parts.filter((part) => part.group === 'tube');
  assert.deepEqual(tubes.map((part) => [Number(part.metadata.innerRadiusMm.toFixed(1)), Number(part.metadata.outerRadiusMm.toFixed(1)), part.metadata.baseZMm, part.metadata.topZMm]), [
    [7.3, 9.3, 0, 70], [9.6, 11.6, 8, 70], [11.9, 13.9, 16, 77],
  ]);
  assert.deepEqual(tubes.map((part) => Number(part.metadata.hexFootAcrossFlatsMm.toFixed(1))), [23.2, 27.8, 32.4]);
  assert.ok(tubes.every((part) => part.metadata.nestsOutsidePreviousTube));
});

test('Compacto fixed tube keeps the configured closed floor above the square base', () => {
  const basePart = assembly.parts.find((part) => part.id === 'compact-base-fixed-tube');
  const solid = runtime.Manifold.ofMesh({ numProp: 3, vertProperties: basePart.mesh.vert, triVerts: basePart.mesh.tri });
  const probe = runtime.Manifold.cylinder(0.3, 1, 1, 32).translate([0, 0, 0.15]);
  const occupied = solid.intersect(probe);
  try {
    near(occupied.volume(), probe.volume(), 1e-4);
  } finally {
    occupied.delete(); probe.delete(); solid.delete();
  }
});

test('Compacto channels are cut into the fixed tube and each preceding floor sleeve', () => {
  const base = assembly.parts.find((part) => part.id === 'compact-base-fixed-tube');
  const tubes = assembly.parts.filter((part) => part.group === 'tube');
  const grooves = [base.metadata.bayonetGroove, ...tubes.map((part) => part.metadata.bayonetGroove).filter(Boolean)];
  assert.equal(grooves.length, 3);
  assert.deepEqual(grooves.map((groove) => groove.jointIndex), [1, 2, 3]);
  assert.ok(grooves.every((groove) => groove.path === 'vertical-lift-quarter-turn-down-seat'));
  assert.ok(grooves.every((groove) => groove.channelDepthMm === 1.2 && groove.seatDropMm === 2.4));
  near(grooves[0].axialStartMm, 1.4);
  near(grooves[1].axialStartMm, 9.4);
});

test('Compacto final tube and top knob share the Y-axis transverse pin datum', () => {
  const lastTube = assembly.parts.find((part) => part.id === 'compact-tube-3');
  const knob = assembly.parts.find((part) => part.id === 'compact-knob');
  const pin = assembly.parts.find((part) => part.id === 'compact-knob-pin');
  near(lastTube.metadata.topKnobPinHoleZLocalMm, 57.5);
  assert.equal(lastTube.metadata.topKnobPinHoleAxis, 'Y');
  near(knob.metadata.pinHoleZMm, 73.5);
  assert.equal(knob.metadata.pinHoleAxis, 'Y');
  assert.equal(pin.metadata.axis, 'Y');
  assert.ok(pin.bounds.depth > 30 && pin.bounds.width < 5);
});

test('Compacto pins align with the stage bores and remain a pair on every joint', () => {
  const pins = assembly.parts.filter((part) => part.group === 'tube-lock-pin');
  assert.equal(pins.length, 6);
  for (let floor = 1; floor <= 3; floor += 1) {
    const pair = pins.filter((part) => part.metadata.joint === floor);
    assert.equal(pair.length, 2);
    assert.ok(pair.every((part) => part.metadata.opposedPair));
    near(pair[0].metadata.centreZMm, [0, 8, 16][floor - 1] + 4);
    near(pair[1].metadata.centreZMm, pair[0].metadata.centreZMm);
    assert.ok(pair.every((part) => part.audit.closed && part.audit.signedVolumeMm3 > 0));
  }
});

test('all Compacto tower manufacturing solids are closed, positive-volume Manifold outputs', () => {
  for (const part of assembly.parts) {
    assert.equal(part.audit.closed, true, `${part.id} is closed`);
    assert.equal(part.audit.boundaryEdges, 0, `${part.id} has no open edges`);
    assert.equal(part.audit.nonManifoldEdges, 0, `${part.id} has no non-manifold edges`);
    assert.ok(part.audit.signedVolumeMm3 > 0, `${part.id} has positive volume`);
    assert.ok(part.mesh.vert.length > 0 && part.mesh.tri.length > 0);
  }
});

test('Compacto knob fits over the last tube and its transverse pin crosses the sleeve', () => {
  const lastTube = assembly.parts.find((part) => part.id === 'compact-tube-3');
  const knob = assembly.parts.find((part) => part.id === 'compact-knob');
  const pin = assembly.parts.find((part) => part.id === 'compact-knob-pin');
  near(knob.metadata.boreDiameterMm / 2 - lastTube.metadata.outerRadiusMm, 0.3);
  near(knob.metadata.pinHoleZMm, 73.5);
  near(pin.metadata.centreZMm, knob.metadata.pinHoleZMm);
  assert.equal(knob.metadata.pinHoleAxis, 'Y');
  assert.equal(pin.metadata.axis, 'Y');
  assert.ok(pin.bounds.depth > knob.metadata.boreDiameterMm);
  assert.ok(pin.bounds.width < 5);
});

test('Compacto tower builder refuses to silently produce printable geometry without Manifold boolean cuts', () => {
  assert.throws(() => buildFoldableCompactTower({}), /necesita el motor Manifold/);
});


test('Compacto tower core fits the safety-inset 240 mm plate and every placed mesh serializes to STL', () => {
  const layout = layoutFoldablePartsForPrint(assembly, 240, 10, 240);
  assert.equal(layout.plateCount, 1);
  assert.equal(layout.placements.length, assembly.parts.length);
  assert.equal(layout.warnings.length, 0);
  assert.ok(layout.placements.every((item) => item.fits && item.plateIndex === 0));
  for (const item of layout.placements) {
    const stl = meshToBinaryStl(item.mesh, `MoldLab Compacto · ${item.part.name}`);
    assert.ok(stl.length > 84, `${item.part.id} has a binary STL payload`);
    assert.equal(new DataView(stl.buffer, stl.byteOffset, stl.byteLength).getUint32(80, true), item.mesh.tri.length / 3);
  }
});

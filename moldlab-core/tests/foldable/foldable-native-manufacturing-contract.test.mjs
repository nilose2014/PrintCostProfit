import test from 'node:test';
import assert from 'node:assert/strict';
import { FOLDABLE_DEFAULTS, resolveFoldableDimensions } from '../../src/foldable/foldable-options.mjs';
import { buildFoldableAssembly as buildFoldableAssemblyCore, inspectFoldableMesh } from '../../src/foldable/foldable-geometry.mjs';
import { buildFoldableAssemblyWithRuntime as buildFoldableAssembly } from './foldable-test-runtime.mjs';

let runtimePromise;
const runtime = () => (runtimePromise ??= import('../../src/geometry/manifold-runtime.mjs').then(({ loadManifoldRuntime }) => loadManifoldRuntime()));

const near = (actual, expected, tolerance = 1e-6) => assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} should be within ${tolerance} of ${expected}`);

test('MoldLab Apilado dimensions satisfy the telescopic manufacturing contract', () => {
  const dimensions = resolveFoldableDimensions(FOLDABLE_DEFAULTS);
  const sections = dimensions.tubeSections;
  assert.equal(sections.length, FOLDABLE_DEFAULTS.floors);
  assert.equal(dimensions.floorBaseZsMm.length, FOLDABLE_DEFAULTS.floors);
  assert.ok(dimensions.maxTelescopicTravelMm > 0);
  assert.ok(dimensions.maxDeployedHeightMm > dimensions.totalHeightMm);
  assert.ok(dimensions.maxDeployedHeightMm - dimensions.totalHeightMm >= dimensions.maxTelescopicTravelMm - 1e-6);
  for (let index = 0; index < sections.length; index += 1) {
    const section = sections[index];
    assert.ok(section.innerRadiusMm > 0);
    assert.ok(section.outerRadiusMm > section.innerRadiusMm);
    near(section.outerRadiusMm - section.innerRadiusMm, FOLDABLE_DEFAULTS.tubeWallMm);
    assert.ok(section.topZMm > section.baseZMm);
    assert.ok(section.lengthMm > 0);
    if (index > 0) {
      near(section.innerRadiusMm - sections[index - 1].outerRadiusMm, FOLDABLE_DEFAULTS.tubeClearanceMm);
      assert.ok(section.footBaseZMm >= section.baseZMm);
    }
  }
  for (let index = 1; index < dimensions.floorBaseZsMm.length; index += 1) {
    assert.ok(dimensions.floorBaseZsMm[index] > dimensions.floorBaseZsMm[index - 1]);
  }
  assert.ok(dimensions.lidRoofTopZMm > dimensions.lidSeatZMm);
  assert.ok(dimensions.centralRodTipZMm > dimensions.centralRodHoleZMm);
});

test('MoldLab Manifold parts contain native bayonet grooves, opposed pins, lid fasteners and side-latch closure', async () => {
  const wasm = await runtime();
  const assembly = buildFoldableAssembly(FOLDABLE_DEFAULTS, { manifoldRuntime: wasm });
  const part = (id) => {
    const found = assembly.parts.find((candidate) => candidate.id === id);
    assert.ok(found, `missing native part ${id}`);
    return found;
  };

  const base = part('base');
  assert.equal(base.metadata.centralRodHeadSeat.shape, 'D-pocket');
  assert.equal(base.metadata.centralRodHeadSeat.booleanCut, true);
  assert.equal(base.metadata.fixedTubeBayonetGroove.channelDepthMm, 1.2);
  assert.equal(base.metadata.fixedTubeBayonetGroove.seatDropMm, 2.4);

  for (const [id, jointIndex] of [['tube-1', 2], ['tube-2', 3]]) {
    const tube = part(id);
    assert.equal(tube.metadata.bayonetGroove.jointIndex, jointIndex);
    assert.equal(tube.metadata.bayonetGroove.channelDepthMm, 1.2);
    assert.equal(tube.metadata.solidValidation, 'NoError');
  }
  assert.equal(part('tube-3').metadata.bayonetGroove, null);
  assert.equal(assembly.parts.filter((candidate) => candidate.id.startsWith('tube-lock-pin-')).length, 6);
  assert.equal(assembly.parts.filter((candidate) => candidate.metadata.opposedPair === true).length, 6);
  assert.equal(assembly.parts.some((candidate) => candidate.group === 'tube-guide'), false, 'native mode must not add the old exterior guide rails');

  const rod = part('central-rod');
  assert.equal(rod.metadata.upperRetainerSeat, 'radial-through-hole-in-fixed-rod');
  assert.equal(rod.metadata.retainerHoleDiameterMm, 4.2);
  assert.equal(rod.metadata.solidValidation, 'NoError');

  const lid = part('lid');
  assert.equal(Number(lid.metadata.roofTopZMm.toFixed(1)), 118.2);
  assert.equal(lid.metadata.lidTubePinCount, 2);
  assert.equal(lid.metadata.handleMountCount, 2);
  assert.equal(lid.metadata.handleHingeLayout, 'two-fixed-perforated-ears-two-through-pins');
  assert.equal(assembly.parts.filter((candidate) => candidate.id.startsWith('lid-tube-pin-')).length, 2);
  assert.equal(assembly.parts.filter((candidate) => candidate.id.startsWith('handle-pivot-pin-')).length, 2);

  const handle = part('handle');
  assert.deepEqual(handle.metadata.envelopeMm.map((value) => Number(value.toFixed(1))), [45, 48.8, 6]);
  assert.equal(handle.metadata.hingeEyeCount, 2);
  assert.equal(handle.metadata.hingeEyeBoreDiameterMm, 4.3);

  const cap = part('lid-closure-cap');
  assert.equal(cap.metadata.slotGeometry, 'moldlab-open-side-keyway');
  assert.equal(cap.metadata.retentionMechanism, 'integrated-half-round-latch-with-cam-shoulder');
  assert.equal(cap.metadata.rodHoleDiameterMm, 4.2);
  assert.equal(Number(cap.metadata.latchAxisZMm.toFixed(1)), 119.9);
  assert.equal(Number(cap.metadata.channelTopZMm.toFixed(1)), 124.2);
  assert.equal(Number(cap.metadata.roofOverRodMm.toFixed(1)), 1.2);
  assert.equal(Number(cap.metadata.latchFlatBaseZMm.toFixed(1)), 118.5);
  assert.ok(cap.metadata.latchShoulderDiameterMm > cap.metadata.latchStemDiameterMm);
  assert.equal(cap.metadata.mustBeWithdrawnBeforeOpening, true);

  const structural = assembly.parts.filter((candidate) => [
    'base', 'central-rod', 'tube-1', 'tube-2', 'tube-3', 'lid', 'handle', 'lid-closure-cap',
  ].includes(candidate.id) || candidate.id.startsWith('tube-lock-pin-') || candidate.id.startsWith('lid-tube-pin-') || candidate.id.startsWith('handle-pivot-pin-'));
  for (const candidate of structural) {
    const audit = inspectFoldableMesh(candidate.mesh);
    assert.equal(audit.closed, true, `${candidate.id} must be a closed printable solid`);
    assert.equal(audit.boundaryEdges, 0, `${candidate.id} has open edges`);
    assert.equal(audit.nonManifoldEdges, 0, `${candidate.id} has non-manifold edges`);
    assert.ok(audit.signedVolumeMm3 > 0, `${candidate.id} must have positive volume`);
  }
  for (const id of ['central-rod', 'tube-1', 'tube-2', 'tube-3', 'lid', 'handle', 'lid-closure-cap']) {
    const candidate = part(id);
    const validation = candidate.metadata.solidValidation || candidate.metadata.nativeSolidValidation;
    assert.equal(validation, 'NoError', `${id} must be accepted by Manifold`);
  }
});

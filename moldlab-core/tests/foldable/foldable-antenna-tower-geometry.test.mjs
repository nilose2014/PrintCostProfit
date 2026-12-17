import test from 'node:test';
import assert from 'node:assert/strict';
import { loadManifoldRuntime } from '../../src/geometry/manifold-runtime.mjs';
import {
  buildFoldableAntennaAssembly,
  layoutFoldablePartsForPrint,
  prepareFoldablePartForPrint,
} from '../../src/foldable/foldable-geometry.mjs';
import { normaliseFoldableOptions, validateFoldableOptions, serialiseFoldableProject, parseFoldableProject } from '../../src/foldable/foldable-options.mjs';
import { createFoldableProjectJson } from '../../src/foldable/foldable-export.mjs';
import { resolveFoldableArchitectureDimensions } from '../../src/foldable/foldable-model-architectures.mjs';

const runtime = await loadManifoldRuntime();
const assembly = buildFoldableAntennaAssembly({}, { manifoldRuntime: runtime });
const near = (actual, expected, tolerance = 1e-4) => assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} should be within ${tolerance} of ${expected}`);

test('Antena radial solver keeps every inward sleeve inside its predecessor with a uniform fit band', () => {
  const options = normaliseFoldableOptions({ model: 'antena' });
  assert.equal(validateFoldableOptions(options).valid, true);
  const dimensions = resolveFoldableArchitectureDimensions('antena', options);
  const stages = dimensions.tubeStages;
  assert.equal(stages.length, options.floors + 1);
  assert.equal(dimensions.joints.length, options.floors);
  for (let index = 0; index < stages.length; index += 1) {
    const stage = stages[index];
    near(stage.outerRadiusMm - stage.innerRadiusMm, options.tubeWallMm);
    assert.ok(stage.innerRadiusMm > 1.5);
    assert.ok(stage.lengthMm > 0);
    if (index > 0) {
      near(stages[index - 1].innerRadiusMm - stage.outerRadiusMm, options.tubeClearanceMm);
      near(stage.hexHeadAcrossFlatsMm, stages[index - 1].outerRadiusMm * 2);
    }
  }
});

test('Antena builds one fixed outer sleeve, inward-nesting inner tubes, paired pins and a transverse knob', () => {
  assert.equal(assembly.model, 'antena');
  assert.equal(assembly.parts.length, 12);
  assert.equal(assembly.summary.floorCount, 3);
  assert.equal(assembly.summary.telescopicTubeCount, 3);
  assert.equal(assembly.summary.opposedLockPinCount, 6);
  assert.equal(assembly.summary.petalCount, 0);
  assert.equal(assembly.summary.crownCount, 0);
  assert.equal(assembly.parts.filter((part) => part.group === 'tube').length, 3);
  assert.equal(assembly.parts.filter((part) => part.group === 'mechanism').length, 2); // first opposed pair is carried by the fixed sleeve
  const base = assembly.parts.find((part) => part.id === 'antenna-base-fixed-sleeve');
  assert.equal(base.metadata.fixedStage, true);
  near(base.metadata.fixedTubeOuterRadiusMm, 13.9);
  near(base.metadata.fixedTubeInnerRadiusMm, 11.9);
  near(base.metadata.fixedTubeClosedBottomMm, 0.6);
  near(base.metadata.outgoingPinHoleZMm, 66);
  const tubes = assembly.parts.filter((part) => part.group === 'tube');
  assert.deepEqual(tubes.map((part) => Number(part.metadata.outerRadiusMm.toFixed(1))), [11.6, 9.3, 7]);
  assert.deepEqual(tubes.map((part) => part.metadata.printOrientation), ['inverted-on-hex-head', 'inverted-on-hex-head', 'inverted-on-hex-head']);
  assert.deepEqual(tubes.map((part) => Number(part.metadata.hexHeadAcrossFlatsMm.toFixed(1))), [27.8, 23.2, 18.6]);
  assert.ok(tubes.every((part) => part.metadata.nestsInsidePreviousTube));
  const knobs = assembly.parts.filter((part) => part.group === 'knob');
  const knobPin = assembly.parts.find((part) => part.id === 'antenna-knob-pin');
  assert.equal(knobs.length, 1);
  assert.equal(knobs[0].metadata.pinHoleAxis, 'Y');
  assert.equal(knobPin.metadata.axis, 'Y');
  assert.ok(knobPin.bounds.depth > 18);
  assert.ok(knobPin.bounds.width < 5);
});

test('Antena each inner sleeve owns one recessed L-track with the correct lift, twist and retaining-seat dimensions', () => {
  const tubes = assembly.parts.filter((part) => part.group === 'tube');
  assert.equal(tubes.length, 3);
  for (const [index, tube] of tubes.entries()) {
    const groove = tube.metadata.bayonetGroove;
    assert.equal(groove.jointIndex, index + 1);
    assert.equal(groove.path, 'inner-sleeve-vertical-lift-quarter-turn-retaining-seat');
    near(groove.channelDepthMm, 1.2);
    near(groove.lockRotationDeg, 45);
    near(groove.seatDropMm, 2.4);
  }
  assert.ok(assembly.parts.filter((part) => part.group === 'mechanism').every((part) => part.metadata.retention.includes('outer-sleeve')));
});

test('all Antena manufacturing solids are closed positive-volume Manifold outputs', () => {
  for (const part of assembly.parts) {
    assert.equal(part.audit.closed, true, `${part.id} is closed`);
    assert.equal(part.audit.boundaryEdges, 0, `${part.id} has no boundary edges`);
    assert.equal(part.audit.nonManifoldEdges, 0, `${part.id} has no non-manifold edges`);
    assert.ok(part.audit.signedVolumeMm3 > 0, `${part.id} has positive volume`);
    assert.ok(part.mesh.vert.length > 0 && part.mesh.tri.length > 0);
  }
});

test('Antena moving tubes and knob are printed upside down on their hex head or knob face', () => {
  for (const part of assembly.parts.filter((item) => item.group === 'tube' || item.group === 'knob')) {
    const prepared = prepareFoldablePartForPrint(part);
    assert.equal(prepared.metadata.printOrientation, 'rotate-x-180-hex-head-on-bed');
    near(prepared.bounds.min[2], 0);
  }
  const base = prepareFoldablePartForPrint(assembly.parts.find((item) => item.group === 'base'));
  assert.equal(base.metadata.printOrientation, 'as-designed');
  near(base.bounds.min[2], 0);
});

test('Antena default core fits the safety inset U1 bed and every part is assigned once', () => {
  const layout = layoutFoldablePartsForPrint(assembly, 256, 10, 256);
  assert.equal(layout.plateCount, 1);
  assert.equal(layout.placements.length, assembly.parts.length);
  assert.equal(layout.warnings.length, 0);
  assert.ok(layout.placements.every((item) => item.fits && item.plateIndex === 0));
});

test('Antena floor counts from one to six produce strictly nested, finite tube stages', () => {
  for (const floors of [1, 2, 3, 4, 5, 6]) {
    const options = normaliseFoldableOptions({ model: 'antena', floors, baseSideMm: 100 });
    const dimensions = resolveFoldableArchitectureDimensions('antena', options);
    assert.equal(dimensions.tubeStages.length, floors + 1);
    assert.equal(dimensions.joints.length, floors);
    for (let index = 1; index < dimensions.tubeStages.length; index += 1) {
      assert.ok(dimensions.tubeStages[index].outerRadiusMm < dimensions.tubeStages[index - 1].innerRadiusMm);
      assert.ok(Number.isFinite(dimensions.tubeStages[index].lengthMm));
    }
  }
});


test('Antena JSON projects persist and restore the Antena radial architecture, not Apilado geometry', () => {
  const options = normaliseFoldableOptions({ model: 'antena' });
  const project = serialiseFoldableProject(options);
  const publicJson = JSON.parse(createFoldableProjectJson(assembly));
  assert.equal(publicJson.options.model, 'antena');
  assert.equal(publicJson.derived.model, 'antena');
  assert.equal(project.options.model, 'antena');
  assert.equal(project.derived.model, 'antena');
  assert.equal(project.derived.designFamily, 'telescopic-inward');
  assert.equal(project.derived.support, 'upper-hex-stop');
  assert.equal(project.derived.tubeStages[0].role, 'fixed');
  assert.ok(project.derived.tubeStages.slice(1).every((stage) => stage.role === 'moving'));
  const restored = parseFoldableProject(JSON.stringify(project));
  assert.equal(restored.valid, true);
  assert.equal(restored.options.model, 'antena');
});

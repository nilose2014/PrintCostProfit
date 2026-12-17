import test from 'node:test';
import assert from 'node:assert/strict';
import { FOLDABLE_DEFAULTS, resolveFoldableDimensions } from '../../src/foldable/foldable-options.mjs';
import { buildFoldableAssembly as buildFoldableAssemblyCore, inspectFoldableMesh } from '../../src/foldable/foldable-geometry.mjs';
import { resolveApiladoHingeDesign } from '../../src/foldable/foldable-apilado-hinge.mjs';
import { resolveApiladoCrownDesign } from '../../src/foldable/foldable-apilado-crown.mjs';
import { buildFoldableAssemblyWithRuntime as buildFoldableAssembly } from './foldable-test-runtime.mjs';

const near = (actual, expected, tolerance = 0.03) => {
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} should be within ${tolerance} of ${expected}`);
};

test('Apilado crown resolver gives the telescopic foot a full-height bearing ring', () => {
  const hinge = resolveApiladoHingeDesign(FOLDABLE_DEFAULTS, { petalHeightMm: 30 });
  const design = resolveApiladoCrownDesign(FOLDABLE_DEFAULTS, hinge, {
    footApothemMm: 11.6, footHeightMm: 8, drawerInnerRadiusMm: 16.04,
  });
  assert.equal(design.schema, 'moldlab.apilado-crown-design');
  near(design.topOffsetMm, 8);
  assert.ok(design.heightMm >= 6);
  assert.ok(design.radialWallMm >= 2.4);
  assert.ok(design.innerApothemMm > 11.6);
  assert.ok(design.outerApothemMm < 16.04);
  assert.equal(design.supportsHingeCarrier, true);
});

test('assembled Apilado crown and hinge pivots line up with the manufactured drawer attachment tabs', () => {
  const assembly = buildFoldableAssembly(FOLDABLE_DEFAULTS);
  const part = (id) => {
    const found = assembly.parts.find((candidate) => candidate.id === id);
    assert.ok(found, `missing ${id}`);
    return found;
  };
  for (let floor = 1; floor <= FOLDABLE_DEFAULTS.floors; floor += 1) {
    const crown = part(`crown-${floor}`);
    const anchor = part(`hinge-anchor-${floor}-1`);
    const drawer = part(`petal-${floor}-1`);
    const pin = part(`hinge-${floor}-1`);
    assert.equal(inspectFoldableMesh(crown.mesh).closed, true);
    assert.equal(inspectFoldableMesh(anchor.mesh).closed, true);
    near(crown.metadata.crownTopOffsetMm, 8);
    assert.ok(crown.metadata.carrierThicknessMm >= 6);
    assert.equal(anchor.metadata.hingeCarrierHeightMm, crown.metadata.carrierThicknessMm);
    const pivotRadius = Math.hypot(drawer.metadata.hingePivot[0], drawer.metadata.hingePivot[1]);
    near(pivotRadius, drawer.metadata.hingeAxisRadiusMm);
    near(pivotRadius, anchor.metadata.hingePivot[0]);
    assert.deepEqual(pin.metadata.hingePivot, drawer.metadata.hingePivot);
    assert.equal(drawer.metadata.hingeAxisOutboardOfDrawerInnerEdge, true);
    assert.ok(drawer.metadata.innerWallRootRadiusMm > drawer.metadata.hingeAxisRadiusMm);
  }
});

test('default tube rise keeps tier supports seated while telescopic sleeves retain positive overlap', () => {
  const dimensions = resolveFoldableDimensions(FOLDABLE_DEFAULTS);
  const spacing = FOLDABLE_DEFAULTS.floorHeightMm;
  assert.ok(FOLDABLE_DEFAULTS.upperTubeRiseMm >= spacing);
  assert.equal(dimensions.floorBaseZsMm.length, FOLDABLE_DEFAULTS.floors);
  for (let index = 1; index < dimensions.floorBaseZsMm.length; index += 1) {
    near(dimensions.floorBaseZsMm[index] - dimensions.floorBaseZsMm[index - 1], spacing);
  }
  for (const section of dimensions.tubeSections) {
    assert.ok(section.topZMm > section.baseZMm);
    assert.ok(section.lengthMm > 0);
    assert.ok(section.overlapWithNextMm >= 0);
  }
  assert.ok(dimensions.tubeSections.every((section, index, sections) => index === 0 || section.innerRadiusMm > sections[index - 1].outerRadiusMm));
});

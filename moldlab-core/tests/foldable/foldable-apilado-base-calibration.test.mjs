import test from 'node:test';
import assert from 'node:assert/strict';
import { loadManifoldRuntime } from '../../src/geometry/manifold-runtime.mjs';
import {
  FOLDABLE_DEFAULTS,
  FOLDABLE_PRESETS,
  resolveFoldableDimensions,
  validateFoldableOptions,
} from '../../src/foldable/foldable-options.mjs';
import {
  buildFoldableAssembly as buildFoldableAssemblyCore,
  createFoldableApiladoBaseCalibrationKit,
  resolveApiladoBaseInterfaceDesign,
} from '../../src/foldable/index.mjs';
import { buildFoldableAssemblyWithRuntime as buildFoldableAssembly } from './foldable-test-runtime.mjs';

const runtime = await loadManifoldRuntime();
const near = (actual, expected, tolerance = 1e-5) => assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} should be within ${tolerance} of ${expected}`);

function baseInterfaceFor(options) {
  const dimensions = resolveFoldableDimensions(options);
  return resolveApiladoBaseInterfaceDesign({
    tubeOuterRadiusMm: dimensions.tubeOuterRadiusMm,
    firstTubeInnerRadiusMm: dimensions.tubeSections[0].innerRadiusMm,
    baseInnerRadiusMm: dimensions.baseInnerRadiusMm,
    centralRodDiameterMm: options.centralRodDiameterMm,
    baseWallTopZMm: dimensions.baseHousingTopZMm,
    firstTubeFootBaseZMm: dimensions.tubeSections[0].footBaseZMm,
    firstTubeFootHeightMm: dimensions.tubeSections[0].footHeightMm,
    firstJointPinAxisZMm: dimensions.floorBaseZsMm[0] + 4,
    firstJointPinEnvelopeDiameterMm: options.tubeLockPinDiameterMm + 0.2,
    firstJointGrooveStartZMm: dimensions.floorBaseZsMm[0] + 4 - (options.tubeLockPinDiameterMm / 2) - 0.6,
  });
}

test('Apilado base pedestal uses hex circumradius, not apothem, to keep the 0.6 mm first-stage radial gap', () => {
  for (const size of ['small', 'medium', 'large']) {
    const options = { ...FOLDABLE_DEFAULTS, size, ...FOLDABLE_PRESETS.sizes[size] };
    const design = baseInterfaceFor(options);
    const dimensions = resolveFoldableDimensions(options);
    near(design.pedestalTopCircumradiusMm, dimensions.tubeSections[0].innerRadiusMm - 0.6);
    near(design.actualRadialClearanceMm, 0.6);
    assert.ok(design.pedestalTopApothemMm > design.hubInnerRadiusMm);
    assert.ok(design.supportWallAtFlatMm >= 0.6 - 1e-6);
    assert.ok(design.hubInnerRadiusMm >= options.centralRodDiameterMm / 2 + 0.6 - 1e-6);
  }
});

test('the axial pedestal engagement is maximised without entering the first bayonet groove', () => {
  for (const size of ['small', 'medium', 'large']) {
    for (const material of ['normal', 'eco']) {
      const options = {
        ...FOLDABLE_DEFAULTS,
        size,
        ...FOLDABLE_PRESETS.sizes[size],
        ...(material === 'eco' ? FOLDABLE_PRESETS.materials.eco : {}),
      };
      const dimensions = resolveFoldableDimensions(options);
      const design = baseInterfaceFor(options);
      near(design.pedestalTopZMm - design.firstTubeFootBaseZMm, design.pedestalFootEngagementMm);
      near(design.firstJointGrooveStartZMm - design.pedestalTopZMm, 0.5);
      near(design.pedestalTopToGrooveClearanceMm, 0.5);
      assert.ok(design.pedestalFootEngagementMm >= design.minimumFootEngagementMm - 1e-6);
      assert.ok(design.pedestalTopZMm > dimensions.baseHousingTopZMm);
      assert.ok(design.pedestalTopZMm < design.firstJointGrooveStartZMm);
      assert.ok(design.pedestalTopToPinBottomClearanceMm > 0);
      assert.ok(design.pedestalTopToFootEndClearanceMm > 0);
    }
  }
});

test('the same base-interface contract is written to the production base part and tube-foot metadata', () => {
  const assembly = buildFoldableAssembly(FOLDABLE_DEFAULTS, { manifoldRuntime: runtime });
  const base = assembly.parts.find((part) => part.id === 'base');
  const firstTube = assembly.parts.find((part) => part.id === 'tube-1');
  assert.ok(base && firstTube);
  near(base.metadata.pedestalMinimumRadialClearanceMm, 0.6);
  near(base.metadata.pedestalFootEngagementMm, 0.9);
  near(base.metadata.pedestalTopZMm, 3.9);
  near(base.metadata.pedestalTopToBayonetGrooveClearanceMm, 0.5);
  near(base.metadata.pedestalTopCircumradiusMm, firstTube.metadata.footInnerRadiusMm - 0.6);
  near(firstTube.metadata.footInnerRadiusMm, firstTube.metadata.innerRadiusMm);
  assert.ok(base.metadata.pedestalSupportWallAtFlatMm >= 0.6 - 1e-6);

  // Verify the exported solid itself, not only its metadata, uses the resolved
  // pedestal height and remains below the actual first-stage bayonet groove.
  const topRadii = [];
  const vertices = base.mesh.vert;
  for (let index = 0; index < vertices.length; index += 3) {
    if (Math.abs(vertices[index + 2] - base.metadata.pedestalTopZMm) <= 1e-4) {
      topRadii.push(Math.hypot(vertices[index], vertices[index + 1]));
    }
  }
  assert.ok(topRadii.length > 0, 'the production pedestal mesh must contain its resolved top face');
  near(Math.min(...topRadii), base.metadata.pedestalInnerRadiusMm, 1e-3);
  near(Math.max(...topRadii), base.metadata.pedestalTopCircumradiusMm, 1e-3);
  near(
    base.metadata.fixedTubeBayonetGroove.axialStartMm - base.metadata.pedestalTopZMm,
    0.5,
  );
});

test('preview tube foot uses the same circular bore as the exported Manifold tube', () => {
  const assembly = buildFoldableAssembly(FOLDABLE_DEFAULTS);
  const firstTube = assembly.parts.find((part) => part.id === 'tube-1');
  assert.ok(firstTube);
  const minimumRadius = Math.min(...Array.from({ length: firstTube.mesh.vert.length / 3 }, (_, index) => {
    const x = firstTube.mesh.vert[index * 3];
    const y = firstTube.mesh.vert[index * 3 + 1];
    return Math.hypot(x, y);
  }).filter((radius) => radius > 0));
  const tessellatedBoreApothem = firstTube.metadata.footInnerRadiusMm * Math.cos(Math.PI / 96);
  near(minimumRadius, tessellatedBoreApothem, 1e-3);
});

test('base calibration ZIP contains five D sockets, the matching rod head, a real pedestal section and five foot-bore variants', () => {
  const kit = createFoldableApiladoBaseCalibrationKit(FOLDABLE_DEFAULTS, { manifoldRuntime: runtime });
  assert.equal(kit.files.filter((file) => file.endsWith('.stl')).length, 12);
  assert.ok(kit.files.includes('calibracion/moldlab-foldable-apilado-base-calibration.json'));
  assert.ok(kit.files.includes('LEEME.txt'));
  assert.equal(kit.data[0], 0x50);
  assert.equal(kit.data[1], 0x4b);
  assert.equal(kit.metadata.centralRodSeat.samples.length, 5);
  assert.equal(kit.metadata.telescopicFoot.samples.length, 5);
  near(kit.metadata.centralRodSeat.samples[2].clearanceMm, 0.3);
  near(kit.metadata.telescopicFoot.targetClearanceMm, 0.6);
  near(kit.metadata.baseInterface.pedestalFootEngagementMm, 0.9);
  near(kit.metadata.baseInterface.pedestalTopToGrooveClearanceMm, 0.5);
  for (const sample of kit.metadata.centralRodSeat.samples) {
    assert.equal(sample.audit.closed, true);
    assert.equal(sample.audit.boundaryEdges, 0);
    assert.equal(sample.audit.nonManifoldEdges, 0);
    assert.ok(sample.audit.signedVolumeMm3 > 0);
  }
  for (const sample of kit.metadata.telescopicFoot.samples) {
    near(sample.innerRadiusMm - kit.metadata.baseInterface.pedestalTopCircumradiusMm, sample.clearanceMm);
    assert.equal(sample.audit.closed, true);
    assert.equal(sample.audit.boundaryEdges, 0);
    assert.equal(sample.audit.nonManifoldEdges, 0);
    assert.ok(sample.audit.signedVolumeMm3 > 0);
  }
  assert.equal(kit.metadata.telescopicFoot.pedestalAudit.closed, true);
  assert.equal(kit.metadata.centralRodSeat.rodStubAudit.closed, true);
});

test('base calibration adapts to Eco and all Apilado sizes while refusing other architectures', () => {
  for (const size of ['small', 'medium', 'large']) {
    const options = { ...FOLDABLE_DEFAULTS, size, ...FOLDABLE_PRESETS.sizes[size], ...FOLDABLE_PRESETS.materials.eco };
    const validation = validateFoldableOptions(options);
    assert.equal(validation.valid, true, validation.errors.map((error) => error.message).join(' '));
    const kit = createFoldableApiladoBaseCalibrationKit(options, { manifoldRuntime: runtime });
    assert.equal(kit.metadata.centralRodSeat.plateThicknessMm, options.baseThicknessMm);
    near(kit.metadata.telescopicFoot.targetClearanceMm, 0.6);
  near(kit.metadata.baseInterface.pedestalFootEngagementMm, 0.9);
  near(kit.metadata.baseInterface.pedestalTopToGrooveClearanceMm, 0.5);
  }
  assert.throws(() => createFoldableApiladoBaseCalibrationKit({ ...FOLDABLE_DEFAULTS, model: 'compacto' }, { manifoldRuntime: runtime }), /solo están disponibles para el modelo Apilado/i);
  assert.throws(() => createFoldableApiladoBaseCalibrationKit({ ...FOLDABLE_DEFAULTS, model: 'antena' }, { manifoldRuntime: runtime }), /solo están disponibles para el modelo Apilado/i);
  assert.throws(() => createFoldableApiladoBaseCalibrationKit(FOLDABLE_DEFAULTS), /Se necesita el motor Manifold/);
});

test('validation blocks tube settings that cannot leave a printable base support and central-rod bore', () => {
  const invalid = validateFoldableOptions({ ...FOLDABLE_DEFAULTS, tubeInnerDiameterMm: 10, centralRodDiameterMm: 9 });
  assert.equal(invalid.valid, false);
  assert.ok(invalid.errors.some((error) => /soporte hexagonal de la base/i.test(error.message)));
});

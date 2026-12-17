import test from 'node:test';
import assert from 'node:assert/strict';
import { loadManifoldRuntime } from '../../src/geometry/manifold-runtime.mjs';
import { FOLDABLE_DEFAULTS, FOLDABLE_PRESETS } from '../../src/foldable/foldable-options.mjs';
import {
  FOLDABLE_BAYONET_WEAR_TEST_SCHEMA,
  FOLDABLE_BAYONET_WEAR_TEST_DEFAULT_CHECKPOINTS,
  normaliseFoldableBayonetWearCheckpoints,
  createFoldableBayonetWearTestKit,
} from '../../src/foldable/foldable-bayonet-wear-test.mjs';

const runtime = await loadManifoldRuntime();

test('cycle checkpoints are ordered integer targets beginning with a zero-cycle baseline', () => {
  assert.deepEqual(normaliseFoldableBayonetWearCheckpoints(), [0, 10, 25, 50, 100, 250, 500]);
  assert.deepEqual(normaliseFoldableBayonetWearCheckpoints([0, 5, 15]), [0, 5, 15]);
  assert.throws(() => normaliseFoldableBayonetWearCheckpoints([10, 20, 30]), /empezar en cero/i);
  assert.throws(() => normaliseFoldableBayonetWearCheckpoints([0, 20, 20]), /aumentar en ciclos enteros/i);
  assert.throws(() => normaliseFoldableBayonetWearCheckpoints([0, 1.5, 3]), /ciclos enteros/i);
  assert.throws(() => normaliseFoldableBayonetWearCheckpoints([0, 1]), /entre 3 y 12/i);
});

test('Apilado wear kit exports one production-derived sleeve pair and pin set per telescopic floor', () => {
  const kit = createFoldableBayonetWearTestKit(FOLDABLE_DEFAULTS, { manifoldRuntime: runtime });
  assert.equal(kit.metadata.schema, FOLDABLE_BAYONET_WEAR_TEST_SCHEMA);
  assert.equal(kit.metadata.status, 'planned-not-tested');
  assert.equal(kit.jointCount, FOLDABLE_DEFAULTS.floors);
  assert.deepEqual(kit.checkpoints, FOLDABLE_BAYONET_WEAR_TEST_DEFAULT_CHECKPOINTS);
  assert.equal(kit.files.filter((file) => file.endsWith('.stl')).length, kit.jointCount * 3);
  assert.ok(kit.files.includes('ensayo/plan-de-ensayo.json'));
  assert.ok(kit.files.includes('ensayo/protocolo-ciclos.md'));
  assert.ok(kit.files.includes('ensayo/registro-ciclos.csv'));
  assert.ok(kit.files.includes('LEEME.txt'));
  assert.equal(kit.cycleRows, kit.jointCount * kit.checkpoints.length);
  assert.equal(kit.data[0], 0x50);
  assert.equal(kit.data[1], 0x4b);
  assert.equal(kit.metadata.interpretation.strengthCertification, false);
  assert.equal(kit.metadata.interpretation.fatigueLifePrediction, false);
  assert.equal(kit.metadata.interpretation.allowableLoadPrediction, false);
  assert.match(kit.metadata.cycleDefinition, /elevar la camisa.*girar.*asentar.*liberar/i);
  for (const stage of kit.metadata.stages) {
    assert.equal(stage.meshAudit.lowerSleeve.closed, true);
    assert.equal(stage.meshAudit.upperSleeve.closed, true);
    assert.equal(stage.meshAudit.pinPair.closed, true);
    assert.equal(stage.meshAudit.lowerSleeve.boundaryEdges, 0);
    assert.equal(stage.meshAudit.upperSleeve.nonManifoldEdges, 0);
    assert.equal(stage.dimensionsMm.radialTubeClearance, FOLDABLE_DEFAULTS.tubeClearanceMm);
    assert.equal(stage.dimensionsMm.sampleLift, 6);
    assert.equal(stage.dimensionsMm.lockRotation, 90);
    assert.equal(stage.dimensionsMm.retainingSeatDrop, 2.4);
  }
  const zipText = Buffer.from(kit.data).toString('latin1');
  assert.match(zipText, /target_cycles,cycles_completed/);
  assert.match(kit.metadata.interpretation.statement, /No predice vida útil/);
  assert.match(zipText, /fatigueLifePrediction/);
});

test('wear coupons follow configured size and Eco wall thickness rather than fixed sample dimensions', () => {
  for (const size of ['small', 'medium', 'large']) {
    const normal = createFoldableBayonetWearTestKit({
      ...FOLDABLE_DEFAULTS, size, ...FOLDABLE_PRESETS.sizes[size],
    }, { manifoldRuntime: runtime, checkpoints: [0, 1, 2] });
    assert.equal(normal.jointCount, normal.metadata.design.floors);
    assert.equal(normal.checkpoints.length, 3);
    const eco = createFoldableBayonetWearTestKit({
      ...FOLDABLE_DEFAULTS, size, ...FOLDABLE_PRESETS.sizes[size], ...FOLDABLE_PRESETS.materials.eco,
    }, { manifoldRuntime: runtime, checkpoints: [0, 1, 2] });
    assert.equal(eco.metadata.design.tubeWallMm, FOLDABLE_PRESETS.materials.eco.tubeWallMm);
    assert.ok(eco.metadata.stages.every((stage) => stage.dimensionsMm.tubeWall === eco.metadata.design.tubeWallMm));
  }
});

test('wear kit rejects other tower architectures and invalid runtimes rather than exporting misleading samples', () => {
  assert.throws(() => createFoldableBayonetWearTestKit(FOLDABLE_DEFAULTS), /Se necesita el motor Manifold/i);
  assert.throws(() => createFoldableBayonetWearTestKit({ ...FOLDABLE_DEFAULTS, model: 'compacto' }, { manifoldRuntime: runtime }), /solo está disponible para el modelo Apilado/i);
  assert.throws(() => createFoldableBayonetWearTestKit({ ...FOLDABLE_DEFAULTS, model: 'antena' }, { manifoldRuntime: runtime }), /solo está disponible para el modelo Apilado/i);
  assert.throws(() => createFoldableBayonetWearTestKit(FOLDABLE_DEFAULTS, { manifoldRuntime: runtime, sampleLiftMm: 12 }), /entre 4 y 10 mm/i);
});

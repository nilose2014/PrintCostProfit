import test from 'node:test';
import assert from 'node:assert/strict';
import {
  COMPACT_TOWER_FIELDS,
  FOLDABLE_DEFAULTS,
  normaliseFoldableOptions,
  validateFoldableOptions,
  serialiseFoldableProject,
  parseFoldableProject,
} from '../../src/foldable/foldable-options.mjs';

test('Compacto defaults to its own editable tower configuration, not Apilado size/material presets', () => {
  const options = normaliseFoldableOptions({ ...FOLDABLE_DEFAULTS, model: 'compacto' });
  assert.equal(options.model, 'compacto');
  assert.equal(options.upperTubeRiseMm, 8);
  assert.equal(options.autoTubeSizing, false);
  assert.equal(options.includeLid, false);
  assert.ok(COMPACT_TOWER_FIELDS.some((field) => field.key === 'fixedTubeHeightMm'));
  assert.ok(COMPACT_TOWER_FIELDS.some((field) => field.key === 'slotClearanceMm'));
  assert.ok(COMPACT_TOWER_FIELDS.some((field) => field.key === 'knobDiameterMm'));
  assert.equal(validateFoldableOptions(options).valid, true);
});

test('Compacto accepts valid dimensional edits and rejects invalid mechanical clearances', () => {
  const valid = validateFoldableOptions({
    model: 'compacto', floors: 4, tubeInnerDiameterMm: 18, tubeWallMm: 2.2,
    tubeClearanceMm: 0.35, tubeTravelMm: 21, upperTubeRiseMm: 9,
    fixedTubeHeightMm: 86, channelDepthMm: 1.1, holeDiameterMm: 4.5,
    tubeLockPinDiameterMm: 4, baseThicknessMm: 2.4,
  });
  assert.equal(valid.valid, true, valid.errors.map((error) => error.message).join('; '));
  const invalid = validateFoldableOptions({ model: 'compacto', tubeWallMm: 1, channelDepthMm: 0.1 });
  assert.equal(invalid.valid, false);
  assert.ok(invalid.errors.some((error) => error.field === 'channelDepthMm'));
});

test('Compacto project JSON preserves model choice and derived telescope architecture', () => {
  const project = serialiseFoldableProject({ model: 'compacto', floors: 2, tubeTravelMm: 18, upperTubeRiseMm: 8 });
  assert.equal(project.options.model, 'compacto');
  assert.equal(project.derived.model, 'compacto');
  assert.equal(project.derived.designFamily, 'telescopic-outward');
  const restored = parseFoldableProject(project);
  assert.equal(restored.valid, true);
  assert.equal(restored.options.model, 'compacto');
  assert.equal(restored.options.floors, 2);
});

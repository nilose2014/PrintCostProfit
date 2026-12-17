import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FOLDABLE_DEFAULTS,
  FOLDABLE_CALIBRATION_PROFILE_SCHEMA,
  createFoldableCalibrationProfile,
  parseFoldableCalibrationProfile,
  applyFoldableCalibrationProfile,
  compareFoldableCalibrationContext,
} from '../../src/foldable/index.mjs';

test('measured hinge calibration profile is versioned and records radial/diametral clearance', () => {
  const profile = createFoldableCalibrationProfile({
    sampleIndex: 3, radialClearanceMm: 0.3, pinDiameterMm: 1.8,
    printerName: 'Snapmaker U1', materialName: 'PLA+', slicer: 'snapmaker',
    projectName: 'Vasija plegable', createdAt: '2026-12-08T12:00:00.000Z',
  });
  assert.equal(profile.schema, FOLDABLE_CALIBRATION_PROFILE_SCHEMA);
  assert.equal(profile.schemaVersion, 2);
  assert.equal(profile.calibration.radialClearanceMm, 0.3);
  assert.equal(profile.calibration.diametralClearanceMm, 0.6);
  assert.equal(profile.context.printerName, 'Snapmaker U1');
  assert.equal(parseFoldableCalibrationProfile(profile).valid, true);
});

test('calibration profiles reject invalid samples, clearance and pin diameter', () => {
  assert.throws(() => createFoldableCalibrationProfile({ sampleIndex: 0, radialClearanceMm: 0.2, pinDiameterMm: 1.8 }), /probeta/);
  assert.throws(() => createFoldableCalibrationProfile({ sampleIndex: 1, radialClearanceMm: 0.9, pinDiameterMm: 1.8 }), /holgura radial/);
  assert.throws(() => createFoldableCalibrationProfile({ sampleIndex: 1, radialClearanceMm: 0.2, pinDiameterMm: 0.8 }), /pasador/);
  assert.equal(parseFoldableCalibrationProfile({ schema: 'other', schemaVersion: 1 }).valid, false);
});

test('applying a saved measured calibration changes only the hinge radial clearance', () => {
  const profile = createFoldableCalibrationProfile({ sampleIndex: 2, radialClearanceMm: 0.15, pinDiameterMm: 1.8 });
  const applied = applyFoldableCalibrationProfile(profile, FOLDABLE_DEFAULTS);
  assert.equal(applied.hingeClearanceMm, 0.15);
  assert.equal(applied.hingePinDiameterMm, FOLDABLE_DEFAULTS.hingePinDiameterMm);
  assert.equal(applied.diameterMm, FOLDABLE_DEFAULTS.diameterMm);
});


test('schema v2 stores process conditions captured from the active slicer profiles', () => {
  const profile = createFoldableCalibrationProfile({
    sampleIndex: 4, radialClearanceMm: 0.25, pinDiameterMm: 1.8,
    printerName: 'U1 Jose', materialName: 'PLA+', slicer: 'snapmaker',
    printConditions: {
      printerProfileName: 'Snapmaker U1', processProfileName: '0.20 Standard',
      nozzleDiameterMm: 0.4, layerHeightMm: 0.2,
      filaments: [{ profileName: 'Generic PLA', type: 'PLA', nozzleTemperatureC: 215, bedTemperatureC: 60 }],
    },
  });
  assert.equal(profile.schemaVersion, 2);
  assert.equal(profile.context.printConditions.nozzleDiameterMm, 0.4);
  assert.equal(profile.context.printConditions.layerHeightMm, 0.2);
  assert.equal(profile.context.printConditions.filaments[0].nozzleTemperatureC, 215);
});

test('calibration context comparison distinguishes match, mismatch and missing process data', () => {
  const profile = createFoldableCalibrationProfile({
    sampleIndex: 3, radialClearanceMm: 0.3, pinDiameterMm: 1.8, slicer: 'snapmaker',
    printConditions: {
      printerProfileName: 'Snapmaker U1', processProfileName: '0.20 Standard',
      nozzleDiameterMm: 0.4, layerHeightMm: 0.2,
      filaments: [{ profileName: 'Generic PLA', type: 'PLA', nozzleTemperatureC: 215, bedTemperatureC: 60 }],
    },
  });
  const same = compareFoldableCalibrationContext(profile, {
    slicer: 'snapmaker', printerProfileName: 'Snapmaker U1', processProfileName: '0.20 Standard',
    nozzleDiameterMm: 0.4, layerHeightMm: 0.2,
    filaments: [{ profileName: 'Generic PLA', type: 'PLA', nozzleTemperatureC: 215, bedTemperatureC: 60 }],
  });
  assert.equal(same.status, 'match');
  assert.equal(same.compatible, true);

  const different = compareFoldableCalibrationContext(profile, {
    slicer: 'snapmaker', printerProfileName: 'Snapmaker U1', processProfileName: '0.16 Fine',
    nozzleDiameterMm: 0.6, layerHeightMm: 0.16,
    filaments: [{ profileName: 'Generic PLA', type: 'PLA', nozzleTemperatureC: 220, bedTemperatureC: 60 }],
  });
  assert.equal(different.status, 'different');
  assert.ok(different.differences.includes('perfil de proceso'));
  assert.ok(different.differences.includes('diámetro de boquilla'));
  assert.ok(different.differences.includes('altura de capa'));
  assert.ok(different.differences.includes('temperatura de boquilla'));

  const unknown = compareFoldableCalibrationContext(profile, {});
  assert.equal(unknown.status, 'unverified');
  assert.equal(unknown.compatible, false);
});

test('schema v1 calibration profiles remain readable as unverified v2 profiles', () => {
  const legacy = {
    schema: 'moldlab.foldable-hinge-calibration-profile', schemaVersion: 1, engine: 'MoldLab Core',
    createdAt: '2026-12-08T12:00:00.000Z',
    context: { printerName: 'U1 Jose', materialName: 'PLA+', slicer: 'snapmaker', projectName: 'Plegable' },
    calibration: { sampleIndex: 3, radialClearanceMm: 0.3, diametralClearanceMm: 0.6, pinDiameterMm: 1.8 },
  };
  const parsed = parseFoldableCalibrationProfile(legacy);
  assert.equal(parsed.valid, true);
  assert.equal(parsed.legacy, true);
  assert.equal(parsed.sourceSchemaVersion, 1);
  assert.equal(parsed.profile.schemaVersion, 2);
  assert.deepEqual(parsed.profile.context.printConditions.filaments, []);
  assert.equal(compareFoldableCalibrationContext(legacy, {}).status, 'unverified');
});

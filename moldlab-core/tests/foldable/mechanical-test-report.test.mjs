import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FOLDABLE_MECHANICAL_TEST_SCHEMA,
  FOLDABLE_MECHANICAL_TEST_SCHEMA_VERSION,
  createFoldableCalibrationProfile,
  createFoldableMechanicalTestReport,
  parseFoldableMechanicalTestReport,
} from '../../src/foldable/index.mjs';

const calibration = createFoldableCalibrationProfile({
  sampleIndex: 3,
  radialClearanceMm: 0.3,
  pinDiameterMm: 1.8,
  printerName: 'Snapmaker U1',
  materialName: 'PLA+',
  slicer: 'snapmaker',
  printConditions: {
    printerProfileName: 'Snapmaker U1',
    processProfileName: '0.20 Standard',
    nozzleDiameterMm: 0.4,
    layerHeightMm: 0.2,
    filaments: [{ profileName: 'PLA+', type: 'PLA', nozzleTemperatureC: 215, bedTemperatureC: 60 }],
  },
});

const validInput = {
  calibrationId: 'foldable-calibration-123',
  calibrationProfile: calibration,
  testDate: '2026-12-08T15:00:00.000Z',
  articulationMovement: 'free',
  pinRetention: 'secure',
  wearLevel: 'none',
  cyclesTested: 250,
  measuredRadialClearanceMm: 0.31,
  manualAssessment: 'accepted',
  notes: 'Giro libre después del montaje.',
  testProtocol: { mountingCondition: 'fixture', fixtureDescription: 'Mordaza plana de banco', loadAppliedN: 12.5, loadDirection: 'radial', cycleMethod: 'slow' },
  createdAt: '2026-12-08T15:10:00.000Z',
};

test('mechanical report stores observations linked to a complete calibration snapshot', () => {
  const report = createFoldableMechanicalTestReport(validInput);
  assert.equal(report.schema, FOLDABLE_MECHANICAL_TEST_SCHEMA);
  assert.equal(report.schemaVersion, FOLDABLE_MECHANICAL_TEST_SCHEMA_VERSION);
  assert.equal(report.calibration.id, validInput.calibrationId);
  assert.equal(report.calibration.snapshot.calibration.radialClearanceMm, 0.3);
  assert.equal(report.observations.measuredRadialClearanceMm, 0.31);
  assert.equal(report.observations.cyclesTested, 250);
  assert.equal(report.testProtocol.mountingCondition, 'fixture');
  assert.equal(report.testProtocol.loadAppliedN, 12.5);
  assert.equal(report.testProtocol.loadDirection, 'radial');
  assert.equal(report.testProtocol.cycleMethod, 'slow');
  assert.equal(report.interpretation.automatedStrengthCertification, false);
});

test('mechanical report parser round-trips the report without inventing test results', () => {
  const report = createFoldableMechanicalTestReport(validInput);
  const parsed = parseFoldableMechanicalTestReport(JSON.stringify(report));
  assert.equal(parsed.valid, true);
  assert.equal(parsed.report.calibration.id, report.calibration.id);
  assert.equal(parsed.report.observations.articulationMovement, 'free');
  assert.equal(parsed.report.observations.manualAssessment, 'accepted');
  assert.equal(parsed.report.testProtocol.loadAppliedN, 12.5);
  assert.equal(parsed.report.testProtocol.mountingCondition, 'fixture');
  assert.equal(parsed.report.interpretation.automatedStrengthCertification, false);
});

test('mechanical report rejects missing linkage, invalid enums, cycles and measurements', () => {
  assert.throws(() => createFoldableMechanicalTestReport({ ...validInput, calibrationId: '' }), /calibración/);
  assert.throws(() => createFoldableMechanicalTestReport({ ...validInput, articulationMovement: 'excellent' }), /giro/);
  assert.throws(() => createFoldableMechanicalTestReport({ ...validInput, pinRetention: 'maybe' }), /retención/);
  assert.throws(() => createFoldableMechanicalTestReport({ ...validInput, cyclesTested: 1.5 }), /ciclos/);
  assert.throws(() => createFoldableMechanicalTestReport({ ...validInput, cyclesTested: 1_000_001 }), /ciclos/);
  assert.throws(() => createFoldableMechanicalTestReport({ ...validInput, measuredRadialClearanceMm: 2.01 }), /holgura radial medida/);
  assert.throws(() => createFoldableMechanicalTestReport({ ...validInput, manualAssessment: '' }), /valoración manual/);
  assert.throws(() => createFoldableMechanicalTestReport({ ...validInput, testDate: '' }), /fecha de prueba/);
  assert.throws(() => createFoldableMechanicalTestReport({ ...validInput, testProtocol: { mountingCondition: 'fixture', loadDirection: 'radial', loadAppliedN: '' } }), /carga aplicada/);
  assert.throws(() => createFoldableMechanicalTestReport({ ...validInput, testProtocol: { mountingCondition: 'assembled', loadDirection: 'none', loadAppliedN: 12 } }), /dirección/);
  assert.throws(() => createFoldableMechanicalTestReport({ ...validInput, cyclesTested: 0, testProtocol: { mountingCondition: 'assembled', fixtureDescription: '', loadAppliedN: null, loadDirection: 'none', cycleMethod: 'manual' } }), /contador es cero/);
});

test('mechanical report allows an explicitly unmeasured clearance and zero cycles', () => {
  const report = createFoldableMechanicalTestReport({
    ...validInput,
    measuredRadialClearanceMm: '',
    cyclesTested: 0,
    testProtocol: { mountingCondition: 'assembled', fixtureDescription: '', loadAppliedN: null, loadDirection: 'none', cycleMethod: 'not_tested' },
    notes: '',
  });
  assert.equal(report.observations.measuredRadialClearanceMm, null);
  assert.equal(report.observations.cyclesTested, 0);
  assert.equal(report.testProtocol.cycleMethod, 'not_tested');
  assert.equal(report.testProtocol.loadAppliedN, null);
  assert.equal(report.observations.notes, '');
});

test('mechanical report parser rejects unknown schemas and corrupt snapshots', () => {
  assert.equal(parseFoldableMechanicalTestReport('{broken').valid, false);
  assert.equal(parseFoldableMechanicalTestReport({ schema: 'other', schemaVersion: 1 }).valid, false);
  const corrupt = createFoldableMechanicalTestReport(validInput);
  const malformed = { ...corrupt, calibration: { id: 'x', snapshot: { schema: 'bad' } } };
  assert.equal(parseFoldableMechanicalTestReport(malformed).valid, false);
});


test('phase 10 reports remain readable after phase 11 protocol schema upgrade', () => {
  const current = createFoldableMechanicalTestReport(validInput);
  const legacy = { ...current, schemaVersion: 1 };
  delete legacy.testProtocol;
  const parsed = parseFoldableMechanicalTestReport(legacy);
  assert.equal(parsed.valid, true);
  assert.equal(parsed.report.schemaVersion, 2);
  assert.equal(parsed.report.testProtocol.mountingCondition, 'not_recorded');
  assert.equal(parsed.report.testProtocol.loadAppliedN, null);
  assert.equal(parsed.report.testProtocol.loadDirection, 'not_recorded');
  assert.equal(parsed.report.testProtocol.cycleMethod, 'not_recorded');
});


test('phase 11 requires a complete test protocol and rejects a schema v2 report that omits it', () => {
  assert.throws(() => createFoldableMechanicalTestReport({ ...validInput, testProtocol: undefined }), /protocolo de ensayo es obligatorio/);
  const report = createFoldableMechanicalTestReport(validInput);
  const malformed = { ...report };
  delete malformed.testProtocol;
  assert.equal(parseFoldableMechanicalTestReport(malformed).valid, false);
});

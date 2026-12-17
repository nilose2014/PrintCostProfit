import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseFoldableMechanicalTestExport,
  fingerprintFoldableMechanicalTestReport,
  getFoldableMechanicalTestContext,
  filterFoldableMechanicalTestEntries,
  compareFoldableMechanicalTestReports,
} from '../../src/foldable/foldable-mechanical-report-tools.mjs';
import { createFoldableCalibrationProfile } from '../../src/foldable/foldable-calibration-profile.mjs';
import { createFoldableMechanicalTestReport } from '../../src/foldable/foldable-mechanical-test.mjs';

function makeReport(overrides = {}) {
  const calibration = createFoldableCalibrationProfile({
    printerName: overrides.printerName || 'U1 Jose',
    materialName: overrides.materialName || 'PLA+',
    slicer: 'Snapmaker Orca',
    printConditions: {
      printerProfileName: overrides.printerProfileName || 'Snapmaker U1 0.4',
      processProfileName: overrides.processProfileName || '0.20 Standard',
      nozzleDiameterMm: 0.4,
      layerHeightMm: 0.2,
      filaments: [{ profileName: 'PLA+ Generic', type: 'PLA+', nozzleTemperatureC: 215, bedTemperatureC: 60 }],
    },
    sampleIndex: overrides.sampleIndex ?? 3,
    radialClearanceMm: overrides.radialClearanceMm ?? 0.3,
    pinDiameterMm: 1.8,
  });
  return createFoldableMechanicalTestReport({
    calibrationId: overrides.calibrationId || 'cal-u1-pla',
    calibrationProfile: calibration,
    testDate: '2026-12-08',
    articulationMovement: overrides.articulationMovement || 'free',
    pinRetention: overrides.pinRetention || 'secure',
    measuredRadialClearanceMm: overrides.measuredRadialClearanceMm ?? 0.31,
    cyclesTested: overrides.cyclesTested ?? 120,
    wearLevel: overrides.wearLevel || 'none',
    manualAssessment: overrides.manualAssessment || 'accepted',
    notes: '',
    testProtocol: {
      mountingCondition: overrides.mountingCondition || 'assembled', fixtureDescription: overrides.fixtureDescription ?? '', loadAppliedN: overrides.loadAppliedN ?? null,
      loadDirection: overrides.loadDirection || 'none', cycleMethod: overrides.cycleMethod || 'manual',
    },
    createdAt: '2026-12-08T10:00:00.000Z',
  });
}

function makeExport(report, extra = {}) {
  return {
    schema: 'moldlab.foldable-mechanical-test-export',
    schemaVersion: 1,
    exportedAt: '2026-12-08T11:00:00.000Z',
    sourceRecordId: 'original-123',
    exportedFromRecordId: 'source-local-456',
    report,
    ...extra,
  };
}

test('phase 12 import accepts only the native mechanical-test export wrapper', () => {
  const report = makeReport();
  const parsed = parseFoldableMechanicalTestExport(makeExport(report));
  assert.equal(parsed.valid, true);
  assert.equal(parsed.sourceRecordId, 'original-123');
  assert.equal(parsed.exportedFromRecordId, 'source-local-456');
  assert.equal(parsed.report.schema, 'moldlab.foldable-mechanical-test-report');
  assert.equal(parseFoldableMechanicalTestExport('{invalid').valid, false);
  assert.equal(parseFoldableMechanicalTestExport({ schema: 'foreign.schema', schemaVersion: 1 }).valid, false);
  assert.equal(parseFoldableMechanicalTestExport(makeExport(report, { sourceRecordId: '', exportedAt: 'bad-date' })).valid, false);
});

test('report fingerprints are stable and change when recorded data changes', () => {
  const report = makeReport();
  assert.equal(fingerprintFoldableMechanicalTestReport(report), fingerprintFoldableMechanicalTestReport(JSON.parse(JSON.stringify(report))));
  assert.notEqual(fingerprintFoldableMechanicalTestReport(report), fingerprintFoldableMechanicalTestReport(makeReport({ cyclesTested: 121 })));
});

test('report context exposes machine, material, slicer profile and calibration filters', () => {
  const context = getFoldableMechanicalTestContext(makeReport());
  assert.equal(context.printerName, 'U1 Jose');
  assert.equal(context.materialName, 'PLA+');
  assert.match(context.profileLabel, /Snapmaker Orca/);
  assert.match(context.calibrationLabel, /M3/);
  assert.equal(context.nozzleDiameterMm, 0.4);
  assert.equal(context.layerHeightMm, 0.2);
});

test('mechanical history filters by printer, material, machine/process profile and calibration', () => {
  const one = makeReport();
  const two = makeReport({ printerName: 'Bambu A1', materialName: 'PETG', printerProfileName: 'Bambu A1 0.4' });
  const entries = [{ id: 'one', report: one }, { id: 'two', report: two }];
  assert.deepEqual(filterFoldableMechanicalTestEntries(entries, { printer: 'U1 Jose' }).map((item) => item.id), ['one']);
  assert.deepEqual(filterFoldableMechanicalTestEntries(entries, { material: 'PETG' }).map((item) => item.id), ['two']);
  const context = getFoldableMechanicalTestContext(one);
  assert.deepEqual(filterFoldableMechanicalTestEntries(entries, { profile: context.profileFilterKey, calibration: context.calibrationFilterKey }).map((item) => item.id), ['one']);
});

test('report comparison marks same print/calibration context and shows measured differences', () => {
  const left = makeReport({ cyclesTested: 120, measuredRadialClearanceMm: 0.31 });
  const right = makeReport({ cyclesTested: 240, measuredRadialClearanceMm: 0.35 });
  const comparison = compareFoldableMechanicalTestReports(left, right);
  assert.equal(comparison.contextStatus, 'same');
  assert.equal(comparison.observations.find((item) => item.field === 'cyclesTested').status, 'different');
  assert.equal(comparison.observations.find((item) => item.field === 'measuredRadialClearanceMm').status, 'different');
  assert.ok(Array.isArray(comparison.protocol));
  assert.equal(comparison.protocol.find((item) => item.field === 'mountingCondition').status, 'same');
  assert.equal(comparison.protocol.find((item) => item.field === 'loadDirection').status, 'same');
  assert.equal(comparison.protocol.find((item) => item.field === 'loadAppliedN').status, 'same');
  assert.equal(comparison.context.find((item) => item.field === 'diametralClearanceMm').status, 'same');
  assert.match(comparison.interpretation, /no demuestran causalidad/);
});

test('report comparison warns when machine, material or profile contexts differ or are unknown', () => {
  const baseline = makeReport();
  assert.equal(compareFoldableMechanicalTestReports(baseline, makeReport({ printerName: 'Bambu A1' })).contextStatus, 'different');
  const legacyCalibration = createFoldableCalibrationProfile({ printerName: 'U1 Jose', materialName: 'PLA+', sampleIndex: 3, radialClearanceMm: 0.3, pinDiameterMm: 1.8 });
  const legacyContext = createFoldableMechanicalTestReport({
    calibrationId: 'legacy-cal', calibrationProfile: legacyCalibration, testDate: '2026-12-08',
    articulationMovement: 'free', pinRetention: 'secure', cyclesTested: 0, wearLevel: 'none',
    manualAssessment: 'accepted', testProtocol: { mountingCondition: 'not_recorded', loadAppliedN: null, loadDirection: 'not_recorded', cycleMethod: 'not_recorded' },
  });
  assert.equal(compareFoldableMechanicalTestReports(baseline, legacyContext).contextStatus, 'unverified');
});

test('protocol comparison distinguishes no applied load from a measured load and different fixtures', () => {
  const noLoad = makeReport();
  const loaded = makeReport({ mountingCondition: 'fixture', fixtureDescription: 'Banco radial', loadAppliedN: 8.5, loadDirection: 'radial', cycleMethod: 'slow' });
  const comparison = compareFoldableMechanicalTestReports(noLoad, loaded);
  assert.equal(comparison.protocol.find((item) => item.field === 'loadAppliedN').status, 'different');
  assert.equal(comparison.protocol.find((item) => item.field === 'mountingCondition').status, 'different');
  assert.equal(comparison.protocol.find((item) => item.field === 'fixtureDescription').status, 'unverified');
  assert.equal(comparison.protocol.find((item) => item.field === 'cycleMethod').status, 'different');
});

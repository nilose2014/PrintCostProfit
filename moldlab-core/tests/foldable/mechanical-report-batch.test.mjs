import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createFoldableMechanicalTestBatchExport,
  parseFoldableMechanicalTestBatchExport,
  summarizeFoldableMechanicalTestsByProfile,
  buildFoldableMechanicalTestMatrix,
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
    calibrationId: overrides.calibrationId || 'cal-u1-pla', calibrationProfile: calibration,
    testDate: overrides.testDate || '2026-12-08', articulationMovement: 'free', pinRetention: 'secure',
    measuredRadialClearanceMm: overrides.measuredRadialClearanceMm ?? 0.31,
    cyclesTested: overrides.cyclesTested ?? 120, wearLevel: overrides.wearLevel || 'none',
    manualAssessment: overrides.manualAssessment || 'accepted', notes: '',
    testProtocol: {
      mountingCondition: overrides.mountingCondition || 'assembled', fixtureDescription: overrides.fixtureDescription ?? '',
      loadAppliedN: overrides.loadAppliedN ?? null, loadDirection: overrides.loadDirection || 'none',
      cycleMethod: overrides.cycleMethod || 'manual',
    },
    createdAt: '2026-12-08T10:00:00.000Z',
  });
}

test('phase 13 batch export round-trips reports and retains source provenance', () => {
  const entries = [
    { id: 'local-1', metadata: { name: 'U1 · PLA+' }, report: makeReport() },
    { id: 'local-2', metadata: { name: 'U1 · PLA+' }, report: makeReport({ cyclesTested: 240, testDate: '2026-12-09' }) },
  ];
  const batch = createFoldableMechanicalTestBatchExport(entries, '2026-12-10T12:00:00.000Z');
  assert.equal(batch.reportCount, 2);
  assert.equal(batch.reports[0].sourceRecordId, 'local-1');
  const parsed = parseFoldableMechanicalTestBatchExport(JSON.stringify(batch));
  assert.equal(parsed.valid, true);
  assert.equal(parsed.reports.length, 2);
  assert.equal(parsed.reports[1].exportedFromRecordId, 'local-2');
  assert.equal(parsed.reports[1].report.observations.cyclesTested, 240);
});

test('phase 13 batch parser rejects unsupported schema and a batch with a malformed child atomically', () => {
  assert.equal(parseFoldableMechanicalTestBatchExport({ schema: 'foreign', schemaVersion: 1, reports: [] }).valid, false);
  const batch = createFoldableMechanicalTestBatchExport([{ id: 'valid', report: makeReport() }]);
  assert.equal(parseFoldableMechanicalTestBatchExport({ ...batch, reports: [...batch.reports, { schema: 'foreign' }] }).valid, false);
  assert.equal(parseFoldableMechanicalTestBatchExport({ ...batch, reports: [] }).valid, false);
});

test('batch parser enforces report-count and exportedAt constraints', () => {
  const batch = createFoldableMechanicalTestBatchExport([{ id: 'valid', report: makeReport() }]);
  assert.equal(parseFoldableMechanicalTestBatchExport({ ...batch, exportedAt: 'not-a-date' }).valid, false);
  assert.equal(parseFoldableMechanicalTestBatchExport({ ...batch, reportCount: 2 }).valid, false);
  assert.equal(parseFoldableMechanicalTestBatchExport({ ...batch, reports: Array(501).fill(batch.reports[0]) }).valid, false);
});

test('profile summary groups by printer, material and exact print configuration', () => {
  const entries = [
    { id: 'one', report: makeReport({ cyclesTested: 100, measuredRadialClearanceMm: 0.30 }) },
    { id: 'two', report: makeReport({ cyclesTested: 200, measuredRadialClearanceMm: 0.34 }) },
    { id: 'three', report: makeReport({ printerName: 'Bambu A1', materialName: 'PETG', cyclesTested: 50 }) },
  ];
  const summary = summarizeFoldableMechanicalTestsByProfile(entries);
  assert.equal(summary.length, 2);
  const u1 = summary.find((item) => item.printerName === 'U1 Jose');
  assert.equal(u1.reportCount, 2);
  assert.equal(u1.cycles.min, 100);
  assert.equal(u1.cycles.max, 200);
  assert.equal(u1.cycles.mean, 150);
  assert.equal(u1.measuredRadialClearanceMm.count, 2);
  assert.equal(u1.measuredRadialClearanceMm.mean, 0.32);
  assert.equal(u1.manualAssessments.accepted, 2);
});

test('protocol matrix separates actually different mounting, load and cycle methods', () => {
  const entries = [
    { id: 'one', report: makeReport() },
    { id: 'two', report: makeReport({ cyclesTested: 200 }) },
    { id: 'three', report: makeReport({ mountingCondition: 'fixture', fixtureDescription: 'Banco radial', loadAppliedN: 6.5, loadDirection: 'radial', cycleMethod: 'slow' }) },
  ];
  const matrix = buildFoldableMechanicalTestMatrix(entries);
  assert.equal(matrix.length, 2);
  assert.equal(matrix.find((item) => item.mountingCondition === 'assembled').reportCount, 2);
  const fixture = matrix.find((item) => item.mountingCondition === 'fixture');
  assert.equal(fixture.loadDirection, 'radial');
  assert.equal(fixture.loadAppliedN, 6.5);
  assert.deepEqual(fixture.unverifiedFields, []);
  assert.equal(fixture.reportIds[0], 'three');
});

test('matrix reports missing protocol information as unverified, not as a failed test', () => {
  const report = makeReport({ mountingCondition: 'not_recorded', loadDirection: 'not_recorded', cycleMethod: 'not_recorded' });
  const [row] = buildFoldableMechanicalTestMatrix([{ id: 'legacy', report }]);
  assert.deepEqual(new Set(row.unverifiedFields), new Set(['mountingCondition', 'loadDirection', 'cycleMethod']));
  assert.equal(row.reportCount, 1);
});

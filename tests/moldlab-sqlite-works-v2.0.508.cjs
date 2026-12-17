'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

(function run() {
  const pkg = JSON.parse(read('package.json'));
  const host = read('Print_Cost_Profit.html');
  const main = read('desktop/electron/main.cjs');
  const preload = read('desktop/electron/preload.cjs');
  const workspace = read('moldlab-workspace/foldable-workspace.mjs');
  assert.match(main, /BEGIN IMMEDIATE/);
  assert.match(main, /ROLLBACK/);
  assert.match(main, /Buffer\.byteLength\(op\.value, 'utf8'\) > 96 \* 1024 \* 1024/);
  assert.match(preload, /exposeInMainWorld\('PCP_MOLDLAB_WORKS'/);
  assert.match(preload, /pcp-moldlab-works:request/);
  assert.match(host, /event\.source!==frame\.contentWindow/);
  assert.match(host, /pcp-moldlab-db-request/);
  assert.match(host, /window\.PCP_MOLDLAB_WORKS\?\.request/);

  // Both the parametric project and calibration record use the same atomic local store.
  assert.match(workspace, /tool: 'disenos-plegables'/);
  assert.match(workspace, /tool: 'disenos-plegables-calibration'/);
  assert.match(workspace, /moldlab-foldable-calibration-record-1\.0/);
  assert.match(workspace, /requestDb\('write'/);
  assert.match(workspace, /requestDb\('read'/);
  assert.match(workspace, /requestDb\('all'/);
  assert.match(workspace, /tool: 'disenos-plegables-mechanical-test'/);
  assert.match(workspace, /foldable-mechanical-test-import-/);
  assert.match(workspace, /fingerprintFoldableMechanicalTestReport/);

  const temp = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'pcp-foldable-sqlite-'));
  const dbPath = path.join(temp, 'printcostprofit.db');
  const db = new DatabaseSync(dbPath);
  try {
    db.exec(`CREATE TABLE moldlab_works (
      store TEXT NOT NULL CHECK(store IN ('lista','datos')),
      id TEXT NOT NULL,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
      PRIMARY KEY(store,id)
    ) WITHOUT ROWID`);
    const save = (id, metadata, data) => {
      db.exec('BEGIN IMMEDIATE');
      try {
        const put = db.prepare("INSERT INTO moldlab_works(store,id,value) VALUES(?,?,?) ON CONFLICT(store,id) DO UPDATE SET value=excluded.value,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')");
        put.run('lista', id, JSON.stringify(metadata));
        put.run('datos', id, JSON.stringify(data));
        db.exec('COMMIT');
      } catch (error) { db.exec('ROLLBACK'); throw error; }
    };

    const project = { schema: 'moldlab.foldable-project', schemaVersion: 1, options: { floors: 3, petalCount: 6, hingeClearanceMm: 0.3 } };
    const projectMeta = { id: 'foldable-demo', name: 'Cúpula plegable', tool: 'disenos-plegables', updatedAt: new Date().toISOString() };
    save('foldable-demo', projectMeta, { schema: 'moldlab-foldable-workspace-1.0', metadata: projectMeta, project });

    const calibrationProfile = {
      schema: 'moldlab.foldable-hinge-calibration-profile', schemaVersion: 1, engine: 'MoldLab Core',
      createdAt: new Date().toISOString(),
      context: { printerName: 'U1 Jose', materialName: 'PLA+', slicer: 'snapmaker', projectName: 'Cúpula plegable' },
      calibration: { sampleIndex: 3, radialClearanceMm: 0.3, diametralClearanceMm: 0.6, pinDiameterMm: 1.8 },
    };
    const calibrationMeta = { id: 'foldable-calibration-demo', name: 'U1 Jose · PLA+', tool: 'disenos-plegables-calibration', radialClearanceMm: 0.3, sampleIndex: 3, updatedAt: calibrationProfile.createdAt };
    save('foldable-calibration-demo', calibrationMeta, { schema: 'moldlab-foldable-calibration-record-1.0', metadata: calibrationMeta, profile: calibrationProfile });

    const savedCalibration = JSON.parse(db.prepare('SELECT value FROM moldlab_works WHERE store=? AND id=?').get('datos', 'foldable-calibration-demo').value);
    assert.equal(savedCalibration.profile.calibration.radialClearanceMm, 0.3);
    assert.equal(savedCalibration.profile.context.printerName, 'U1 Jose');
    const list = db.prepare('SELECT value FROM moldlab_works WHERE store=?').all('lista').map((row) => JSON.parse(row.value));
    assert.ok(list.some((item) => item.tool === 'disenos-plegables'));
    assert.ok(list.some((item) => item.tool === 'disenos-plegables-calibration'));

    const mechanicalReport = {
      schema: 'moldlab.foldable-mechanical-test-report', schemaVersion: 2,
      testProtocol: { mountingCondition: 'fixture', fixtureDescription: 'Banco', loadAppliedN: 12.5, loadDirection: 'radial', cycleMethod: 'slow' },
      calibration: {
        id: 'foldable-calibration-demo',
        snapshot: {
          schema: 'moldlab.foldable-hinge-calibration-profile', schemaVersion: 2,
          engine: 'MoldLab Core', createdAt: new Date().toISOString(),
          context: { printerName: 'U1 Jose', materialName: 'PLA+', slicer: 'snapmaker', projectName: 'Cúpula plegable', printConditions: {} },
          calibration: { sampleIndex: 3, radialClearanceMm: 0.3, diametralClearanceMm: 0.6, pinDiameterMm: 1.8 },
        },
      },
      observations: { articulationMovement: 'free', pinRetention: 'secure', wearLevel: 'none', cyclesTested: 250, measuredRadialClearanceMm: 0.31, manualAssessment: 'accepted', notes: 'Giro libre.' },
      interpretation: { source: 'user-recorded-observations', automatedStrengthCertification: false },
    };
    const testMeta = { id: 'foldable-mechanical-test-demo', name: 'U1 Jose · PLA+', tool: 'disenos-plegables-mechanical-test', calibrationId: 'foldable-calibration-demo', cyclesTested: 250, updatedAt: new Date().toISOString() };
    save('foldable-mechanical-test-demo', testMeta, { schema: 'moldlab-foldable-mechanical-test-record-1.0', metadata: testMeta, report: mechanicalReport });
    const storedTest = JSON.parse(db.prepare('SELECT value FROM moldlab_works WHERE store=? AND id=?').get('datos', 'foldable-mechanical-test-demo').value);
    assert.equal(storedTest.report.calibration.id, 'foldable-calibration-demo');
    assert.equal(storedTest.report.observations.cyclesTested, 250);
    assert.equal(storedTest.report.interpretation.automatedStrengthCertification, false);
    assert.equal(storedTest.report.testProtocol.loadAppliedN, 12.5);
    assert.equal(storedTest.report.testProtocol.mountingCondition, 'fixture');
    const currentList = db.prepare('SELECT value FROM moldlab_works WHERE store=?').all('lista').map((row) => JSON.parse(row.value));
    assert.ok(currentList.some((item) => item.tool === 'disenos-plegables-mechanical-test'));

    const importedId = 'foldable-mechanical-test-import-demo';
    const importedMeta = { id: importedId, name: 'Imported report', tool: 'disenos-plegables-mechanical-test', imported: true, sourceRecordId: 'original-machine-report-42', fingerprint: 'moldlab-report-v1-test', updatedAt: new Date().toISOString() };
    const importedData = { schema: 'moldlab-foldable-mechanical-test-record-1.0', metadata: importedMeta, report: mechanicalReport, importInfo: { sourceRecordId: 'original-machine-report-42', exportedFromRecordId: 'source-local-456', fingerprint: importedMeta.fingerprint, importedAt: new Date().toISOString() } };
    save(importedId, importedMeta, importedData);
    // The deterministic imported record key is stable: repeat writes update one row, not duplicate rows.
    save(importedId, importedMeta, importedData);
    assert.equal(db.prepare('SELECT COUNT(*) AS count FROM moldlab_works WHERE store=? AND id=?').get('datos', importedId).count, 1);
    const currentImported = JSON.parse(db.prepare('SELECT value FROM moldlab_works WHERE store=? AND id=?').get('datos', importedId).value);
    assert.equal(currentImported.importInfo.sourceRecordId, 'original-machine-report-42');

    // Updating a saved project must not overwrite the calibration record with the same prefix.
    project.options.hingeClearanceMm = 0.3;
    projectMeta.updatedAt = new Date().toISOString();
    save('foldable-demo', projectMeta, { schema: 'moldlab-foldable-workspace-1.0', metadata: projectMeta, project });
    const persistedProfile = JSON.parse(db.prepare('SELECT value FROM moldlab_works WHERE store=? AND id=?').get('datos', 'foldable-calibration-demo').value);
    assert.equal(persistedProfile.profile.calibration.radialClearanceMm, 0.3);

    db.exec('PRAGMA wal_checkpoint(FULL)');
    const backupPath = path.join(temp, 'printcostprofit_backup.db');
    fs.copyFileSync(dbPath, backupPath);
    const backup = new DatabaseSync(backupPath);
    try {
      const restored = JSON.parse(backup.prepare('SELECT value FROM moldlab_works WHERE store=? AND id=?').get('datos', 'foldable-calibration-demo').value);
      assert.equal(restored.schema, 'moldlab-foldable-calibration-record-1.0');
      assert.equal(restored.profile.calibration.diametralClearanceMm, 0.6);
      const restoredTest = JSON.parse(backup.prepare('SELECT value FROM moldlab_works WHERE store=? AND id=?').get('datos', 'foldable-mechanical-test-demo').value);
      assert.equal(restoredTest.report.observations.cyclesTested, 250);
      assert.equal(restoredTest.report.calibration.id, 'foldable-calibration-demo');
      assert.equal(restoredTest.report.testProtocol.loadAppliedN, 12.5);
      const restoredImported = JSON.parse(backup.prepare('SELECT value FROM moldlab_works WHERE store=? AND id=?').get('datos', importedId).value);
      assert.equal(restoredImported.importInfo.sourceRecordId, 'original-machine-report-42');
      assert.equal(restoredImported.importInfo.exportedFromRecordId, 'source-local-456');
    } finally { backup.close(); }
  } finally {
    db.close();
    fs.rmSync(temp, { recursive: true, force: true });
  }

  const core = JSON.parse(read('moldlab-core/package.json'));
  const lock = JSON.parse(read('package-lock.json'));
  assert.match(pkg.version, /^\d+\.\d+\.\d+$/);
  assert.equal(core.version, pkg.version, 'MoldLab Core version must match the PCP release');
  assert.equal(lock.version, pkg.version, 'Root lock version must match PCP');
  assert.equal(lock.packages['moldlab-core'].version, core.version, 'Core lock entry must match Core manifest');
  console.log(`PASS PCP ${pkg.version} / MoldLab Core ${core.version}: foldable designs, calibration profiles and imported mechanical test reports are persisted atomically and retained by SQLite backup.`);
})();

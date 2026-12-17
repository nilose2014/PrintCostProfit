'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Worker } = require('node:worker_threads');

const root = path.resolve(__dirname, '..');
const workerFile = path.join(root, 'desktop/electron/orca-bed-profile-worker.cjs');

test('Bambu bed and selected printer/process/filament presets resolve in a worker without blocking the caller', async () => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'pcp-profile-worker-'));
  try {
    const roaming = path.join(temp, 'Roaming');
    const base = path.join(roaming, 'BambuStudio');
    const config = path.join(base, 'BambuStudio.conf');
    const user = '448worker';
    const machineDir = path.join(base, 'user', user, 'machine');
    const processDir = path.join(base, 'user', user, 'process');
    const filamentDir = path.join(base, 'user', user, 'filament');
    for (const dir of [machineDir, processDir, filamentDir]) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(config, '[app]\npreset_folder = 448worker\n[presets]\nmachine = "Bambu Lab A1"\nprocess = "0.20 Standard"\nfilaments = "PLA Basic;PETG HF"\n', 'utf8');
    fs.writeFileSync(path.join(machineDir, 'Bambu Lab A1.json'), JSON.stringify({
      name: 'Bambu Lab A1', printable_area: [[0, 0], [256, 0], [256, 256], [0, 256]],
      nozzle_diameter: ['0.4'], printable_height: 256, printer_model: 'A1',
    }));
    fs.writeFileSync(path.join(processDir, '0.20 Standard.json'), JSON.stringify({
      name: '0.20 Standard', layer_height: 0.2, wall_loops: 3, sparse_infill_density: '15%',
    }));
    for (const [name, type, colour, nozzle, bed] of [
      ['PLA Basic', 'PLA', '#11AA22', 220, 55],
      ['PETG HF', 'PETG', '#CC5500', 250, 70],
    ]) {
      fs.writeFileSync(path.join(filamentDir, `${name}.json`), JSON.stringify({
        name, filament_type: [type], filament_colour: [colour], nozzle_temperature: [nozzle], bed_temperature: [bed],
      }));
    }

    let eventLoopTicked = false;
    setTimeout(() => { eventLoopTicked = true; }, 0);
    const result = await new Promise((resolve, reject) => {
      const worker = new Worker(workerFile, { workerData: {
        appDataPath: roaming, roamingPath: roaming,
        executablePath: path.join(temp, 'Apps', 'BambuStudio', 'BambuStudio.exe'),
        targetSlicer: 'bambu',
      } });
      worker.once('message', (message) => {
        if (message?.ok === true) resolve(message.profile);
        else reject(new Error(message?.error || 'The profile worker did not resolve the selected Bambu profile.'));
      });
      worker.once('error', reject);
      worker.once('exit', (code) => { if (code !== 0) reject(new Error(`Worker exited with code ${code}`)); });
    });
    assert.equal(eventLoopTicked, true, 'the caller event loop remains responsive while profile files are scanned');
    assert.equal(result.ok, true, result.error);
    assert.equal(result.slicer, 'bambu');
    assert.equal(result.printer, 'Bambu Lab A1');
    assert.equal(result.width, 256);
    assert.equal(result.depth, 256);
    assert.equal(result.profileSettingsComplete, true);
    assert.deepEqual(result.activeProfiles.filaments.map((item) => item.name), ['PLA Basic', 'PETG HF']);
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
});


test('Electron package includes the unpacked profile worker and its resolver', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  const main = fs.readFileSync(path.join(root, 'desktop/electron/main.cjs'), 'utf8');
  const packagedFiles = new Set(pkg.build?.files || []);
  const unpackedFiles = new Set(pkg.build?.asarUnpack || []);
  assert.ok(packagedFiles.has('desktop/electron/orca-bed-profile-worker.cjs'));
  assert.ok(packagedFiles.has('desktop/electron/orca-bed-profile.cjs'));
  assert.ok(unpackedFiles.has('desktop/electron/orca-bed-profile-worker.cjs'));
  assert.ok(unpackedFiles.has('desktop/electron/orca-bed-profile.cjs'));
  assert.match(main, /new Worker\(workerPath, \{ workerData: options \}\)/);
  assert.match(main, /app\.isPackaged\s*\?\s*path\.join\(process\.resourcesPath,\s*'app\.asar\.unpacked'/);
  assert.doesNotMatch(main, /resolveActiveSlicerBedProfile\(\{/,
    'the Electron main process must not synchronously scan slicer profiles');
});

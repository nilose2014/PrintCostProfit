'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { resolveActiveSlicerBedProfile } = require('../desktop/electron/orca-bed-profile.cjs');

const writeJson = (file, value) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
};

test('Snapmaker Orca underscore AppData folder resolves active U1, process and all filament presets', () => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'pcp-415-snapmaker-root-'));
  try {
    const roaming = path.join(temp, 'Roaming');
    const root = path.join(roaming, 'Snapmaker_Orca');
    const selected = '842731';
    fs.mkdirSync(root, { recursive: true });
    fs.writeFileSync(path.join(root, 'Snapmaker_Orca.conf'),
      `[app]\npreset_folder = ${selected}\n[presets]\nmachine = "Snapmaker U1 (0.4 nozzle)"\nprocess = "0.20 Standard @Snapmaker U1"\nfilaments = "PETG HF;PLA Basic;PETG HF;PLA Basic"\n`, 'utf8');

    const machineDir = path.join(root, 'user', selected, 'machine');
    const processDir = path.join(root, 'user', selected, 'process');
    const filamentDir = path.join(root, 'user', selected, 'filament');
    writeJson(path.join(machineDir, 'Snapmaker U1 (0.4 nozzle).json'), {
      name: 'Snapmaker U1 (0.4 nozzle)', printer_model: 'Snapmaker U1',
      nozzle_diameter: ['0.4'], printable_height: 270,
      printable_area: ['-135x-130', '135x-130', '135x140', '-135x140'],
    });
    writeJson(path.join(processDir, '0.20 Standard @Snapmaker U1.json'), {
      name: '0.20 Standard @Snapmaker U1', layer_height: 0.2,
      initial_layer_print_height: 0.2, wall_loops: 3, sparse_infill_density: '15%',
    });
    const filament = (name, type, nozzle, bed) => ({
      name, filament_type: [type], filament_vendor: ['Snapmaker'],
      nozzle_temperature: [nozzle], nozzle_temperature_initial_layer: [nozzle],
      bed_temperature: [bed], filament_flow_ratio: [1], filament_density: [1.24],
    });
    writeJson(path.join(filamentDir, 'PETG HF.json'), filament('PETG HF', 'PETG', 245, 75));
    writeJson(path.join(filamentDir, 'PLA Basic.json'), filament('PLA Basic', 'PLA', 215, 60));

    const profile = resolveActiveSlicerBedProfile({
      appDataPath: path.join(temp, 'PCP'), roamingPath: roaming,
      executablePath: path.join(temp, 'Apps', 'snapmaker-orca.exe'), targetSlicer: 'snapmaker',
    });
    assert.equal(profile.ok, true, profile.error);
    assert.equal(profile.slicer, 'snapmaker');
    assert.equal(profile.printer, 'Snapmaker U1 (0.4 nozzle)');
    assert.equal(profile.activeProfiles.complete, true, JSON.stringify(profile.activeProfiles.missingRequiredSettings));
    assert.equal(profile.activeProfiles.process.name, '0.20 Standard @Snapmaker U1');
    // Snapmaker's plural `filaments` setting is a preset list, not a per-tool
    // channel map. Keep unique available profiles here; explicit repeated
    // per-channel assignments are supplied later through selectionOverrides.
    assert.deepEqual(profile.activeProfiles.filaments.map((item) => item.name), ['PETG HF', 'PLA Basic']);
    assert.ok(profile.configPath.endsWith('Snapmaker_Orca.conf'));
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
});

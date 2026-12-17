'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { resolveActiveSlicerBedProfile } = require('../desktop/electron/orca-bed-profile.cjs');
const workspaceSource = fs.readFileSync(path.join(__dirname, '../moldlab-workspace/thermoform-workspace.mjs'), 'utf8');
const translations = fs.readFileSync(path.join(__dirname, '../js/traducciones.js'), 'utf8');

const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'pcp-416-snapmaker-profile-picker-'));
const roaming = path.join(temp, 'Roaming');
const root = path.join(roaming, 'Snapmaker_Orca');
const machineName = 'Snapmaker U1 (0.4 nozzle)';
const write = (file, value) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
};

try {
  // Snapmaker config exposes the selected machine but not a selected process.
  // Its plural filament entry can contain the complete preset list, not the four
  // active physical channel assignments. MoldLab must let the user choose those.
  fs.mkdirSync(root, { recursive: true });
  fs.writeFileSync(path.join(root, 'Snapmaker_Orca.conf'), [
    '[presets]',
    `machine = "${machineName}"`,
    'filaments = "Generic PETG;Generic PETG @0.2 nozzle;Generic PLA @U1 0.4 nozzle;Snapmaker PETG HF @U1 0.4 nozzle"',
    '',
  ].join('\n'), 'utf8');

  write(path.join(root, 'user', 'default', 'machine', `${machineName}.json`), {
    name: machineName,
    printer_model: 'Snapmaker U1',
    nozzle_diameter: ['0.4'],
    printable_height: 270,
    printable_area: ['0x0', '270x0', '270x270', '0x270'],
  });
  write(path.join(root, 'system', 'Snapmaker', 'process', 'fdm_process_U1_0.20.json'), {
    name: 'fdm_process_U1_0.20', layer_height: 0.2, wall_loops: 3,
  });
  write(path.join(root, 'system', 'Snapmaker', 'process', '0.20 Standard @Snapmaker U1 (0.4 nozzle).json'), {
    name: '0.20 Standard @Snapmaker U1 (0.4 nozzle)',
    type: 'process', inherits: 'fdm_process_U1_0.20',
    compatible_printers: [machineName],
  });
  write(path.join(root, 'system', 'Snapmaker', 'process', '0.20 Standard @Snapmaker U1 (0.2 nozzle).json'), {
    name: '0.20 Standard @Snapmaker U1 (0.2 nozzle)',
    type: 'process', layer_height: 0.2, wall_loops: 3,
    compatible_printers: ['Snapmaker U1 (0.2 nozzle)'],
  });

  const filamentBase = {
    filament_type: ['PETG HF'], filament_vendor: ['Snapmaker'],
    nozzle_temperature: [250], nozzle_temperature_initial_layer: [255],
    bed_temperature: [80], bed_temperature_initial_layer: [80], filament_flow_ratio: [0.98],
  };
  write(path.join(root, 'system', 'Snapmaker', 'filament', 'Snapmaker PETG HF @U1 0.4 nozzle.json'), {
    name: 'Snapmaker PETG HF @U1 0.4 nozzle', type: 'filament',
    compatible_printers: [machineName], ...filamentBase,
  });
  write(path.join(root, 'system', 'Snapmaker', 'filament', 'Snapmaker PETG HF @U1 0.2 nozzle.json'), {
    name: 'Snapmaker PETG HF @U1 0.2 nozzle', type: 'filament',
    compatible_printers: ['Snapmaker U1 (0.2 nozzle)'], ...filamentBase,
  });
  write(path.join(root, 'system', 'Snapmaker', 'filament', 'Generic PETG @0.2 nozzle.json'), {
    name: 'Generic PETG @0.2 nozzle', type: 'filament',
    compatible_printers: ['Other printer (0.2 nozzle)'], ...filamentBase,
  });
  write(path.join(root, 'system', 'Snapmaker', 'filament', 'Generic PLA @U1 0.4 nozzle.json'), {
    name: 'Generic PLA @U1 0.4 nozzle', type: 'filament',
    compatible_printers: [machineName],
    filament_type: ['PLA'], filament_vendor: ['Generic'], nozzle_temperature: [215],
    nozzle_temperature_initial_layer: [220], bed_temperature: [60], bed_temperature_initial_layer: [60],
  });

  const baseOptions = {
    appDataPath: roaming, roamingPath: roaming,
    executablePath: path.join(temp, 'Apps', 'Snapmaker Orca', 'SnapmakerOrca.exe'),
    targetSlicer: 'snapmaker',
  };
  const incomplete = resolveActiveSlicerBedProfile(baseOptions);
  assert.equal(incomplete.ok, true, incomplete.error);
  assert.equal(incomplete.printer, machineName);
  assert.equal(incomplete.profileSettingsComplete, false, 'no process and no confirmed channel assignments must remain incomplete');
  assert.ok(incomplete.availablePresets.processes.some((preset) => preset.name === '0.20 Standard @Snapmaker U1 (0.4 nozzle)'), 'the compatible U1 0.4 process must be offered');
  assert.match(workspaceSource, /exactStandard\s*=\s*processNames\.filter/);
  assert.match(workspaceSource, /saved\.process \|\| selected\.process \|\| suggestedProcess/, 'the exact-machine standard profile is proposed when Snapmaker has no active process');
  assert.match(workspaceSource, /error\.profile = profile;[\s\S]{0,80}throw error;/, 'an insufficient number of saved channels must reopen the profile picker instead of dead-ending');
  assert.match(workspaceSource, /selected\.filaments\.length === channelCount/, 'a long list of available presets must not be mistaken for active U1 channel assignments');
  assert.match(translations, /El laminador no ha indicado un proceso activo o los canales de filamento/);
  assert.match(translations, /Completa los perfiles de impresión/);
  assert.ok(!incomplete.availablePresets.processes.some((preset) => preset.name.includes('(0.2 nozzle)')), 'other-nozzle processes must be excluded');
  assert.ok(incomplete.availablePresets.filaments.some((preset) => preset.name === 'Snapmaker PETG HF @U1 0.4 nozzle'), 'the selected U1 0.4 filament must be offered');
  assert.ok(!incomplete.availablePresets.filaments.some((preset) => preset.name.includes('0.2 nozzle')), 'filaments for another nozzle must be excluded');

  const filament = 'Snapmaker PETG HF @U1 0.4 nozzle';
  const complete = resolveActiveSlicerBedProfile({
    ...baseOptions,
    selectionOverrides: {
      process: '0.20 Standard @Snapmaker U1 (0.4 nozzle)',
      filaments: [filament, filament, filament, filament],
    },
  });
  assert.equal(complete.profileSettingsComplete, true, JSON.stringify(complete.activeProfiles.missingRequiredSettings));
  assert.equal(complete.activeProfiles.process.name, '0.20 Standard @Snapmaker U1 (0.4 nozzle)');
  assert.deepEqual(complete.activeProfiles.filaments.map((item) => item.name), [filament, filament, filament, filament]);
  assert.equal(Number(complete.activeProfiles.process.settings.layer_height), 0.2);
  assert.equal(Number(complete.activeProfiles.process.settings.wall_loops), 3);
  assert.deepEqual(complete.activeProfiles.filaments.map((item) => item.settings.filament_type[0]), ['PETG HF', 'PETG HF', 'PETG HF', 'PETG HF']);

  console.log('PASS PCP 2.0.418: Snapmaker U1 without a saved process exposes compatible presets; four explicit per-channel filament selections resolve complete inherited profiles and reject other nozzle sizes.');
} finally {
  fs.rmSync(temp, { recursive: true, force: true });
}

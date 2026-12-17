'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { resolveActiveSlicerBedProfile } = require('../desktop/electron/orca-bed-profile.cjs');

const root = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'moldlab-workspace/index.html'), 'utf8');
const workspace = fs.readFileSync(path.join(root, 'moldlab-workspace/thermoform-workspace.mjs'), 'utf8');
const translations = fs.readFileSync(path.join(root, 'js/traducciones.js'), 'utf8');

test('MoldLab requires an explicitly selected slicer and refuses generic parameterless 3MF exports', () => {
  for (const target of ['snapmaker', 'bambu', 'orca', 'creality']) {
    assert.match(html, new RegExp(`<option(?=[^>]*\\bvalue="${target}")[^>]*>`), `${target} target is selectable`);
  }
  assert.match(html, /id="thermoform-check-export-profile"/);
  assert.match(workspace, /requestBedProfile\(targetSlicer,\s*selectionOverrides\)/, 'profile lookup uses the explicit target selected in the UI');
  assert.match(workspace, /profileSettingsComplete === true/);
  assert.match(workspace, /active\?\.complete === true/);
  assert.match(workspace, /active\.filaments\.length < requiredChannels/, 'every MoldLab output channel must have a selected filament profile');
  assert.match(workspace, /No se exportará un 3MF genérico sin parámetros de impresión/);
  assert.doesNotMatch(workspace, /requestBedProfile\('auto'\)/, 'export does not silently resolve the integrated slicer');
  assert.doesNotMatch(workspace, /generic-kit-layout-fallback/, 'kit export has no fictional bed fallback');
  assert.match(translations, /Laminador de destino/);
  assert.match(translations, /Comprobar perfiles de impresión/);
  assert.match(translations, /El proyecto requiere \{required\} canales de filamento/);
});

test('Bambu Studio INI selections resolve machine, custom process and every selected filament preset', async () => {
  const { buildSlicerProjectSettings } = await import('../moldlab-core/src/export/browser-3mf.mjs');
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'pcp-410-bambu-profile-'));
  try {
    const roaming = path.join(temp, 'Roaming');
    const base = path.join(roaming, 'BambuStudio');
    const config = path.join(base, 'BambuStudio.conf');
    const selectedUser = '321654987';
    const machineDir = path.join(base, 'user', selectedUser, 'machine');
    const processDir = path.join(base, 'user', selectedUser, 'process');
    const filamentDir = path.join(base, 'user', selectedUser, 'filament');
    const staleProcessDir = path.join(base, 'user', 'default', 'process');
    const staleMachineDir = path.join(base, 'user', 'default', 'machine');
    for (const dir of [machineDir, processDir, filamentDir, staleProcessDir, staleMachineDir]) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(config, '[app]\npreset_folder = 321654987\n[presets]\nmachine = "Bambu Lab A1"\nprocess = "costura petg ok 0.2"\nfilaments = "PETG HF;PLA Basic"\n', 'utf8');
    fs.writeFileSync(path.join(machineDir, 'Bambu Lab A1.json'), JSON.stringify({
      name: 'Bambu Lab A1', printable_area: [[0, 0], [256, 0], [256, 256], [0, 256]],
      nozzle_diameter: ['0.4'], printable_height: 256, printer_model: 'A1', machine_start_gcode: 'G28',
    }));
    fs.writeFileSync(path.join(staleMachineDir, 'Bambu Lab A1.json'), JSON.stringify({
      name: 'Bambu Lab A1', printable_area: [[0, 0], [220, 0], [220, 220], [0, 220]],
      nozzle_diameter: ['0.4'], printable_height: 180, printer_model: 'A1-stale',
    }));
    fs.writeFileSync(path.join(processDir, 'costura petg ok 0.2.json'), JSON.stringify({
      name: 'costura petg ok 0.2', layer_height: 0.2, initial_layer_print_height: 0.2,
      wall_loops: 3, sparse_infill_density: '15%', print_speed: 45,
    }));
    fs.writeFileSync(path.join(staleProcessDir, 'costura petg ok 0.2.json'), JSON.stringify({
      name: 'costura petg ok 0.2', layer_height: 0.28, wall_loops: 2, print_speed: 80,
    }));
    fs.writeFileSync(path.join(filamentDir, 'PETG HF.json'), JSON.stringify({
      name: 'PETG HF', filament_type: ['PETG HF'], filament_vendor: ['Bambu Lab'], filament_id: 'GFL99',
      nozzle_temperature: [250], nozzle_temperature_initial_layer: [255], bed_temperature: [70],
      filament_flow_ratio: [0.98], default_filament_colour: [40 / 255, 93 / 255, 6 / 255],
    }));
    fs.writeFileSync(path.join(filamentDir, 'PLA Basic.json'), JSON.stringify({
      name: 'PLA Basic', filament_type: ['PLA'], filament_vendor: ['Bambu Lab'], filament_id: 'GFL99',
      nozzle_temperature: [220], nozzle_temperature_initial_layer: [220], bed_temperature: [55],
      filament_flow_ratio: [1], default_filament_colour: ['#DC320F'],
    }));

    const profile = resolveActiveSlicerBedProfile({
      appDataPath: roaming, roamingPath: roaming,
      executablePath: path.join(temp, 'Apps', 'BambuStudio', 'BambuStudio.exe'),
      targetSlicer: 'bambu',
    });
    assert.equal(profile.ok, true, profile.error);
    assert.equal(profile.slicer, 'bambu');
    assert.equal(profile.printer, 'Bambu Lab A1');
    assert.equal(profile.printableHeight, 256, 'active Bambu user machine preset wins over the stale default folder');
    assert.equal(profile.activeProfiles.machine.settings.printer_model, 'A1');
    assert.equal(profile.profileSettingsComplete, true);
    assert.equal(profile.activeProfiles.process.name, 'costura petg ok 0.2');
    assert.deepEqual(profile.activeProfiles.filaments.map((item) => item.name), ['PETG HF', 'PLA Basic']);
    assert.deepEqual(profile.activeProfiles.filaments.map((item) => item.color), ['#285D06', '#DC320F'], 'selected profile default colours are exposed to native 3MF mapping');
    assert.deepEqual(profile.availablePresets.filaments.find((item) => item.name === 'PETG HF')?.color, '#285D06');

    const settings = JSON.parse(buildSlicerProjectSettings({
      bedProfile: profile, targetSlicer: 'bambu', channelColors: ['#285D06', '#DC320F'],
    }, ['#285D06', '#DC320F']));
    assert.equal(settings.printer_settings_id, 'Bambu Lab A1 0.4 nozzle');
    assert.equal(settings.print_settings_id, 'costura petg ok 0.2');
    assert.equal(settings.layer_height, 0.2);
    assert.equal(settings.wall_loops, 3, 'the selected Bambu user folder wins over the stale default folder');
    assert.equal(settings.print_speed, 45);
    assert.deepEqual(settings.filament_settings_id, ['PETG HF', 'PLA Basic']);
    assert.deepEqual(settings.filament_type, ['PETG HF', 'PLA']);
    assert.deepEqual(settings.nozzle_temperature, [250, 220]);
    assert.deepEqual(settings.filament_map, ['1', '1'], 'A1 has one physical nozzle; both AMS slots map to extruder 1');
    assert.deepEqual(settings.filament_self_index, ['1', '2']);
    assert.deepEqual(settings.filament_ids, ['GFL99', 'GFL99']);
    for (const [key, value] of Object.entries(settings)) if (Array.isArray(value)) assert.ok(!value.some((item) => item === null || item === undefined), `${key} must not contain null entries`);
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
});

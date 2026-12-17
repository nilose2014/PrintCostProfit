'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { resolveActiveSlicerBedProfile } = require('../desktop/electron/orca-bed-profile.cjs');

const targets = [
  ['snapmaker', 'SnapmakerOrca', 'SnapmakerOrca.conf'],
  ['orca', 'OrcaSlicer', 'OrcaSlicer.conf'],
  ['bambu', 'BambuStudio', 'BambuStudio.conf'],
  ['creality', 'CrealityPrint', 'CrealityPrint.conf'],
];

test('all four slicers resolve their own selected machine, process and filament presets into real 3MF project settings', async () => {
  const { buildSlicerProjectSettings } = await import('../moldlab-core/src/export/browser-3mf.mjs');
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'pcp-active-slicer-presets-'));
  try {
    for (const [target, rootName, configName] of targets) {
      const roaming = path.join(temp, 'Roaming');
      const root = path.join(roaming, rootName);
      const machineDir = path.join(root, 'user', 'machine');
      const processDir = path.join(root, 'user', 'process');
      const filamentDir = path.join(root, 'user', 'filament');
      for (const dir of [machineDir, processDir, filamentDir]) fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(root, configName), JSON.stringify({ presets: {
        machine: 'PCP Test Machine', process: 'PCP Fine 0.16', filaments: ['PCP PLA Green', 'PCP PETG Black'],
      } }));
      fs.writeFileSync(path.join(machineDir, 'PCP Test Machine.json'), JSON.stringify({
        name: 'PCP Test Machine', printable_area: [[0, 0], [256, 0], [256, 256], [0, 256]],
        nozzle_diameter: ['0.4'], printable_height: 250, machine_max_feedrate_x: ['400'],
      }));
      fs.writeFileSync(path.join(processDir, 'PCP Fine 0.16.json'), JSON.stringify({
        name: 'PCP Fine 0.16', layer_height: 0.16, initial_layer_print_height: 0.2,
        wall_loops: 3, sparse_infill_density: '18%', print_speed: 45,
      }));
      fs.writeFileSync(path.join(filamentDir, 'PCP PLA Green.json'), JSON.stringify({
        name: 'PCP PLA Green', filament_type: ['PLA'], filament_vendor: ['PCP'],
        nozzle_temperature: [215], nozzle_temperature_initial_layer: [220],
        bed_temperature: [60], filament_flow_ratio: [0.98], filament_density: [1.24],
      }));

      fs.writeFileSync(path.join(filamentDir, 'PCP PETG Black.json'), JSON.stringify({
        name: 'PCP PETG Black', filament_type: ['PETG'], filament_vendor: ['PCP'],
        nozzle_temperature: [245], nozzle_temperature_initial_layer: [250],
        bed_temperature: [80], filament_flow_ratio: [1.02], filament_density: [1.27],
      }));

      const profile = resolveActiveSlicerBedProfile({
        appDataPath: roaming, roamingPath: roaming,
        executablePath: path.join(temp, 'Apps', rootName, `${rootName}.exe`),
        targetSlicer: target,
      });
      assert.equal(profile.ok, true, `${target} should resolve a valid selected machine`);
      assert.equal(profile.slicer, target);
      assert.equal(profile.profileSettingsComplete, true, `${target} must resolve machine + process + filament`);
      assert.equal(profile.activeProfiles.machine.name, 'PCP Test Machine');
      assert.equal(profile.activeProfiles.process.name, 'PCP Fine 0.16');
      assert.deepEqual(profile.activeProfiles.filaments.map((item) => item.name), ['PCP PLA Green', 'PCP PETG Black']);

      const settings = JSON.parse(buildSlicerProjectSettings({
        bedProfile: profile, targetSlicer: target, channelColors: ['#188A42', '#222222'],
      }, ['#188A42']));
      assert.equal(settings.printer_settings_id, 'PCP Test Machine');
      assert.equal(settings.print_settings_id, 'PCP Fine 0.16');
      assert.equal(Number(settings.layer_height), 0.16);
      assert.equal(Number(settings.wall_loops), 3);
      assert.deepEqual(settings.filament_colour, ['#188A42', '#222222']);
      assert.deepEqual(settings.filament_type, ['PLA', 'PETG']);
      assert.deepEqual(settings.nozzle_temperature, [215, 245]);
      assert.deepEqual(settings.nozzle_temperature_initial_layer, [220, 250]);
      assert.deepEqual(settings.bed_temperature, [60, 80]);
      assert.deepEqual(settings.filament_flow_ratio, [0.98, 1.02]);

      // A project must not claim complete profiles if even one selected filament preset is missing.
      fs.unlinkSync(path.join(filamentDir, 'PCP PETG Black.json'));
      const incomplete = resolveActiveSlicerBedProfile({
        appDataPath: roaming, roamingPath: roaming,
        executablePath: path.join(temp, 'Apps', rootName, `${rootName}.exe`),
        targetSlicer: target,
      });
      assert.equal(incomplete.profileSettingsComplete, false, `${target} must reject a partially resolved selected filament list`);
      assert.equal(incomplete.activeProfiles.complete, false);
      assert.equal(incomplete.activeProfiles.filaments.length, 1);
      fs.writeFileSync(path.join(filamentDir, 'PCP PETG Black.json'), JSON.stringify({
        name: 'PCP PETG Black', filament_type: ['PETG'], filament_vendor: ['PCP'],
        nozzle_temperature: [245], nozzle_temperature_initial_layer: [250],
        bed_temperature: [80], filament_flow_ratio: [1.02], filament_density: [1.27],
      }));
      assert.doesNotMatch(JSON.stringify(settings), /Bambu Lab A1|Bambu A1/);
    }
  } finally { fs.rmSync(temp, { recursive: true, force: true }); }
});

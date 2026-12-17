import test from 'node:test';
import assert from 'node:assert/strict';
import { generarAjustesProyecto } from '../src/export/professional-3mf.mjs';

test('Bambu export never invents machine, process or filament presets without active profiles', () => {
  const settings = JSON.parse(generarAjustesProyecto(['#12AB34', '#ABCDEF'], {
    multiPlate: true, targetSlicer: 'bambu',
  }));
  assert.deepEqual(settings, { filament_colour: ['#12AB34', '#ABCDEF'] });
});

test('Bambu export derives profile metadata and filament parameters only from selected active profiles', () => {
  const activeProfiles = {
    complete: true,
    machine: { name: 'Snapmaker U1', settings: { printer_model: 'Snapmaker U1', nozzle_diameter: ['0.4'], name: 'U1 profile', type: 'machine' } },
    process: { name: '0.20 Quality PCP', settings: { layer_height: 0.2, print_speed: 60, name: '0.20 Quality PCP', type: 'process' } },
    filaments: [
      { name: 'PLA Verde PCP', settings: { filament_type: ['PLA'], filament_vendor: ['PCP'], filament_id: 'PCP-PLA-GREEN', nozzle_temperature: [210] } },
      { name: 'PETG Azul PCP', settings: { filament_type: ['PETG'], filament_vendor: ['PCP'], filament_id: 'PCP-PETG-BLUE', nozzle_temperature: [240] } },
    ],
  };
  const settings = JSON.parse(generarAjustesProyecto(['#12AB34', '#ABCDEF'], {
    multiPlate: true, targetSlicer: 'bambu', activeProfiles,
  }));
  assert.equal(settings.printer_settings_id, 'Snapmaker U1');
  assert.equal(settings.print_settings_id, '0.20 Quality PCP');
  assert.deepEqual(settings.filament_settings_id, ['PLA Verde PCP', 'PETG Azul PCP']);
  assert.deepEqual(settings.filament_type, [['PLA'], ['PETG']]);
  assert.deepEqual(settings.nozzle_temperature, [[210], [240]]);
  assert.deepEqual(settings.filament_colour, ['#12AB34', '#ABCDEF']);
  assert.doesNotMatch(JSON.stringify(settings), /Generic PLA @BBL A1|Bambu PLA Basic|GFL99/);
});


test('export falls back to colours only when active filament profiles do not cover every material slot', () => {
  const settings = JSON.parse(generarAjustesProyecto(['#12AB34', '#ABCDEF'], {
    multiPlate: true, targetSlicer: 'bambu', activeProfiles: {
      complete: true,
      machine: { name: 'Bambu Lab A1', settings: { printer_model: 'Bambu Lab A1' } },
      process: { name: '0.20 Standard', settings: { layer_height: 0.2 } },
      filaments: [{ name: 'PLA', settings: { filament_type: ['PLA'] } }],
    },
  }));
  assert.deepEqual(settings, { filament_colour: ['#12AB34', '#ABCDEF'] });
});

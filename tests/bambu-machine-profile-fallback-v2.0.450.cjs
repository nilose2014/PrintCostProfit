'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Worker } = require('node:worker_threads');
const { resolveActiveSlicerBedProfile } = require('../desktop/electron/orca-bed-profile.cjs');


function writeJson(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(value, null, 2), 'utf8');
}

test('Bambu project filename is rejected; staged machine, process and filament selection produces native 3MF profiles', async () => {
  const { buildSlicerProjectSettings } = await import('../moldlab-core/src/export/browser-3mf.mjs');
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'pcp-bambu-machine-450-'));
  const previousAppData = process.env.APPDATA;
  const previousUserProfile = process.env.USERPROFILE;
  try {
    const roaming = path.join(temp, 'Roaming');
    // Emulate the Windows environment with an isolated user profile. The test
    // must exercise the resolver's normal environment lookup, but must not let
    // the developer's actual Bambu installation take precedence over this fixture.
    process.env.APPDATA = roaming;
    process.env.USERPROFILE = path.join(temp, 'WindowsUser');
    const base = path.join(roaming, 'BambuStudio');
    const presetFolder = 'pcp449';
    const userRoot = path.join(base, 'user', presetFolder);
    const filename = '(Árbol-navideño-de-ganchillo-con-estrella-proyecto-multiplaca-4-placas.3mf)';
    fs.mkdirSync(base, { recursive: true });
    fs.writeFileSync(path.join(base, 'BambuStudio.conf'), [
      '[app]',
      `preset_folder = ${presetFolder}`,
      '[presets]',
      `machine = "${filename}"`,
      '',
    ].join('\n'), 'utf8');

    writeJson(path.join(userRoot, 'machine', 'Bambu Lab A1.json'), {
      name: 'Bambu Lab A1',
      printer_model: 'Bambu Lab A1',
      nozzle_diameter: ['0.4'],
      printable_height: 256,
      printable_area: [[0, 0], [256, 0], [256, 256], [0, 256]],
      single_extruder_multi_material: '1',
    });
    writeJson(path.join(userRoot, 'process', '0.20 Standard.json'), {
      name: '0.20 Standard',
      layer_height: 0.2,
      wall_loops: 3,
      compatible_printers: ['Bambu Lab A1'],
      sparse_infill_density: '15%',
    });
    writeJson(path.join(userRoot, 'filament', 'PLA Basic.json'), {
      name: 'PLA Basic', filament_type: ['PLA'], filament_colour: ['#19B34A'],
      nozzle_temperature: [220], bed_temperature: [55], compatible_printers: ['Bambu Lab A1'],
    });
    writeJson(path.join(userRoot, 'filament', 'PETG HF.json'), {
      name: 'PETG HF', filament_type: ['PETG'], filament_colour: ['#E05A2A'],
      nozzle_temperature: [250], bed_temperature: [70], compatible_printers: ['Bambu Lab A1'],
    });

    const options = {
      appDataPath: roaming,
      roamingPath: roaming,
      executablePath: path.join(temp, 'Apps', 'BambuStudio', 'BambuStudio.exe'),
      targetSlicer: 'bambu',
    };
    const unselected = resolveActiveSlicerBedProfile(options);
    assert.equal(unselected.ok, true, 'the invalid project title is ignored and the only installed real machine is safely selected');
    assert.equal(unselected.printer, 'Bambu Lab A1');
    assert.equal(unselected.activeProfiles.selected.machine, 'Bambu Lab A1');
    assert.ok(!String(unselected.printer).includes(filename), 'the project file name is never surfaced as a printer profile name');

    const runProfileWorker = (selectionOverrides) => new Promise((resolve, reject) => {
      const worker = new Worker(path.join(__dirname, '../desktop/electron/orca-bed-profile-worker.cjs'), {
        workerData: { ...options, selectionOverrides },
      });
      worker.once('message', (message) => message?.ok === true
        ? resolve(message.profile)
        : reject(new Error(message?.error || 'Profile worker did not resolve selected machine.')));
      worker.once('error', reject);
      worker.once('exit', (code) => { if (code !== 0) reject(new Error(`Profile worker exited with ${code}`)); });
    });

    // First pass: selecting only the real printer must be accepted even though
    // process/filament selects are still empty. The resolver then returns the
    // compatible presets for the second picker stage.
    const machinePass = await runProfileWorker({ machine: 'Bambu Lab A1' });
    assert.equal(machinePass.ok, true, machinePass.error);
    assert.equal(machinePass.printer, 'Bambu Lab A1');
    assert.equal(machinePass.profileSettingsComplete, false);
    assert.equal(machinePass.activeProfiles.selected.machine, 'Bambu Lab A1');
    assert.ok(machinePass.availablePresets.processes.some((item) => item.name === '0.20 Standard'));
    assert.ok(machinePass.availablePresets.filaments.some((item) => item.name === 'PLA Basic'));
    assert.ok(machinePass.availablePresets.filaments.some((item) => item.name === 'PETG HF'));

    // Second pass: explicit process and per-channel filaments produce the
    // completed native profile consumed by the four-plate 3MF exporter.
    const resolved = await runProfileWorker({
      machine: 'Bambu Lab A1',
      process: '0.20 Standard',
      filaments: ['PLA Basic', 'PETG HF'],
    });
    assert.equal(resolved.ok, true, resolved.error);
    assert.equal(resolved.printer, 'Bambu Lab A1');
    assert.equal(resolved.width, 256);
    assert.equal(resolved.depth, 256);
    assert.equal(resolved.profileSettingsComplete, true);
    assert.equal(resolved.activeProfiles.selected.process, '0.20 Standard');
    assert.deepEqual(resolved.activeProfiles.selected.filaments, ['PLA Basic', 'PETG HF']);

    const nativeSettings = JSON.parse(buildSlicerProjectSettings({
      bedProfile: resolved,
      targetSlicer: 'bambu',
      channelCount: 2,
      channelColors: ['#19B34A', '#E05A2A'],
    }));
    assert.equal(nativeSettings.printer_settings_id, 'Bambu Lab A1 0.4 nozzle');
    assert.equal(nativeSettings.print_settings_id, '0.20 Standard');
    assert.deepEqual(nativeSettings.filament_settings_id, ['PLA Basic', 'PETG HF']);
    assert.deepEqual(nativeSettings.filament_colour, ['#19B34A', '#E05A2A']);
    assert.deepEqual(nativeSettings.filament_map, ['1', '1']);
  } finally {
    if (previousAppData === undefined) delete process.env.APPDATA; else process.env.APPDATA = previousAppData;
    if (previousUserProfile === undefined) delete process.env.USERPROFILE; else process.env.USERPROFILE = previousUserProfile;
    fs.rmSync(temp, { recursive: true, force: true });
  }
});

test('Bambu machine name is inferred from real compatible process and filament presets when the slicer config omits the machine', () => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'pcp-bambu-machine-infer-450-'));
  const previousAppData = process.env.APPDATA;
  const previousUserProfile = process.env.USERPROFILE;
  try {
    const roaming = path.join(temp, 'Roaming');
    process.env.APPDATA = roaming;
    process.env.USERPROFILE = path.join(temp, 'WindowsUser');
    const base = path.join(roaming, 'BambuStudio');
    const presetFolder = 'pcp-machine-infer';
    const userRoot = path.join(base, 'user', presetFolder);
    fs.mkdirSync(base, { recursive: true });
    fs.writeFileSync(path.join(base, 'BambuStudio.conf'), [
      '[app]', `preset_folder = ${presetFolder}`, '[presets]', '',
    ].join('\n'), 'utf8');
    const bed = [[0, 0], [256, 0], [256, 256], [0, 256]];
    writeJson(path.join(userRoot, 'machine', 'Bambu Lab A1.json'), {
      name: 'Bambu Lab A1 0.4 nozzle', printer_model: 'Bambu Lab A1', nozzle_diameter: ['0.4'],
      printable_height: 256, printable_area: bed, single_extruder_multi_material: '1',
    });
    writeJson(path.join(userRoot, 'machine', 'Creality K1.json'), {
      name: 'Creality K1', printer_model: 'Creality K1', nozzle_diameter: ['0.4'],
      printable_height: 250, printable_area: bed,
    });
    writeJson(path.join(userRoot, 'process', '0.20 Standard @BBL A1.json'), {
      name: '0.20 Standard @BBL A1', layer_height: 0.2, wall_loops: 3,
      compatible_printers: ['Bambu Lab A1'],
    });
    writeJson(path.join(userRoot, 'filament', 'PETG HF @BBL A1.json'), {
      name: 'PETG HF @BBL A1', filament_type: ['PETG'], filament_colour: ['#C6A36B'],
      nozzle_temperature: [250], bed_temperature: [70], compatible_printers: ['Bambu Lab A1'],
    });
    const resolved = resolveActiveSlicerBedProfile({
      appDataPath: roaming, roamingPath: roaming,
      executablePath: path.join(temp, 'Apps', 'BambuStudio', 'BambuStudio.exe'), targetSlicer: 'bambu',
      selectionOverrides: { process: '0.20 Standard @BBL A1', filaments: ['PETG HF @BBL A1'] },
    });
    assert.equal(resolved.ok, true, resolved.error);
    assert.equal(resolved.printer, 'Bambu Lab A1 0.4 nozzle');
    assert.equal(resolved.activeProfiles.selected.machine, 'Bambu Lab A1 0.4 nozzle');
    assert.equal(resolved.activeProfiles.complete, true);
  } finally {
    if (previousAppData === undefined) delete process.env.APPDATA; else process.env.APPDATA = previousAppData;
    if (previousUserProfile === undefined) delete process.env.USERPROFILE; else process.env.USERPROFILE = previousUserProfile;
    fs.rmSync(temp, { recursive: true, force: true });
  }
});

test('export UI asks for a real installed machine and does not reuse a stale project-name preference', () => {
  const workspace = fs.readFileSync(path.join(__dirname, '../moldlab-workspace/thermoform-workspace.mjs'), 'utf8');
  const html = fs.readFileSync(path.join(__dirname, '../moldlab-workspace/index.html'), 'utf8');
  const machineOnlyPassIndex = workspace.indexOf('const machineOnlyPass = Boolean(machineRequired && machine');
  const processValidationIndex = workspace.indexOf('if (!machineOnlyPass && (!process || !filaments.length || filaments.some((name) => !name)))');
  assert.ok(machineOnlyPassIndex >= 0, 'machine-only first pass must be present');
  assert.ok(processValidationIndex > machineOnlyPassIndex, 'machine-only first pass must be detected before requiring process/filaments');
  assert.match(workspace, /machineRequired\s*\?\s*\(exportMachineProfileSelect\?\.value\s*\|\|\s*''\)/);
  assert.match(workspace, /pendingExportProfile\.profile\?\.activeProfiles\?\.selected\?\.machine\s*\|\|\s*readSavedExportProfileSelections\(target\)\?\.machine/);
  assert.match(workspace, /renderExportProfilePicker\(error\.profile,\s*getExportTargetSlicer\(\)\)/);
  assert.match(html, /id="thermoform-export-machine-profile"/);
  assert.match(html, /Elige el perfil real de la impresora\. El nombre de un archivo 3MF no es un perfil de máquina\./);
  const translations = fs.readFileSync(path.join(__dirname, '../js/traducciones.js'), 'utf8');
  for (const phrase of [
    'Máquina de impresión',
    'Selecciona una máquina',
    'Elige el perfil real de la impresora. El nombre de un archivo 3MF no es un perfil de máquina.',
    'El laminador no ha identificado una máquina válida. Selecciona el perfil real de la impresora entre los perfiles instalados.',
    'No se encontraron perfiles de máquina instalados para {slicer}. Abre el laminador, guarda un perfil de impresora y vuelve a comprobar.',
  ]) {
    const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const match = translations.match(new RegExp(`"${escaped}"\\s*:\\s*(\\[[^\\]]+\\])`));
    assert.ok(match, `missing translation entry: ${phrase}`);
    assert.equal(JSON.parse(match[1]).length, 7, `translation entry must include seven translated locales: ${phrase}`);
  }
});

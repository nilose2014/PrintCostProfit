
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { resolveActiveOrcaBedProfile } = require('../desktop/electron/orca-bed-profile.cjs');

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pcp-orca-bed-profile-259-'));
const appData = path.join(root, 'appdata');
const configRoot = path.join(appData, 'SnapmakerOrca');
const userMachineDir = path.join(configRoot, 'user', 'default', 'machine');
const systemMachineDir = path.join(configRoot, 'system', 'Snapmaker', 'machine');
const bambuRoot = path.join(appData, 'BambuStudio');
const bambuMachineDir = path.join(bambuRoot, 'user', 'default', 'machine');
fs.mkdirSync(userMachineDir, { recursive: true });
fs.mkdirSync(systemMachineDir, { recursive: true });
fs.mkdirSync(bambuMachineDir, { recursive: true });

function writeJson(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

try {
  writeJson(path.join(configRoot, 'SnapmakerOrca.conf'), { presets: { machine: 'Profile Copy A' } });
  writeJson(path.join(bambuRoot, 'BambuStudio.conf'), { presets: { machine: 'Bambu Large' } });
  writeJson(path.join(bambuMachineDir, 'Bambu Large.json'), {
    name: 'Bambu Large', printable_area: ['0x0', '350x0', '350x350', '0x350'],
  });

  // Regression: the user's selected machine defines printable_area=200x200,
  // while its parent carries a different legacy bed_shape=300x220. Orca's
  // PartPlate geometry is based on printable_area, so 200x200 must win.
  writeJson(path.join(userMachineDir, 'Profile Copy A.json'), {
    name: 'Profile Copy A', inherits: 'Wide Printer Base', nozzle_diameter: ['0.4'],
    printable_area: ['0x0', '200x0', '200x200', '0x200'],
  });
  writeJson(path.join(systemMachineDir, 'Wide Printer Base.json'), {
    name: 'Wide Printer Base',
    bed_shape: ['-150x-110', '150x-110', '150x110', '-150x110'],
    printable_area: ['0x0', '210x0', '210x190', '0x190'],
  });
  // A conflicting same-name factory preset must not replace the selected user copy.
  writeJson(path.join(systemMachineDir, 'Profile Copy A.json'), {
    name: 'Profile Copy A', printable_area: ['0x0', '500x0', '500x500', '0x500'],
  });

  let result = resolveActiveOrcaBedProfile({ appDataPath: appData });
  assert.equal(result.ok, true);
  assert.equal(result.printer, 'Profile Copy A');
  assert.equal(result.bedKey, 'printable_area');
  assert.equal(result.width, 200);
  assert.equal(result.depth, 200);
  assert.equal(result.minX, 0);
  assert.deepEqual(result.polygon[0], { x: 0, y: 0 });
  assert.equal(path.basename(result.selectedProfilePath), 'Profile Copy A.json');
  assert.ok(result.selectedProfilePath.toLowerCase().includes(`${path.sep}user${path.sep}`));

  // With two slicers installed, the selected Snapmaker app must still win.
  result = resolveActiveOrcaBedProfile({
    appDataPath: appData,
    executablePath: path.join(root, 'SnapmakerOrca', 'snapmaker-orca.exe'),
  });
  assert.equal(result.printer, 'Profile Copy A');
  assert.equal(result.width, 200);
  assert.equal(result.bedKey, 'printable_area');

  // Inheritance: when the selected user preset has no polygon, use the parent's
  // printable_area before that parent's conflicting bed_shape.
  writeJson(path.join(configRoot, 'SnapmakerOrca.conf'), { presets: { machine: 'Inherited Copy' } });
  writeJson(path.join(userMachineDir, 'Inherited Copy.json'), {
    name: 'Inherited Copy', inherits: 'Offset Base', nozzle_diameter: ['0.4'],
  });
  writeJson(path.join(systemMachineDir, 'Offset Base.json'), {
    name: 'Offset Base',
    bed_shape: ['-150x-110', '150x-110', '150x110', '-150x110'],
    printable_area: ['5x12', '310x12', '310x217', '5x217'],
  });
  result = resolveActiveOrcaBedProfile({ appDataPath: appData });
  assert.equal(result.ok, true);
  assert.equal(result.printer, 'Inherited Copy');
  assert.equal(result.bedKey, 'printable_area');
  assert.equal(result.minX, 5);
  assert.equal(result.minY, 12);
  assert.equal(result.width, 305);
  assert.equal(result.depth, 205);
  assert.ok(result.source.toLowerCase().includes('offset base.json'));

  // Compatibility fallback only when the entire inheritance chain has no printable_area.
  writeJson(path.join(configRoot, 'SnapmakerOrca.conf'), { presets: { machine: 'Legacy Bed' } });
  writeJson(path.join(userMachineDir, 'Legacy Bed.json'), {
    name: 'Legacy Bed', bed_shape: ['-100x-90', '100x-90', '100x90', '-100x90'],
  });
  result = resolveActiveOrcaBedProfile({ appDataPath: appData });
  assert.equal(result.ok, true);
  assert.equal(result.bedKey, 'bed_shape');
  assert.equal(result.width, 200);
  assert.equal(result.depth, 180);

  // Legacy INI selection remains supported.
  fs.writeFileSync(path.join(configRoot, 'SnapmakerOrca.conf'), '[presets]\nmachine = Inherited Copy\n', 'utf8');
  result = resolveActiveOrcaBedProfile({ appDataPath: appData });
  assert.equal(result.ok, true);
  assert.equal(result.printer, 'Inherited Copy');
  assert.equal(result.width, 305);

  // app.getPath('appData') may point at PCP; selected Orca config remains in Roaming.
  const pcpData = path.join(root, 'pcp-user-data');
  fs.mkdirSync(pcpData, { recursive: true });
  result = resolveActiveOrcaBedProfile({ appDataPath: pcpData, roamingPath: appData });
  assert.equal(result.ok, true);
  assert.equal(result.printer, 'Inherited Copy');
  assert.equal(result.width, 305);

  console.log('PASS 2.0.317 Orca bed resolver: printable_area source of truth, selected user preset precedence, inheritance, bed_shape fallback, multiple slicers and INI config');
} finally {
  fs.rmSync(root, { recursive: true, force: true });
}

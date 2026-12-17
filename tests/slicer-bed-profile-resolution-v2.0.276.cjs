'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { resolveActiveSlicerBedProfile } = require('../desktop/electron/orca-bed-profile.cjs');

const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'pcp-slicer-profiles-272-'));
const roaming = path.join(temp, 'Roaming');
const roots = {
  snapmaker: path.join(roaming, 'SnapmakerOrca'),
  orca: path.join(roaming, 'OrcaSlicer'),
  bambu: path.join(roaming, 'BambuStudio'),
  creality: path.join(roaming, 'Creality', 'Creality Print', '7.3'),
};
const configs = {
  snapmaker: 'SnapmakerOrca.conf',
  orca: 'OrcaSlicer.conf',
  bambu: 'BambuStudio.conf',
  creality: 'CrealityPrint.conf',
};
const machines = {
  snapmaker: { name: 'U1 User', nozzle_diameter: ['0.4'], printable_height: 270, printable_area: ['-135x-130', '135x-130', '135x140', '-135x140'] },
  orca: { name: 'Orca Offset', nozzle_diameter: ['0.6'], printable_height: 300, printable_area: ['5x12', '305x12', '305x212', '5x212'] },
  bambu: { name: 'Bambu Lab A1 (cama con origen desplazado)', nozzle_diameter: ['0.2'], printable_height: 256, printable_area: ['172x-100', '428x-100', '428x156', '172x156'] },
  creality: { name: 'Creality K1 User', nozzle_diameter: ['0.4'], printable_height: 220, printable_area: ['-110x-110', '110x-110', '110x110', '-110x110'] },
};
const writeJson = (file, value) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
};

try {
  for (const [target, root] of Object.entries(roots)) {
    const config = path.join(root, configs[target]);
    writeJson(config, { presets: { machine: machines[target].name } });
    const userDir = path.join(root, 'user', 'default', 'machine');
    const systemDir = path.join(root, 'system', 'default', 'machine');
    writeJson(path.join(userDir, `${machines[target].name}.json`), machines[target]);
    // An identical preset name in the system directory must never replace the
    // selected user copy, even when its bed is substantially different.
    writeJson(path.join(systemDir, `${machines[target].name}.json`), {
      name: machines[target].name,
      printable_area: ['0x0', '600x0', '600x600', '0x600'],
    });
  }

  for (const target of ['snapmaker', 'orca', 'bambu', 'creality']) {
    const result = resolveActiveSlicerBedProfile({ appDataPath: path.join(temp, 'PCP'), roamingPath: roaming, targetSlicer: target });
    assert.equal(result.ok, true, `${target} should resolve the selected printer profile: ${result.error || ''}`);
    assert.equal(result.slicer, target);
    assert.equal(result.printer, machines[target].name);
    assert.equal(result.bedKey, 'printable_area');
    assert.ok(Math.abs(result.width - (Math.max(...machines[target].printable_area.map((v) => Number(v.split('x')[0]))) - Math.min(...machines[target].printable_area.map((v) => Number(v.split('x')[0]))))) < 1e-8);
    assert.ok(result.selectedProfilePath.toLowerCase().includes(`${path.sep}user${path.sep}`));
    assert.deepEqual(result.nozzleDiameters, machines[target].nozzle_diameter);
    assert.equal(result.printableHeight, machines[target].printable_height);
    const xs = machines[target].printable_area.map((v) => Number(v.split('x')[0]));
    const ys = machines[target].printable_area.map((v) => Number(v.split('x')[1]));
    assert.equal(result.minX, Math.min(...xs), `${target}: selected profile minX must be preserved`);
    assert.equal(result.minY, Math.min(...ys), `${target}: selected profile minY must be preserved`);
    assert.equal(result.maxX, Math.max(...xs), `${target}: selected profile maxX must be preserved`);
    assert.equal(result.maxY, Math.max(...ys), `${target}: selected profile maxY must be preserved`);
  }

  // The Snapmaker executable may carry its own bundled resources/profiles.
  // An explicit Bambu target must never read those profiles by accident.
  const snapmakerExe = path.join(temp, 'installed', 'SnapmakerOrca', 'SnapmakerOrca.exe');
  const snapmakerBundledMachine = path.join(path.dirname(snapmakerExe), 'resources', 'profiles', 'user', 'default', 'machine', 'Bambu Wide.json');
  writeJson(snapmakerBundledMachine, { name: 'Bambu Lab A1 (cama con origen desplazado)', printable_area: ['0x0', '700x0', '700x700', '0x700'] });
  const explicitBambu = resolveActiveSlicerBedProfile({
    appDataPath: path.join(temp, 'PCP'), roamingPath: roaming,
    executablePath: snapmakerExe, targetSlicer: 'bambu',
  });
  assert.equal(explicitBambu.ok, true);
  assert.equal(explicitBambu.slicer, 'bambu');
  assert.equal(explicitBambu.width, 256, 'explicit Bambu target must not borrow Snapmaker bundled profile data');
  assert.equal(explicitBambu.minX, 172, 'Bambu resolver preserves active profile X origin');
  assert.equal(explicitBambu.minY, -100, 'Bambu resolver preserves active profile Y origin');

  // Auto-detection follows the running slicer's executable, even when other
  // vendors' slicers are also installed under the same roaming profile root.
  const auto = resolveActiveSlicerBedProfile({
    appDataPath: path.join(temp, 'PCP'),
    roamingPath: roaming,
    executablePath: path.join(temp, 'BambuStudio', 'bambu-studio.exe'),
  });
  assert.equal(auto.ok, true);
  assert.equal(auto.slicer, 'bambu');
  assert.equal(auto.printer, 'Bambu Lab A1 (cama con origen desplazado)');

  // Inheritance must work for the chosen slicer without crossing into another
  // vendor's system presets.
  const snapRoot = roots.snapmaker;
  writeJson(path.join(snapRoot, 'SnapmakerOrca.conf'), { presets: { machine: 'Inherited U1' } });
  writeJson(path.join(snapRoot, 'user', 'default', 'machine', 'Inherited U1.json'), {
    name: 'Inherited U1', inherits: 'U1 Base', nozzle_diameter: ['0.4'],
  });
  writeJson(path.join(snapRoot, 'system', 'default', 'machine', 'U1 Base.json'), {
    name: 'U1 Base', nozzle_diameter: ['0.6'], printable_height: 310, printable_area: ['-130x-130', '130x-130', '130x130', '-130x130'],
  });
  const inherited = resolveActiveSlicerBedProfile({ appDataPath: path.join(temp, 'PCP'), roamingPath: roaming, targetSlicer: 'snapmaker' });
  assert.equal(inherited.ok, true);
  assert.equal(inherited.printer, 'Inherited U1');
  assert.equal(inherited.width, 260);
  assert.deepEqual(inherited.nozzleDiameters, ['0.4'], 'selected child nozzle overrides parent nozzle');
  assert.equal(inherited.printableHeight, 310, 'inherited bed keeps parent printable height when child does not define one');
  assert.ok(inherited.source.endsWith('U1 Base.json'));

  console.log('PASS 2.0.317 slicer profile resolver: preserves minX/minY/maxX/maxY for Snapmaker Orca, OrcaSlicer, Bambu Studio and Creality Print, including a non-zero-origin Bambu A1 profile; selected presets, executable auto-detection, nozzle/height values and inheritance');
} finally {
  fs.rmSync(temp, { recursive: true, force: true });
}

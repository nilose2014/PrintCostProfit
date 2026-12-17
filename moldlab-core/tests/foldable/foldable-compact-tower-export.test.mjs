import test from 'node:test';
import assert from 'node:assert/strict';
import { loadManifoldRuntime } from '../../src/geometry/manifold-runtime.mjs';
import { buildFoldableCompactTower } from '../../src/foldable/foldable-geometry.mjs';
import { createFoldableCompactTowerStlKit, createFoldableCompactTower3MF } from '../../src/foldable/foldable-export.mjs';

const runtime = await loadManifoldRuntime();
const assembly = buildFoldableCompactTower({}, { manifoldRuntime: runtime });

function zipEntry(bytes, expectedName) {
  let offset = 0;
  while (offset + 30 <= bytes.length && bytes[offset] === 0x50 && bytes[offset + 1] === 0x4b && bytes[offset + 2] === 0x03 && bytes[offset + 3] === 0x04) {
    const view = new DataView(bytes.buffer, bytes.byteOffset + offset, bytes.byteLength - offset);
    const size = view.getUint32(18, true);
    const nameLength = view.getUint16(26, true);
    const extraLength = view.getUint16(28, true);
    const nameStart = offset + 30;
    const name = new TextDecoder().decode(bytes.slice(nameStart, nameStart + nameLength));
    const dataStart = nameStart + nameLength + extraLength;
    if (name === expectedName) return bytes.slice(dataStart, dataStart + size);
    offset = dataStart + size;
  }
  throw new Error(`Missing ZIP entry ${expectedName}`);
}

test('Compacto native STL kit includes one file per tower part and one plate manifest', () => {
  const kit = createFoldableCompactTowerStlKit(assembly, { bedWidthMm: 256, bedDepthMm: 256, targetSlicer: 'snapmaker' });
  assert.ok(kit.data instanceof Uint8Array);
  assert.equal(kit.data[0], 0x50);
  assert.ok(kit.files.includes('proyecto/moldlab-compacto-tower.json'));
  assert.ok(kit.files.includes('LEEME.txt'));
  assert.equal(kit.files.filter((name) => name.endsWith('.stl')).length, assembly.parts.length);
  assert.equal(kit.layout.plateCount, 1);
  assert.equal(kit.layout.warnings.length, 0);
  const project = JSON.parse(new TextDecoder().decode(zipEntry(kit.data, 'proyecto/moldlab-compacto-tower.json')));
  assert.equal(project.schema, 'moldlab.foldable-compacto-tower-project');
  assert.equal(project.architecture, 'compacto');
  assert.equal('sourceModel' in project, false);
  assert.equal(project.parts.length, assembly.parts.length);
  assert.equal(project.layout.placements.length, assembly.parts.length);
});

test('Compacto 3MF refuses to create a generic project without complete active slicer profiles', () => {
  assert.throws(() => createFoldableCompactTower3MF(assembly), /sin perfiles completos de máquina, proceso y filamento/);
});

test('Compacto native 3MF includes complete active profiles and the safety-margined bed', () => {
  const activeProfiles = {
    complete: true,
    selected: { machine: 'Snapmaker U1', process: '0.20 Standard', filaments: ['PLA'] },
    machine: { name: 'Snapmaker U1', settings: { printer_model: 'Snapmaker U1', printer_settings_id: 'Snapmaker U1 0.4 nozzle', nozzle_diameter: ['0.4'], printable_height: '330' } },
    process: { name: '0.20 Standard', settings: { layer_height: '0.2', wall_loops: '3', sparse_infill_density: '20%', top_shell_layers: '4', bottom_shell_layers: '4' } },
    filaments: [{ name: 'PLA', settings: { filament_type: ['PLA'], nozzle_temperature: ['210'], bed_temperature: ['60'], filament_colour: ['#AABBCC'] } }],
  };
  const project = createFoldableCompactTower3MF(assembly, { bedWidthMm: 256, bedDepthMm: 256, targetSlicer: 'snapmaker', activeProfiles });
  assert.ok(project.data instanceof Uint8Array);
  assert.equal(project.data[0], 0x50);
  assert.equal(project.targetSlicer, 'snapmaker');
  assert.equal(project.profilesIncluded, true);
  assert.ok(Math.abs(project.layout.safeBed.minX - 8) < 0.01);
  assert.ok(project.plates.length >= 1);
});

test('Compacto export rejects an Apilado assembly instead of mislabelling it', () => {
  assert.throws(() => createFoldableCompactTowerStlKit({ schema: 'moldlab.foldable-assembly', model: 'apilado', parts: [] }), /torre nativa de MoldLab/);
});

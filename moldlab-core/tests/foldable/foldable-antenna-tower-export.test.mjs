import test from 'node:test';
import assert from 'node:assert/strict';
import { loadManifoldRuntime } from '../../src/geometry/manifold-runtime.mjs';
import { buildFoldableAntennaAssembly } from '../../src/foldable/foldable-geometry.mjs';
import { createFoldableAntennaTowerStlKit, createFoldableAntennaTower3MF } from '../../src/foldable/foldable-export.mjs';

const runtime = await loadManifoldRuntime();
const assembly = buildFoldableAntennaAssembly({}, { manifoldRuntime: runtime });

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

const activeProfiles = {
  complete: true,
  selected: { machine: 'Snapmaker U1', process: '0.20 Standard', filaments: ['PLA'] },
  machine: { name: 'Snapmaker U1', settings: { printer_model: 'Snapmaker U1', printer_settings_id: 'Snapmaker U1 0.4 nozzle', nozzle_diameter: ['0.4'], printable_height: '330' } },
  process: { name: '0.20 Standard', settings: { layer_height: '0.2', wall_loops: '3', sparse_infill_density: '20%', top_shell_layers: '4', bottom_shell_layers: '4' } },
  filaments: [{ name: 'PLA', settings: { filament_type: ['PLA'], nozzle_temperature: ['210'], bed_temperature: ['60'], filament_colour: ['#AABBCC'] } }],
};

test('Antena native STL kit includes each base, tube, opposed pin and knob as individual printable files', () => {
  const kit = createFoldableAntennaTowerStlKit(assembly, { bedWidthMm: 256, bedDepthMm: 256, targetSlicer: 'snapmaker' });
  assert.ok(kit.data instanceof Uint8Array);
  assert.equal(kit.data[0], 0x50);
  assert.ok(kit.files.includes('proyecto/moldlab-antena-tower.json'));
  assert.equal(kit.files.filter((name) => name.endsWith('.stl')).length, assembly.parts.length);
  assert.equal(kit.layout.plateCount, 1);
  assert.equal(kit.layout.warnings.length, 0);
  const project = JSON.parse(new TextDecoder().decode(zipEntry(kit.data, 'proyecto/moldlab-antena-tower.json')));
  assert.equal(project.schema, 'moldlab.foldable-antena-tower-project');
  assert.equal(project.architecture, 'antena');
  assert.equal(project.summary.petalCount, 0);
  assert.equal(project.parts.length, assembly.parts.length);
});

test('Antena 3MF refuses to create a generic project without complete active machine, process and filament profiles', () => {
  assert.throws(() => createFoldableAntennaTower3MF(assembly), /Antena no se exportará a 3MF sin perfiles completos/);
});

test('Antena native 3MF carries active slicer profiles and the safety-margined bed layout', () => {
  const project = createFoldableAntennaTower3MF(assembly, {
    bedWidthMm: 256, bedDepthMm: 256, targetSlicer: 'snapmaker', activeProfiles,
  });
  assert.ok(project.data instanceof Uint8Array);
  assert.equal(project.data[0], 0x50);
  assert.equal(project.profilesIncluded, true);
  assert.equal(project.layout.placements.length, assembly.parts.length);
  assert.equal(project.layout.plates.reduce((sum, plate) => sum + plate.placements.length, 0), assembly.parts.length);
  assert.equal(project.layout.warnings.length, 0);
});

test('Antena exports reject a Compacto assembly instead of changing its architecture label', () => {
  assert.throws(() => createFoldableAntennaTowerStlKit({ schema: 'moldlab.foldable-tower-assembly', model: 'compacto', parts: [] }), /torre nativa de MoldLab/);
});

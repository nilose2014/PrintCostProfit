import test from 'node:test';
import assert from 'node:assert/strict';
import { loadManifoldRuntime } from '../../src/geometry/manifold-runtime.mjs';
import { buildFoldableCompactAssembly } from '../../src/foldable/foldable-geometry.mjs';
import { createFoldableCompactTowerStlKit, createFoldableCompactTower3MF } from '../../src/foldable/foldable-export.mjs';

const runtime = await loadManifoldRuntime();

test('Compacto implements its independent telescopic tower contract without Apilado petals or crowns', () => {
  const assembly = buildFoldableCompactAssembly({}, { manifoldRuntime: runtime });
  assert.equal(assembly.model, 'compacto');
  assert.equal('sourceModel' in assembly, false);
  assert.equal(assembly.summary.floorCount, 3);
  assert.equal(assembly.summary.petalCount, 0);
  assert.equal(assembly.summary.crownCount, 0);
  assert.equal(assembly.summary.drawerPetalsIncluded, false);
  assert.equal(assembly.summary.crownHingesIncluded, false);
  assert.equal(assembly.parts.filter((part) => part.group === 'petal').length, 0);
  assert.equal(assembly.parts.filter((part) => part.group === 'crown').length, 0);

});

test('Compacto tower solids remain closed, positive-volume and printable', () => {
  const assembly = buildFoldableCompactAssembly({ floors: 2 }, { manifoldRuntime: runtime });
  assert.equal(assembly.parts.filter((part) => part.group === 'tube').length, 2);
  assert.equal(assembly.parts.filter((part) => part.group === 'tube-lock-pin').length, 4);
  for (const part of assembly.parts) {
    assert.equal(part.audit.closed, true, part.id);
    assert.ok(part.audit.signedVolumeMm3 > 0, part.id);
    assert.equal(part.metadata.printable, true, part.id);
  }
});

test('Compacto tower is exported as individual STL parts and plate manifests without invented petals', () => {
  const assembly = buildFoldableCompactAssembly({ floors: 1 }, { manifoldRuntime: runtime });
  const kit = createFoldableCompactTowerStlKit(assembly, { bedWidthMm: 256, bedDepthMm: 256, gapMm: 5 });
  assert.ok(kit.files.some((path) => path.includes('Base-cuadrada-con-tubo-fijo')));
  assert.ok(kit.files.some((path) => path.includes('Tubo-exterior-telescopico-Compacto-1')));
  assert.ok(kit.files.includes('proyecto/moldlab-compacto-tower.json'));
  assert.equal(kit.project.summary.petalCount, 0);
  assert.equal(kit.project.summary.crownCount, 0);
});

test('Compacto tower exports as a complete 3MF using the active machine, process and filament profiles', () => {
  const assembly = buildFoldableCompactAssembly({ floors: 1 }, { manifoldRuntime: runtime });
  const activeProfiles = {
    complete: true,
    selected: { machine: 'Snapmaker U1', process: '0.20 Standard', filaments: ['PLA'] },
    machine: { name: 'Snapmaker U1', settings: { printer_model: 'Snapmaker U1', printer_settings_id: 'Snapmaker U1 0.4 nozzle', nozzle_diameter: ['0.4'], printable_height: '330' } },
    process: { name: '0.20 Standard', settings: { layer_height: '0.2', wall_loops: '3', sparse_infill_density: '20%', top_shell_layers: '4', bottom_shell_layers: '4' } },
    filaments: [{ name: 'PLA', settings: { filament_type: ['PLA'], nozzle_temperature: ['210'], bed_temperature: ['60'], filament_colour: ['#AABBCC'] } }],
  };
  const project = createFoldableCompactTower3MF(assembly, {
    bedWidthMm: 256, bedDepthMm: 256, targetSlicer: 'snapmaker', activeProfiles,
  });
  assert.ok(project.data instanceof Uint8Array);
  assert.equal(project.data[0], 0x50);
  assert.equal(project.profilesIncluded, true);
  assert.equal(project.layout.placements.length, assembly.parts.length);
  assert.equal(project.layout.plates.reduce((sum, plate) => sum + plate.placements.length, 0), assembly.parts.length);
  assert.equal(project.layout.warnings.length, 0);
});

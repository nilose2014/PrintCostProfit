import test from 'node:test';
import assert from 'node:assert/strict';
import { buildFoldableAssembly as buildFoldableAssemblyCore, layoutFoldablePartsForPrint, prepareFoldablePartForPrint } from '../../src/foldable/foldable-geometry.mjs';
import { FOLDABLE_DEFAULTS } from '../../src/foldable/foldable-options.mjs';
import { loadManifoldRuntime } from '../../src/geometry/manifold-runtime.mjs';
import { meshToBinaryStl } from '../../src/export/stl-mesh.mjs';
import { createFoldable3MF, createFoldableProjectJson, createFoldableStlKit, createFoldablePrintLayout } from '../../src/foldable/foldable-export.mjs';
import { buildFoldableAssemblyWithRuntime as buildFoldableAssembly } from './foldable-test-runtime.mjs';

test('binary STL safely truncates long UTF-8 Spanish component labels to the 80-byte header field', () => {
  const mesh = {
    vert: Float32Array.from([0,0,0, 1,0,0, 0,1,0]),
    tri: Uint32Array.from([0,1,2]),
  };
  const label = 'MoldLab · Base integral con seis cajones fijos, pedestal hexagonal y tubo central';
  const bytes = meshToBinaryStl(mesh, label);
  assert.equal(bytes.length, 134);
  assert.equal(new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(80, true), 1);
  assert.ok(new TextDecoder().decode(bytes.slice(0, 80)).length > 0);
});

test('STL kit contains a separate STL per component, project JSON and README', () => {
  const assembly = buildFoldableAssembly({ floors: 1, petalCount: 4, includeLid: false });
  const kit = createFoldableStlKit(assembly);
  assert.ok(kit.data instanceof Uint8Array);
  assert.equal(kit.data[0], 0x50);
  assert.equal(kit.data[1], 0x4b);
  assert.ok(kit.files.includes('proyecto/moldlab-foldable.json'));
  assert.ok(kit.files.includes('LEEME.txt'));
  assert.equal(kit.files.filter((file) => file.endsWith('.stl')).length, assembly.parts.length);
});

test('native STL export preserves the production base-pedestal contract from the exact assembly mesh', async () => {
  const manifoldRuntime = await loadManifoldRuntime();
  const assembly = buildFoldableAssembly(FOLDABLE_DEFAULTS, { manifoldRuntime });
  const kit = createFoldableStlKit(assembly);
  const manifest = JSON.parse(readStoredZipEntry(kit.data, 'proyecto/moldlab-foldable.json'));
  const base = manifest.parts.find((part) => part.id === 'base');
  assert.ok(base, 'the native STL manifest must include the production base');
  assert.equal(manifest.generatedBy, 'MoldLab Core');
  assert.equal(base.metadata.pedestalTopZMm, 3.9000000000000004);
  assert.equal(base.metadata.pedestalFootEngagementMm, 0.9000000000000004);
  assert.equal(base.metadata.pedestalTopToBayonetGrooveClearanceMm, 0.5);
  assert.equal(base.metadata.fixedTubeBayonetGroove.axialStartMm, 4.4);
  const basePlacement = manifest.layout.placements.find((item) => item.partId === 'base');
  assert.ok(basePlacement?.fits, 'the production base STL must be assigned to a printable plate');
  assert.ok(kit.files.some((file) => file.endsWith('.stl')), 'the native kit must contain the exported STL meshes');
});

test('project JSON is a standalone MoldLab file, not a legacy format', () => {
  const assembly = buildFoldableAssembly({ floors: 2 });
  const project = JSON.parse(createFoldableProjectJson(assembly));
  assert.equal(project.schema, 'moldlab.foldable-project');
  assert.equal(project.engine, 'MoldLab Core');
  assert.equal(project.options.floors, 2);
});


test('native package JSON records its format version, units and each print placement', () => {
  const assembly = buildFoldableAssembly({ floors: 1, petalCount: 4, includeLid: false });
  const kit = createFoldableStlKit(assembly);
  const projectFile = kit.files.find((name) => name === 'proyecto/moldlab-foldable.json');
  assert.ok(projectFile);
  // The ZIP writer is deterministic and stored; inspect the embedded JSON through a small ZIP local-file parser.
  const bytes = kit.data;
  let offset = 0;
  let json = null;
  while (offset + 30 < bytes.length && bytes.readUInt32LE?.(offset) !== 0x02014b50) {
    if (bytes[offset] === 0x50 && bytes[offset + 1] === 0x4b && bytes[offset + 2] === 0x03 && bytes[offset + 3] === 0x04) {
      const method = bytes[offset + 8] | (bytes[offset + 9] << 8);
      const compressedSize = bytes[offset + 18] | (bytes[offset + 19] << 8) | (bytes[offset + 20] << 16) | (bytes[offset + 21] << 24);
      const nameLength = bytes[offset + 26] | (bytes[offset + 27] << 8);
      const extraLength = bytes[offset + 28] | (bytes[offset + 29] << 8);
      const name = new TextDecoder().decode(bytes.slice(offset + 30, offset + 30 + nameLength));
      const dataStart = offset + 30 + nameLength + extraLength;
      if (name === projectFile) {
        assert.equal(method, 0);
        json = JSON.parse(new TextDecoder().decode(bytes.slice(dataStart, dataStart + compressedSize)));
        break;
      }
      offset = dataStart + compressedSize;
    } else offset += 1;
  }
  assert.ok(json, 'native project JSON must be present in the ZIP');
  assert.equal(json.format, 'MoldLab Foldable native kit');
  assert.equal(json.units, 'mm');
  assert.equal(json.layout.placements.length, assembly.parts.length);
});


test('native 3MF export stores each foldable component as a separate object on the selected slicer bed', () => {
  const assembly = buildFoldableAssembly({ floors: 1, petalCount: 4, includeLid: false, bedWidthMm: 220, bedDepthMm: 180, targetSlicer: 'snapmaker' });
  const project = createFoldable3MF(assembly);
  assert.ok(project.data instanceof Uint8Array);
  assert.equal(project.data[0], 0x50);
  assert.equal(project.data[1], 0x4b);
  assert.equal(project.targetSlicer, 'snapmaker');
  assert.equal(project.bed.width, 220);
  assert.equal(project.bed.depth, 180);
  assert.ok(project.plates.length >= 1);
  assert.ok(project.plates.every((plate) => Array.isArray(plate.piezas) && plate.piezas.length > 0));
});

test('3MF splits normal parts across additional plates and rejects an integral lid that cannot fit the bed', () => {
  const assembly = buildFoldableAssembly({ diameterMm: 90, floors: 3, petalCount: 8, includeLid: false, bedWidthMm: 160, bedDepthMm: 160, targetSlicer: 'orca' });
  const project = createFoldable3MF(assembly);
  assert.ok(project.plates.length > 1, 'small bed should require multiple plates');
  assert.equal(project.plates.length, project.layout.plateCount, '3MF plate assignments must match the shared print layout');
  for (let index = 0; index < project.layout.plates.length; index += 1) {
    assert.deepEqual(project.plates[index].piezas, project.layout.plates[index].placements.map((item) => item.part.name));
  }
  assert.equal(project.targetSlicer, 'orca');
  const lidTooLarge = buildFoldableAssembly({ floors: 3, petalCount: 8, includeLid: true, bedWidthMm: 160, bedDepthMm: 160, targetSlicer: 'orca' });
  assert.throws(() => createFoldable3MF(lidTooLarge), /Base integral.*supera la zona imprimible segura/i);
  const oversized = buildFoldableAssembly({ diameterMm: 300, floors: 2, petalCount: 4, includeLid: false });
  assert.throws(() => createFoldable3MF(oversized, { bedWidthMm: 130, bedDepthMm: 130 }), /supera la zona imprimible segura|exceeds the safe printable region|outside the active bed/i);
});


function readStoredZipEntry(bytes, expectedName) {
  let offset = 0;
  while (offset + 30 <= bytes.length) {
    if (bytes[offset] !== 0x50 || bytes[offset + 1] !== 0x4b || bytes[offset + 2] !== 0x03 || bytes[offset + 3] !== 0x04) break;
    const view = new DataView(bytes.buffer, bytes.byteOffset + offset, bytes.byteLength - offset);
    const method = view.getUint16(8, true);
    const size = view.getUint32(18, true);
    const nameLength = view.getUint16(26, true);
    const extraLength = view.getUint16(28, true);
    const nameStart = offset + 30;
    const name = new TextDecoder().decode(bytes.slice(nameStart, nameStart + nameLength));
    const dataStart = nameStart + nameLength + extraLength;
    if (name === expectedName) {
      assert.equal(method, 0, `${expectedName} should be stored without compression`);
      return new TextDecoder().decode(bytes.slice(dataStart, dataStart + size));
    }
    offset = dataStart + size;
  }
  throw new Error(`Missing ZIP entry ${expectedName}`);
}


test('print preview, STL kit and 3MF use identical safety-margined plate assignments and XY placements', () => {
  const assembly = buildFoldableAssembly({ floors: 2, petalCount: 4, includeLid: false, bedWidthMm: 220, bedDepthMm: 180, targetSlicer: 'snapmaker' });
  const bedProfile = {
    polygon: [{ x: 0, y: 0 }, { x: 220, y: 0 }, { x: 220, y: 180 }, { x: 0, y: 180 }],
    source: 'Test Snapmaker bed',
    slicer: 'snapmaker',
  };
  const options = { bedWidthMm: 220, bedDepthMm: 180, bedProfile, targetSlicer: 'snapmaker' };
  const previewLayout = createFoldablePrintLayout(assembly, options);
  const stlKit = createFoldableStlKit(assembly, options);
  const project3mf = createFoldable3MF(assembly, options);
  const signature = (layout) => layout.placements.map((item) => ({
    id: item.part.id,
    plateIndex: item.plateIndex,
    x: item.x,
    y: item.y,
    rotationDeg: item.rotationDeg,
  }));
  assert.ok(Math.abs(previewLayout.safeBed.minX - 8) < 0.02);
  assert.ok(Math.abs(previewLayout.safeBed.minY - 8) < 0.02);
  assert.ok(Math.abs(previewLayout.bedWidthMm - 204) < 0.05);
  assert.ok(Math.abs(previewLayout.bedDepthMm - 164) < 0.05);
  assert.deepEqual(signature(stlKit.layout), signature(previewLayout));
  assert.deepEqual(signature(project3mf.layout), signature(previewLayout));
  const plateParts = (layout) => layout.plates.map((plate) => plate.placements.map((item) => item.part.id));
  assert.deepEqual(plateParts(stlKit.layout), plateParts(previewLayout));
  assert.deepEqual(plateParts(project3mf.layout), plateParts(previewLayout));
  assert.deepEqual(project3mf.plates.map((plate) => plate.piezas), previewLayout.plates.map((plate) => plate.placements.map((item) => item.part.name)));
});

test('MoldLab print preparation lays the fixed central rod on a stable flat face', () => {
  const assembly = buildFoldableAssembly({ floors: 3, petalCount: 6, includeLid: true });
  const sourceRod = assembly.parts.find((part) => part.id === 'central-rod');
  assert.ok(sourceRod);
  assert.ok(sourceRod.bounds.height > 100, 'assembled rod should remain vertical in the assembly');

  const printableRod = prepareFoldablePartForPrint(sourceRod);
  assert.equal(printableRod.metadata.printOrientation, 'rotate-y-minus-90-horizontal');
  assert.ok(printableRod.bounds.width > 100, 'print rod must lie along the bed X axis');
  const rodHeadEnvelopeMm = sourceRod.metadata.lowerHeadDiameterMm;
  assert.ok(printableRod.bounds.depth <= rodHeadEnvelopeMm + 0.05, 'the rod Y profile must stay within its designed enlarged head envelope');
  assert.ok(printableRod.bounds.height <= rodHeadEnvelopeMm + 0.05, 'the rod is laid on its side and its height stays within the head envelope');
  assert.ok(Math.abs(printableRod.bounds.min[2]) < 1e-6, 'every printable part must rest on Z=0');
});

test('STL and 3MF use the same print-prepared central-rod orientation', () => {
  const assembly = buildFoldableAssembly({ floors: 2, petalCount: 4, includeLid: false, bedWidthMm: 220, bedDepthMm: 180 });
  const layout = layoutFoldablePartsForPrint(assembly, 220, 6, 180);
  const rodPlacement = layout.placements.find((item) => item.part.id === 'central-rod');
  assert.ok(rodPlacement?.fits);
  assert.equal(rodPlacement.orientation, 'rotate-y-minus-90-horizontal');
  assert.ok(rodPlacement.part.bounds.width > 100);
  const rodHeadEnvelopeMm = rodPlacement.part.metadata.lowerHeadDiameterMm;
  assert.ok(rodPlacement.part.bounds.height <= rodHeadEnvelopeMm + 0.05);

  const project = createFoldable3MF(assembly);
  const settings = readStoredZipEntry(project.data, 'Metadata/model_settings.config');
  const rodName = 'Varilla central fija con taladro transversal de cierre';
  const marker = settings.indexOf(`value="${rodName}"`);
  assert.ok(marker >= 0, '3MF settings must retain the central rod component name');
  const partId = Number(settings.slice(marker).match(/<part id="(\d+)"/)?.[1]);
  assert.ok(Number.isInteger(partId), 'the central rod must retain its component identity in 3MF');
  const model = readStoredZipEntry(project.data, '3D/Objects/object_1.model');
  const escapedId = `id="${partId}"`;
  const modelAt = model.indexOf(`<object ${escapedId}`);
  assert.ok(modelAt >= 0);
  const objectXml = model.slice(modelAt, model.indexOf('</object>', modelAt));
  const coordinates = [...objectXml.matchAll(/<vertex x="([^"]+)" y="([^"]+)" z="([^"]+)"\/>/g)]
    .map((match) => [Number(match[1]), Number(match[2]), Number(match[3])]);
  assert.ok(coordinates.length > 10);
  const bounds = [0, 1, 2].map((axis) => ({
    min: Math.min(...coordinates.map((point) => point[axis])),
    max: Math.max(...coordinates.map((point) => point[axis])),
  }));
  const bedAxisLength = Math.max(bounds[0].max - bounds[0].min, bounds[1].max - bounds[1].min);
  const bedAxisWidth = Math.min(bounds[0].max - bounds[0].min, bounds[1].max - bounds[1].min);
  assert.ok(bedAxisLength > 100, 'the central rod must remain horizontal on either bed axis');
  assert.ok(bedAxisWidth <= rodHeadEnvelopeMm + 0.05, 'the central rod must keep its designed head envelope in the bed plane');
  assert.ok(bounds[2].max - bounds[2].min <= rodHeadEnvelopeMm + 0.05, 'the central rod must lie flat on the build plate');
  const projectedRod = project.layout.placements.find((item) => item.part.id === 'central-rod');
  const stlKit = createFoldableStlKit(assembly);
  const stlRod = stlKit.layout.placements.find((item) => item.part.id === 'central-rod');
  assert.ok(projectedRod && stlRod, 'both export formats must include the central rod');
  assert.equal(projectedRod.rotationDeg, stlRod.rotationDeg, 'STL and 3MF must use the same safe-bed rotation');
  assert.equal(projectedRod.plateIndex, stlRod.plateIndex, 'STL and 3MF must assign the rod to the same plate');
  assert.ok(project.plates.some((plate) => plate.piezas.includes(rodName)), 'the 3MF must retain the rod on a numbered print plate');
});

test('STL overflow classification distinguishes full plates from individually oversized parts', () => {
  const assembly = buildFoldableAssembly({ floors: 2, petalCount: 6, diameterMm: 90, includeLid: false, bedWidthMm: 100, bedDepthMm: 100 });
  const kit = createFoldableStlKit(assembly, { bedWidthMm: 100, bedDepthMm: 100 });
  const json = readStoredZipEntry(kit.data, 'proyecto/moldlab-foldable.json');
  const placements = JSON.parse(json).layout.placements;
  assert.ok(placements.some((item) => item.fits === true && item.plateIndex > 0), 'fitting overflow items should be assigned to later numbered plates');
  assert.ok(placements.some((item) => item.oversize === true && item.plateIndex === null), 'only individually oversized parts should be outside the plate manifest');
  const names = kit.files;
  assert.ok(names.some((name) => name.startsWith('piezas/')));
  assert.ok(names.some((name) => name.startsWith('placas-extra/')));
  const plateManifests = names.filter((name) => /^placas\/placa-\d+\.json$/.test(name));
  assert.ok(plateManifests.length > 1, 'STL kit must provide a manifest for every plate');
});

test('generic foldable 3MF does not inject an empty active-profile manifest', () => {
  const assembly = buildFoldableAssembly({ floors: 1, petalCount: 4, includeLid: false });
  const project = createFoldable3MF(assembly);
  const archiveText = new TextDecoder().decode(project.data);
  assert.doesNotMatch(archiveText, /Metadata\/pcp_active_slicer_profiles\.json/);
});

test('native 3MF packs compatible foldable components together instead of creating one plate per part', () => {
  const assembly = buildFoldableAssembly({ floors: 3, petalCount: 6, includeLid: true, bedWidthMm: 256, bedDepthMm: 256 });
  const project = createFoldable3MF(assembly);
  assert.ok(assembly.parts.length > 20);
  assert.ok(project.plates.length > 1, 'the full assembly should be split across several printable plates');
  assert.ok(project.plates.length < assembly.parts.length, 'several compatible parts should share each plate');
  assert.ok(project.plates.every((plate) => plate.piezas.length > 1));
});

test('native 3MF includes the actual selected machine, process and filament settings', () => {
  const assembly = buildFoldableAssembly({ floors: 1, petalCount: 4, includeLid: false, bedWidthMm: 220, bedDepthMm: 180 });
  const activeProfiles = {
    complete: true,
    selected: { machine: 'Snapmaker U1', process: '0.20 Standard', filaments: ['Generic PLA'] },
    machine: { name: 'Snapmaker U1', settings: { printer_model: 'Snapmaker U1', printer_settings_id: 'Snapmaker U1 0.4 nozzle', nozzle_diameter: ['0.4'], printable_height: '330' } },
    process: { name: '0.20 Standard', settings: { layer_height: '0.2', wall_loops: '3', sparse_infill_density: '20%', top_shell_layers: '4', bottom_shell_layers: '4' } },
    filaments: [{ name: 'Generic PLA', settings: { filament_type: ['PLA'], nozzle_temperature: ['210'], bed_temperature: ['60'], filament_colour: ['#AABBCC'] } }],
  };
  const project = createFoldable3MF(assembly, { activeProfiles, targetSlicer: 'snapmaker' });
  const settings = JSON.parse(readStoredZipEntry(project.data, 'Metadata/project_settings.config'));
  const manifest = JSON.parse(readStoredZipEntry(project.data, 'Metadata/pcp_active_slicer_profiles.json'));
  assert.equal(project.profilesIncluded, true);
  assert.equal(settings.printer_model, 'Snapmaker U1');
  assert.equal(settings.layer_height, '0.2');
  assert.equal(settings.wall_loops, '3');
  assert.deepEqual(settings.filament_type, ['PLA']);
  assert.equal(manifest.complete, true);
  assert.equal(manifest.resolved.process, '0.20 Standard');
});

test('native foldable export refuses incomplete selected slicer profiles when profile enforcement is enabled', () => {
  const assembly = buildFoldableAssembly({ floors: 1, petalCount: 4, includeLid: false });
  assert.throws(() => createFoldable3MF(assembly, { activeProfiles: { complete: false }, requireCompleteProfiles: true }), /No se exportará un 3MF genérico/);
});

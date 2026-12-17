import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeRasterImage } from '../src/automatic/image-analysis.mjs';
import { buildRasterMouldSet, createRasterMouldProject } from '../src/automatic/raster-mould.mjs';
import { loadManifoldRuntime } from '../src/geometry/manifold-runtime.mjs';
import { exportRasterMouldPackageBrowser, exportRasterMould3mfBrowser, slicerPlateVirtualOrigin } from '../src/export/browser-3mf.mjs';

function readStoredZipEntries(zip) {
  const files = new Map();
  const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  let offset = 0;
  while (offset + 30 <= zip.length && view.getUint32(offset, true) === 0x04034b50) {
    const method = view.getUint16(offset + 8, true);
    const size = view.getUint32(offset + 18, true);
    const nameLength = view.getUint16(offset + 26, true);
    const extraLength = view.getUint16(offset + 28, true);
    const name = new TextDecoder().decode(zip.subarray(offset + 30, offset + 30 + nameLength));
    const start = offset + 30 + nameLength + extraLength;
    const bytes = zip.subarray(start, start + size);
    assert.equal(method, 0, 'Test archive must use stored ZIP entries');
    files.set(name, bytes);
    offset = start + size;
  }
  return files;
}

function twoColourAnalysis() {
  const width = 24, height = 16;
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) {
    data.set(x < 12 ? [214, 74, 55, 255] : [38, 115, 170, 255], (y * width + x) * 4);
  }
  return analyzeRasterImage({ data, width, height, maxColors: 4, minRegionPixels: 1 });
}

function completeCrealityProfile(overrides = {}) {
  const machineName = 'PCP Test Machine';
  const processName = 'PCP Test Process';
  const filaments = [0, 1].map((index) => ({
    name: `PLA ${index + 1}`,
    settings: { filament_type: 'PLA', nozzle_temperature: 210, bed_temperature: 60 },
  }));
  return {
    slicer: 'creality',
    width: 256,
    depth: 256,
    minX: 0,
    minY: 0,
    maxX: 256,
    maxY: 256,
    activeProfiles: {
      complete: true,
      machine: { name: machineName, settings: { printer_model: machineName, nozzle_diameter: 0.4, printable_height: 300 } },
      process: { name: processName, settings: { layer_height: 0.2, wall_loops: 2 } },
      filaments,
      selected: { machine: machineName, process: processName, filaments: filaments.map((item) => item.name) },
    },
    ...overrides,
  };
}

test('complete manufacturing ZIP contains STL, 3MF, HTML sheet and JSON vent map', async () => {
  const runtime = await loadManifoldRuntime();
  const mould = buildRasterMouldSet(runtime, twoColourAnalysis(), { maxDimensionMm: 96, ventilationEnabled: true, vacuumChannelsEnabled: true });
  try {
    const bedProfile = completeCrealityProfile();
    const archive = exportRasterMouldPackageBrowser(mould, { title: 'PCP MoldLab test kit', bedProfile, targetSlicer: 'creality' });
    assert.deepEqual([...archive.slice(0, 4)], [0x50, 0x4b, 0x03, 0x04]);
    const content = new TextDecoder().decode(archive);
    for (const required of ['README-FABRICACION.html', 'manufacturing.json', 'parts/macho.stl', 'parts/hembra.stl', 'assembly/conjunto.3mf', 'vacuumVentilation']) {
      assert.ok(content.includes(required), `ZIP package should contain ${required}`);
    }
    assert.ok(mould.readiness);
    assert.equal(mould.version, '2.7.0');
    assert.ok(mould.metadata.vacuumVentilation.ventCount >= 0);
    assert.ok(mould.maleFrame?.solid);
    assert.equal(mould.multicolorComponents.length, mould.project.regions.length + 1, 'the colour set includes the backing-frame base plus one entry per visible region');
    assert.equal(mould.multicolorComponents[0].id, 'base');
    const threeMf = readStoredZipEntries(exportRasterMould3mfBrowser(mould, { bedProfile, targetSlicer: 'creality' }));
    const model = new TextDecoder().decode(threeMf.get('3D/3dmodel.model'));
    const slicerSettings = new TextDecoder().decode(threeMf.get('Metadata/model_settings.config'));
    const projectSettings = JSON.parse(new TextDecoder().decode(threeMf.get('Metadata/project_settings.config')));
    assert.doesNotMatch(model, /p:path=/, 'Creality 3MF keeps its component meshes in the root model');
    assert.match(model, /<component objectid=/, 'printable assembly groups reference mesh objects in the same model');
    assert.match(model, /^<\?xml[^>]*\?>\s*<model\b/, 'self-contained root model must be a single XML document');
    assert.match(model, /<resources>[\s\S]*<\/resources>\s*<build[\s\S]*?<\/build>\s*<\/model>$/, 'root model wraps printable parent groups in resources');
    assert.match(model, /printable=\"1\"/);
    for (const channelColour of mould.source.channelColors) {
      assert.ok(projectSettings.filament_colour.includes(channelColour.toUpperCase()), 'the active raster channel palette is embedded in the slicer filament slots');
    }
    assert.ok(slicerSettings.includes('Backing frame with fasteners'), 'the project settings retain the backing-frame object name');
    assert.ok(slicerSettings.includes('Negative cavity'), 'the project settings retain the negative-cavity object name');
    assert.ok(slicerSettings.includes('normal_part'));
    assert.ok(Array.isArray(projectSettings.filament_colour) && projectSettings.filament_colour.length === mould.project.channelCount, 'the export includes exactly the active channel palette');
    assert.equal(projectSettings.printer_model, 'PCP Test Machine');
    assert.equal(projectSettings.print_settings_id, 'PCP Test Process');
    assert.deepEqual(projectSettings.filament_type, ['PLA', 'PLA']);
    assert.equal(threeMf.has('3D/Objects/object_1.model'), false, 'the self-contained export does not depend on external mesh payloads');
    assert.equal(threeMf.has('3D/_rels/3dmodel.model.rels'), false, 'the self-contained export does not need an external Production relationship');
    assert.ok(threeMf.has('Metadata/creality.config'), 'explicit Creality destination marker reaches the single-model export');
    const nestedAssembly = readStoredZipEntries(readStoredZipEntries(archive).get('assembly/conjunto.3mf'));
    assert.ok(nestedAssembly.has('Metadata/creality.config'), 'manufacturing ZIP propagates Creality metadata into its nested 3MF');
    const manifest = JSON.parse(new TextDecoder().decode(readStoredZipEntries(archive).get('manufacturing.json')));
    assert.equal(manifest.machineProfile.mode, 'multicolor');
    assert.equal(manifest.parts.colourComponents.length, mould.project.regions.length + 1, 'manifest includes the backing-frame base colour component');
  } finally { mould.dispose(); }
});

test('machine profile selects a correct mono or multicolour channel strategy', () => {
  const analysis = twoColourAnalysis();
  const mono = createRasterMouldProject(analysis, { machineMode: 'monocolor' });
  const multi = createRasterMouldProject(analysis, { machineMode: 'multicolor' });
  assert.equal(mono.project.printMode, 'monocolor');
  assert.equal(mono.project.channelCount, 1);
  assert.ok(mono.project.regions.every((region) => region.channel === 0));
  assert.equal(mono.source.recommendedExport, 'STL');
  assert.equal(multi.project.printMode, 'multicolor');
  assert.equal(multi.project.channelCount, 2);
  assert.equal(multi.source.recommendedExport, '3MF');
});

test('stepped relief mode assigns different editable heights to different palette indices', () => {
  const analysis = twoColourAnalysis();
  const generated = createRasterMouldProject(analysis, { formMode: 'classic', reliefMinHeightMm: 1.2, reliefMaxHeightMm: 4.8 });
  const heights = [...new Set(generated.project.regions.map((region) => region.height))];
  assert.ok(heights.length > 1);
  assert.equal(generated.source.heightMode, 'color-steps');
});

test('browser 3MF export centres the complete assembly in the active bed safe area for different origins and dimensions', async () => {
  const runtime = await loadManifoldRuntime();
  const mould = buildRasterMouldSet(runtime, twoColourAnalysis(), { maxDimensionMm: 96, ventilationEnabled: true, vacuumChannelsEnabled: false });
  try {
    const profiles = [
      completeCrealityProfile({ name: 'wide centred bed', width: 300, depth: 220, minX: -150, minY: -110, maxX: 150, maxY: 110 }),
      completeCrealityProfile({ name: 'offset rectangle', width: 305, depth: 205, minX: 5, minY: 12, maxX: 310, maxY: 217 }),
    ];
    for (const profile of profiles) {
      const entries = readStoredZipEntries(exportRasterMould3mfBrowser(mould, { title: profile.name, bedProfile: profile, targetSlicer: 'creality' }));
      const root = new TextDecoder().decode(entries.get('3D/3dmodel.model'));
      const meshModel = root;
      assert.doesNotMatch(root, /p:path=/, `${profile.name}: Creality meshes stay inside the root model`);
      const settings = new TextDecoder().decode(entries.get('Metadata/model_settings.config'));
      const build = [...root.matchAll(/<item objectid="(\d+)"[^>]*transform="([^"]+)"[^>]*printable="1"[^>]*\/>/g)];
      assert.ok(build.length >= 1, `${profile.name}: at least one printable build object`);
      const rootComponents = new Map();
      const objectNames = new Map();
      for (const object of root.matchAll(/<object id="(\d+)"[^>]*type="model"[^>]*>([\s\S]*?)<\/object>/g)) {
        const objectId = Number(object[1]);
        const name = object[0].match(/name="([^"]+)"/)?.[1] ?? '';
        objectNames.set(objectId, name);
        const components = [...object[2].matchAll(/<component\b[^>]*objectid="(\d+)"[^>]*\/>/g)].map((match) => Number(match[1]));
        if (components.length) rootComponents.set(objectId, { name, components });
      }
      const partBounds = new Map();
      for (const object of meshModel.matchAll(/<object id="(\d+)"[^>]*type="model"[^>]*>([\s\S]*?)<\/object>/g)) {
        const verticesBlock = object[2].match(/<vertices>([\s\S]*?)<\/vertices>/);
        if (!verticesBlock) continue;
        const bounds = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
        for (const vertex of verticesBlock[1].matchAll(/<vertex x="([^"]+)" y="([^"]+)" z="([^"]+)"\/>/g)) {
          const point = [Number(vertex[1]), Number(vertex[2]), Number(vertex[3])];
          for (let axis = 0; axis < 3; axis += 1) {
            bounds.min[axis] = Math.min(bounds.min[axis], point[axis]);
            bounds.max[axis] = Math.max(bounds.max[axis], point[axis]);
          }
        }
        partBounds.set(Number(object[1]), bounds);
      }
      const plateUnion = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
      for (const item of build) {
        const objectId = Number(item[1]);
        const transform = item[2].trim().split(/\s+/).map(Number);
        const shift = transform.slice(-3);
        const group = rootComponents.get(objectId);
        const partIds = group?.components?.length ? group.components : [objectId];
        const groupName = group?.name ?? objectNames.get(objectId) ?? '';
        const plateIndex = /hembra|negative/i.test(groupName) ? 2 : 1;
        const virtualOrigin = slicerPlateVirtualOrigin(plateIndex, 2, profile.width, profile.depth);
        const localShift = [shift[0] - virtualOrigin[0], shift[1] - virtualOrigin[1], shift[2]];
        const groupBounds = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
        for (const id of partIds) {
          const bounds = partBounds.get(id);
          assert.ok(bounds, `${profile.name}: part mesh ${id} exists`);
          for (let axis = 0; axis < 3; axis += 1) {
            groupBounds.min[axis] = Math.min(groupBounds.min[axis], bounds.min[axis]);
            groupBounds.max[axis] = Math.max(groupBounds.max[axis], bounds.max[axis]);
          }
        }
        for (let axis = 0; axis < 3; axis += 1) {
          plateUnion.min[axis] = Math.min(plateUnion.min[axis], groupBounds.min[axis] + localShift[axis]);
          plateUnion.max[axis] = Math.max(plateUnion.max[axis], groupBounds.max[axis] + localShift[axis]);
        }
        const assembleTransform = settings.match(new RegExp(`<assemble_item object_id="${objectId}" instance_id="0" transform="([^"]+)"`))?.[1];
        assert.ok(assembleTransform, `${profile.name}: assembly view transform exists for object ${objectId}`);
        assert.deepEqual(assembleTransform.trim().split(/\s+/).map(Number), transform, `${profile.name}: build and assemble transforms remain synchronized`);
      }
      // PCP serializes all machine profiles into a plate-local 0-based 3MF bed.
      // The active profile's negative or shifted native origin is normalized once
      // before its build translation is written, so verify against local 0..W/0..D.
      const safe = { minX: 8, maxX: profile.width - 8, minY: 8, maxY: profile.depth - 8 };
      assert.ok(plateUnion.min[0] >= safe.minX - 1e-3, `${profile.name}: full 3MF union min X is in bed`);
      assert.ok(plateUnion.max[0] <= safe.maxX + 1e-3, `${profile.name}: full 3MF union max X is in bed`);
      assert.ok(plateUnion.min[1] >= safe.minY - 1e-3, `${profile.name}: full 3MF union min Y is in bed`);
      assert.ok(plateUnion.max[1] <= safe.maxY + 1e-3, `${profile.name}: full 3MF union max Y is in bed`);
    }
  } finally { mould.dispose(); }
});


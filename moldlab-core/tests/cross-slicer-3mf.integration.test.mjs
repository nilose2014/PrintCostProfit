import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeRasterImage } from '../src/automatic/image-analysis.mjs';
import { buildRasterMouldSet } from '../src/automatic/raster-mould.mjs';
import { loadManifoldRuntime } from '../src/geometry/manifold-runtime.mjs';
import { exportRasterMould3mfBrowser, slicerPlateVirtualOrigin } from '../src/export/browser-3mf.mjs';

function readStoredZip(zip) {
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
    assert.equal(method, 0, `stored ZIP entry expected: ${name}`);
    files.set(name, zip.subarray(start, start + size));
    offset = start + size;
  }
  assert.ok(files.size > 0, '3MF must be a readable ZIP archive');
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

const targets = ['auto', 'snapmaker', 'orca', 'bambu', 'creality'];

function completeBedProfile(targetSlicer, overrides = {}) {
  const printer = targetSlicer === 'bambu' ? 'Bambu Lab A1' : `${targetSlicer} test printer`;
  return {
    printer, slicer: targetSlicer,
    minX: -125, minY: -110, maxX: 125, maxY: 110, width: 250, depth: 220,
    polygon: [{ x: -125, y: -110 }, { x: 125, y: -110 }, { x: 125, y: 110 }, { x: -125, y: 110 }],
    activeProfiles: {
      schema: 'pcp-active-slicer-presets-1.0', complete: true,
      selected: { machine: printer, process: 'PCP 0.20 Quality', filaments: ['PETG HF', 'PLA Basic'] },
      machine: { name: printer, settings: { printer_model: printer, nozzle_diameter: ['0.4'], printable_height: 256, ...(targetSlicer === 'bambu' ? { printer_extruder_id: ['1'], single_extruder_multi_material: '1' } : {}) } },
      process: { name: 'PCP 0.20 Quality', settings: { layer_height: 0.2, wall_loops: 3, sparse_infill_density: '15%' } },
      filaments: [
        { name: 'PETG HF', settings: { filament_type: ['PETG'], filament_vendor: ['Bambu Lab'], nozzle_temperature: [250], bed_temperature: [70], filament_flow_ratio: [0.98] } },
        { name: 'PLA Basic', settings: { filament_type: ['PLA'], filament_vendor: ['Bambu Lab'], nozzle_temperature: [220], bed_temperature: [55], filament_flow_ratio: [1] } },
      ],
    },
    profileSettingsComplete: true,
    ...overrides,
  };
}

test('browser 3MF embeds standard mesh data and complete native profile settings for every destination', async () => {
  const runtime = await loadManifoldRuntime();
  const mould = buildRasterMouldSet(runtime, twoColourAnalysis(), {
    maxDimensionMm: 96, ventilationEnabled: true, vacuumChannelsEnabled: false,
  });
  try {
    for (const targetSlicer of targets) {
      const effectiveTarget = targetSlicer === 'auto' ? 'snapmaker' : targetSlicer;
      const bedProfile = completeBedProfile(effectiveTarget);
      const files = readStoredZip(exportRasterMould3mfBrowser(mould, {
        title: `Cross-slicer ${targetSlicer}`, bedProfile, targetSlicer,
      }));
      assert.ok(files.has('3D/3dmodel.model'));
      assert.ok(files.has('Metadata/model_settings.config'));
      assert.ok(files.has('Metadata/project_settings.config'));
      const expectsExternalBambuModel = effectiveTarget === 'bambu';
      assert.equal(files.has('3D/Objects/object_1.model'), expectsExternalBambuModel,
        `${targetSlicer}: only native Bambu projects use the clone-compatible external object model`);
      assert.equal(files.has('3D/_rels/3dmodel.model.rels'), expectsExternalBambuModel,
        `${targetSlicer}: external Bambu geometry has an OPC model relationship`);

      const rootModel = new TextDecoder().decode(files.get('3D/3dmodel.model'));
      const geometryModel = expectsExternalBambuModel
        ? new TextDecoder().decode(files.get('3D/Objects/object_1.model'))
        : rootModel;
      const modelSettings = new TextDecoder().decode(files.get('Metadata/model_settings.config'));
      const projectSettings = JSON.parse(new TextDecoder().decode(files.get('Metadata/project_settings.config')));
      if (targetSlicer === 'creality') assert.match(rootModel, /<metadata name="Application">Creality_Print<\/metadata>/);
      else assert.match(rootModel, /<metadata name="Application">BambuStudio-02\.06\.00\.51<\/metadata>/, `${targetSlicer}: slicer project marker is present`);
      assert.match(rootModel, /BambuStudio:3mfVersion/);
      assert.match(rootModel, /^<\?xml[^>]*\?>\s*<model\b/, `${targetSlicer}: root model is one well-formed 3MF Core XML document`);
      if (expectsExternalBambuModel) {
        assert.match(rootModel, /<resources>[\s\S]*<components>[\s\S]*p:path=\"\/3D\/Objects\/object_1\.model\"[\s\S]*<\/components>[\s\S]*<\/resources>[\s\S]*<build[\s\S]*<\/build>[\s\S]*<\/model>$/,
          'Bambu root objects reference the external native mesh resource like the supplied clone');
        assert.match(geometryModel, /<resources>[\s\S]*<mesh>[\s\S]*<\/mesh>[\s\S]*<\/resources>/,
          'the external Bambu resource stores each real mesh object');
      } else {
        assert.match(rootModel, /<resources>[\s\S]*<mesh>[\s\S]*<\/mesh>[\s\S]*<\/resources>[\s\S]*<build[\s\S]*<\/build>[\s\S]*<\/model>$/,
          `${targetSlicer}: mesh data is embedded in the root model`);
      }
      assert.match(modelSettings, /plater_id/);
      assert.match(modelSettings, /model_instance/);
      assert.match(modelSettings, /assemble_item/);
      assert.equal(files.has('Metadata/_rels/model_settings.config.rels'), false, `${targetSlicer}: no empty auxiliary relationships file`);
      assert.equal(files.has('Metadata/plate_1.json'), false, `${targetSlicer}: optional plate JSON is omitted when it has no genuine slicing result`);
      assert.ok(files.has('Metadata/slice_info.config'), `${targetSlicer}: native project sidecar is included`);
      const sliceInfo = new TextDecoder().decode(files.get('Metadata/slice_info.config'));
      assert.match(sliceInfo, /X-BBL-Client-Type.*slicer/);
      if (targetSlicer === 'bambu') {
        assert.equal(Object.hasOwn(projectSettings, 'name'), false, 'the working clone config has no synthetic name envelope key');
        assert.equal(Object.hasOwn(projectSettings, 'from'), false, 'the working clone config has no synthetic from envelope key');
        assert.equal(Object.hasOwn(projectSettings, 'version'), false, 'the working clone config has no synthetic version envelope key');
        assert.match(rootModel, /xmlns:p="http:\/\/schemas\.microsoft\.com\/3dmanufacturing\/production\/2015\/06"/);
        assert.match(rootModel, /requiredextensions="p"/);
        assert.match(rootModel, /p:path="\/3D\/Objects\/object_1\.model"/,
          'native Bambu root references mesh objects in the separate object_1.model resource');
        assert.match(new TextDecoder().decode(files.get('3D/_rels/3dmodel.model.rels')),
          /Target="\/3D\/Objects\/object_1\.model"/);
        assert.deepEqual(projectSettings.filament_map, ['1', '1'], 'single-nozzle A1 maps all AMS slots to physical extruder 1');
        assert.deepEqual(projectSettings.filament_self_index, ['1', '2']);
        assert.deepEqual(projectSettings.filament_colour_type, ['0', '0'], 'Bambu project colours use the RGB swatch convention from the reference clone');
        assert.ok(projectSettings.filament_ids === undefined || projectSettings.filament_ids.length === 2);
        for (const [key, value] of Object.entries(projectSettings)) {
          if (Array.isArray(value)) assert.ok(!value.some((item) => item === null || item === undefined), `${key}: native project settings must not contain null array entries`);
        }
      }
      assert.doesNotMatch(modelSettings, /identify_id|filament_map_mode|filament_maps/, `${targetSlicer}: no unsupported plate identifiers`);
      assert.ok((modelSettings.match(/key="locked" value="false"/g) ?? []).length >= 1, `${targetSlicer}: plate markers are unlocked`);

      const buildItems = [...rootModel.matchAll(/<item\b[^>]*objectid="(\d+)"[^>]*transform="([^"]+)"[^>]*\/>/g)];
      const configuredObjects = new Set([...modelSettings.matchAll(/<object id="(\d+)"/g)].map((match) => Number(match[1])));
      assert.ok(buildItems.length > 0, `${targetSlicer}: build contains printable objects`);
      assert.equal(buildItems.length, configuredObjects.size, `${targetSlicer}: every built object has a slicer object-settings entry`);
      for (const item of buildItems) {
        assert.ok(configuredObjects.has(Number(item[1])), `${targetSlicer}: build object ${item[1]} is present in model settings`);
        assert.ok(item[2].trim().split(/\s+/).every((value) => Number.isFinite(Number(value))), `${targetSlicer}: placement transform is finite`);
      }
      if (expectsExternalBambuModel) {
        const componentIds = [...rootModel.matchAll(/<component\b[^>]*objectid="(\d+)"/g)].map((match) => Number(match[1]));
        const meshIds = new Set([...geometryModel.matchAll(/<object id="(\d+)"[^>]*type="model"/g)].map((match) => Number(match[1])));
        assert.ok(componentIds.length > 0, 'Bambu root object assemblies reference external component meshes');
        assert.ok(componentIds.every((id) => meshIds.has(id)), 'every Bambu component reference resolves to a mesh in object_1.model');
      } else {
        assert.doesNotMatch(rootModel, /p:path=/, `${targetSlicer}: no external Production model references`);
        const productionIds = [...rootModel.matchAll(/p:UUID="([^"]+)"/g)].map((match) => match[1]);
        assert.ok(productionIds.length >= buildItems.length, `${targetSlicer}: native Production UUIDs are present for objects and build items`);
        assert.equal(new Set(productionIds).size, productionIds.length, `${targetSlicer}: Production UUIDs are unique`);
      }

      assert.ok(Array.isArray(projectSettings.filament_colour) && projectSettings.filament_colour.length > 0, `${targetSlicer}: project contains its channel palette`);
      assert.ok(projectSettings.filament_colour.every((colour) => /^#[0-9A-F]{6}$/i.test(colour)), `${targetSlicer}: project filament colours use six-digit RGB values`);
      const expectedMachinePreset = targetSlicer === 'bambu'
        ? 'Bambu Lab A1 0.4 nozzle'
        : bedProfile.activeProfiles.machine.name;
      assert.equal(projectSettings.printer_settings_id, expectedMachinePreset, `${targetSlicer}: embeds the actual selected machine preset name`);
      assert.equal(projectSettings.print_settings_id, 'PCP 0.20 Quality', `${targetSlicer}: embeds the selected process preset name`);
      assert.equal(projectSettings.layer_height, 0.2, `${targetSlicer}: embeds selected process settings`);
      assert.deepEqual(projectSettings.filament_type.slice(0, 2), ['PETG', 'PLA'], `${targetSlicer}: embeds selected filament profile settings in slot order`);
      if (targetSlicer === 'bambu') assert.equal(projectSettings.printer_model, 'Bambu Lab A1');
      else assert.equal(projectSettings.printer_model, `${effectiveTarget} test printer`, `${targetSlicer}: does not import the Bambu printer profile into another target`);

      if (targetSlicer === 'creality') {
        assert.ok(files.has('Metadata/creality.config'));
        const config = new TextDecoder().decode(files.get('Metadata/creality.config'));
        assert.match(config, /key="Application" value="Creality_Print"/);
      } else {
        assert.equal(files.has('Metadata/creality.config'), false, `${targetSlicer}: no unnecessary Creality-only metadata`);
      }
    }
  } finally {
    mould.dispose();
  }
});

test('browser export uses an inscribed safe rectangle for a circular bed and rejects parts that cannot fit', async () => {
  const runtime = await loadManifoldRuntime();
  const polygon = Array.from({ length: 48 }, (_, index) => ({ x: 90 * Math.cos(index * Math.PI * 2 / 48), y: 90 * Math.sin(index * Math.PI * 2 / 48) }));
  const bedProfile = completeBedProfile('bambu', { width: 180, depth: 180, minX: -90, minY: -90, maxX: 90, maxY: 90, polygon });
  const small = buildRasterMouldSet(runtime, twoColourAnalysis(), { maxDimensionMm: 100, ventilationEnabled: false, vacuumChannelsEnabled: false });
  try {
    const files = readStoredZip(exportRasterMould3mfBrowser(small, { title: 'Circular-bed safe placement', bedProfile, targetSlicer: 'bambu' }));
    const rootModel = new TextDecoder().decode(files.get('3D/3dmodel.model'));
    const geometryModel = files.has('3D/Objects/object_1.model')
      ? new TextDecoder().decode(files.get('3D/Objects/object_1.model')) : rootModel;
    const objects = new Map();
    for (const match of geometryModel.matchAll(/<object id="(\d+)"[^>]*type="model"[^>]*>([\s\S]*?)<\/object>/g)) {
      if (!match[2].includes('<mesh>')) continue;
      const vertices = [...match[2].matchAll(/<vertex x="([^\"]+)" y="([^\"]+)" z="([^\"]+)"\/>/g)].map((vertex) => [Number(vertex[1]), Number(vertex[2]), Number(vertex[3])]);
      objects.set(Number(match[1]), { vertices, components: [] });
    }
    const groups = new Map();
    for (const match of rootModel.matchAll(/<object id="(\d+)"[^>]*type="model"[^>]*>([\s\S]*?)<\/object>/g)) {
      const components = [...match[2].matchAll(/<component\b[^>]*objectid="(\d+)"[^>]*\/>/g)].map((component) => Number(component[1]));
      if (components.length) groups.set(Number(match[1]), { vertices: [], components });
    }
    const modelSettings = new TextDecoder().decode(files.get('Metadata/model_settings.config'));
    const plateByObject = new Map();
    for (const plate of modelSettings.matchAll(/<plate>([\s\S]*?)<\/plate>/g)) {
      const plateId = Number(plate[1].match(/key="plater_id" value="(\d+)"/)?.[1] || 1);
      for (const instance of plate[1].matchAll(/key="object_id" value="(\d+)"/g)) plateByObject.set(Number(instance[1]), plateId);
    }
    const meshById = new Map([...objects, ...groups]);
    const build = [...rootModel.matchAll(/<item\b[^>]*objectid="(\d+)"[^>]*transform="([^\"]+)"[^>]*\/>/g)];
    assert.ok(build.length > 0);
    for (const item of build) {
      const group = meshById.get(Number(item[1]));
      assert.ok(group?.components.length);
      const shift = item[2].trim().split(/\s+/).slice(-3).map(Number);
      const plateIndex = plateByObject.get(Number(item[1])) || 1;
      const [gridX, gridY] = slicerPlateVirtualOrigin(plateIndex, 2, bedProfile.width, bedProfile.depth, 'BambuStudio-02.06.00.51');
      const allVertices = group.components.flatMap((id) => meshById.get(id)?.vertices ?? []);
      assert.ok(allVertices.length);
      const bounds = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
      for (const point of allVertices) for (let axis = 0; axis < 3; axis += 1) {
        const gridOffset = axis === 0 ? gridX : axis === 1 ? gridY : 0;
        bounds.min[axis] = Math.min(bounds.min[axis], point[axis] + shift[axis] - gridOffset);
        bounds.max[axis] = Math.max(bounds.max[axis], point[axis] + shift[axis] - gridOffset);
      }
      for (const x of [bounds.min[0], bounds.max[0]]) for (const y of [bounds.min[1], bounds.max[1]]) {
        assert.ok(Math.hypot(x - 90, y - 90) <= 82.5, `object ${item[1]} corner (${x}, ${y}) lies inside the local circular bed with 7.5 mm+ margin`);
      }
    }
    assert.equal(files.has('Metadata/creality.config'), false);
  } finally { small.dispose(); }

  const oversized = buildRasterMouldSet(runtime, twoColourAnalysis(), { maxDimensionMm: 120, ventilationEnabled: false, vacuumChannelsEnabled: false });
  try {
    assert.throws(
      () => exportRasterMould3mfBrowser(oversized, { title: 'Circular-bed oversized item', bedProfile, targetSlicer: 'bambu' }),
      /larger than the safe printable area/i,
    );
  } finally { oversized.dispose(); }
});

test('Bambu and Orca use the same shared virtual plate grid for local bed coordinates', () => {
  const bambu = 'BambuStudio-02.06.00.51';
  assert.deepEqual(slicerPlateVirtualOrigin(1, 3, 256, 256, bambu), [0, 0]);
  assert.deepEqual(slicerPlateVirtualOrigin(2, 3, 256, 256, bambu), [307.2, 0]);
  assert.deepEqual(slicerPlateVirtualOrigin(3, 3, 256, 256, bambu), [0, -307.2]);
  assert.deepEqual(slicerPlateVirtualOrigin(2, 3, 300, 220, bambu), [360, 0]);
  assert.deepEqual(slicerPlateVirtualOrigin(3, 3, 300, 220, bambu), [0, -264]);
  assert.deepEqual(slicerPlateVirtualOrigin(1, 3, 256, 256, 'OrcaSlicer-2.3.2'), [0, 0]);
  assert.deepEqual(slicerPlateVirtualOrigin(2, 3, 256, 256, 'OrcaSlicer-2.3.2'), [307.2, 0]);
  assert.deepEqual(slicerPlateVirtualOrigin(3, 3, 256, 256, 'OrcaSlicer-2.3.2'), [0, -307.2]);
});


test('Bambu browser export applies a non-zero active bed origin to printable geometry', async () => {
  const runtime = await loadManifoldRuntime();
  const mould = buildRasterMouldSet(runtime, twoColourAnalysis(), {
    maxDimensionMm: 96, ventilationEnabled: false, vacuumChannelsEnabled: false,
  });
  try {
    const bedProfile = completeBedProfile('bambu', {
      printer: 'Bambu Lab A1 user profile',
      minX: 172, minY: -100, maxX: 428, maxY: 156, width: 256, depth: 256,
      polygon: [{ x: 172, y: -100 }, { x: 428, y: -100 }, { x: 428, y: 156 }, { x: 172, y: 156 }],
    });
    const files = readStoredZip(exportRasterMould3mfBrowser(mould, {
      title: 'Bambu A1 non-zero bed origin regression', bedProfile, targetSlicer: 'bambu',
    }));
    const rootModel = new TextDecoder().decode(files.get('3D/3dmodel.model'));
    const geometryModel = files.has('3D/Objects/object_1.model')
      ? new TextDecoder().decode(files.get('3D/Objects/object_1.model')) : rootModel;
    const meshes = new Map();
    for (const match of geometryModel.matchAll(/<object id="(\d+)"[^>]*type="model"[^>]*>([\s\S]*?)<\/object>/g)) {
      if (!match[2].includes('<mesh>')) continue;
      const vertices = [...match[2].matchAll(/<vertex x="([^\"]+)" y="([^\"]+)" z="([^\"]+)"\/>/g)]
        .map((v) => [Number(v[1]), Number(v[2]), Number(v[3])]);
      assert.ok(vertices.length, `embedded mesh ${match[1]} has vertices`);
      meshes.set(Number(match[1]), vertices);
    }
    const groups = new Map();
    for (const match of rootModel.matchAll(/<object id="(\d+)"[^>]*type="model"[^>]*>([\s\S]*?)<\/object>/g)) {
      groups.set(Number(match[1]), [...match[2].matchAll(/<component\b[^>]*objectid="(\d+)"[^>]*\/>/g)].map((v) => Number(v[1])));
    }
    const modelSettingsText = new TextDecoder().decode(files.get('Metadata/model_settings.config'));
    const plateByObject = new Map();
    for (const plate of modelSettingsText.matchAll(/<plate>([\s\S]*?)<\/plate>/g)) {
      const plateId = Number(plate[1].match(/key="plater_id" value="(\d+)"/)?.[1] || 1);
      for (const instance of plate[1].matchAll(/key="object_id" value="(\d+)"/g)) plateByObject.set(Number(instance[1]), plateId);
    }
    const build = [...rootModel.matchAll(/<item\b[^>]*objectid="(\d+)"[^>]*transform="([^\"]+)"[^>]*\/>/g)];
    const assemble = [...new TextDecoder().decode(files.get('Metadata/model_settings.config')).matchAll(/<assemble_item object_id="(\d+)"[^>]*transform="([^\"]+)"/g)];
    assert.ok(build.length > 0);
    assert.equal(assemble.length, build.length);
    // For cross-slicer compatibility: translations land in zero-based local bed coordinates.
    const minX = 8, maxX = bedProfile.width - 8;
    const minY = 8, maxY = bedProfile.depth - 8;
    for (const item of build) {
      const objectId = Number(item[1]);
      const ids = groups.get(objectId) || [];
      assert.ok(ids.length, `root object ${objectId} has mesh components`);
      const all = ids.flatMap((id) => meshes.get(id) || []);
      assert.ok(all.length);
      const shift = item[2].trim().split(/\s+/).slice(-3).map(Number);
      const plateIndex = plateByObject.get(objectId) || 1;
      const [gridX, gridY] = slicerPlateVirtualOrigin(plateIndex, 2, bedProfile.width, bedProfile.depth, 'BambuStudio-02.06.00.51');
      for (let axis = 0; axis < 3; axis += 1) {
        const gridOffset = axis === 0 ? gridX : axis === 1 ? gridY : 0;
        const lo = Math.min(...all.map((p) => p[axis])) + shift[axis] - gridOffset;
        const hi = Math.max(...all.map((p) => p[axis])) + shift[axis] - gridOffset;
        if (axis === 0) assert.ok(lo >= minX - 0.05 && hi <= maxX + 0.05, `object ${objectId} X ${lo}..${hi} must fit the zero-based local X bounds`);
        if (axis === 1) assert.ok(lo >= minY - 0.05 && hi <= maxY + 0.05, `object ${objectId} Y ${lo}..${hi} must fit the zero-based local Y bounds`);
        if (axis === 2) assert.ok(lo >= -0.05, `object ${objectId} must sit on or above Z=0`);
      }
      const matching = assemble.find((entry) => Number(entry[1]) === objectId);
      assert.ok(matching, `object ${objectId} has an assemble transform`);
      assert.deepEqual(matching[2].trim().split(/\s+/).map(Number), shift.length === 3
        ? item[2].trim().split(/\s+/).map(Number)
        : [], `object ${objectId} build and assemble transforms match`);
    }
    const palette = JSON.parse(new TextDecoder().decode(files.get('Metadata/project_settings.config')));
    assert.ok(Array.isArray(palette.filament_colour) && palette.filament_colour.length > 0);
    assert.equal(palette.printer_model, 'Bambu Lab A1');
    assert.equal(palette.filament_settings_id.length, palette.filament_colour.length);
  } finally { mould.dispose(); }
});

test('explicit Bambu export refuses a geometry-only fallback when native profiles are incomplete', async () => {
  const { exportRasterMould3mfBrowser } = await import('../src/export/browser-3mf.mjs');
  assert.throws(
    () => exportRasterMould3mfBrowser({}, { targetSlicer: 'bambu', bedProfile: null }),
    /No se exportará un 3MF genérico sin parámetros de impresión/,
  );
});

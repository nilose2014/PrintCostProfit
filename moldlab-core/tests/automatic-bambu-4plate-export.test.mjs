import test from 'node:test';
import assert from 'node:assert/strict';
import { inflateRawSync } from 'node:zlib';
import { analyzeRasterImage } from '../src/automatic/image-analysis.mjs';
import { buildAutomaticThermoformFromRaster } from '../src/automatic/automatic-thermoform.mjs';
import { loadManifoldRuntime } from '../src/geometry/manifold-runtime.mjs';
import { exportAutomaticThermoformProject3mfBrowser } from '../src/export/browser-3mf.mjs';

function readStoredZip(bytes) {
  const files = new Map();
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let offset = 0;
  while (offset + 30 <= bytes.length && view.getUint32(offset, true) === 0x04034b50) {
    const method = view.getUint16(offset + 8, true);
    const compressedSize = view.getUint32(offset + 18, true);
    const nameLength = view.getUint16(offset + 26, true);
    const extraLength = view.getUint16(offset + 28, true);
    const name = new TextDecoder().decode(bytes.subarray(offset + 30, offset + 30 + nameLength));
    const start = offset + 30 + nameLength + extraLength;
    const compressed = bytes.subarray(start, start + compressedSize);
    const content = method === 0 ? compressed : method === 8 ? new Uint8Array(inflateRawSync(compressed)) : null;
    assert.ok(content, `supported 3MF ZIP compression expected: ${name}`);
    files.set(name, content);
    offset = start + compressedSize;
  }
  assert.ok(files.size > 0, '3MF must be a readable ZIP archive');
  return files;
}

function nativeMultiPlateBuildBounds(modelText, settingsText, bedWidth = 256, bedDepth = 256, externalModelText = '') {
  const objects = new Map();
  for (const sourceText of [modelText, externalModelText].filter(Boolean)) {
    for (const match of sourceText.matchAll(/<object\b([^>]*)>([\s\S]*?)<\/object>/g)) {
      const id = match[1].match(/\bid="(\d+)"/)?.[1];
      if (!id) continue;
      const vertices = [...match[2].matchAll(/<vertex\b[^>]*\bx="([^"]+)"[^>]*\by="([^"]+)"[^>]*\bz="([^"]+)"[^>]*\/>/g)]
        .map((vertex) => vertex.slice(1, 4).map(Number));
      const components = [...match[2].matchAll(/<component\b[^>]*\bobjectid="(\d+)"[^>]*\/>/g)].map((item) => item[1]);
      objects.set(id, { vertices, components });
    }
  }
  const plateByObject = new Map();
  for (const block of settingsText.matchAll(/<plate>([\s\S]*?)<\/plate>/g)) {
    const plateId = Number(block[1].match(/key="plater_id" value="(\d+)"/)?.[1]);
    for (const instance of block[1].matchAll(/<model_instance>([\s\S]*?)<\/model_instance>/g)) {
      const objectId = instance[1].match(/key="object_id" value="(\d+)"/)?.[1];
      if (objectId) plateByObject.set(objectId, plateId);
    }
  }
  const result = [];
  for (const item of modelText.matchAll(/<item\b([^>]*)\/?>/g)) {
    const objectId = item[1].match(/\bobjectid="(\d+)"/)?.[1];
    const root = objects.get(objectId);
    if (!root) continue;
    const plateIndex = plateByObject.get(objectId);
    assert.ok(plateIndex >= 1 && plateIndex <= 4, `native object ${objectId} must belong to one of four plates`);
    const matrix = item[1].match(/\btransform="([^"]+)"/)?.[1]?.trim().split(/\s+/).map(Number);
    assert.equal(matrix?.length, 12, `native object ${objectId} must have a complete assembly transform`);
    const gridX = ((plateIndex - 1) % 2) * bedWidth * 1.2;
    const gridY = -Math.floor((plateIndex - 1) / 2) * bedDepth * 1.2;
    const bounds = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
    const collect = (partId) => {
      const part = objects.get(partId);
      if (!part) throw new Error(`Native assembly ${objectId} references missing mesh ${partId}.`);
      for (const [x, y, z] of part.vertices) {
        const point = [
          matrix[0] * x + matrix[3] * y + matrix[6] * z + matrix[9] - gridX,
          matrix[1] * x + matrix[4] * y + matrix[7] * z + matrix[10] - gridY,
          matrix[2] * x + matrix[5] * y + matrix[8] * z + matrix[11],
        ];
        for (let axis = 0; axis < 3; axis += 1) {
          bounds.min[axis] = Math.min(bounds.min[axis], point[axis]);
          bounds.max[axis] = Math.max(bounds.max[axis], point[axis]);
        }
      }
      for (const componentId of part.components) collect(componentId);
    };
    collect(objectId);
    result.push({ objectId, plateIndex, bounds });
  }
  return result;
}

function makeTreeAnalysis() {
  const width = 36, height = 44;
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) {
    const inTree = y >= 4 && y < 36 && Math.abs(x - 18) <= 2 + Math.floor((y - 4) / 5) * 2;
    const inTrunk = y >= 36 && y < 42 && x >= 15 && x <= 20;
    if (!inTree && !inTrunk) continue;
    const rgb = y < 16 ? [230, 185, 35] : y < 29 ? [35, 155, 65] : [195, 65, 35];
    data.set([...rgb, 255], (y * width + x) * 4);
  }
  return analyzeRasterImage({ data, width, height, maxColors: 4, minRegionPixels: 1 });
}

test('Bambu native 4-plate project embeds the selected printer, process, all channel colours and filament profiles', async () => {
  const runtime = await loadManifoldRuntime();
  const workflow = buildAutomaticThermoformFromRaster(runtime, makeTreeAnalysis(), {
    designName: 'Bambu four-plate multicolour regression',
    maxDimensionMm: 72, minDimensionMm: 20,
    reliefHeightMm: 3.2, sheetThicknessMm: 1.4,
    wallMm: 5, baseMm: 4, clearanceMm: 0.2,
    machineMode: 'multicolor', maxColorChannels: 4,
    formMode: 'plane', heightMode: 'uniform',
    reliefMinHeightMm: 2.2, reliefMaxHeightMm: 3.2,
    draftMode: 'none', alignmentPins: true, fastenersEnabled: false,
    ventilationEnabled: false, vacuumChannelsEnabled: false, reinforcementEnabled: false,
    accessories: [
      { id: 'bambu-neck', tipo: 'cuello', dir: 90, asa: 'reforzado' },
      { id: 'bambu-hinge', tipo: 'bisagra', dir: 270 },
    ],
  });
  try {
    const channelCount = Number(workflow.project.channelCount);
    assert.ok(channelCount >= 2, 'fixture must contain more than one real colour channel');
    const filamentNames = Array.from({ length: channelCount }, (_, index) => `Bambu PLA slot ${index + 1}`);
    const bedProfile = {
      ok: true, slicer: 'bambu', printer: 'Bambu Lab A1',
      minX: 0, minY: 0, maxX: 256, maxY: 256, width: 256, depth: 256,
      polygon: [{ x: 0, y: 0 }, { x: 256, y: 0 }, { x: 256, y: 256 }, { x: 0, y: 256 }],
      profileSettingsComplete: true,
      activeProfiles: {
        schema: 'pcp-active-slicer-presets-1.0', complete: true,
        selected: { machine: 'Bambu Lab A1', process: '0.20 Standard Bambu', filaments: filamentNames },
        machine: { name: 'Bambu Lab A1', settings: {
          name: 'Bambu Lab A1 0.4 nozzle', type: 'machine', from: 'System',
          inherits: 'Bambu Lab A1 0.4 nozzle template', setting_id: 'GM001',
          version: '2.2.0.3', compatible_printers: ['Bambu Lab A1 0.4 nozzle'],
          printer_extruder_id: ['1'], master_extruder_id: '1',
          printer_model: 'Bambu Lab A1', nozzle_diameter: ['0.4'], printable_height: 256,
          single_extruder_multi_material: '1', extruder_colour: ['#018001'],
          bed_custom_model: 'C:/Program Files/Bambu Studio/resources/profiles/BBL/bbl-3dp-X1.stl',
        } },
        process: { name: '0.20 Standard Bambu', settings: {
          name: '0.20 Standard Bambu', type: 'process', from: 'User',
          inherits: '0.20mm Standard @BBL A1', setting_id: 'GP079',
          version: '2.2.0.3', compatible_printers: ['Bambu Lab A1 0.4 nozzle'],
          include: ['Bambu Lab A1 0.4 nozzle template layer_change_gcode'],
          instantiation: 'true', description: ['preset description'],
          layer_height: 0.2, wall_loops: 3, sparse_infill_density: '15%', print_speed: 45,
        } },
        filaments: filamentNames.map((name, index) => ({
          name, settings: {
            filament_type: ['PLA'], filament_vendor: ['Bambu Lab'], filament_id: `GFL${index + 1}`,
            nozzle_temperature: [220], nozzle_temperature_initial_layer: [220],
            bed_temperature: [55], filament_flow_ratio: [1],
          },
        })),
      },
    };
    const bytes = await exportAutomaticThermoformProject3mfBrowser(workflow, {
      title: 'Bambu native four-plate multicolour project', bedProfile, targetSlicer: 'bambu',
    });
    const files = readStoredZip(bytes);
    for (const entry of [
      '3D/3dmodel.model', '3D/Objects/object_1.model', '3D/_rels/3dmodel.model.rels',
      'Metadata/model_settings.config', 'Metadata/project_settings.config',
      'Metadata/slice_info.config', 'Metadata/pcp_active_slicer_profiles.json',
    ]) assert.ok(files.has(entry), `native Bambu 3MF must include ${entry}`);

    const project = JSON.parse(new TextDecoder().decode(files.get('Metadata/project_settings.config')));
    assert.equal(project.printer_settings_id, 'Bambu Lab A1 0.4 nozzle');
    assert.equal(project.curr_bed_type, 'Textured PEI Plate');
    assert.equal(project.print_settings_id, '0.20 Standard Bambu');
    assert.equal(project.layer_height, 0.2);
    assert.equal(project.wall_loops, 3);
    assert.equal(project.print_speed, 45);
    assert.equal(Object.hasOwn(project, 'extruder_colour'), false,
      'A1 physical-nozzle colour must not collapse its four AMS project filament slots');
    assert.equal(Object.hasOwn(project, 'bed_custom_model'), false,
      'an A1 project must not inherit the stale X1 custom-bed mesh from the machine profile');
    assert.equal(Object.hasOwn(project, 'default_filament_profile'), false,
      'a singular default filament must not override the four AMS slot profiles');
    assert.equal(Object.hasOwn(project, 'default_filament_colour'), false,
      'a singular default filament colour must not override the four AMS slot colours');
    assert.equal(project.default_print_profile, '0.20 Standard Bambu',
      'the selected process preset must be referenced by both native project process IDs');
    assert.deepEqual(project.filament_volume_map, Array(channelCount).fill('0'),
      'each AMS slot must include the native standard filament-volume map from Bambu project schema');
    for (const key of [
      'name', 'type', 'from', 'inherits', 'version', 'setting_id', 'setting_version',
      'updated_time', 'is_custom_defined', 'compatible_printers',
      'compatible_printers_condition', 'include', 'instantiation', 'description',
      'vendor', 'printer_extruder_id', 'print_extruder_id', 'master_extruder_id',
    ]) {
      assert.equal(Object.hasOwn(project, key), false,
        `preset-envelope key ${key} must not leak into Metadata/project_settings.config`);
    }
    const expectedChannelColours = Array.from({ length: channelCount }, (_, channel) =>
      workflow.project.regions.find((region) => Number(region.channel) === channel)?.color?.toUpperCase());
    assert.deepEqual(project.filament_colour, expectedChannelColours, 'filament slots must follow the final project channel mapping, not the source palette order');
    assert.equal(project.filament_colour.length, channelCount);
    assert.equal(new Set(project.filament_colour).size, channelCount, 'every design channel must keep its own colour');
    assert.deepEqual(project.filament_settings_id, filamentNames);
    assert.equal(project.filament_type.length, channelCount);
    assert.deepEqual(project.nozzle_temperature, Array(channelCount).fill(220));
    assert.deepEqual(project.bed_temperature, Array(channelCount).fill(55));
    assert.deepEqual(project.filament_map, Array(channelCount).fill('1'), 'A1 AMS slots map to its single physical nozzle');
    assert.equal(files.has('Metadata/custom_gcode_per_layer.xml'), false,
      'the default Plane form keeps same-height multicolour parts; height-change G-code belongs only to Classic colour-step mode');

    const settingsText = new TextDecoder().decode(files.get('Metadata/model_settings.config'));
    const modelText = new TextDecoder().decode(files.get('3D/3dmodel.model'));
    const externalModelText = new TextDecoder().decode(files.get('3D/Objects/object_1.model'));
    const relationshipText = new TextDecoder().decode(files.get('3D/_rels/3dmodel.model.rels'));
    assert.doesNotMatch(modelText, /<mesh>/, 'native Bambu root model must contain assemblies, not duplicated inline meshes');
    assert.match(modelText, /p:path="\/3D\/Objects\/object_1\.model"/, 'root components must reference the external native object model');
    assert.match(externalModelText, /<mesh>/, 'external object model must contain the printable meshes');
    assert.match(relationshipText, /Target="\/3D\/Objects\/object_1\.model"/, 'the external object model must be related through OPC');
    const boundsByPlate = nativeMultiPlateBuildBounds(modelText, settingsText, 256, 256, externalModelText);
    assert.deepEqual([...new Set(boundsByPlate.map((item) => item.plateIndex))].sort(), [1, 2, 3, 4],
      'all four Bambu manufacturing plates must contain placed assemblies');
    for (const item of boundsByPlate) {
      assert.ok(item.bounds.min[0] >= 7.98 && item.bounds.min[1] >= 7.98,
        `Bambu plate ${item.plateIndex} object ${item.objectId} must stay inside the 8 mm safe margin`);
      assert.ok(item.bounds.max[0] <= 248.02 && item.bounds.max[1] <= 248.02,
        `Bambu plate ${item.plateIndex} object ${item.objectId} must not exceed the 256 mm bed`);
      assert.ok(item.bounds.min[2] >= -0.02 && item.bounds.max[2] <= 255.98,
        `Bambu plate ${item.plateIndex} object ${item.objectId} must stay within the printable Z height`);
    }
    const loosePlate = boundsByPlate.filter((item) => item.plateIndex === 4);
    assert.ok(loosePlate.length > 0, 'loose hardware must remain on its own fourth plate');
    assert.ok(loosePlate.every((item) => Math.abs(item.bounds.min[2]) <= 0.02), 'each loose hardware assembly must be individually grounded at Z0');
    const plateBlocks = [...settingsText.matchAll(/<plate>([\s\S]*?)<\/plate>/g)];
    assert.equal(plateBlocks.length, 4, 'one native model_settings file must define all four manufacturing plates');
    for (const name of ['Láminas', 'Moldes adelante', 'Moldes atrás', 'Piezas sueltas']) {
      assert.ok(settingsText.includes(`plater_name" value="${name}"`), `plate ${name} must be present`);
    }
    const extruders = [...settingsText.matchAll(/<metadata key="extruder" value="(\d+)"\/>/g)].map((match) => Number(match[1]));
    assert.ok(new Set(extruders).size >= 2, 'mesh regions must retain their per-channel filament assignments');
    const laminateGroups = [...settingsText.matchAll(/<object id="(\d+)">([\s\S]*?)<\/object>/g)]
      .map((match) => ({ id: match[1], xml: match[2], name: match[2].match(/metadata key="name" value="([^"]+)"/)?.[1] }))
      .filter((group) => /Lámina (delantera|posterior)/.test(group.name || ''));
    assert.equal(laminateGroups.length, 2, 'front and rear laminate groups must remain distinct');
    for (const group of laminateGroups) {
      const normals = [...group.xml.matchAll(/<part id="\d+" subtype="normal_part"/g)].length;
      const modifiers = [...group.xml.matchAll(/<part id="\d+" subtype="modifier_part"/g)].length;
      assert.equal(normals, channelCount, `Plane multicolour laminate ${group.name} must have one normal part per AMS channel`);
      assert.equal(modifiers, 4, `laminate ${group.name} must retain the four native process modifier zones`);
    }
    const manifest = JSON.parse(new TextDecoder().decode(files.get('Metadata/pcp_active_slicer_profiles.json')));
    assert.equal(manifest.complete, true);
    assert.equal(manifest.slicer, 'bambu');
    assert.equal(manifest.resolved.machine, 'Bambu Lab A1 0.4 nozzle');
    assert.deepEqual(manifest.resolved.filaments, filamentNames);
  } finally {
    workflow.dispose();
  }
});

test('Bambu height-colour mode merges each laminate into one normal part and preserves native layer-change G-code', async () => {
  const runtime = await loadManifoldRuntime();
  const workflow = buildAutomaticThermoformFromRaster(runtime, makeTreeAnalysis(), {
    designName: 'Bambu clone-style height-colour regression',
    maxDimensionMm: 72, minDimensionMm: 20,
    reliefHeightMm: 3.2, sheetThicknessMm: 1.4,
    wallMm: 5, baseMm: 4, clearanceMm: 0.2,
    machineMode: 'multicolor', maxColorChannels: 4,
    formMode: 'classic', heightMode: 'color-steps',
    reliefMinHeightMm: 2.2, reliefMaxHeightMm: 3.2,
    draftMode: 'none', alignmentPins: false, fastenersEnabled: false,
    ventilationEnabled: false, vacuumChannelsEnabled: false, reinforcementEnabled: false,
    accessories: [
      { id: 'bambu-height-neck', tipo: 'cuello', dir: 90, asa: 'reforzado' },
      { id: 'bambu-height-hinge', tipo: 'bisagra', dir: 270 },
    ],
  });
  try {
    assert.equal(workflow.source.heightMode, 'color-steps');
    const channelCount = Number(workflow.project.channelCount);
    const filamentNames = Array.from({ length: channelCount }, (_, index) => `Bambu PLA height slot ${index + 1}`);
    const bedProfile = {
      ok: true, slicer: 'bambu', printer: 'Bambu Lab A1',
      minX: 0, minY: 0, maxX: 256, maxY: 256, width: 256, depth: 256,
      polygon: [{ x: 0, y: 0 }, { x: 256, y: 0 }, { x: 256, y: 256 }, { x: 0, y: 256 }],
      profileSettingsComplete: true,
      activeProfiles: {
        schema: 'pcp-active-slicer-presets-1.0', complete: true,
        selected: { machine: 'Bambu Lab A1', process: '0.20 Standard Bambu', filaments: filamentNames },
        machine: { name: 'Bambu Lab A1', settings: {
          printer_model: 'Bambu Lab A1', nozzle_diameter: ['0.4'], printable_height: 256,
          printer_extruder_id: ['1'], single_extruder_multi_material: '1',
        } },
        process: { name: '0.20 Standard Bambu', settings: { layer_height: 0.2, wall_loops: 3 } },
        filaments: filamentNames.map((name, index) => ({
          name, settings: {
            filament_type: ['PLA'], filament_vendor: ['Bambu Lab'], filament_id: `GFL${index + 1}`,
            nozzle_temperature: [220], bed_temperature: [55],
          },
        })),
      },
    };
    const bytes = await exportAutomaticThermoformProject3mfBrowser(workflow, {
      title: 'Bambu height-colour four-plate project', bedProfile, targetSlicer: 'bambu',
    });
    const files = readStoredZip(bytes);
    const gcode = new TextDecoder().decode(files.get('Metadata/custom_gcode_per_layer.xml'));
    assert.match(gcode, /<mode value="MultiAsSingle"\/>/);
    const layerEvents = [...gcode.matchAll(/<layer\b[^>]*top_z="([^"]+)"[^>]*extruder="([^"]+)"/g)];
    assert.equal(layerEvents.length, 2, 'the three material heights create the same two real layer-change events as the reference clone');
    const settingsText = new TextDecoder().decode(files.get('Metadata/model_settings.config'));
    const modelText = new TextDecoder().decode(files.get('3D/3dmodel.model'));
    const externalModelText = new TextDecoder().decode(files.get('3D/Objects/object_1.model'));
    const projectSettings = JSON.parse(new TextDecoder().decode(files.get('Metadata/project_settings.config')));
    assert.equal([...modelText.matchAll(/<object id="\d+"/g)].length, 9,
      'clone-style project has nine root assemblies: two laminate faces, four moulds and three loose hardware items');
    assert.equal([...externalModelText.matchAll(/<object id="\d+"[^>]*type="model"/g)].length, 17,
      'clone-style external object model contains seventeen mesh components, not more than ninety region objects');
    assert.equal([...settingsText.matchAll(/<object id="\d+">/g)].length, 9,
      'model settings defines exactly the nine printable assemblies');
    assert.equal([...settingsText.matchAll(/<part id="\d+"/g)].length, 17,
      'model settings references the same seventeen mesh components as the external model');
    assert.equal([...settingsText.matchAll(/subtype="normal_part"/g)].length, 9);
    assert.equal([...settingsText.matchAll(/subtype="modifier_part"/g)].length, 8,
      'the four modifier zones are retained on both front and rear faces');
    assert.equal(projectSettings.printer_settings_id, 'Bambu Lab A1 0.4 nozzle');
    assert.equal(projectSettings.curr_bed_type, 'Textured PEI Plate');
    assert.equal(projectSettings.print_settings_id, '0.20 Standard Bambu');
    assert.equal(projectSettings.filament_colour.length, channelCount);
    assert.deepEqual(projectSettings.filament_settings_id, filamentNames);
    assert.ok(projectSettings.layer_height > 0);
    const laminateGroups = [...settingsText.matchAll(/<object id="(\d+)">([\s\S]*?)<\/object>/g)]
      .map((match) => ({ xml: match[2], name: match[2].match(/metadata key="name" value="([^"]+)"/)?.[1] }))
      .filter((group) => /Lámina (delantera|posterior)/.test(group.name || ''));
    assert.equal(laminateGroups.length, 2);
    const initialChannel = workflow.project.regions.slice().sort((a, b) => Number(a.height) - Number(b.height))[0].channel + 1;
    for (const group of laminateGroups) {
      const normals = [...group.xml.matchAll(/<part id="\d+" subtype="normal_part"/g)].length;
      const modifiers = [...group.xml.matchAll(/<part id="\d+" subtype="modifier_part"/g)].length;
      assert.equal(normals, 1, `height-colour laminate ${group.name} must be a single merged normal part`);
      assert.equal(modifiers, 4, `height-colour laminate ${group.name} must retain four modifier zones`);
      const normalPart = group.xml.match(/<part id="\d+" subtype="normal_part">([\s\S]*?)<\/part>/)?.[1] ?? '';
      assert.match(normalPart, new RegExp(`<metadata key="extruder" value="${initialChannel}"\/>`),
        `the merged height-colour body must begin with the lowest-height filament slot ${initialChannel}`);
      const modifierParts = [...group.xml.matchAll(/<part id="\d+" subtype="modifier_part">([\s\S]*?)<\/part>/g)].map((match) => match[1]);
      assert.equal(modifierParts.length, 4);
      assert.ok(modifierParts.every((part) => !/metadata key="extruder"/.test(part)),
        'the four modifier zones must not override filament slots; layer changes control colour in MultiAsSingle mode');
    }
  } finally {
    workflow.dispose();
  }
});

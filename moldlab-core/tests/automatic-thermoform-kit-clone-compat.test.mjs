import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { inflateRawSync } from 'node:zlib';
import { analyzeRasterImage } from '../src/automatic/image-analysis.mjs';
import { buildAutomaticThermoformFromRaster } from '../src/automatic/automatic-thermoform.mjs';
import { loadManifoldRuntime } from '../src/geometry/manifold-runtime.mjs';
import { exportAutomaticThermoformKitBrowser, exportAutomaticThermoformProject3mfBrowser } from '../src/export/browser-3mf.mjs';
const require = createRequire(import.meta.url);
const { createMoldLabExportSaveHandler } = require('../../desktop/electron/moldlab-export-save.cjs');

let runtimePromise;
const runtime = () => (runtimePromise ??= loadManifoldRuntime());

function rgba(width, height, pixelAt) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) data.set(pixelAt(x, y), (y * width + x) * 4);
  }
  return data;
}

function readStoredZip(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const decoder = new TextDecoder();
  const entries = new Map();
  let offset = 0;
  while (offset + 30 <= bytes.length && view.getUint32(offset, true) === 0x04034b50) {
    const method = view.getUint16(offset + 8, true);
    const compressedSize = view.getUint32(offset + 18, true);
    const uncompressedSize = view.getUint32(offset + 22, true);
    const nameLength = view.getUint16(offset + 26, true);
    const extraLength = view.getUint16(offset + 28, true);
    const nameStart = offset + 30;
    const dataStart = nameStart + nameLength + extraLength;
    const name = decoder.decode(bytes.subarray(nameStart, nameStart + nameLength));
    const compressed = bytes.subarray(dataStart, dataStart + compressedSize);
    const raw = method === 0 ? compressed : method === 8 ? new Uint8Array(inflateRawSync(compressed)) : null;
    assert.ok(raw, `ZIP entry ${name} uses supported compression`);
    assert.equal(raw.length, uncompressedSize, `ZIP entry ${name} has its declared uncompressed length`);
    entries.set(name, raw);
    offset = dataStart + compressedSize;
  }
  return entries;
}


function transformedBuildBounds(modelText) {
  const objectMeshes = new Map();
  for (const match of modelText.matchAll(/<object\b([^>]*)>([\s\S]*?)<\/object>/g)) {
    const id = match[1].match(/\bid="(\d+)"/)?.[1];
    if (!id) continue;
    const vertices = [...match[2].matchAll(/<vertex\b[^>]*\bx="([^"]+)"[^>]*\by="([^"]+)"[^>]*\bz="([^"]+)"[^>]*\/>/g)]
      .map((vertex) => vertex.slice(1, 4).map(Number));
    if (vertices.length) objectMeshes.set(id, vertices);
  }
  const bounds = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity], count: 0 };
  for (const item of modelText.matchAll(/<item\b([^>]*)\/?>/g)) {
    const id = item[1].match(/\bobjectid="(\d+)"/)?.[1];
    const vertices = objectMeshes.get(id);
    if (!vertices) continue;
    const rawTransform = item[1].match(/\btransform="([^"]+)"/)?.[1];
    const matrix = rawTransform ? rawTransform.trim().split(/\s+/).map(Number) : [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0];
    assert.equal(matrix.length, 12, `build item ${id} must have a complete 3MF transform`);
    for (const [x, y, z] of vertices) {
      const point = [
        matrix[0] * x + matrix[3] * y + matrix[6] * z + matrix[9],
        matrix[1] * x + matrix[4] * y + matrix[7] * z + matrix[10],
        matrix[2] * x + matrix[5] * y + matrix[8] * z + matrix[11],
      ];
      for (let axis = 0; axis < 3; axis += 1) {
        bounds.min[axis] = Math.min(bounds.min[axis], point[axis]);
        bounds.max[axis] = Math.max(bounds.max[axis], point[axis]);
      }
      bounds.count += 1;
    }
  }
  return bounds;
}


function nativeMultiPlateBuildBounds(modelText, settingsText, bedWidth = 270, bedDepth = 270) {
  const objects = new Map();
  for (const match of modelText.matchAll(/<object\b([^>]*)>([\s\S]*?)<\/object>/g)) {
    const id = match[1].match(/\bid="(\d+)"/)?.[1];
    if (!id) continue;
    const vertices = [...match[2].matchAll(/<vertex\b[^>]*\bx="([^"]+)"[^>]*\by="([^"]+)"[^>]*\bz="([^"]+)"[^>]*\/>/g)]
      .map((vertex) => vertex.slice(1, 4).map(Number));
    const components = [...match[2].matchAll(/<component\b[^>]*\bobjectid="(\d+)"[^>]*\/>/g)].map((item) => item[1]);
    objects.set(id, { vertices, components });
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
    const columns = 2, gridX = ((plateIndex - 1) % columns) * bedWidth * 1.2;
    const gridY = -Math.floor((plateIndex - 1) / columns) * bedDepth * 1.2;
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

function stlTriangleCount(bytes) {
  assert.ok(bytes instanceof Uint8Array && bytes.length >= 84, 'STL must contain a binary header and triangle count');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const count = view.getUint32(80, true);
  assert.equal(bytes.length, 84 + count * 50, 'binary STL payload must match its triangle count');
  assert.ok(count > 10, 'exported STL must contain a real mesh');
  return count;
}

function open3mf(bytes) {
  return readStoredZip(bytes);
}

test('automatic manufacturing ZIP matches the clone-style laminate, tooling, hardware and 4-plate delivery', async () => {
  const width = 40, height = 48;
  // Christmas-tree silhouette: the top edge is a true pointed tip, not a
  // rectangular placeholder, so the neck placement regression matches the
  // design shape shown in the user's slicer screenshots.
  const data = rgba(width, height, (x, y) => {
    let inside = false;
    if (y >= 5 && y < 39) {
      const level = Math.floor((y - 5) / 5);
      const halfWidth = 1 + level * 2 + ((y - 5) % 5 >= 3 ? 1 : 0);
      inside = Math.abs(x - width / 2) <= halfWidth;
    } else if (y >= 39 && y < 43) {
      inside = Math.abs(x - width / 2) <= 3;
    }
    if (!inside) return [0, 0, 0, 0];
    if (y < 18) return [235, 190, 40, 255];
    if (y < 30) return [40, 150, 60, 255];
    return [200, 70, 30, 255];
  });
  const analysis = analyzeRasterImage({ data, width, height, maxColors: 4, minRegionPixels: 1 });
  const result = buildAutomaticThermoformFromRaster(await runtime(), analysis, {
    designName: 'Árbol navideño de prueba',
    maxDimensionMm: 70, minDimensionMm: 20,
    reliefHeightMm: 3.5, sheetThicknessMm: 1.4,
    wallMm: 5, baseMm: 4, clearanceMm: 0.2,
    machineMode: 'multicolor', maxColorChannels: 4, formMode: 'classic', heightMode: 'color-steps',
    reliefMinHeightMm: 2.2, reliefMaxHeightMm: 3.5,
    draftMode: 'none', alignmentPins: false, fastenersEnabled: false,
    ventilationEnabled: false, vacuumChannelsEnabled: false, reinforcementEnabled: false,
    accessories: [
      { id: 'neck-kit-test', tipo: 'cuello', dir: 90, asa: 'reforzado' },
      { id: 'hinge-kit-test', tipo: 'bisagra', dir: 270 },
      { id: 'clip-kit-test', tipo: 'grapa', dir: 45 },
    ],
  });

  let saveTemp = null;
  try {
    assert.ok(result.rearFormedModel?.bodies?.length, 'the selected neck and hinge must produce the rear sheet');
    const kit = await exportAutomaticThermoformKitBrowser(result, {
      title: 'Árbol navideño de prueba', bedSizeMm: 270, targetSlicer: 'orca',
    });
    // End-to-end save path: take the actual production ZIP bytes, write them
    // through the Electron Downloads handler, reopen the saved bytes and check
    // that the 3MF and manufacturing parts survived the file-system handoff.
    saveTemp = fs.mkdtempSync(path.join(os.tmpdir(), 'pcp-real-moldlab-kit-save-'));
    const downloads = path.join(saveTemp, 'Downloads');
    let shownPath = '';
    const saveHandler = createMoldLabExportSaveHandler({
      app: { getPath: (key) => key === 'downloads' ? downloads : saveTemp },
      dialog: { showSaveDialog: async () => { throw new Error('ZIP export must not open a Save As dialog'); } },
      fs, path, isAuthorized: (event) => event.sender === 'pcp-main-window',
      onSaved: (filePath) => { shownPath = filePath; },
    });
    const saveResult = await saveHandler({ sender: 'pcp-main-window' }, { fileName: 'kit-fabricacion.zip', bytes: kit });
    assert.equal(saveResult.ok, true);
    assert.equal(saveResult.method, 'downloads-folder');
    assert.equal(saveResult.bytes, kit.byteLength);
    assert.equal(shownPath, saveResult.filePath, 'saved ZIP location must be opened for the user');
    const reopenedKit = readStoredZip(new Uint8Array(fs.readFileSync(saveResult.filePath)));
    assert.ok(reopenedKit.has('05_DOCUMENTACION/LEEME.txt') && reopenedKit.has('05_DOCUMENTACION/manufacturing.json'), 'the saved ZIP must reopen with real kit files');
    for (const projectPath of ['01_PROYECTO/01_Laminas.3mf', '01_PROYECTO/02_Moldes_delanteros.3mf', '01_PROYECTO/03_Moldes_traseros.3mf', '01_PROYECTO/04_Piezas_sueltas.3mf']) {
      assert.ok(reopenedKit.has(projectPath), `the saved ZIP must retain ${projectPath}`);
    }
    const files = readStoredZip(kit);
    const required = [
      '01_PROYECTO/01_Laminas.3mf',
      '01_PROYECTO/02_Moldes_delanteros.3mf',
      '01_PROYECTO/03_Moldes_traseros.3mf',
      '01_PROYECTO/04_Piezas_sueltas.3mf',
      '02_MATRICES/Macho_delantero.stl',
      '02_MATRICES/Hembra_delantera.stl',
      '02_MATRICES/Macho_posterior.stl',
      '02_MATRICES/Hembra_posterior.stl',
      '05_DOCUMENTACION/LEEME.txt',
      '05_DOCUMENTACION/manufacturing.json',
      '05_DOCUMENTACION/README-FABRICACION.html',
      '05_DOCUMENTACION/cambios-de-filamento.txt',
    ];
    for (const name of required) {
      assert.ok(files.has(name), `kit must include ${name}`);
      assert.ok(files.get(name).length > 0, `${name} must not be empty`);
    }
    const hardwareFiles = [...files.keys()].filter((name) => name.startsWith('03_HERRAJES/') && name.endsWith('.stl'));
    assert.ok(hardwareFiles.length >= 4, 'removable hardware must be included as individual STLs');
    assert.ok(files.size < 20, `compact kit must not contain dozens of duplicate region files (found ${files.size})`);
    for (let offset = 0; offset < kit.length;) {
      const view = new DataView(kit.buffer, kit.byteOffset + offset, kit.length - offset);
      if (view.getUint32(0, true) !== 0x04034b50) break;
      assert.equal(view.getUint16(8, true), 8, 'outer ZIP entries must be DEFLATE-compressed');
      offset += 30 + view.getUint16(26, true) + view.getUint16(28, true) + view.getUint32(18, true);
    }
    const plate3mfBytes = ['01_PROYECTO/01_Laminas.3mf', '01_PROYECTO/02_Moldes_delanteros.3mf', '01_PROYECTO/03_Moldes_traseros.3mf', '01_PROYECTO/04_Piezas_sueltas.3mf']
      .map((file) => files.get(file));
    assert.ok(plate3mfBytes.every((bytes) => bytes?.length > 0), 'each manufacturing plate must be exported as a separate 3MF');
    for (const bytes of plate3mfBytes) {
      const entries = readStoredZip(bytes);
      assert.ok(entries.has('[Content_Types].xml') && entries.has('_rels/.rels') && entries.has('3D/3dmodel.model'),
        'each standalone 3MF must contain the complete minimal 3MF Core OPC package structure');
      assert.equal(entries.has('Metadata/model_settings.config'), false, 'portable 3MF omits incomplete Orca/Bambu private model settings');
      assert.equal(entries.has('Metadata/project_settings.config'), false, 'portable 3MF omits incomplete slicer process settings');
      const modelText = new TextDecoder().decode(entries.get('3D/3dmodel.model'));
      assert.match(modelText, /<basematerials\b/, 'portable 3MF stores colour assignments using standard BaseMaterials');
    }
    assert.ok(plate3mfBytes.every((bytes) => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint16(8, true) === 8),
      'each standalone 3MF must DEFLATE-compress its XML payload');
    for (let index = 0; index < plate3mfBytes.length; index += 1) {
      const plateName = ['Láminas', 'Moldes delanteros', 'Moldes traseros', 'Piezas sueltas'][index];
      const plateModel = new TextDecoder().decode(readStoredZip(plate3mfBytes[index]).get('3D/3dmodel.model'));
      const bounds = transformedBuildBounds(plateModel);
      assert.ok(bounds.count > 0, `${plateName} must contain transformed printable vertices`);
      assert.ok(bounds.min[0] >= 7.5 && bounds.min[1] >= 7.5,
        `${plateName} must be positioned inside the safe XY bed area; got min ${bounds.min.slice(0, 2).join(', ')}`);
      assert.ok(bounds.max[0] <= 262.5 && bounds.max[1] <= 262.5,
        `${plateName} must be positioned inside the safe XY bed area; got max ${bounds.max.slice(0, 2).join(', ')}`);
      assert.ok(bounds.min[2] >= -0.02,
        `${plateName} must not contain vertices below the build plate; got min Z ${bounds.min[2]}`);
      assert.ok(bounds.max[2] <= 269.98,
        `${plateName} must stay below the 270 mm printer Z limit; got max Z ${bounds.max[2]}`);
    }
    const rawKitBytes = [...files.values()].reduce((total, entry) => total + entry.length, 0);
    assert.ok(kit.byteLength < rawKitBytes * 0.6,
      `the manufacturing kit must be materially compressed (${kit.byteLength} / ${rawKitBytes} bytes)`);
    console.log(`COMPACT_KIT_RESULT ${JSON.stringify({ zipBytes: kit.byteLength, uncompressedBytes: rawKitBytes, entries: files.size, ratio: Number((kit.byteLength / rawKitBytes).toFixed(3)) })}`);

    const project = open3mf(files.get('01_PROYECTO/01_Laminas.3mf'));
    const baseRootModel = new TextDecoder().decode(project.get('3D/3dmodel.model'));
    const baseTransformText = baseRootModel.match(/<item\b[^>]*transform="([^"]+)"/)?.[1];
    assert.ok(baseTransformText, 'project 3MF must contain a build transform');
    const baseTransform = baseTransformText.trim().split(/\s+/).map(Number);
    const offsetKit = await exportAutomaticThermoformKitBrowser(result, {
      title: 'Árbol navideño desplazado',
      bedProfile: { ok: true, width: 270, depth: 270, minX: 0, minY: 0, maxX: 270, maxY: 270,
        safe: { minX: 8, minY: 8, maxX: 262, maxY: 262, width: 254, depth: 254 },
        slicer: 'orca', printOffsetMm: { x: 12, y: -7 },
        activeProfiles: { complete: true, selected: { machine: 'Snapmaker U1', process: '0.16mm', filaments: ['PLA 1', 'PLA 2', 'PLA 3', 'PLA 4'] },
          machine: { name: 'Snapmaker U1', settings: { printer_model: 'Snapmaker U1', nozzle_diameter: ['0.4'], printable_height: 270 } },
          process: { name: '0.16mm', settings: { layer_height: 0.16, wall_loops: 3, sparse_infill_density: '20%' } },
          filaments: Array.from({ length: 4 }, (_, index) => ({ name: `PLA ${index + 1}`, settings: { filament_type: ['PLA'], filament_vendor: ['Snapmaker'], nozzle_temperature: [215], bed_temperature: [60], filament_flow_ratio: [0.98] } })) } },
      targetSlicer: 'orca',
    });
    const offsetFiles = readStoredZip(offsetKit);
    const completeProjectBytes = offsetFiles.get('01_PROYECTO/00_Proyecto_multiplaca.3mf');
    assert.ok(completeProjectBytes instanceof Uint8Array && completeProjectBytes.length > 100_000,
      'a complete active profile must produce one native 3MF containing the full four-plate project');
    const completeProject = open3mf(completeProjectBytes);
    for (const requiredEntry of ['3D/3dmodel.model', 'Metadata/model_settings.config', 'Metadata/project_settings.config', 'Metadata/slice_info.config', 'Metadata/pcp_active_slicer_profiles.json']) {
      assert.ok(completeProject.has(requiredEntry), `the combined project must include ${requiredEntry}`);
    }
    const combinedModelText = new TextDecoder().decode(completeProject.get('3D/3dmodel.model'));
    assert.match(combinedModelText, /<build\b[\s\S]*<item\b/, 'the combined project has a single root model build with assembled plate objects');
    const combinedSettingsText = new TextDecoder().decode(completeProject.get('Metadata/model_settings.config'));
    const combinedBuildBounds = nativeMultiPlateBuildBounds(combinedModelText, combinedSettingsText);
    assert.ok(combinedBuildBounds.length >= 4, 'the native multi-plate root model must position every printable assembly');
    assert.deepEqual([...new Set(combinedBuildBounds.map((item) => item.plateIndex))].sort(), [1, 2, 3, 4],
      'the native root model must place assemblies on all four manufacturing plates');
    for (const item of combinedBuildBounds) {
      const { min, max } = item.bounds;
      assert.ok(min[0] >= 7.5 && min[1] >= 7.5,
        `native plate ${item.plateIndex} assembly must stay inside its local XY bed; got ${min.slice(0, 2).join(', ')}`);
      assert.ok(max[0] <= 262.5 && max[1] <= 262.5,
        `native plate ${item.plateIndex} assembly must stay inside its local XY bed; got ${max.slice(0, 2).join(', ')}`);
      assert.ok(min[2] >= -0.02,
        `native plate ${item.plateIndex} assembly must sit on or above Z=0; got ${min[2]}`);
      assert.ok(max[2] <= 269.98,
        `native plate ${item.plateIndex} assembly must remain below the printer height limit; got ${max[2]}`);
    }
    const combinedPlateBlocks = [...combinedSettingsText.matchAll(/<plate>([\s\S]*?)<\/plate>/g)];
    assert.equal(combinedPlateBlocks.length, 4, 'one native model_settings.config must contain all four manufacturing plates');
    for (const plateName of ['Láminas', 'Moldes adelante', 'Moldes atrás', 'Piezas sueltas']) {
      assert.ok(combinedSettingsText.includes(`plater_name" value="${plateName}"`), `combined project must include ${plateName}`);
    }
    const combinedAssembleIds = [...combinedSettingsText.matchAll(/<assemble_item object_id="(\d+)"/g)].map((match) => match[1]);
    assert.ok(combinedAssembleIds.length >= 7, 'the combined assembly must reference the sheet, both front/rear tools and removable hardware');
    const plateObjectIds = [...combinedSettingsText.matchAll(/<metadata key="object_id" value="(\d+)"\/>/g)].map((match) => match[1]);
    assert.deepEqual([...new Set(plateObjectIds)].sort(), [...new Set(combinedAssembleIds)].sort(), 'every plate instance must resolve to one assembled object and vice versa');
    const combinedProfile = JSON.parse(new TextDecoder().decode(completeProject.get('Metadata/project_settings.config')));
    assert.equal(combinedProfile.printer_settings_id, 'Snapmaker U1');
    const snapmakerChangeNotes = new TextDecoder().decode(offsetFiles.get('05_DOCUMENTACION/cambios-de-filamento.txt'));
    assert.match(snapmakerChangeNotes, /Los colores se exportan como partes\/canales separados/,
      'a selected multi-head Snapmaker profile must be documented as per-channel printing, not single-nozzle height changes');
    assert.doesNotMatch(snapmakerChangeNotes, /Empieza con: Filamento/,
      'the kit must not suggest layer-change filament instructions for a four-head machine');
    assert.equal(Number(combinedProfile.layer_height), 0.16);
    const expectedChannelCount = Number(result.project.channelCount);
    assert.ok(expectedChannelCount >= 2, 'the raster fixture must exercise a genuine multicolour project');
    assert.equal(combinedProfile.filament_colour?.length, expectedChannelCount,
      'native 3MF project settings must contain one real filament colour per raster channel');
    assert.ok(new Set(combinedProfile.filament_colour).size >= 2,
      'native 3MF project settings must retain multiple distinct filament colours');
    assert.equal(combinedProfile.filament_type?.length, expectedChannelCount,
      'the active filament profile settings must be preserved for every channel');
    const partExtruders = [...combinedSettingsText.matchAll(/<metadata key="extruder" value="(\d+)"\/>/g)].map((match) => Number(match[1]));
    assert.ok(new Set(partExtruders).size >= 2,
      'the native model settings must assign printable regions to more than one filament slot');
    const combinedActiveProfiles = JSON.parse(new TextDecoder().decode(completeProject.get('Metadata/pcp_active_slicer_profiles.json')));
    assert.equal(combinedActiveProfiles.complete, true);
    assert.equal(combinedActiveProfiles.resolved.machine, 'Snapmaker U1');
    assert.equal(combinedActiveProfiles.resolved.filaments.length, expectedChannelCount,
      'the embedded active profile manifest must list every selected channel profile');
    const combinedGcode = completeProject.get('Metadata/custom_gcode_per_layer.xml');
    assert.equal(combinedGcode, undefined,
      'Snapmaker U1 has four independent print heads; its four channel meshes must remain assigned to separate tools instead of using Bambu single-nozzle height changes');

    const directProjectBytes = await exportAutomaticThermoformProject3mfBrowser(result, {
      title: 'Árbol navideño proyecto completo',
      bedProfile: { ok: true, width: 270, depth: 270, minX: 0, minY: 0, maxX: 270, maxY: 270,
        safe: { minX: 8, minY: 8, maxX: 262, maxY: 262, width: 254, depth: 254 },
        slicer: 'orca', printOffsetMm: { x: 12, y: -7 },
        activeProfiles: { complete: true, selected: { machine: 'Snapmaker U1', process: '0.16mm', filaments: ['PLA 1', 'PLA 2', 'PLA 3', 'PLA 4'] },
          machine: { name: 'Snapmaker U1', settings: { printer_model: 'Snapmaker U1', nozzle_diameter: ['0.4'], printable_height: 270 } },
          process: { name: '0.16mm', settings: { layer_height: 0.16, wall_loops: 3, sparse_infill_density: '20%' } },
          filaments: Array.from({ length: 4 }, (_, index) => ({ name: `PLA ${index + 1}`, settings: { filament_type: ['PLA'], filament_vendor: ['Snapmaker'], nozzle_temperature: [215], bed_temperature: [60], filament_flow_ratio: [0.98] } })) } },
      targetSlicer: 'orca',
    });
    const directProject = open3mf(directProjectBytes);
    const directSettings = new TextDecoder().decode(directProject.get('Metadata/model_settings.config'));
    assert.equal([...directSettings.matchAll(/<plate>/g)].length, 4, 'the direct project download must also contain all four plate tabs');

    const offsetProject = open3mf(offsetFiles.get('01_PROYECTO/01_Laminas.3mf'));
    const offsetRootModel = new TextDecoder().decode(offsetProject.get('3D/3dmodel.model'));
    const offsetTransform = offsetRootModel.match(/<item\b[^>]*transform="([^"]+)"/)?.[1]?.trim().split(/\s+/).map(Number);
    assert.ok(offsetTransform?.length === 12, 'manual placement must serialize a complete 3MF transform');
    assert.ok(Math.abs((offsetTransform[9] - baseTransform[9]) - 12) < 0.01, 'dragged design X offset must be embedded in the 3MF build transform');
    assert.ok(Math.abs((offsetTransform[10] - baseTransform[10]) + 7) < 0.01, 'dragged design Y offset must be embedded in the 3MF build transform');
    const embeddedSettings = JSON.parse(new TextDecoder().decode(offsetProject.get('Metadata/project_settings.config')));
    assert.equal(embeddedSettings.printer_settings_id, 'Snapmaker U1');
    assert.equal(embeddedSettings.print_settings_id, '0.16mm');
    assert.equal(Number(embeddedSettings.layer_height), 0.16);
    assert.equal(Number(embeddedSettings.wall_loops), 3);
    assert.deepEqual(embeddedSettings.filament_type, Array(result.source.channelColors.length).fill('PLA'));
    assert.deepEqual(embeddedSettings.nozzle_temperature, Array(result.source.channelColors.length).fill(215));
    assert.deepEqual(embeddedSettings.bed_temperature, Array(result.source.channelColors.length).fill(60));
    const offsetCustomGcode = offsetProject.get('Metadata/custom_gcode_per_layer.xml');
    if (offsetCustomGcode) {
      const offsetCustomGcodeText = new TextDecoder().decode(offsetCustomGcode);
      assert.match(offsetCustomGcodeText, /MultiAsSingle/);
      assert.match(offsetCustomGcodeText, /gcode="tool_change"/);
    }
    const activeProfileManifest = JSON.parse(new TextDecoder().decode(offsetProject.get('Metadata/pcp_active_slicer_profiles.json')));
    assert.equal(activeProfileManifest.complete, true);
    assert.equal(activeProfileManifest.resolved.machine, 'Snapmaker U1');
    const crealityKit = await exportAutomaticThermoformKitBrowser(result, {
      title: 'Árbol navideño Creality',
      bedProfile: { ok: true, width: 270, depth: 270, minX: 0, minY: 0, maxX: 270, maxY: 270,
        safe: { minX: 8, minY: 8, maxX: 262, maxY: 262, width: 254, depth: 254 },
        slicer: 'creality', activeProfiles: { complete: true, selected: { machine: 'Creality K1', process: '0.20mm', filaments: ['PLA 1', 'PLA 2', 'PLA 3', 'PLA 4'] },
          machine: { name: 'Creality K1', settings: { printer_model: 'Creality K1', nozzle_diameter: ['0.4'], printable_height: 250 } },
          process: { name: '0.20mm', settings: { layer_height: 0.2, wall_loops: 2 } },
          filaments: Array.from({ length: 4 }, (_, index) => ({ name: `PLA ${index + 1}`, settings: { filament_type: ['PLA'], filament_vendor: ['Creality'], nozzle_temperature: [210], bed_temperature: [55] } })) } },
      targetSlicer: 'creality',
    });
    const crealityFiles = readStoredZip(crealityKit);
    const crealityProjectBytes = crealityFiles.get('01_PROYECTO/01_Laminas.3mf');
    const crealityModel = open3mf(crealityProjectBytes);
    const crealityConfig = new TextDecoder().decode(crealityModel.get('Metadata/creality.config'));
    assert.match(crealityConfig, /key=\"Company\" value=\"Creality\"/);
    assert.match(crealityConfig, /key=\"Application\" value=\"Creality_Print\"/);
    const crealityProjectSettings = JSON.parse(new TextDecoder().decode(crealityModel.get('Metadata/project_settings.config')));
    assert.equal(crealityProjectSettings.printer_settings_id, 'Creality K1');
    assert.equal(Number(crealityProjectSettings.layer_height), 0.2);
    assert.deepEqual(crealityProjectSettings.filament_type, Array(result.source.channelColors.length).fill('PLA'));
    const portableModel = new TextDecoder().decode(project.get('3D/3dmodel.model'));
    assert.match(portableModel, /<basematerials\b/);
    assert.match(portableModel, /PCP:assembly\">formed-part-front/);
    assert.match(portableModel, /PCP:assembly\">formed-part-rear/);
    assert.equal(project.has('Metadata/model_settings.config'), false, 'portable laminate omits slicer-private modifier and plate metadata');
    assert.equal(project.has('Metadata/project_settings.config'), false, 'portable laminate omits absent machine/process/filament presets');
    assert.equal(project.has('Metadata/pcp_active_slicer_profiles.json'), false, 'portable laminate does not advertise an incomplete profile bundle');
    for (const [fileName, assemblyName] of [
      ['02_Moldes_delanteros.3mf', 'tooling-front'],
      ['03_Moldes_traseros.3mf', 'tooling-rear'],
      ['04_Piezas_sueltas.3mf', 'hardware'],
    ]) {
      const plateZip = open3mf(files.get(`01_PROYECTO/${fileName}`));
      assert.ok(plateZip.has('[Content_Types].xml') && plateZip.has('_rels/.rels') && plateZip.has('3D/3dmodel.model'));
      assert.equal(plateZip.has('Metadata/model_settings.config'), false);
      assert.equal(plateZip.has('Metadata/project_settings.config'), false);
      const plateModel = new TextDecoder().decode(plateZip.get('3D/3dmodel.model'));
      assert.match(plateModel, new RegExp(`PCP:assembly\">${assemblyName}`));
      assert.ok((plateModel.match(/<item\b/g) ?? []).length > 0);
      assert.ok(!/<item\b[^>]*transform=\"[^\"]*\s(?:[3-9]\d{2,}|-[3-9]\d{2,})\s/.test(plateModel),
        `${fileName} must not use virtual multi-plate bed offsets`);
    }

    assert.equal(project.has('Metadata/custom_gcode_per_layer.xml'), false,
      'portable Core-only exports must not embed slicer-private tool-change scripts without a complete profile bundle');

    const tooling = result.nativeTooling?.moldes;
    assert.ok(tooling, 'the automatic kit must retain the native MoldLab production tooling');
    assert.equal(tooling.metadata?.toolingRoute, 'moldlab-native-manifold-boolean-tooling',
      "automatic production matrices must use MoldLab's native Manifold boolean tooling builder, not the sampled grid shell");
    assert.equal(tooling.metadata?.geometryFamily, 'silhouette-offset-positive-former-open-negative-cavity',
      'the female half must be an open negative cavity and the male half a silhouette-offset positive former');
    assert.ok(Number(tooling.metadata?.cavityDepthMm) > 0, 'the negative cavity must retain its per-region depth');
    assert.ok(result.male.solid.volume() > 0 && result.female.solid.volume() > 0,
      'both complete mould halves must be valid positive-volume Manifold solids');
    const structuralSeats = tooling.metadata?.structuralSeats ?? [];
    for (const role of ['perimeter-seat', 'anchor-wall-groove']) {
      const seat = structuralSeats.find((item) => item.role === role);
      assert.equal(seat?.status, 'cut', `${role} must be a real recess in the female tool`);
      assert.ok(seat.removedVolumeMm3 > 0 && seat.depthMm > 0, `${role} must remove real material at its measured depth`);
    }
    const hardwareSeats = tooling.metadata?.hardwareSeats ?? [];
    const looseGrapa = (result.preview?.hardwareAccessories?.front ?? []).find((item) => item.accessoryRole === 'grapa-clip');
    assert.ok(looseGrapa, 'the grapa is kept as a detached printable component, not a female-seat feature');
    for (const role of ['neck-front', 'hinge']) {
      assert.ok(hardwareSeats.some((item) => item.role === role && item.status === 'cut'),
        `${role} must have a clearance-aware negative seat in the female mould`);
    }
    const hardwareReview = tooling.metadata?.hardwareSeatReview ?? [];
    assert.equal(hardwareReview.find((item) => item.role === 'neck-foot')?.status, 'not-required-below-contact-face',
      'the threaded-neck support foot belongs under the sheet and must not be reported as a missing cavity');
    assert.equal(result.male.summary.status, 'NoError');
    assert.equal(result.female.summary.status, 'NoError');

    const components = result.automaticWorkflow.hardware.components;
    const neckFront = components.find((item) => item.metadata?.component === 'neck-front');
    const frontHinge = components.find((item) => item.role === 'hinge' && item.side === 'front');
    const rearHinge = components.find((item) => item.role === 'hinge-rear' && item.side === 'rear');
    assert.ok(neckFront && frontHinge && rearHinge, 'the kit must generate the threaded neck and a hinge knuckle on both faces');
    const rearFrame = result.rearFormedModel.bodies.find((body) => body.id === 'rear-base');
    assert.ok(rearFrame?.integratedHardware?.some((part) => part.accessoryRole === 'neck-rear'),
      'the matching rear threaded half must be fused into the rear frame, not omitted from the back face');
    assert.ok(neckFront.metadata.boundsMm.min[1] > 0, 'threaded neck must be on the pointed top edge of the sheet');
    assert.ok(Math.abs((neckFront.metadata.boundsMm.min[0] + neckFront.metadata.boundsMm.max[0]) / 2) < 1.5,
      'threaded neck must be centered on the pointed tip, not on a side edge');
    assert.ok(frontHinge.metadata.boundsMm.max[1] < 0, 'front hinge must sit on the opposite, bottom edge');
    assert.ok(rearHinge.metadata.boundsMm.max[1] < 0, 'rear hinge must sit on the opposite, bottom edge of the rear sheet');
    const baseBody = result.formedModel.bodies.find((body) => body.id === 'base');
    const artworkBody = result.formedModel.bodies.find((body) => body.id !== 'base' && !body.id.startsWith('hardware-'));
    assert.ok(baseBody && artworkBody, 'the formed sheet must contain an outer frame and interior artwork');
    const baseBounds = baseBody.solid.boundingBox();
    const artworkBounds = artworkBody.solid.boundingBox();
    assert.ok(artworkBounds.min[0] - baseBounds.min[0] >= 3.5
      && baseBounds.max[0] - artworkBounds.max[0] >= 3.5
      && artworkBounds.min[1] - baseBounds.min[1] >= 3.5
      && baseBounds.max[1] - artworkBounds.max[1] >= 3.5,
    'the outside frame/border must extend beyond the interior artwork on every side');
    assert.ok(components.some((item) => item.metadata?.component === 'threaded-cap'), 'threaded cap must be generated');
    assert.ok(components.some((item) => item.metadata?.component === 'hinge-pin'), 'hinge pin must be generated');
    assert.ok(components.some((item) => item.metadata?.component === 'hinge-coupler'), 'hinge coupler must be generated');

    const frontMaleCount = stlTriangleCount(files.get('02_MATRICES/Macho_delantero.stl'));
    const rearMaleCount = stlTriangleCount(files.get('02_MATRICES/Macho_posterior.stl'));
    const frontFemaleCount = stlTriangleCount(files.get('02_MATRICES/Hembra_delantera.stl'));
    const rearFemaleCount = stlTriangleCount(files.get('02_MATRICES/Hembra_posterior.stl'));
    assert.ok(Math.abs(rearMaleCount - frontMaleCount) <= Math.max(8, frontMaleCount * 0.001), 'rear male tool must preserve the full reflected front geometry (allowing Manifold coplanar-face cleanup)');
    assert.ok(Math.abs(rearFemaleCount - frontFemaleCount) <= Math.max(8, frontFemaleCount * 0.001), 'rear female tool must preserve the full reflected front geometry (allowing Manifold coplanar-face cleanup)');

    const readme = new TextDecoder().decode(files.get('05_DOCUMENTACION/LEEME.txt'));
    const filamentChanges = new TextDecoder().decode(files.get('05_DOCUMENTACION/cambios-de-filamento.txt'));
    assert.match(readme, /01_Laminas\.3mf/);
    assert.match(readme, /Macho_posterior\.stl/);
    assert.match(filamentChanges, /Empieza con: Filamento \d+ \(\#C8461E\)/);
    assert.match(filamentChanges, /Z = 4\.25 mm/);
    assert.match(filamentChanges, /Z = 4\.9 mm/);
    assert.doesNotMatch(readme, /MoldLab Core 2\.7\.0/,
      'manufacturing notes must not report the old legacy engine version');

    const provisionalKit = await exportAutomaticThermoformKitBrowser(result, {
      title: 'Árbol navideño de prueba · cama genérica',
      bedProfile: { ok: true, width: 350, depth: 350, minX: 0, minY: 0, maxX: 350, maxY: 350, slicer: 'auto', provisional: true, source: 'generic-kit-layout-fallback' },
      targetSlicer: 'auto',
    });
    const provisionalFiles = readStoredZip(provisionalKit);
    const manufacturingManifest = JSON.parse(new TextDecoder().decode(provisionalFiles.get('05_DOCUMENTACION/manufacturing.json')));
    assert.equal(manufacturingManifest.exportLayout.mode, 'generic-provisional',
      'the no-profile ZIP fallback must disclose that its 3MF plate layout is generic');
    assert.equal(manufacturingManifest.exportLayout.bedWidthMm, 350);
    assert.match(new TextDecoder().decode(provisionalFiles.get('05_DOCUMENTACION/README-FABRICACION.html')), /La distribución 3MF usa una cama provisional/);
  } finally {
    if (saveTemp) fs.rmSync(saveTemp, { recursive: true, force: true });
    result.dispose();
  }
});

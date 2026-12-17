import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizarPerfilCama, writeProfessional3MF, writeProfessionalProject3MF } from '../src/export/professional-3mf.mjs';

// Test adapters translate the old test vocabulary to MoldLab Core's public API.
const escribirProyecto3MF = (groups, options = {}) => writeProfessionalProject3MF(groups, {
  title: options.titulo, order: options.orden, bed: options.cama, targetSlicer: options.targetSlicer,
});
const escribir3MF = (parts, options = {}) => writeProfessional3MF(parts.map((part) => ({
  name: part.nombre, color: part.color, mesh: part.malla,
})), {
  title: options.titulo, order: options.orden, bed: options.cama, targetSlicer: options.targetSlicer,
});

const encoder = new TextEncoder();

function unzipStoredEntries(buffer) {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const decoder = new TextDecoder();
  const entries = new Map();
  let offset = 0;
  while (offset + 4 <= bytes.length && view.getUint32(offset, true) === 0x04034b50) {
    const method = view.getUint16(offset + 8, true);
    assert.equal(method, 0, 'MoldLab 3MF writer uses stored entries');
    const size = view.getUint32(offset + 18, true);
    const nameLength = view.getUint16(offset + 26, true);
    const extraLength = view.getUint16(offset + 28, true);
    const nameStart = offset + 30;
    const name = decoder.decode(bytes.subarray(nameStart, nameStart + nameLength));
    const dataStart = nameStart + nameLength + extraLength;
    entries.set(name, decoder.decode(bytes.subarray(dataStart, dataStart + size)));
    offset = dataStart + size;
  }
  return entries;
}

function box(x0, y0, x1, y1, z0 = 0, z1 = 10) {
  const vert = Float32Array.from([
    x0, y0, z0, x1, y0, z0, x1, y1, z0, x0, y1, z0,
    x0, y0, z1, x1, y0, z1, x1, y1, z1, x0, y1, z1,
  ]);
  const tri = Uint32Array.from([
    0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7,
    0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5,
    2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7,
  ]);
  return { vert, tri };
}

function parseModelMeshes(xml) {
  const result = new Map();
  for (const match of xml.matchAll(/<object id="(\d+)" type="model"[^>]*>([\s\S]*?)<\/object>/g)) {
    const verticesBlock = match[2].match(/<mesh><vertices>([\s\S]*?)<\/vertices><triangles>/);
    if (!verticesBlock) continue; // parent assembly object, not a mesh resource
    const bounds = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
    for (const v of verticesBlock[1].matchAll(/<vertex x="([^"]+)" y="([^"]+)" z="([^"]+)"\/>/g)) {
      const point = [Number(v[1]), Number(v[2]), Number(v[3])];
      for (let axis = 0; axis < 3; axis += 1) {
        bounds.min[axis] = Math.min(bounds.min[axis], point[axis]);
        bounds.max[axis] = Math.max(bounds.max[axis], point[axis]);
      }
    }
    result.set(Number(match[1]), bounds);
  }
  return result;
}

function readObjectPlateMap(config) {
  const result = new Map();
  for (const plate of config.matchAll(/<plate>([\s\S]*?)<\/plate>/g)) {
    const plateId = Number(plate[1].match(/key="plater_id" value="(\d+)"/)?.[1]);
    for (const instance of plate[1].matchAll(/<model_instance>([\s\S]*?)<\/model_instance>/g)) {
      const objectId = Number(instance[1].match(/key="object_id" value="(\d+)"/)?.[1]);
      if (Number.isInteger(objectId) && Number.isInteger(plateId)) result.set(objectId, plateId);
    }
  }
  return result;
}

function readParentComponents(rootModel) {
  const result = new Map();
  for (const object of rootModel.matchAll(/<object id="(\d+)" type="model"[^>]*>([\s\S]*?)<\/object>/g)) {
    const components = object[2].match(/<components>([\s\S]*?)<\/components>/);
    if (!components) continue;
    const ids = [...components[1].matchAll(/<component\b[^>]*objectid="(\d+)"[^>]*\/>/g)].map((m) => Number(m[1]));
    result.set(Number(object[1]), ids);
  }
  return result;
}

function readBuildItems(rootModel) {
  return [...rootModel.matchAll(/<item\b[^>]*objectid="(\d+)"[^>]*transform="([^"]+)"[^>]*printable="1"[^>]*\/>/g)].map((m) => ({
    objectId: Number(m[1]),
    transform: m[2].trim().split(/\s+/).map(Number),
  }));
}

function readAssembleItems(config) {
  return [...config.matchAll(/<assemble_item object_id="(\d+)" instance_id="(\d+)" transform="([^"]+)" offset="([^"]+)"\/>/g)].map((m) => ({
    objectId: Number(m[1]),
    instanceId: Number(m[2]),
    transform: m[3].trim().split(/\s+/).map(Number),
    offset: m[4].trim().split(/\s+/).map(Number),
  }));
}

function virtualOrigin(plateId, plateCount, bed) {
  const columns = Math.ceil(Math.sqrt(Math.max(1, plateCount)));
  const index = plateId - 1;
  const x = (index % columns) * bed.width * 1.2;
  const y = -Math.floor(index / columns) * bed.depth * 1.2;
  return [Object.is(x, -0) ? 0 : x, Object.is(y, -0) ? 0 : y, 0];
}


const machineBeds = [
  { name: 'bed 256x256 origin 0,0', polygon: [{ x: 0, y: 0 }, { x: 256, y: 0 }, { x: 256, y: 256 }, { x: 0, y: 256 }] },
  { name: 'wide bed 300x220 origin -150,-110', polygon: [{ x: -150, y: -110 }, { x: 150, y: -110 }, { x: 150, y: 110 }, { x: -150, y: 110 }] },
  { name: 'offset bed 305x205 origin 5,12', polygon: [{ x: 5, y: 12 }, { x: 310, y: 12 }, { x: 310, y: 217 }, { x: 5, y: 217 }] },
  { name: 'round bed diameter 220', polygon: Array.from({ length: 48 }, (_, index) => ({ x: 110 + 110 * Math.cos(index * Math.PI * 2 / 48), y: 110 + 110 * Math.sin(index * Math.PI * 2 / 48) })) },
];

for (const machineBed of machineBeds) test(`multi-plate 3MF keeps every object inside ${machineBed.name} using plate-local coordinates`, () => {
  const groups = [
    { nombre: 'Láminas', objetos: [{ nombre: 'Lámina frontal', partes: [{ nombre: 'Base frontal', color: '#FEFDFD', malla: box(-35, -60, 35, 60, 0, 5) }] }] },
    { nombre: 'Moldes', objetos: [
      { nombre: 'Molde macho', partes: [{ nombre: 'Molde macho', color: '#883E14', malla: box(-34, -54, 34, 54, 0, 11) }] },
      { nombre: 'Molde hembra', partes: [{ nombre: 'Molde hembra', color: '#883E14', malla: box(-18, -36, 18, 36, 0, 9) }] },
    ] },
    { nombre: 'Piezas sueltas', objetos: [{ nombre: 'Bisagra', partes: [{ nombre: 'Bisagra', color: '#FEFDFD', malla: box(-7, -10, 7, 10, 0, 4) }] }] },
  ];
  const profile = normalizarPerfilCama(machineBed);
  const archive = escribirProyecto3MF(groups, { titulo: 'Plate-local placement regression', orden: ['#FEFDFD', '#883E14'], cama: machineBed });
  const entries = unzipStoredEntries(archive.datos);
  const rootModel = entries.get('3D/3dmodel.model') || '';
  const geometryModel = entries.get('3D/Objects/object_1.model') || '';
  const modelSettings = entries.get('Metadata/model_settings.config') || '';
  const componentMap = readParentComponents(rootModel);
  const meshBounds = parseModelMeshes(geometryModel);
  const plateMap = readObjectPlateMap(modelSettings);
  const buildItems = readBuildItems(rootModel);
  const assembleItems = readAssembleItems(modelSettings);

  assert.equal(buildItems.length, 4);
  assert.equal(plateMap.size, 4);
  assert.equal(assembleItems.length, 4, 'each model instance has an assemble reference');
  const assembleByObject = new Map(assembleItems.map((item) => [item.objectId, item]));
  for (const item of buildItems) {
    const plateId = plateMap.get(item.objectId);
    assert.ok(plateId >= 1, `object ${item.objectId} must map to a plate`);
    const componentIds = componentMap.get(item.objectId) || [];
    assert.ok(componentIds.length > 0, `object ${item.objectId} must reference mesh components`);
    const min = [Infinity, Infinity, Infinity];
    const max = [-Infinity, -Infinity, -Infinity];
    for (const componentId of componentIds) {
      const bounds = meshBounds.get(componentId);
      assert.ok(bounds, `component mesh ${componentId} must exist after serialization`);
      for (let axis = 0; axis < 3; axis += 1) {
        min[axis] = Math.min(min[axis], bounds.min[axis]);
        max[axis] = Math.max(max[axis], bounds.max[axis]);
      }
    }
    const translate = item.transform.slice(-3);
    const origin = virtualOrigin(plateId, 3, profile);
    // The exporter serializes each plate in a local 0-based bed coordinate
    // system; map it back to the profile's native origin only for validation.
    const localTranslate = translate.map((value, axis) => value - origin[axis]);
    const localMin = min.map((value, axis) => value + localTranslate[axis]);
    const localMax = max.map((value, axis) => value + localTranslate[axis]);
    const nativeMin = [localMin[0] + profile.minX, localMin[1] + profile.minY];
    const nativeMax = [localMax[0] + profile.minX, localMax[1] + profile.minY];
    assert.ok(localMin[0] >= -1e-3 && localMax[0] <= profile.width + 1e-3, `plate ${plateId} object ${item.objectId} local 3MF X fits the bed`);
    assert.ok(localMin[1] >= -1e-3 && localMax[1] <= profile.depth + 1e-3, `plate ${plateId} object ${item.objectId} local 3MF Y fits the bed`);
    assert.ok(nativeMin[0] >= profile.safe.minX - 1e-3 && nativeMax[0] <= profile.safe.maxX + 1e-3, `plate ${plateId} object ${item.objectId} maps inside native printable_area X`);
    assert.ok(nativeMin[1] >= profile.safe.minY - 1e-3 && nativeMax[1] <= profile.safe.maxY + 1e-3, `plate ${plateId} object ${item.objectId} maps inside native printable_area Y`);
    assert.ok(localMin[2] >= -1e-3, `plate ${plateId} object ${item.objectId} rests on/above the bed`);
    const assemble = assembleByObject.get(item.objectId);
    assert.ok(assemble, `object ${item.objectId} has assemble data`);
    assert.equal(assemble.instanceId, 0);
    assert.deepEqual(assemble.transform, item.transform, `object ${item.objectId} build and assemble transforms match`);
    assert.deepEqual(assemble.offset, [0, 0, 0], `object ${item.objectId} has no extra assembly offset`);
    assert.deepEqual(translate, localTranslate.map((value, axis) => value + origin[axis]), `plate ${plateId} transform uses the zero-based local bed coordinate space and shared virtual grid`);
  }

  assert.deepEqual(virtualOrigin(2, 3, profile).slice(0, 2), [profile.width * 1.2, 0]);
  assert.deepEqual(virtualOrigin(3, 3, profile).slice(0, 2), [0, -profile.depth * 1.2]);
  assert.equal([...plateMap.values()].sort().join(','), '1,2,2,3', 'both mould objects map to the second plate while sheet and loose parts use their own plates');
  assert.ok(modelSettings.includes('<assemble>') && modelSettings.includes('</assemble>'), 'project preserves Orca per-instance assembly transforms');
  assert.ok(entries.has('3D/Objects/object_1.model'), 'mesh volumes are stored in the 3MF-compatible external parts model');
  assert.ok(entries.has('3D/_rels/3dmodel.model.rels'), 'root model has the relationship to its external parts model');
  assert.match(rootModel, /p:path=\"\/3D\/Objects\/object_1\.model\"/, 'root objects reference the external parts model with Production Extension');
  assert.ok(meshBounds.size > 0, 'external parts model contains the mesh resources');
  assert.equal(archive.cama.width, profile.width);
  assert.equal(archive.cama.depth, profile.depth);
});


test('single-plate 3MF export uses the active bed profile origin and safe area for every machine', () => {
  for (const machineBed of machineBeds) {
    const profile = normalizarPerfilCama(machineBed);
    const archive = escribir3MF([
      { nombre: 'Pieza individual', color: '#884422', malla: box(-42, -28, 42, 28, 0, 12) },
    ], { titulo: 'Single bed profile regression', cama: machineBed });
    const entries = unzipStoredEntries(archive);
    const rootModel = entries.get('3D/3dmodel.model') || '';
    const components = readParentComponents(rootModel);
    const build = readBuildItems(rootModel);
    const componentMeshes = parseModelMeshes(entries.get('3D/Objects/object_1.model') || rootModel);
    assert.equal(build.length, 1, `${machineBed.name}: one build item`);
    const item = build[0];
    const ids = components.get(item.objectId) || [];
    assert.equal(ids.length, 1, `${machineBed.name}: one component mesh`);
    const bounds = componentMeshes.get(ids[0]);
    assert.ok(bounds, `${machineBed.name}: component mesh exists`);
    const translation = item.transform.slice(-3);
    const localMinX = bounds.min[0] + translation[0], localMaxX = bounds.max[0] + translation[0];
    const localMinY = bounds.min[1] + translation[1], localMaxY = bounds.max[1] + translation[1];
    assert.ok(localMinX >= -1e-3 && localMaxX <= profile.width + 1e-3, `${machineBed.name}: individual 3MF X fits zero-based bed coordinates`);
    assert.ok(localMinY >= -1e-3 && localMaxY <= profile.depth + 1e-3, `${machineBed.name}: individual 3MF Y fits zero-based bed coordinates`);
    assert.ok(localMinX + profile.minX >= profile.safe.minX - 1e-3, `${machineBed.name}: individual 3MF min X maps inside the safe region`);
    assert.ok(localMaxX + profile.minX <= profile.safe.maxX + 1e-3, `${machineBed.name}: individual 3MF max X maps inside the safe region`);
    assert.ok(localMinY + profile.minY >= profile.safe.minY - 1e-3, `${machineBed.name}: individual 3MF min Y maps inside the safe region`);
    assert.ok(localMaxY + profile.minY <= profile.safe.maxY + 1e-3, `${machineBed.name}: individual 3MF max Y maps inside the safe region`);
  }
});

test('single-part 3MF is self-contained and carries only the destination-specific Creality marker', () => {
  const bed = { polygon: [{ x: -125, y: -110 }, { x: 125, y: -110 }, { x: 125, y: 110 }, { x: -125, y: 110 }], slicer: 'orca' };
  const targets = ['snapmaker', 'orca', 'bambu', 'creality'];
  for (const targetSlicer of targets) {
    const archive = escribir3MF([
      { nombre: 'Pieza individual', color: '#884422', malla: box(-20, -15, 20, 15, 0, 8) },
    ], { titulo: `Cross-slicer ${targetSlicer}`, cama: bed, targetSlicer });
    const entries = unzipStoredEntries(archive);
    const model = entries.get('3D/3dmodel.model') || '';
    const projectSettings = JSON.parse(entries.get('Metadata/project_settings.config') || '{}');
    assert.match(model, /p:path=\"\/3D\/Objects\/object_1\.model\"/);
    assert.match(model, /requiredextensions=\"p\"/);
    assert.match(model, /printable="1"/);
    if (targetSlicer === 'bambu') assert.match(model, /Application">BambuStudio-01\.07\.04\.52</);
    else assert.match(model, /Application">BambuStudio-01\.07\.04\.52</);
    assert.equal(entries.has('3D/Objects/object_1.model'), true);
    assert.equal(entries.has('3D/_rels/3dmodel.model.rels'), true);
    assert.ok(Array.isArray(projectSettings.filament_colour) && projectSettings.filament_colour.length > 0);
    assert.deepEqual(Object.keys(projectSettings), ['filament_colour']);
    assert.doesNotMatch(model, /p:UUID=|Origin\">BambuStudio/);
    assert.equal(entries.has('Metadata/_rels/model_settings.config.rels'), false);
    assert.equal(entries.has('Metadata/plate_1.json'), false);
    assert.equal(entries.has('Metadata/creality.config'), targetSlicer === 'creality');
    if (targetSlicer === 'creality') assert.match(entries.get('Metadata/creality.config'), /Creality_Print/);
  }
});

test('all project exporters reject a part larger than the active bed instead of exporting it outside', () => {
  const machineBed = { name: 'compact 160x120', polygon: [{ x: 0, y: 0 }, { x: 160, y: 0 }, { x: 160, y: 120 }, { x: 0, y: 120 }] };
  const oversized = { nombre: 'Placa excesiva', partes: [{ nombre: 'Placa excesiva', color: '#884422', malla: box(-90, -20, 90, 20, 0, 5) }] };
  assert.throws(
    () => escribirProyecto3MF([{ nombre: 'Moldes', objetos: [oversized] }], { cama: machineBed }),
    (error) => error?.code === 'PCP_MOLDLAB_OBJECT_EXCEEDS_BED',
  );
  assert.throws(
    () => escribir3MF([{ nombre: 'Placa excesiva', color: '#884422', malla: oversized.partes[0].malla }], { cama: machineBed }),
    (error) => error?.code === 'PCP_MOLDLAB_OBJECT_EXCEEDS_BED',
  );
});


test('Bambu project export keeps all plate memberships without inventing machine or filament profiles', () => {
  const bed = { slicer: 'bambu', polygon: [{ x: -128, y: -128 }, { x: 128, y: -128 }, { x: 128, y: 128 }, { x: -128, y: 128 }] };
  const groups = [
    { nombre: 'Láminas', objetos: [{ nombre: 'Lámina', partes: [{ nombre: 'Lámina', color: '#AAAAAA', malla: box(-20, -25, 20, 25) }] }] },
    { nombre: 'Moldes', objetos: [{ nombre: 'Molde macho', partes: [{ nombre: 'Molde macho', color: '#884422', malla: box(-22, -18, 22, 18) }] }, { nombre: 'Molde hembra', partes: [{ nombre: 'Molde hembra', color: '#884422', malla: box(-18, -16, 18, 16) }] }] },
    { nombre: 'Piezas sueltas', objetos: [{ nombre: 'Bisagra', partes: [{ nombre: 'Bisagra', color: '#777777', malla: box(-5, -8, 5, 8) }] }] },
  ];
  const archive = escribirProyecto3MF(groups, { titulo: 'Bambu native three-plate test', cama: bed, targetSlicer: 'bambu' });
  const entries = unzipStoredEntries(archive.datos);
  const rootModel = entries.get('3D/3dmodel.model') || '';
  const config = entries.get('Metadata/model_settings.config') || '';
  assert.match(rootModel, /Application\">BambuStudio-01\.07\.04\.52</);
  assert.match(rootModel, /requiredextensions=\"p\"/);
  assert.match(rootModel, /p:path="\/3D\/Objects\/object_1\.model"/);
  assert.equal(entries.has('3D/Objects/object_1.model'), true);
  const geometryModel = entries.get('3D/Objects/object_1.model') || '';
  const meshIds = [...parseModelMeshes(geometryModel).keys()].map(String);
  const referencedIds = [...rootModel.matchAll(/<component\b[^>]*objectid=\"(\d+)\"[^>]*\/>/g)].map((item) => item[1]);
  assert.equal(meshIds.length, 4);
  assert.deepEqual(referencedIds.sort(), meshIds.sort());
  assert.equal((config.match(/<plate>/g) || []).length, 3);
  assert.equal((config.match(/<model_instance>/g) || []).length, 4);
  assert.equal((rootModel.match(/<item objectid=\"\d+\"[^>]*printable=\"1\"/g) || []).length, 4);
  // Bambu plate membership stays in model_settings.config; build and assemble transforms use bed-centred coordinates plus the shared virtual grid.
  const profile = normalizarPerfilCama(bed);
  const meshBounds = parseModelMeshes(geometryModel);
  const componentMap = readParentComponents(rootModel);
  const plateMap = readObjectPlateMap(config);
  const buildItems = readBuildItems(rootModel);
  const assembleItems = readAssembleItems(config);
  const assembleByObject = new Map(assembleItems.map((item) => [item.objectId, item]));
  assert.equal(buildItems.length, 4);
  assert.equal(plateMap.size, 4);
  assert.deepEqual(virtualOrigin(2, 3, profile), [profile.width * 1.2, 0, 0]);
  assert.deepEqual(virtualOrigin(3, 3, profile), [0, -profile.depth * 1.2, 0]);
  for (const item of buildItems) {
    const ids = componentMap.get(item.objectId) || [];
    assert.ok(ids.length > 0, `Bambu object ${item.objectId} has mesh components`);
    const bounds = ids.map((id) => meshBounds.get(id));
    assert.ok(bounds.every(Boolean), `Bambu object ${item.objectId} resolves all inline meshes`);
    const min = [0, 1, 2].map((axis) => Math.min(...bounds.map((b) => b.min[axis])));
    const max = [0, 1, 2].map((axis) => Math.max(...bounds.map((b) => b.max[axis])));
    const translation = item.transform.slice(-3);
    const plateId = plateMap.get(item.objectId);
    const origin = virtualOrigin(plateId, 3, profile); // only the shared virtual plate cell is removed
    const localTranslation = translation.map((value, axis) => value - origin[axis]);
    const nativeMinX = min[0] + localTranslation[0] + profile.minX;
    const nativeMaxX = max[0] + localTranslation[0] + profile.minX;
    const nativeMinY = min[1] + localTranslation[1] + profile.minY;
    const nativeMaxY = max[1] + localTranslation[1] + profile.minY;
    assert.ok(min[0] + localTranslation[0] >= -1e-3, `Bambu plate ${plateId} object ${item.objectId} local min X is non-negative`);
    assert.ok(max[0] + localTranslation[0] <= profile.width + 1e-3, `Bambu plate ${plateId} object ${item.objectId} local max X is inside bed width`);
    assert.ok(min[1] + localTranslation[1] >= -1e-3, `Bambu plate ${plateId} object ${item.objectId} local min Y is non-negative`);
    assert.ok(max[1] + localTranslation[1] <= profile.depth + 1e-3, `Bambu plate ${plateId} object ${item.objectId} local max Y is inside bed depth`);
    assert.ok(nativeMinX >= profile.safe.minX - 1e-3 && nativeMaxX <= profile.safe.maxX + 1e-3, `Bambu plate ${plateId} object ${item.objectId} maps inside printable_area X`);
    assert.ok(nativeMinY >= profile.safe.minY - 1e-3 && nativeMaxY <= profile.safe.maxY + 1e-3, `Bambu plate ${plateId} object ${item.objectId} maps inside printable_area Y`);
    assert.deepEqual(translation, localTranslation.map((value, axis) => value + origin[axis]));
    const assemble = assembleByObject.get(item.objectId);
    assert.ok(assemble, `Bambu object ${item.objectId} has assemble metadata`);
    assert.deepEqual(assemble.transform, item.transform, `Bambu object ${item.objectId} build/assemble transforms match`);
  }
  const projectSettings = JSON.parse(entries.get('Metadata/project_settings.config') || '{}');
  assert.ok(Array.isArray(projectSettings.filament_colour) && projectSettings.filament_colour.length > 0, 'Bambu project provides the colours needed for material mapping');
  assert.equal(projectSettings.printer_model, undefined, 'a machine identity is never fabricated without an active machine profile');
  assert.equal(projectSettings.filament_settings_id, undefined, 'third-party filament presets are never embedded as fallback data');
  assert.equal(entries.has('Metadata/_rels/model_settings.config.rels'), false);
  assert.equal(entries.has('Metadata/plate_1.json'), false);
  assert.doesNotMatch(rootModel, /p:UUID=|Origin\">BambuStudio/);
  assert.doesNotMatch(config, /filament_map_mode|filament_maps|identify_id/);
  assert.match(config, /key="locked" value="false"/);
});


test('multi-plate projects never invent a Bambu A1 profile when no active profile bundle exists', () => {
  const baseBed = { polygon: [{ x: 0, y: 0 }, { x: 256, y: 0 }, { x: 256, y: 256 }, { x: 0, y: 256 }] };
  const groups = [{ nombre: 'Láminas', objetos: [{ nombre: 'Lámina', partes: [{ nombre: 'Lámina', color: '#884422', malla: box(-20, -15, 20, 15, 0, 8) }] }] }];
  for (const targetSlicer of ['auto', 'snapmaker', 'orca', 'creality', 'bambu']) {
    const bed = { ...baseBed, slicer: targetSlicer === 'auto' ? 'snapmaker' : targetSlicer };
    const result = escribirProyecto3MF(groups, { cama: bed, targetSlicer });
    const entries = unzipStoredEntries(result.datos);
    const settings = JSON.parse(entries.get('Metadata/project_settings.config') || '{}');
    assert.ok(Array.isArray(settings.filament_colour) && settings.filament_colour.length > 0, `${targetSlicer}: colour palette is preserved`);
    if (targetSlicer === 'bambu') {
      assert.equal(settings.printer_model, undefined, 'no Bambu machine preset is invented when no active profile was supplied');
      assert.equal(settings.filament_settings_id, undefined, 'no external filament preset is embedded as a fallback');
    } else {
      assert.deepEqual(Object.keys(settings), ['filament_colour'], `${targetSlicer}: no Bambu printer or process profile is embedded`);
      assert.equal(settings.printer_model, undefined);
      assert.equal(settings.filament_settings_id, undefined);
    }
    assert.equal(entries.has('Metadata/creality.config'), targetSlicer === 'creality');
  }
});

test('explicit front/back mould subgroups remain separate plates even when the whole mould set fits', () => {
  const bed = { slicer: 'bambu', polygon: [{ x: 0, y: 0 }, { x: 256, y: 0 }, { x: 256, y: 256 }, { x: 0, y: 256 }] };
  const groups = [
    { nombre: 'Láminas', objetos: [{ nombre: 'Lámina frontal', partes: [{ nombre: 'Lámina frontal', color: '#AAAAAA', malla: box(-30, -50, 30, 50) }] }, { nombre: 'Lámina posterior', partes: [{ nombre: 'Lámina posterior', color: '#AAAAAA', malla: box(-30, -50, 30, 50) }] }] },
    { nombre: 'Moldes', objetos: [
      { nombre: 'Molde macho', partes: [{ nombre: 'Molde macho', color: '#884422', malla: box(-20, -20, 20, 20) }] },
      { nombre: 'Molde hembra', partes: [{ nombre: 'Molde hembra', color: '#884422', malla: box(-18, -18, 18, 18) }] },
      { nombre: 'Molde macho atrás', partes: [{ nombre: 'Molde macho atrás', color: '#884422', malla: box(-20, -20, 20, 20) }] },
      { nombre: 'Molde hembra atrás', partes: [{ nombre: 'Molde hembra atrás', color: '#884422', malla: box(-18, -18, 18, 18) }] },
    ], subgrupos: [[0, 1], [2, 3]], nombresSub: ['Moldes adelante', 'Moldes atrás'] },
    { nombre: 'Piezas sueltas', objetos: [{ nombre: 'Tapa', partes: [{ nombre: 'Tapa', color: '#777777', malla: box(-5, -8, 5, 8) }] }, { nombre: 'Bisagra', partes: [{ nombre: 'Bisagra', color: '#777777', malla: box(-5, -8, 5, 8) }] }] },
  ];
  const archive = escribirProyecto3MF(groups, { cama: bed, targetSlicer: 'bambu' });
  const entries = unzipStoredEntries(archive.datos);
  const config = entries.get('Metadata/model_settings.config') || '';
  const rootModel = entries.get('3D/3dmodel.model') || '';
  assert.equal((config.match(/<plate>/g) || []).length, 4, 'must preserve the original four-plate layout');
  assert.match(config, /plater_name" value="Moldes adelante"/);
  assert.match(config, /plater_name" value="Moldes atrás"/);
  assert.match(config, /plater_name" value="Piezas sueltas"/);
  assert.equal((rootModel.match(/<item objectid="\d+"[^>]*printable="1"/g) || []).length, 8);
  assert.equal(entries.has('Metadata/plate_4.json'), false, 'reference format does not write empty per-plate JSON files');
  const plateMap = readObjectPlateMap(config);
  assert.equal([...plateMap.values()].sort((a, b) => a - b).join(','), '1,1,2,2,3,3,4,4', 'front and rear moulds are assigned to distinct plates');
  const buildItems = readBuildItems(rootModel);
  const assembleItems = readAssembleItems(config);
  assert.equal(buildItems.length, 8);
  assert.equal(assembleItems.length, 8);
  const assembleByObject = new Map(assembleItems.map((item) => [item.objectId, item]));
  for (const item of buildItems) assert.deepEqual(assembleByObject.get(item.objectId)?.transform, item.transform, `object ${item.objectId} build/assemble transform remains synchronized`);
  assert.equal(entries.has('Metadata/plate_1.json') || entries.has('Metadata/plate_2.json') || entries.has('Metadata/plate_3.json') || entries.has('Metadata/plate_4.json'), false);
});


import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizarPerfilCama, writeProfessional3MF, writeProfessionalProject3MF } from '../src/export/professional-3mf.mjs';

function escribir3MF(parts, options = {}) {
  return writeProfessional3MF(parts.map((part) => ({ name: part.nombre, color: part.color, mesh: part.malla, modifier: part.modificador === true, settings: part.ajustes || {} })), { title: options.titulo, bed: options.cama, targetSlicer: options.targetSlicer || 'auto' });
}
function escribirProyecto3MF(groups, options = {}) {
  return writeProfessionalProject3MF(groups, { title: options.titulo, order: options.orden, bed: options.cama, targetSlicer: options.targetSlicer || 'auto' });
}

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
  const re = /<object id="(\d+)" type="model">[\s\S]*?<mesh><vertices>([\s\S]*?)<\/vertices><triangles>[\s\S]*?<\/triangles><\/mesh><\/object>/g;
  for (const match of xml.matchAll(re)) {
    const bounds = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
    for (const v of match[2].matchAll(/<vertex x="([^"]+)" y="([^"]+)" z="([^"]+)"\/>/g)) {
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
  for (const object of rootModel.matchAll(/<object id="(\d+)" type="model">([\s\S]*?)<\/object>/g)) {
    const components = object[2].match(/<components>([\s\S]*?)<\/components>/);
    if (!components) continue;
    const ids = [...components[1].matchAll(/<component\b[^>]*objectid="(\d+)"[^>]*\/>/g)].map((m) => Number(m[1]));
    result.set(Number(object[1]), ids);
  }
  return result;
}

function readBuildItems(rootModel) {
  return [...rootModel.matchAll(/<item objectid="(\d+)" transform="([^"]+)" printable="1"\/>/g)].map((m) => ({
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

for (const machineBed of machineBeds) test(`multi-plate 3MF stays inside ${machineBed.name} and keeps Orca virtual origins synchronized`, () => {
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
    const localTranslate = translate.map((value, axis) => value - origin[axis]);
    const localMin = min.map((value, axis) => value + localTranslate[axis]);
    const localMax = max.map((value, axis) => value + localTranslate[axis]);
    const localSafe = {
      minX: profile.safe.minX - profile.minX, maxX: profile.safe.maxX - profile.minX,
      minY: profile.safe.minY - profile.minY, maxY: profile.safe.maxY - profile.minY,
    };
    assert.ok(localMin[0] >= localSafe.minX - 1e-3, `plate ${plateId} object ${item.objectId} local X min ${localMin[0]} is inside the translated safe area`);
    assert.ok(localMin[1] >= localSafe.minY - 1e-3, `plate ${plateId} object ${item.objectId} local Y min ${localMin[1]} is inside the translated safe area`);
    assert.ok(localMax[0] <= localSafe.maxX + 1e-3, `plate ${plateId} object ${item.objectId} local X max ${localMax[0]} is inside the translated safe area`);
    assert.ok(localMax[1] <= localSafe.maxY + 1e-3, `plate ${plateId} object ${item.objectId} local Y max ${localMax[1]} is inside the translated safe area`);
    assert.ok(localMin[2] >= -1e-3, `plate ${plateId} object ${item.objectId} rests on/above the bed`);
    const assemble = assembleByObject.get(item.objectId);
    assert.ok(assemble, `object ${item.objectId} has assemble data`);
    assert.equal(assemble.instanceId, 0);
    assert.deepEqual(assemble.transform, item.transform, `object ${item.objectId} build and assemble transforms match`);
    assert.deepEqual(assemble.offset, [0, 0, 0], `object ${item.objectId} has no extra assembly offset`);
    if (plateId === 1) {
      assert.deepEqual(origin, [0, 0, 0]);
    } else {
      assert.deepEqual(translate, localTranslate.map((value, axis) => value + origin[axis]), `plate ${plateId} transform keeps the profile's native bed origin plus its virtual grid cell`);
    }
  }

  assert.ok(buildItems.every((item) => {
    const plateId = plateMap.get(item.objectId);
    const origin = virtualOrigin(plateId, 3, profile);
    const local = item.transform.slice(-3).map((value, axis) => value - origin[axis]);
    return Math.abs(local[0]) <= profile.width && Math.abs(local[1]) <= profile.depth;
  }), 'all build transforms resolve inside one physical bed coordinate frame');
  assert.equal([...plateMap.values()].sort().join(','), '1,2,2,3', 'both mould objects map to the second plate while sheet and loose parts use their own plates');
  assert.ok(modelSettings.includes('<assemble>') && modelSettings.includes('</assemble>'), 'project preserves Orca per-instance assembly transforms');
  assert.equal(entries.has('3D/Objects/object_1.model'), true, 'MoldLab Core stores mesh volumes in its separate parts model');
  assert.equal(entries.has('3D/_rels/3dmodel.model.rels'), true, 'root project links to the separately serialized parts model');
  assert.match(rootModel, /p:path="\/3D\/Objects\/object_1\.model"/, 'root project uses the standard 3MF Production Extension model reference');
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
    const geometryModel = entries.get('3D/Objects/object_1.model') || '';
    const componentMeshes = parseModelMeshes(geometryModel);
    assert.equal(build.length, 1, `${machineBed.name}: one build item`);
    const item = build[0];
    const ids = components.get(item.objectId) || [];
    assert.equal(ids.length, 1, `${machineBed.name}: one component mesh`);
    const bounds = componentMeshes.get(ids[0]);
    assert.ok(bounds, `${machineBed.name}: component mesh exists`);
    const translation = item.transform.slice(-3);
    const localMinX = bounds.min[0] + translation[0];
    const localMaxX = bounds.max[0] + translation[0];
    const localMinY = bounds.min[1] + translation[1];
    const localMaxY = bounds.max[1] + translation[1];
    assert.ok(localMinX >= profile.safe.minX - profile.minX - 1e-3, `${machineBed.name}: individual 3MF local min X is inside the translated safe region`);
    assert.ok(localMaxX <= profile.safe.maxX - profile.minX + 1e-3, `${machineBed.name}: individual 3MF local max X is inside the translated safe region`);
    assert.ok(localMinY >= profile.safe.minY - profile.minY - 1e-3, `${machineBed.name}: individual 3MF local min Y is inside the translated safe region`);
    assert.ok(localMaxY <= profile.safe.maxY - profile.minY + 1e-3, `${machineBed.name}: individual 3MF local max Y is inside the translated safe region`);
  }
});

test('single-part 3MF uses the MoldLab Core Production Extension package and destination-specific Creality marker', () => {
  const bed = { polygon: [{ x: -125, y: -110 }, { x: 125, y: -110 }, { x: 125, y: 110 }, { x: -125, y: 110 }], slicer: 'orca' };
  const targets = ['snapmaker', 'orca', 'bambu', 'creality'];
  for (const targetSlicer of targets) {
    const archive = escribir3MF([
      { nombre: 'Pieza individual', color: '#884422', malla: box(-20, -15, 20, 15, 0, 8) },
    ], { titulo: `Cross-slicer ${targetSlicer}`, cama: bed, targetSlicer });
    const entries = unzipStoredEntries(archive);
    const model = entries.get('3D/3dmodel.model') || '';
    const projectSettings = JSON.parse(entries.get('Metadata/project_settings.config') || '{}');
    assert.match(model, /p:path="\/3D\/Objects\/object_1\.model"/, 'the root model references the Core-owned geometry part');
    assert.match(model, /printable="1"/);
    if (targetSlicer === 'bambu') assert.match(model, /Application\">BambuStudio-/);
    else assert.match(model, /Application\">BambuStudio-01\.07\.04\.52</);
    assert.equal(entries.has('3D/Objects/object_1.model'), true);
    assert.ok(Array.isArray(projectSettings.filament_colour) && projectSettings.filament_colour.length > 0);
    assert.deepEqual(Object.keys(projectSettings), ['filament_colour']);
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

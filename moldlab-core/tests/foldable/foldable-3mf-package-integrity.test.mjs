import test from 'node:test';
import assert from 'node:assert/strict';
import { buildFoldableAssembly as buildFoldableAssemblyCore } from '../../src/foldable/foldable-geometry.mjs';
import { createFoldable3MF } from '../../src/foldable/foldable-export.mjs';
import { buildFoldableAssemblyWithRuntime as buildFoldableAssembly } from './foldable-test-runtime.mjs';

function readStoredEntries(bytes) {
  const files = new Map();
  let offset = 0;
  while (offset + 30 <= bytes.length) {
    if (bytes[offset] !== 0x50 || bytes[offset + 1] !== 0x4b || bytes[offset + 2] !== 0x03 || bytes[offset + 3] !== 0x04) break;
    const view = new DataView(bytes.buffer, bytes.byteOffset + offset, bytes.byteLength - offset);
    const method = view.getUint16(8, true);
    const size = view.getUint32(18, true);
    const nameLength = view.getUint16(26, true);
    const extraLength = view.getUint16(28, true);
    assert.equal(method, 0, 'MoldLab 3MF entries must be stored without compression');
    const nameStart = offset + 30;
    const name = new TextDecoder().decode(bytes.slice(nameStart, nameStart + nameLength));
    const dataStart = nameStart + nameLength + extraLength;
    files.set(name, bytes.slice(dataStart, dataStart + size));
    offset = dataStart + size;
  }
  return files;
}

const decode = (files, name) => {
  assert.ok(files.has(name), `3MF package is missing ${name}`);
  return new TextDecoder().decode(files.get(name));
};

test('native foldable 3MF is a complete OPC package with consistent object and plate references', () => {
  const assembly = buildFoldableAssembly({
    name: 'Validación PCP 2.0.547', floors: 3, petalCount: 6, includeLid: true,
    bedWidthMm: 220, bedDepthMm: 180, targetSlicer: 'snapmaker',
  });
  const project = createFoldable3MF(assembly, { bedWidthMm: 220, bedDepthMm: 180, targetSlicer: 'snapmaker' });
  const files = readStoredEntries(project.data);
  const required = [
    '[Content_Types].xml', '_rels/.rels', '3D/3dmodel.model',
    '3D/_rels/3dmodel.model.rels', '3D/Objects/object_1.model',
    'Metadata/model_settings.config', 'Metadata/project_settings.config',
  ];
  for (const name of required) assert.ok(files.has(name), `missing required 3MF part: ${name}`);

  const root = decode(files, '3D/3dmodel.model');
  const objectsModel = decode(files, '3D/Objects/object_1.model');
  const settings = decode(files, 'Metadata/model_settings.config');
  const contentTypes = decode(files, '[Content_Types].xml');
  const rels = decode(files, '_rels/.rels');
  assert.match(contentTypes, /3dmanufacturing-3dmodel\+xml/);
  assert.match(rels, /Target="\/3D\/3dmodel\.model"/);
  assert.match(root, /unit="millimeter"/);

  const buildItems = [...root.matchAll(/<item objectid="(\d+)" transform="([^"]+)" printable="1"\/>/g)];
  const objectIds = [...root.matchAll(/<object id="(\d+)" type="model"><components>/g)].map((match) => match[1]);
  const meshPartIds = [...objectsModel.matchAll(/<object id="(\d+)" type="model">/g)].map((match) => match[1]);
  assert.equal(buildItems.length, project.plates.reduce((sum, plate) => sum + plate.piezas.length, 0));
  assert.equal(new Set(buildItems.map((match) => match[1])).size, buildItems.length, 'each exported object must have one build instance');
  assert.deepEqual(new Set(buildItems.map((match) => match[1])), new Set(objectIds), 'every composite object must be present in the build');
  assert.equal(new Set(meshPartIds).size, meshPartIds.length, 'mesh component IDs must be unique');
  for (const match of buildItems) {
    const matrix = match[2].trim().split(/\s+/).map(Number);
    assert.equal(matrix.length, 12, '3MF build transform must contain 12 values');
    assert.ok(matrix.every(Number.isFinite), '3MF transform values must be finite');
    assert.deepEqual(matrix.slice(0, 9), [1, 0, 0, 0, 1, 0, 0, 0, 1], 'foldable print objects use translation-only transforms after mesh preparation');
  }

  const settingsObjectIds = [...settings.matchAll(/<object id="(\d+)">/g)].map((match) => match[1]);
  assert.deepEqual(new Set(settingsObjectIds), new Set(objectIds), 'model_settings must describe every exported object exactly once');
  const plateBlocks = [...settings.matchAll(/<plate>([\s\S]*?)<\/plate>/g)].map((match) => match[1]);
  assert.equal(plateBlocks.length, project.plates.length, 'slicer plate metadata must match the shared MoldLab layout');
  const referencedByPlate = plateBlocks.map((block, index) => {
    const plateId = Number(block.match(/key="plater_id" value="(\d+)"/)?.[1]);
    assert.equal(plateId, index + 1);
    return [...block.matchAll(/key="object_id" value="(\d+)"/g)].map((match) => match[1]);
  });
  assert.equal(referencedByPlate.flat().length, buildItems.length, 'every build object must belong to exactly one slicer plate');
  assert.equal(new Set(referencedByPlate.flat()).size, buildItems.length, 'an object cannot be assigned to multiple plates');
  assert.ok(project.plates.every((plate) => plate.piezas.length > 0), 'no empty print plates may be emitted');
});

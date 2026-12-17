import test from 'node:test';
import assert from 'node:assert/strict';
import { exportThreeScene3mf, exportThreeSceneObj, inspectThreeSceneMeshes } from '../moldlab-core/src/export/three-scene-export.mjs';

const identity = { elements: [1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1], determinant: () => 1 };
function makeMesh(name, hex, offset = 0) {
  const points = [[0+offset,0,0],[10+offset,0,0],[0+offset,10,0]];
  return {
    isMesh: true, visible: true, name,
    geometry: {
      attributes: { position: { count: points.length, getX: i => points[i][0], getY: i => points[i][1], getZ: i => points[i][2] } },
      index: null, groups: [],
    },
    matrixWorld: identity,
    material: { color: { getHexString: () => hex } },
  };
}
function makeRoot(meshes) { return { traverse(fn) { fn(this); for (const mesh of meshes) fn(mesh); }, updateMatrixWorld() {} }; }
function readStoredZip(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const decoder = new TextDecoder();
  const files = new Map();
  let offset = 0;
  while (offset + 30 <= bytes.length && view.getUint32(offset, true) === 0x04034b50) {
    const nameLength = view.getUint16(offset + 26, true);
    const extraLength = view.getUint16(offset + 28, true);
    const size = view.getUint32(offset + 18, true);
    const name = decoder.decode(bytes.subarray(offset + 30, offset + 30 + nameLength));
    const dataStart = offset + 30 + nameLength + extraLength;
    files.set(name, decoder.decode(bytes.subarray(dataStart, dataStart + size)));
    offset = dataStart + size;
  }
  return files;
}

test('3MF export includes separate mesh objects, millimetre units and colours', () => {
  const root = makeRoot([makeMesh('Plaque', 'E3A14B'), makeMesh('Lettering', '234B5A', 12)]);
  const bytes = exportThreeScene3mf(root, { title: 'Card sample', description: 'Separate these printable parts in the slicer if grouped.', printParts: ['Plaque', 'Lettering'] });
  assert.ok(bytes instanceof Uint8Array);
  assert.equal(bytes[0], 0x50);
  assert.equal(bytes[1], 0x4b);
  const files = readStoredZip(bytes);
  assert.ok(files.has('[Content_Types].xml'));
  assert.ok(files.has('_rels/.rels'));
  const model = files.get('3D/3dmodel.model');
  assert.match(model, /unit="millimeter"/);
  assert.match(model, /name="Plaque"/);
  assert.match(model, /name="Lettering"/);
  assert.match(model, /displaycolor="#E3A14BFF"/);
  assert.match(model, /displaycolor="#234B5AFF"/);
  assert.equal((model.match(/<object /g) || []).length, 2);
  assert.equal((model.match(/<item /g) || []).length, 2);
  assert.match(model, /<metadata name="MoldLabPrintMode">SeparateObjects<\/metadata>/);
  assert.match(model, /<metadata name="MoldLabPrintPartCount">2<\/metadata>/);
  assert.match(model, /<metadata name="MoldLabPrintParts">Plaque \| Lettering<\/metadata>/);
  assert.match(model, /Separate these printable parts in the slicer if grouped\./);
});

test('OBJ export contains material references, names and triangle faces', () => {
  const root = makeRoot([makeMesh('Base', 'E3A14B'), makeMesh('Text', '234B5A', 12)]);
  const result = exportThreeSceneObj(root, { materialLibrary: 'sample.mtl' });
  assert.equal(result.meshes, 2);
  assert.match(result.obj, /mtllib sample\.mtl/);
  assert.match(result.obj, /o Base_1/);
  assert.match(result.obj, /usemtl material_1/);
  assert.match(result.obj, /usemtl material_2/);
  assert.match(result.obj, /f 1 2 3/);
  assert.match(result.mtl, /newmtl material_1/);
  assert.match(result.mtl, /Kd 0\.890196 0\.631373 0\.294118/);
});

test('scene inspection rejects empty roots and non-finite vertex data', () => {
  assert.throws(() => inspectThreeSceneMeshes(makeRoot([])), /no visible triangle meshes/i);
  const invalid = makeMesh('Invalid', 'FFFFFF');
  invalid.geometry.attributes.position.getX = () => Number.NaN;
  assert.throws(() => exportThreeSceneObj(makeRoot([invalid])), /non-finite/i);
});

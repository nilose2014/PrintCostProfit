import test from 'node:test';
import assert from 'node:assert/strict';
import { inspectZipArchive, readZipEntry } from './zip-test-utils.mjs';
import { createProject } from '../src/domain/project-schema.mjs';
import { loadManifoldRuntime } from '../src/geometry/manifold-runtime.mjs';
import { buildColourModel } from '../src/geometry/build-colour-model.mjs';
import { buildMouldSet } from '../src/geometry/build-mould-set.mjs';
import { create3mfPackage, buildColourObjects, exportMouldSet3mf } from '../src/export/three-mf.mjs';
import { exportBinaryStl, inspectMesh } from '../src/export/mesh-export.mjs';
import { createMouldDeliveryPackage } from '../src/export/delivery-package.mjs';
import { inspectManufacturingReadiness } from '../src/validation/manufacturing-checks.mjs';

let runtime;
test('writes valid binary STL with measurable bounds', async () => {
  runtime ??= await loadManifoldRuntime();
  const solid = runtime.Manifold.cube([12, 8, 3], true);
  try {
    const stl = exportBinaryStl(solid, { header: 'PCP independent STL test' });
    assert.equal(stl.length, 84 + 12 * 50);
    assert.equal(stl.readUInt32LE(80), 12);
    assert.equal(inspectMesh(solid).triangles, 12);
  } finally { solid.delete(); }
});

test('creates a valid 3MF OPC archive with separate coloured bodies', async () => {
  runtime ??= await loadManifoldRuntime();
  const project = createProject({ plate: { width: 40, depth: 30, thickness: 1.2 }, regions: [
    { id: 'left', name: 'Sage region', color: '#6f9b89', channel: 0, height: 1, contour: [[-15, -10], [-1, -10], [-1, 10], [-15, 10]] },
    { id: 'right', name: 'Clay region', color: '#9f5952', channel: 1, height: 2, contour: [[1, -10], [15, -10], [15, 10], [1, 10]] },
  ] });
  const model = buildColourModel(runtime, project);
  try {
    const archive = create3mfPackage(buildColourObjects(model), { title: 'PCP 3MF test' });
    assert.equal(archive.readUInt32LE(0), 0x04034b50);
    const entries = inspectZipArchive(archive);
    assert.ok(entries.has('[Content_Types].xml'));
    assert.ok(entries.has('3D/3dmodel.model'));
    const xml = readZipEntry(entries, '3D/3dmodel.model').toString('utf8');
    assert.match(xml, /Sage region/);
    assert.match(xml, /Clay region/);
    assert.match(xml, /displaycolor="#6F9B89FF"/);
    assert.match(xml, /PCP_Channel/);
    assert.match(xml, /PCP_RegionId/);
  } finally {
    model.dispose();
  }
});


test('exports the positive former and negative cavity together in one 3MF package', async () => {
  runtime ??= await loadManifoldRuntime();
  const project = createProject({ plate: { width: 36, depth: 24, thickness: 1.2 }, regions: [
    { id: 'emblem', name: 'Emblem', color: '#6f9b89', channel: 0, height: 1.8, contour: [[-12, -8], [12, -8], [12, 8], [-12, 8]] },
  ] });
  const mould = buildMouldSet(runtime, project);
  try {
    const archive = exportMouldSet3mf(mould);
    const entries = inspectZipArchive(archive);
    const xml = readZipEntry(entries, '3D/3dmodel.model').toString('utf8');
    assert.match(xml, /Positive former/);
    assert.match(xml, /Negative cavity/);
    assert.match(xml, /PCP_ClearanceMm/);
    assert.match(xml, /transform=\"1 0 0 0 1 0 0 0 1 64 0 0\"/);
  } finally {
    mould.dispose();
  }
});



test('exports loose registration pins as an independent 3MF object and STL delivery item', async () => {
  runtime ??= await loadManifoldRuntime();
  const project = createProject({
    plate: { width: 36, depth: 24, thickness: 1.2 },
    regions: [{ id: 'badge-pins', name: 'Badge', color: '#6f9b89', channel: 0, height: 1.8, contour: [[-12, -8], [12, -8], [12, 8], [-12, 8]] }],
    tooling: { alignmentPins: true, alignmentPinMode: 'separate', alignmentPinClearance: 0.3, pinDiameter: 3.5, pinHeight: 5 },
  });
  const mould = buildMouldSet(runtime, project);
  try {
    assert.ok(mould.loosePinsSolid);
    assert.equal(mould.metadata.alignmentPins.length, 4);
    const threeMf = exportMouldSet3mf(mould);
    const threeMfEntries = inspectZipArchive(threeMf);
    const xml = readZipEntry(threeMfEntries, '3D/3dmodel.model').toString('utf8');
    assert.match(xml, /Separate registration pins/);
    assert.match(xml, /PCP_Part/);

    const archive = createMouldDeliveryPackage({ project, mouldSet: mould, readiness: inspectManufacturingReadiness(project) });
    const deliveryEntries = inspectZipArchive(archive);
    assert.ok(deliveryEntries.has('Registration-pins.stl'));
    const guide = readZipEntry(deliveryEntries, 'FABRICATION-GUIDE.md').toString('utf8');
    assert.match(guide, /Registration-pins\.stl/);
    assert.match(guide, /mode separate/);
  } finally {
    mould.dispose();
  }
});

test('builds a complete manufacturing ZIP with 3MF, both STL halves, source and guide', async () => {
  runtime ??= await loadManifoldRuntime();
  const project = createProject({ plate: { width: 32, depth: 24, thickness: 1.6 }, regions: [
    { id: 'badge', name: 'Badge', color: '#6f9b89', channel: 0, height: 2, contour: [[-10, -7], [10, -7], [10, 7], [-10, 7]] },
  ], tooling: { screwThreadClearance: 0.14 } });
  const readiness = inspectManufacturingReadiness(project);
  const mould = buildMouldSet(runtime, project);
  try {
    const archive = createMouldDeliveryPackage({ project, mouldSet: mould, readiness });
    const deliveryEntries = inspectZipArchive(archive);
    for (const file of ['Mould-set.3mf', 'Positive-former.stl', 'Negative-cavity.stl', 'project.json', 'generation-report.json', 'FABRICATION-GUIDE.md']) assert.ok(deliveryEntries.has(file), `Missing delivery entry: ${file}`);
    const guide = readZipEntry(deliveryEntries, 'FABRICATION-GUIDE.md').toString('utf8');
    assert.match(guide, /clearance/i);
    assert.match(guide, /test piece/i);
    assert.match(guide, /watertight: true/i);
    assert.match(guide, /radial thread clearance 0\.14 mm/i);
  } finally {
    mould.dispose();
  }
});

import { calculateSeparatedPrintLayout } from '../src/export/print-bed-layout.mjs';
import { exportThreeScene3mf } from '../src/export/three-scene-export.mjs';

test('exports a compound box as two separate 3MF build objects placed on the bed', () => {
  const makeAttribute = (vertices) => ({
    count: vertices.length,
    getX: (index) => vertices[index][0],
    getY: (index) => vertices[index][1],
    getZ: (index) => vertices[index][2],
  });
  const makeMesh = (name, vertices, triangles, color) => {
    const matrix = { elements: [1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1], determinant: () => 1 };
    const mesh = {
      isMesh: true, name, visible: true, matrixWorld: matrix,
      geometry: { attributes: { position: makeAttribute(vertices) }, index: { count: triangles.length, getX: (index) => triangles[index] } },
      material: { color: { getHexString: () => color } },
      traverse(callback) { callback(this); },
    };
    return mesh;
  };
  const body = makeMesh('Caja con tapa deslizante · cuerpo', [
    [-50,-32.5,0], [50,-32.5,0], [-50,32.5,0], [-50,-32.5,30],
  ], [0,1,2, 0,3,1], '6f9184');
  const lid = makeMesh('Caja con tapa deslizante · tapa', [
    [-48.1,-29.1,27], [48.1,-29.1,27], [-48.1,28.9,27], [-48.1,-29.1,30],
  ], [0,1,2, 0,3,1], '4d83b6');
  const bounds = [
    { name: body.name, min: { x: -50, y: -32.5, z: 0 }, max: { x: 50, y: 32.5, z: 30 } },
    { name: lid.name, min: { x: -48.1, y: -29.1, z: 27 }, max: { x: 48.1, y: 28.9, z: 30 } },
  ];
  const layout = calculateSeparatedPrintLayout(bounds);
  [body, lid].forEach((mesh, index) => {
    mesh.matrixWorld.elements[12] = layout[index].x;
    mesh.matrixWorld.elements[13] = layout[index].y;
    mesh.matrixWorld.elements[14] = layout[index].z;
  });
  const root = {
    traverse(callback) { callback(this); body.traverse(callback); lid.traverse(callback); },
    updateMatrixWorld() {},
  };
  const archive = exportThreeScene3mf(root, {
    title: 'Caja de prueba',
    description: 'Body and lid are separate, spaced and resting on the build plate.',
    printParts: [body.name, lid.name],
  });
  const entries = inspectZipArchive(Buffer.from(archive));
  const xml = readZipEntry(entries, '3D/3dmodel.model').toString('utf8');
  assert.match(xml, /MoldLabPrintMode"\>SeparateObjects/);
  assert.match(xml, /MoldLabPrintPartCount"\>2/);
  assert.equal((xml.match(/<object id=/g) || []).length, 2);
  assert.equal((xml.match(/<item objectid=/g) || []).length, 2);
  assert.match(xml, /Caja con tapa deslizante · cuerpo/);
  assert.match(xml, /Caja con tapa deslizante · tapa/);
  assert.match(xml, /Body and lid are separate, spaced and resting on the build plate/);
  const objectBlocks = [...xml.matchAll(/<object\b[^>]*>([\s\S]*?)<\/object>/g)].map((match) => match[1]);
  const vertexBounds = objectBlocks.map((block) => {
    const vertices = [...block.matchAll(/<vertex x="([^"]+)" y="([^"]+)" z="([^"]+)"\/>/g)].map((match) => match.slice(1).map(Number));
    return {
      minX: Math.min(...vertices.map((vertex) => vertex[0])), maxX: Math.max(...vertices.map((vertex) => vertex[0])),
      minY: Math.min(...vertices.map((vertex) => vertex[1])), maxY: Math.max(...vertices.map((vertex) => vertex[1])),
      minZ: Math.min(...vertices.map((vertex) => vertex[2])),
    };
  });
  assert.ok(vertexBounds.every((box) => Math.abs(box.minZ) < 1e-6), 'both exported solids must sit on Z=0');
  const separated = vertexBounds[0].maxX <= vertexBounds[1].minX || vertexBounds[1].maxX <= vertexBounds[0].minX
    || vertexBounds[0].maxY <= vertexBounds[1].minY || vertexBounds[1].maxY <= vertexBounds[0].minY;
  assert.ok(separated, 'the 3MF objects must not remain in their assembled overlapping position');
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { loadManifoldRuntime } from '../src/geometry/manifold-runtime.mjs';
import { buildThermoformNeck, THERMOFORM_NECK_DEFAULTS, THERMOFORM_NECK_HANDLE_TYPES } from '../src/hardware/thermoform-neck.mjs';
import { prepareThermoformAccessoryExportParts } from '../src/hardware/accessory-export.mjs';
import { writeProfessional3MF, writeProfessionalProject3MF } from '../src/export/professional-3mf.mjs';
import { placeMeshOnZ0, meshToBinaryStl } from '../src/export/stl-mesh.mjs';
import { inflateRawSync } from 'node:zlib';

let runtime;
const accessory = (extra = {}) => ({
  id: 'neck-test', tipo: 'cuello', frame: { p: [12, -8], t: [1, 0], n: [0, 1] },
  ...extra,
});

test('native PCP neck recreates two split helical halves and a separate threaded cap', async () => {
  runtime ??= await loadManifoldRuntime();
  const parts = buildThermoformNeck(runtime, accessory(), { includeRear: true });
  try {
    assert.deepEqual(parts.map((part) => part.role), ['neck-front', 'neck-foot', 'neck-rear', 'neck-cap']);
    const front = parts.find((part) => part.role === 'neck-front');
    const foot = parts.find((part) => part.role === 'neck-foot');
    const rear = parts.find((part) => part.role === 'neck-rear');
    const cap = parts.find((part) => part.role === 'neck-cap');
    for (const part of parts) {
      assert.ok(part.malla.vert.length > 0 && part.malla.tri.length > 0);
      assert.equal(part.metadata.nativeParametric, true);
      assert.equal(part.metadata.thread, 'helical-trapezoid-right-hand');
    }
    assert.equal(rear.side, 'rear');
    assert.equal(foot.metadata.component, 'inboard-thread-relieved-foot');
    assert.ok(foot.metadata.footDepthMm >= 4);
    assert.equal(foot.metadata.threadClearanceVerified, true, 'the continuation foot must be relieved around the full male-thread axis');
    assert.ok(foot.metadata.footMaximumMeasuredOutsideProjectionMm <= -0.05, 'the flat foot must stay inboard of the external thread opening');
    assert.ok(foot.metadata.threadClearanceDiameterMm > front.metadata.majorDiameterMm, 'the foot relief must clear the complete male-thread diameter');
    assert.ok(Math.abs(front.metadata.minimumMeasuredOutsideProjectionMm + 0.30) < 0.002, 'the male threaded barrel, not the inboard foot, controls rim alignment');
    assert.equal(front.metadata.half, 'front');
    assert.equal(rear.metadata.half, 'rear');
    assert.equal(front.metadata.majorDiameterMm, 10);
    assert.equal(front.metadata.pitchMm, 2);
    assert.equal(front.metadata.threadDepthMm, 1);
    assert.equal(front.metadata.lengthMm, 6);
    assert.equal(cap.metadata.handle, 'reforzado');
    assert.equal(cap.metadata.printableSeparately, true);
    assert.ok(cap.metadata.capOuterDiameterMm > front.metadata.majorDiameterMm);
    assert.equal(cap.metadata.fitAssessment.status, 'ready');
    assert.equal(cap.metadata.fitAssessment.measurements.minimumCapWallMm, 0.8);
    assert.equal(cap.metadata.fitAssessment.measurements.radialThreadClearanceMm, 0.3);
  } finally { /* Meshes are plain typed arrays; no Manifold handles are exposed. */ }
});

function zipEntry(zipBytes, targetName) {
  const zip = Buffer.from(zipBytes);
  const eocdSignature = 0x06054b50;
  let eocd = -1;
  for (let offset = Math.max(0, zip.length - 65557); offset <= zip.length - 22; offset += 1) {
    if (zip.readUInt32LE(offset) === eocdSignature) eocd = offset;
  }
  assert.ok(eocd >= 0, '3MF archive must contain a ZIP central directory');
  const entryCount = zip.readUInt16LE(eocd + 10);
  let cursor = zip.readUInt32LE(eocd + 16);
  for (let index = 0; index < entryCount; index += 1) {
    assert.equal(zip.readUInt32LE(cursor), 0x02014b50, 'valid central-directory entry');
    const method = zip.readUInt16LE(cursor + 10);
    const compressedSize = zip.readUInt32LE(cursor + 20);
    const nameLength = zip.readUInt16LE(cursor + 28);
    const extraLength = zip.readUInt16LE(cursor + 30);
    const commentLength = zip.readUInt16LE(cursor + 32);
    const localOffset = zip.readUInt32LE(cursor + 42);
    const name = zip.toString('utf8', cursor + 46, cursor + 46 + nameLength);
    if (name === targetName) {
      assert.equal(zip.readUInt32LE(localOffset), 0x04034b50, 'valid local-file header');
      const localNameLength = zip.readUInt16LE(localOffset + 26);
      const localExtraLength = zip.readUInt16LE(localOffset + 28);
      const dataOffset = localOffset + 30 + localNameLength + localExtraLength;
      const compressed = zip.subarray(dataOffset, dataOffset + compressedSize);
      if (method === 0) return Buffer.from(compressed);
      if (method === 8) return inflateRawSync(compressed);
      throw new Error(`Unsupported ZIP compression method ${method} for ${name}`);
    }
    cursor += 46 + nameLength + extraLength + commentLength;
  }
  throw new Error(`3MF entry not found: ${targetName}`);
}

function radialProfileFrom3mfModel(modelXml, axis, zMin, zMax, maxRadius) {
  const vertices = [...modelXml.matchAll(/<vertex x="([^"]+)" y="([^"]+)" z="([^"]+)"\/>/g)];
  let min = Infinity, max = -Infinity, count = 0;
  for (const match of vertices) {
    const x = Number(match[1]), y = Number(match[2]), z = Number(match[3]);
    if (z < zMin || z > zMax) continue;
    const radius = Math.hypot(x - axis[0], y - axis[1]);
    if (radius < maxRadius) { min = Math.min(min, radius); max = Math.max(max, radius); count += 1; }
  }
  return { min, max, range: max - min, count, vertexCount: vertices.length };
}

test('female thread remains real geometry in the detachable STL and final Orca 3MF export', async () => {
  runtime ??= await loadManifoldRuntime();
  const parts = buildThermoformNeck(runtime, accessory({ asa: 'no' }));
  const cap = parts.find((part) => part.role === 'neck-cap');
  assert.ok(cap, 'the separate threaded cap must be generated');
  assert.equal(cap.metadata.threadType, 'helical-trapezoid-female');
  assert.equal(cap.metadata.femaleThreadIncludedInPrintableMesh, true);
  assert.ok(cap.metadata.femaleThreadEndZMm > cap.metadata.femaleThreadStartZMm);

  const exported = prepareThermoformAccessoryExportParts(parts).find((part) => part.role === 'neck-cap');
  assert.ok(exported, 'the threaded cap must enter the independent printable-parts export list');
  assert.equal(exported.malla, cap.malla, 'the exporter must use the native threaded mesh without replacing it');

  const stl = meshToBinaryStl(placeMeshOnZ0(exported.malla), exported.nombreVisible);
  assert.equal(stl.length, 84 + cap.malla.tri.length / 3 * 50, 'the STL keeps every triangle of the female-threaded cap');

  const threeMf = writeProfessionalProject3MF([{
    nombre: 'Piezas sueltas',
    objetos: [{
      nombre: exported.nombreVisible,
      filamento: '#8795A5',
      partes: [{ nombre: exported.nombreVisible, color: '#8795A5', malla: placeMeshOnZ0(exported.malla) }],
    }],
  }], { title: 'PCP female thread regression', bed: 240 });
  assert.ok(threeMf.datos.length > 0);
  assert.equal(threeMf.placas.length, 1);
  const modelSettings = zipEntry(threeMf.datos, 'Metadata/model_settings.config').toString('utf8');
  assert.match(modelSettings, /<model_instance><metadata key="object_id" value="[0-9]+"\/><metadata key="instance_id" value="0"\/>(?:<metadata key="identify_id" value="[0-9]+"\/>)?<\/model_instance>/, 'the plate instance keeps the native object and instance identity');
  const simpleThreeMf = writeProfessional3MF([{ name: exported.nombreVisible, color: '#8795A5', mesh: placeMeshOnZ0(exported.malla) }], { title: 'PCP female thread simple export', bed: 240 });
  const simpleSettings = zipEntry(simpleThreeMf, 'Metadata/model_settings.config').toString('utf8');
  assert.match(simpleSettings, /<model_instance><metadata key="object_id" value="[0-9]+"\/><metadata key="instance_id" value="0"\/>(?:<metadata key="identify_id" value="[0-9]+"\/>)?<\/model_instance>/, 'the single-object export also carries its object and instance identity');
  const rootModelXml = zipEntry(threeMf.datos, '3D/3dmodel.model').toString('utf8');
  // Project exports keep production-extension mesh resources in a related
  // external model. Inspect the resolved model instead of assuming every
  // slicer target stores raw mesh vertices in the root model.
  const externalModelPath = rootModelXml.match(/\bp:path="([^"]+)"/)?.[1];
  const modelXml = externalModelPath
    ? zipEntry(threeMf.datos, externalModelPath.replace(/^\//, '')).toString('utf8')
    : rootModelXml;
  assert.match(modelXml, /<model\b/, 'the resolved mesh resource is a complete XML model document');
  const profile = radialProfileFrom3mfModel(
    modelXml,
    cap.metadata.threadAxisCenterMm,
    cap.metadata.femaleThreadStartZMm + 0.15,
    cap.metadata.femaleThreadEndZMm - 0.15,
    cap.metadata.capOuterDiameterMm / 2 - 0.4,
  );
  assert.equal(profile.vertexCount, cap.malla.vert.length / 3, 'the 3MF model preserves the complete cap mesh');
  assert.ok(profile.count > 100, 'the internal thread surface is present in the exported object');
  assert.ok(profile.range > 0.8, `the exported inner wall must contain a helical profile, not a smooth bore (range ${profile.range})`);
});

test('reinforced production cap keeps the inward female thread in the final 3MF mesh', async () => {
  runtime ??= await loadManifoldRuntime();
  const parts = buildThermoformNeck(runtime, accessory(), { includeRear: true });
  const cap = parts.find((part) => part.role === 'neck-cap');
  assert.ok(cap, 'the default reinforced detachable cap must exist');
  assert.equal(cap.metadata.handle, 'reforzado');
  assert.equal(cap.metadata.threadPolarity, 'female-inward-crest');
  assert.ok(cap.metadata.femaleThreadMajorDiameterMm > cap.metadata.femaleThreadMinorDiameterMm);
  assert.ok(cap.metadata.threadAxisCenterMm?.length === 2, 'the thread axis must be retained for the transformed mesh');

  const exported = prepareThermoformAccessoryExportParts(parts).find((part) => part.role === 'neck-cap');
  assert.ok(exported, 'the reinforced cap must be included in the independent 3MF hardware export');
  const project = writeProfessionalProject3MF([{
    nombre: 'Piezas sueltas',
    objetos: [{
      nombre: exported.nombreVisible,
      filamento: '#A9B5C1',
      partes: [{ nombre: exported.nombreVisible, color: '#A9B5C1', malla: placeMeshOnZ0(exported.malla) }],
    }],
  }], { title: 'PCP reinforced cap thread 2.0.562', bed: 256 });
  assert.ok(project.datos.length > 0, 'the native project 3MF writer must return downloadable bytes');
  const rootXml = zipEntry(project.datos, '3D/3dmodel.model').toString('utf8');
  const externalPath = rootXml.match(/\bp:path="([^"]+)"/)?.[1];
  const modelXml = externalPath
    ? zipEntry(project.datos, externalPath.replace(/^\//, '')).toString('utf8')
    : rootXml;
  const vertices = [...modelXml.matchAll(/<vertex x="([^"]+)" y="([^"]+)" z="([^"]+)"\/>/g)]
    .map((match) => [Number(match[1]), Number(match[2]), Number(match[3])]);
  assert.equal(vertices.length, cap.malla.vert.length / 3, '3MF must preserve every vertex of the reinforced cap');

  const axis = cap.metadata.threadAxisCenterMm;
  const maxRadius = cap.metadata.capOuterDiameterMm / 2 - 0.4;
  for (let z = cap.metadata.femaleThreadStartZMm + 0.25; z < cap.metadata.femaleThreadEndZMm - 0.1; z += 0.8) {
    const radii = vertices
      .filter((vertex) => Math.abs(vertex[2] - z) < 0.22)
      .map((vertex) => Math.hypot(vertex[0] - axis[0], vertex[1] - axis[1]))
      .filter((radius) => radius < maxRadius)
      .sort((a, b) => a - b);
    assert.ok(radii.length >= 30, `3MF cap section at z=${z.toFixed(2)} must contain enough inner-wall vertices`);
    const p05 = radii[Math.floor((radii.length - 1) * 0.05)];
    const p25 = radii[Math.floor((radii.length - 1) * 0.25)];
    const p95 = radii[Math.floor((radii.length - 1) * 0.95)];
    assert.ok(p05 >= 4.2 && p05 <= 4.5, `female crest must project inward near radius 4.3 mm at z=${z.toFixed(2)} (p05=${p05.toFixed(3)})`);
    assert.ok(p25 >= 5.0, `the bore wall must remain predominantly at the 5.3 mm major radius at z=${z.toFixed(2)} (p25=${p25.toFixed(3)})`);
    assert.ok(p95 <= 5.4, `the cap thread must remain within its female major radius at z=${z.toFixed(2)} (p95=${p95.toFixed(3)})`);
  }
});

test('neck cap supports all five original handle choices with distinct native geometry', async () => {
  runtime ??= await loadManifoldRuntime();
  assert.deepEqual(new Set(THERMOFORM_NECK_HANDLE_TYPES), new Set(['reforzado', 'aro', 'oreja', 'cabeza', 'no']));
  const volumes = new Map();
  for (const asa of THERMOFORM_NECK_HANDLE_TYPES) {
    const parts = buildThermoformNeck(runtime, accessory({ asa }));
    const cap = parts.find((part) => part.role === 'neck-cap');
    assert.equal(cap.metadata.handle, asa);
    assert.ok(cap.malla.tri.length > 0);
    volumes.set(asa, cap.metadata.volumeMm3);
  }
  assert.equal(new Set(volumes.values()).size, 5, 'each saved handle option must produce its own cap geometry');
});

test('neck parameters remain configurable and reject geometrically impossible pitches', async () => {
  runtime ??= await loadManifoldRuntime();
  const parts = buildThermoformNeck(runtime, accessory({ diametro: 12, paso: 2.4, largo: 12, asa: 'no', afuera: 4 }));
  try {
    const front = parts.find((part) => part.role === 'neck-front');
    const cap = parts.find((part) => part.role === 'neck-cap');
    assert.equal(front.metadata.majorDiameterMm, 12);
    assert.equal(front.metadata.pitchMm, 2.4);
    assert.equal(front.metadata.lengthMm, 12);
    assert.equal(front.metadata.outwardOffsetMm, 4);
    assert.equal(cap.metadata.handle, 'no');
    assert.ok(cap.metadata.capHeightMm > front.metadata.lengthMm);
  } finally { /* Meshes are plain typed arrays. */ }
  assert.throws(() => buildThermoformNeck(runtime, accessory({ paso: 0.8, cresta: 0.41, raiz: 0.4 })), /pitch/i);
});

test('neck fit preserves safe minimum running clearance and records legacy requested values', async () => {
  runtime ??= await loadManifoldRuntime();
  const parts = buildThermoformNeck(runtime, accessory({ juego: 0.05, techo: 0.5 }));
  const cap = parts.find((part) => part.role === 'neck-cap');
  assert.equal(cap.metadata.radialClearanceMm, 0.16);
  assert.equal(cap.metadata.requestedRadialClearanceMm, 0.05);
  assert.equal(cap.metadata.capRoofMm, 0.8);
  assert.equal(cap.metadata.requestedCapRoofMm, 0.5);
  assert.equal(cap.metadata.fitAssessment.status, 'ready');
});

test('documented default neck values stay aligned with the original PCP motor', () => {
  assert.deepEqual(THERMOFORM_NECK_DEFAULTS, {
    diametro: 10, paso: 2, hondo: 1, cresta: 0.4, raiz: 0.4,
    largo: 6, chaflan: 0.3, entrada: 0.6, juego: 0.3,
    pared: 1.7, masHonda: 1, techo: 0.8,
  });
});

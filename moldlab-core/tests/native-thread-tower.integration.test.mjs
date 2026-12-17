import test from 'node:test';
import assert from 'node:assert/strict';
import { loadManifoldRuntime } from '../src/geometry/manifold-runtime.mjs';
import { ACCESORIOS } from '../src/viewer/accessory-placement.mjs';
import { torreRosca } from '../src/hardware/accessory-edge-solids.mjs';
import { writeProfessional3MF } from '../src/export/professional-3mf.mjs';
import { placeMeshOnZ0, meshToBinaryStl } from '../src/export/stl-mesh.mjs';
import { inflateRawSync } from 'node:zlib';

let runtime;

function zipEntry(zipBytes, targetName) {
  const zip = Buffer.from(zipBytes);
  let eocd = -1;
  for (let offset = Math.max(0, zip.length - 65557); offset <= zip.length - 22; offset += 1) {
    if (zip.readUInt32LE(offset) === 0x06054b50) eocd = offset;
  }
  assert.ok(eocd >= 0, '3MF archive must include a ZIP central directory');
  const count = zip.readUInt16LE(eocd + 10);
  let cursor = zip.readUInt32LE(eocd + 16);
  for (let index = 0; index < count; index += 1) {
    const nameLength = zip.readUInt16LE(cursor + 28);
    const extraLength = zip.readUInt16LE(cursor + 30);
    const commentLength = zip.readUInt16LE(cursor + 32);
    const name = zip.toString('utf8', cursor + 46, cursor + 46 + nameLength);
    if (name === targetName) {
      const method = zip.readUInt16LE(cursor + 10);
      const size = zip.readUInt32LE(cursor + 20);
      const local = zip.readUInt32LE(cursor + 42);
      const localNameLength = zip.readUInt16LE(local + 26);
      const localExtraLength = zip.readUInt16LE(local + 28);
      const start = local + 30 + localNameLength + localExtraLength;
      const bytes = zip.subarray(start, start + size);
      if (method === 0) return Buffer.from(bytes);
      if (method === 8) return inflateRawSync(bytes);
      throw new Error(`Unsupported ZIP method ${method} for ${name}`);
    }
    cursor += 46 + nameLength + extraLength + commentLength;
  }
  throw new Error(`Missing 3MF entry ${targetName}`);
}

test('native M3 accessory tower contains a real right-hand female helix', async () => {
  runtime ??= await loadManifoldRuntime();
  const handles = [];
  const keep = (solid) => { handles.push(solid); return solid; };
  try {
    const center = [3.25, -2.5];
    const z0 = 1.2;
    const solid = torreRosca(runtime, keep, { tipo: 'rosca', c: center, def: ACCESORIOS.rosca }, z0);
    assert.equal(solid.status(), 'NoError');
    assert.ok(solid.volume() > 0);

    const mesh = solid.getMesh();
    const vertices = mesh.vertProperties;
    assert.ok(vertices.length >= 3 * 1000, 'threaded tower must export a detailed watertight mesh');

    const rootRadius = ACCESORIOS.rosca.interior;
    const majorRadius = rootRadius + 0.4;
    const pitchMm = 0.5;
    const zMin = z0 + 0.8;
    const zMax = z0 + ACCESORIOS.rosca.alto - 0.08;
    const samples = [];
    const slices = 60;

    // At each Z slice, take the innermost point on the thread-bearing wall.
    // Its angular position must advance by one full turn per 0.5 mm of height.
    for (let slice = 0; slice < slices; slice += 1) {
      const targetZ = zMin + (zMax - zMin) * (slice + 0.5) / slices;
      let best = null;
      for (let index = 0; index < vertices.length; index += 3) {
        const x = vertices[index] - center[0];
        const y = vertices[index + 1] - center[1];
        const z = vertices[index + 2];
        if (Math.abs(z - targetZ) > 0.055) continue;
        const radius = Math.hypot(x, y);
        if (radius < rootRadius * 0.92 || radius > majorRadius * 1.06) continue;
        if (!best || radius < best.radius) best = { z, radius, angle: Math.atan2(y, x) };
      }
      if (best) samples.push(best);
    }
    assert.ok(samples.length >= 50, `expected a continuous helical wall; got ${samples.length}/${slices} slices`);

    const unwrapped = [];
    for (const sample of samples) {
      let angle = sample.angle;
      if (unwrapped.length) {
        const previous = unwrapped[unwrapped.length - 1].angle;
        while (angle - previous > Math.PI) angle -= 2 * Math.PI;
        while (angle - previous < -Math.PI) angle += 2 * Math.PI;
      }
      unwrapped.push({ z: sample.z, angle });
    }

    const meanZ = unwrapped.reduce((sum, item) => sum + item.z, 0) / unwrapped.length;
    const meanAngle = unwrapped.reduce((sum, item) => sum + item.angle, 0) / unwrapped.length;
    let covariance = 0, varianceZ = 0, varianceAngle = 0;
    for (const item of unwrapped) {
      const dz = item.z - meanZ;
      const da = item.angle - meanAngle;
      covariance += dz * da;
      varianceZ += dz * dz;
      varianceAngle += da * da;
    }
    const slope = covariance / varianceZ;
    const correlation = covariance / Math.sqrt(varianceZ * varianceAngle);
    const expectedSlope = (2 * Math.PI) / pitchMm;

    assert.ok(correlation > 0.995, `thread must trace a continuous helix, correlation=${correlation}`);
    assert.ok(slope > 0, `thread must be right-handed, angular slope=${slope}`);
    assert.ok(Math.abs(slope - expectedSlope) < expectedSlope * 0.03,
      `M3x0.5 helix must advance one turn per 0.5 mm; expected ${expectedSlope}, got ${slope}`);

    const meshForExport = {
      vert: Float32Array.from(vertices),
      tri: Uint32Array.from(mesh.triVerts),
    };
    const exported3mf = writeProfessional3MF([{ name: 'Rosca hembra M3x0,5', color: '#8A633F', mesh: placeMeshOnZ0(meshForExport) }], {
      title: 'PCP native M3 female thread regression', bed: 270, targetSlicer: 'orca',
    });
    const rootModel = zipEntry(exported3mf, '3D/3dmodel.model').toString('utf8');
    const externalModelPath = rootModel.match(/\bp:path="([^"]+)"/)?.[1];
    assert.ok(externalModelPath, 'the printable mesh is referenced from the Core-owned external model');
    const meshXml = zipEntry(exported3mf, externalModelPath.replace(/^\//, '')).toString('utf8');
    assert.equal([...meshXml.matchAll(/<vertex\s/g)].length, vertices.length / 3,
      '3MF export preserves every vertex of the threaded tower');
    assert.equal([...meshXml.matchAll(/<triangle\s/g)].length, mesh.triVerts.length / 3,
      '3MF export preserves every triangle of the threaded tower');
    const stl = meshToBinaryStl(placeMeshOnZ0(meshForExport), 'Rosca hembra M3x0,5');
    assert.equal(stl.length, 84 + (mesh.triVerts.length / 3) * 50,
      'STL export preserves the full helical mesh instead of regenerating a smooth hole');
  } finally {
    for (let index = handles.length - 1; index >= 0; index -= 1) {
      try { handles[index]?.delete?.(); } catch { /* best effort cleanup */ }
    }
  }
});

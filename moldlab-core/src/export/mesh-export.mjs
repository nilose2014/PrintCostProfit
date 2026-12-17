/** Convert Manifold solids to portable binary STL data. */

function readMesh(solid) {
  if (!solid || typeof solid.getMesh !== 'function') throw new TypeError('A Manifold solid is required.');
  const mesh = solid.getMesh();
  const stride = Number(mesh.numProp ?? 3);
  if (stride < 3 || mesh.triVerts.length % 3 !== 0) throw new Error('Manifold returned an invalid triangle mesh.');
  const vertices = [];
  for (let i = 0; i < mesh.vertProperties.length; i += stride) {
    vertices.push([mesh.vertProperties[i], mesh.vertProperties[i + 1], mesh.vertProperties[i + 2]]);
  }
  const triangles = [];
  let discardedDegenerateTriangles = 0;
  for (let i = 0; i < mesh.triVerts.length; i += 3) {
    const ia = mesh.triVerts[i]; const ib = mesh.triVerts[i + 1]; const ic = mesh.triVerts[i + 2];
    if (ia === ib || ib === ic || ia === ic) { discardedDegenerateTriangles += 1; continue; }
    const a = vertices[ia]; const b = vertices[ib]; const c = vertices[ic];
    const ux = b[0] - a[0]; const uy = b[1] - a[1]; const uz = b[2] - a[2];
    const vx = c[0] - a[0]; const vy = c[1] - a[1]; const vz = c[2] - a[2];
    const nx = uy * vz - uz * vy; const ny = uz * vx - ux * vz; const nz = ux * vy - uy * vx;
    if (nx * nx + ny * ny + nz * nz <= 1e-24) { discardedDegenerateTriangles += 1; continue; }
    triangles.push(ia, ib, ic);
  }
  return { vertices, triangles: Uint32Array.from(triangles), discardedDegenerateTriangles };
}

function normalOf(a, b, c) {
  const ux = b[0] - a[0]; const uy = b[1] - a[1]; const uz = b[2] - a[2];
  const vx = c[0] - a[0]; const vy = c[1] - a[1]; const vz = c[2] - a[2];
  const nx = uy * vz - uz * vy; const ny = uz * vx - ux * vz; const nz = ux * vy - uy * vx;
  const length = Math.hypot(nx, ny, nz) || 1;
  return [nx / length, ny / length, nz / length];
}

export function exportBinaryStl(solid, { header = 'PCP MoldLab independent engine' } = {}) {
  const { vertices, triangles } = readMesh(solid);
  const triangleCount = triangles.length / 3;
  const output = Buffer.alloc(84 + triangleCount * 50);
  output.write(String(header).slice(0, 80), 0, 'ascii');
  output.writeUInt32LE(triangleCount, 80);
  let offset = 84;
  for (let i = 0; i < triangles.length; i += 3) {
    const a = vertices[triangles[i]]; const b = vertices[triangles[i + 1]]; const c = vertices[triangles[i + 2]];
    const normal = normalOf(a, b, c);
    for (const value of [...normal, ...a, ...b, ...c]) { output.writeFloatLE(value, offset); offset += 4; }
    output.writeUInt16LE(0, offset); offset += 2;
  }
  return output;
}

function inspectTopology(triangles) {
  const edges = new Map();
  for (let i = 0; i < triangles.length; i += 3) {
    const a = triangles[i]; const b = triangles[i + 1]; const c = triangles[i + 2];
    for (const [u, v] of [[a, b], [b, c], [c, a]]) {
      const key = u < v ? `${u}:${v}` : `${v}:${u}`;
      edges.set(key, (edges.get(key) ?? 0) + 1);
    }
  }
  let boundaryEdges = 0; let nonManifoldEdges = 0;
  for (const count of edges.values()) {
    if (count === 1) boundaryEdges += 1;
    else if (count !== 2) nonManifoldEdges += 1;
  }
  return { edgeCount: edges.size, boundaryEdges, nonManifoldEdges, watertight: boundaryEdges === 0 && nonManifoldEdges === 0 };
}

export function inspectMesh(solid) {
  const { vertices, triangles, discardedDegenerateTriangles } = readMesh(solid);
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (const point of vertices) for (let axis = 0; axis < 3; axis += 1) {
    min[axis] = Math.min(min[axis], point[axis]);
    max[axis] = Math.max(max[axis], point[axis]);
  }
  if (!vertices.length) throw new RangeError('The Manifold mesh contains no vertices.');
  return { vertices: vertices.length, triangles: triangles.length / 3, discardedDegenerateTriangles, ...inspectTopology(triangles), boundsMm: { min, max } };
}

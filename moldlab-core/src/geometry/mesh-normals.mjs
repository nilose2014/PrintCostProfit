/** Build area-weighted vertex normals in a worker before 3D preview meshes reach the UI thread. */
export function calculateVertexNormals(vertices, triangles) {
  if (!(vertices instanceof Float32Array) || !(triangles instanceof Uint32Array)) throw new TypeError('Expected Float32Array vertices and Uint32Array triangles.');
  if (vertices.length % 3 || triangles.length % 3) throw new RangeError('Mesh buffers must contain complete vertices and triangles.');
  const normals = new Float32Array(vertices.length);
  for (let i = 0; i < triangles.length; i += 3) {
    const a = triangles[i] * 3, b = triangles[i + 1] * 3, c = triangles[i + 2] * 3;
    if (a + 2 >= vertices.length || b + 2 >= vertices.length || c + 2 >= vertices.length) throw new RangeError('Triangle index is outside the vertex buffer.');
    const abx = vertices[b] - vertices[a], aby = vertices[b + 1] - vertices[a + 1], abz = vertices[b + 2] - vertices[a + 2];
    const acx = vertices[c] - vertices[a], acy = vertices[c + 1] - vertices[a + 1], acz = vertices[c + 2] - vertices[a + 2];
    const nx = aby * acz - abz * acy, ny = abz * acx - abx * acz, nz = abx * acy - aby * acx;
    for (const v of [a, b, c]) { normals[v] += nx; normals[v + 1] += ny; normals[v + 2] += nz; }
  }
  for (let i = 0; i < normals.length; i += 3) {
    const length = Math.hypot(normals[i], normals[i + 1], normals[i + 2]);
    if (length > 1e-12) { normals[i] /= length; normals[i + 1] /= length; normals[i + 2] /= length; }
    else { normals[i] = 0; normals[i + 1] = 0; normals[i + 2] = 1; }
  }
  return normals;
}

// Converts visible top faces and exposed boundary walls into typed triangle meshes.

function unitNormal(value, fallback = [0, 0, 1]) {
  const source = Array.isArray(value) || ArrayBuffer.isView(value) ? value : fallback;
  let x = Number(source[0]);
  let y = Number(source[1]);
  let z = Number(source[2]);
  if (![x, y, z].every(Number.isFinite)) [x, y, z] = fallback;
  const length = Math.hypot(x, y, z);
  if (!(length > 1e-10)) [x, y, z] = fallback;
  else { x /= length; y /= length; z /= length; }
  return [x, y, z];
}

export class ThermoformSkinMeshWriter {
  constructor(wasm, colors) {
    this.wasm = wasm;
    this.buffers = new Map([...colors].map((color) => [color, { v: [], n: [], i: [] }]));
  }

  _buffer(color) {
    let buffer = this.buffers.get(color);
    if (!buffer) this.buffers.set(color, (buffer = { v: [], n: [], i: [] }));
    return buffer;
  }

  addTop(color, rings, z, normalAt) {
    if (!Array.isArray(rings) || rings.length === 0 || !Number.isFinite(z)) return;
    const buffer = this._buffer(color);
    const firstVertex = buffer.v.length / 3;
    let vertexCount = 0;

    for (const ring of rings) {
      for (const point of ring) {
        if (!point || !Number.isFinite(point[0]) || !Number.isFinite(point[1])) {
          throw new TypeError('La piel contiene un vértice 2D no finito.');
        }
        buffer.v.push(point[0], point[1], z);
        const supplied = typeof normalAt === 'function' ? normalAt(point) : [0, 0, 1];
        buffer.n.push(...unitNormal(supplied));
        vertexCount += 1;
      }
    }
    if (!vertexCount) return;

    const triangles = this.wasm.triangulate(rings, 1e-6);
    for (const triangle of triangles) {
      if (!triangle || triangle.length < 3) continue;
      const [a, b, c] = triangle;
      if (![a, b, c].every((index) => Number.isInteger(index) && index >= 0 && index < vertexCount)) continue;
      buffer.i.push(firstVertex + a, firstVertex + b, firstVertex + c);
    }
  }

  addWall(edge, z0, z1, inward, upperA, upperB, cornerNormal) {
    const height = z1 - z0;
    if (!(height > 1e-9)) return;
    const buffer = this._buffer(edge.color);
    const firstVertex = buffer.v.length / 3;
    const sign = inward ? -1 : 1;
    const fallback = (plane) => [sign * plane[0], sign * plane[1], 0];
    const wallNormal = (section, plane) => unitNormal(cornerNormal(section, height, plane, inward) || fallback(plane), fallback(plane));

    if (inward) {
      buffer.v.push(
        edge.b[0], edge.b[1], -z1,
        edge.a[0], edge.a[1], -z1,
        edge.a[0], edge.a[1], -z0,
        edge.b[0], edge.b[1], -z0,
      );
      buffer.n.push(
        ...wallNormal(upperB, edge.planeB),
        ...wallNormal(upperA, edge.planeA),
        ...wallNormal(edge.lowerA, edge.planeA),
        ...wallNormal(edge.lowerB, edge.planeB),
      );
    } else {
      buffer.v.push(
        edge.a[0], edge.a[1], z0,
        edge.b[0], edge.b[1], z0,
        edge.b[0], edge.b[1], z1,
        edge.a[0], edge.a[1], z1,
      );
      buffer.n.push(
        ...wallNormal(edge.lowerA, edge.planeA),
        ...wallNormal(edge.lowerB, edge.planeB),
        ...wallNormal(upperB, edge.planeB),
        ...wallNormal(upperA, edge.planeA),
      );
    }
    buffer.i.push(firstVertex, firstVertex + 1, firstVertex + 2, firstVertex, firstVertex + 2, firstVertex + 3);
  }

  buildMeshes() {
    const meshes = [];
    for (const [color, buffer] of this.buffers) {
      if (!buffer.i.length) continue;
      meshes.push({
        color,
        malla: {
          vert: Float32Array.from(buffer.v),
          tri: Uint32Array.from(buffer.i),
          norm: Float32Array.from(buffer.n),
        },
      });
    }
    return meshes;
  }
}

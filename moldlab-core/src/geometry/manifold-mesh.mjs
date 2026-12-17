/**
 * Stable Manifold-to-preview mesh conversion and affine transforms used by
 * MoldLab's native thermoform production routes. Manifold objects remain owned
 * by the caller; this module only reads their mesh buffers.
 */
import { calculateVertexNormals } from './mesh-normals.mjs';

export function manifoldSolidToTriangleMesh(solid) {
  if (!solid || typeof solid.getMesh !== 'function') {
    throw new TypeError('Expected a Manifold solid exposing getMesh().');
  }
  const mesh = solid.getMesh();
  const properties = mesh?.vertProperties;
  const numProp = Number(mesh?.numProp);
  const triangles = mesh?.triVerts;
  if (!(properties instanceof Float32Array || properties instanceof Float64Array)
    || !Number.isInteger(numProp) || numProp < 3 || properties.length % numProp !== 0
    || !triangles || typeof triangles.length !== 'number' || triangles.length % 3 !== 0) {
    throw new TypeError('Manifold returned an invalid triangle mesh buffer.');
  }
  const count = properties.length / numProp;
  const vert = new Float32Array(count * 3);
  for (let index = 0; index < count; index += 1) {
    vert[index * 3] = properties[index * numProp];
    vert[index * 3 + 1] = properties[index * numProp + 1];
    vert[index * 3 + 2] = properties[index * numProp + 2];
  }
  const tri = Uint32Array.from(triangles);
  return { vert, tri, norm: calculateVertexNormals(vert, tri) };
}

/** Extrude one Manifold CrossSection and convert its solid to the viewer mesh contract. */
export function extrudeCrossSectionToTriangleMesh(arena, section, z0, z1, { slices = 1, topScale = 1 } = {}) {
  const height = Number(z1) - Number(z0);
  if (!(height > 0.03) || !section || section.isEmpty() || section.area() < 0.01) return null;
  const solid = arena.keep(section.extrude(height, slices, 0, [topScale, topScale]).translate([0, 0, z0]));
  if (solid.status() !== 'NoError' || solid.isEmpty()) return null;
  const mesh = manifoldSolidToTriangleMesh(solid);
  if (!mesh.vert.length || !mesh.tri.length) return null;
  return mesh;
}

/** Reflect a mesh using the manufacturing pull/fold direction and preserve outward normals.
 * The accessory placement contract supplies `axis.t` as the in-plane reflection
 * direction (normal to the fold line), not as the fold-line tangent itself.
 */
export function reflectTriangleMesh(mesh, axis) {
  if (!(mesh?.vert instanceof Float32Array) || !(mesh?.tri instanceof Uint32Array)
    || mesh.vert.length % 3 || mesh.tri.length % 3
    || !Array.isArray(axis?.p) || !Array.isArray(axis?.t)
    || axis.p.length < 2 || axis.t.length < 2
    || !axis.p.slice(0, 2).every((value) => Number.isFinite(Number(value)))
    || !axis.t.slice(0, 2).every((value) => Number.isFinite(Number(value)))) {
    throw new TypeError('Expected a valid triangle mesh and a 2D reflection axis.');
  }
  const [rawTx, rawTy] = axis.t.map(Number), [px, py] = axis.p.map(Number);
  const tangentLength = Math.hypot(rawTx, rawTy);
  if (!(tangentLength > 1e-8)) throw new TypeError('The reflection axis direction must be non-zero.');
  const tx = rawTx / tangentLength, ty = rawTy / tangentLength;
  const vert = new Float32Array(mesh.vert.length), tri = new Uint32Array(mesh.tri.length);
  for (let index = 0; index < mesh.vert.length; index += 3) {
    const x = mesh.vert[index] - px, y = mesh.vert[index + 1] - py;
    const distance = 2 * (x * tx + y * ty);
    vert[index] = x - distance * tx + px;
    vert[index + 1] = y - distance * ty + py;
    vert[index + 2] = mesh.vert[index + 2];
  }
  for (let index = 0; index < mesh.tri.length; index += 3) {
    tri[index] = mesh.tri[index];
    tri[index + 1] = mesh.tri[index + 2];
    tri[index + 2] = mesh.tri[index + 1];
  }
  return { vert, tri, norm: calculateVertexNormals(vert, tri) };
}

export function triangleMeshBounds(mesh, { strict = false } = {}) {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  const vertices = mesh?.vert;
  if (!(vertices instanceof Float32Array) || vertices.length % 3 !== 0) {
    if (strict) throw new TypeError('Expected a Float32Array containing XYZ mesh positions.');
    return { min, max };
  }
  for (let index = 0; index < vertices.length; index += 3) {
    const point = [vertices[index], vertices[index + 1], vertices[index + 2]];
    if (!point.every(Number.isFinite)) {
      if (strict) throw new TypeError(`Mesh vertex ${index / 3} contains non-finite coordinates.`);
      continue;
    }
    for (let axis = 0; axis < 3; axis += 1) {
      min[axis] = Math.min(min[axis], point[axis]);
      max[axis] = Math.max(max[axis], point[axis]);
    }
  }
  return { min, max };
}

export function triangleMeshVerticalBounds(mesh) {
  const vertices = mesh?.vert;
  let minZ = Infinity, maxZ = -Infinity;
  if (!(vertices instanceof Float32Array) || vertices.length % 3 !== 0) return { minZ, maxZ };
  for (let index = 2; index < vertices.length; index += 3) {
    minZ = Math.min(minZ, vertices[index]);
    maxZ = Math.max(maxZ, vertices[index]);
  }
  return { minZ, maxZ };
}

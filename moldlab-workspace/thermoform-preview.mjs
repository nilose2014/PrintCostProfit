import { reflectTriangleMesh } from '../moldlab-core/src/geometry/manifold-mesh.mjs?build=2.1.0';
import { cross3Into } from '../moldlab-core/src/geometry/vector3.mjs?build=2.1.0';
/**
 * Compact, colour-grouped mesh buffers used only by the interactive canvas preview.
 * Manufacturing Manifold solids are never merged or altered by this module.
 */
export function compactThermoformPreviewObjects(pieces, palette) {
  const groups = new Map();
  for (const piece of pieces || []) {
    const colorIndex = Number(piece?.color);
    const color = palette?.[Number.isInteger(colorIndex) ? colorIndex : -1]?.color || '#AAB4BE';
    const mesh = piece?.malla;
    if (!(mesh?.vert instanceof Float32Array) || !(mesh?.tri instanceof Uint32Array)
      || mesh.vert.length % 3 || mesh.tri.length % 3 || !mesh.vert.length || !mesh.tri.length) continue;
    let group = groups.get(color);
    if (!group) {
      group = { color, vertexLength: 0, triangleLength: 0, vertexCount: 0, pieces: [] };
      groups.set(color, group);
    }
    group.pieces.push(mesh);
    group.vertexLength += mesh.vert.length;
    group.triangleLength += mesh.tri.length;
    group.vertexCount += mesh.vert.length / 3;
  }

  const objects = [];
  for (const group of groups.values()) {
    const vert = new Float32Array(group.vertexLength);
    const tri = new Uint32Array(group.triangleLength);
    const norm = new Float32Array(group.vertexLength);
    let vertexOffset = 0;
    let vertexBase = 0;
    let triangleOffset = 0;
    for (const mesh of group.pieces) {
      vert.set(mesh.vert, vertexOffset);
      const sourceNormals = mesh.norm instanceof Float32Array && mesh.norm.length === mesh.vert.length
        ? mesh.norm
        : calculatePreviewVertexNormals(mesh.vert, mesh.tri);
      norm.set(sourceNormals, vertexOffset);
      for (let index = 0; index < mesh.tri.length; index += 1) {
        const sourceIndex = mesh.tri[index];
        if (sourceIndex >= mesh.vert.length / 3) {
          throw new RangeError('La malla de vista previa contiene un índice de triángulo fuera de rango.');
        }
        tri[triangleOffset + index] = sourceIndex + vertexBase;
      }
      vertexOffset += mesh.vert.length;
      vertexBase += mesh.vert.length / 3;
      triangleOffset += mesh.tri.length;
    }
    objects.push({ mesh: { vert, tri, norm }, color: group.color });
  }
  return objects;
}

/**
 * The resting preview always draws the complete surface. Sampling every Nth
 * triangle creates disconnected spikes and holes, so a triangle budget is
 * allowed only while the pointer is actively moving the camera.
 */
export function previewTriangleStep(totalTriangles, budget, interactive = false) {
  if (!interactive) return 1;
  const total = Math.max(0, Math.floor(Number(totalTriangles) || 0));
  const limit = Math.max(1, Math.floor(Number(budget) || 1));
  return total > 0 ? Math.max(1, Math.ceil(total / limit)) : 1;
}

function calculatePreviewVertexNormals(vert, tri) {
  const normals = new Float32Array(vert.length);
  const faceNormal = new Float64Array(3);
  for (let index = 0; index < tri.length; index += 3) {
    const a = tri[index], b = tri[index + 1], c = tri[index + 2];
    const ax = vert[a * 3], ay = vert[a * 3 + 1], az = vert[a * 3 + 2];
    const ux = vert[b * 3] - ax, uy = vert[b * 3 + 1] - ay, uz = vert[b * 3 + 2] - az;
    const vx = vert[c * 3] - ax, vy = vert[c * 3 + 1] - ay, vz = vert[c * 3 + 2] - az;
    cross3Into(faceNormal, 0, ux, uy, uz, vx, vy, vz);
    const nx = faceNormal[0], ny = faceNormal[1], nz = faceNormal[2];
    for (const vertex of [a, b, c]) {
      normals[vertex * 3] += nx;
      normals[vertex * 3 + 1] += ny;
      normals[vertex * 3 + 2] += nz;
    }
  }
  for (let index = 0; index < normals.length; index += 3) {
    const length = Math.hypot(normals[index], normals[index + 1], normals[index + 2]) || 1;
    normals[index] /= length;
    normals[index + 1] /= length;
    normals[index + 2] /= length;
  }
  return normals;
}

function xBounds(pieces) {
  let min = Infinity, max = -Infinity;
  for (const piece of pieces || []) {
    const vertices = piece?.malla?.vert;
    if (!(vertices instanceof Float32Array)) continue;
    for (let index = 0; index < vertices.length; index += 3) {
      min = Math.min(min, vertices[index]);
      max = Math.max(max, vertices[index]);
    }
  }
  return Number.isFinite(min) && Number.isFinite(max) ? { min, max, centre: (min + max) / 2, width: max - min } : null;
}

/**
 * Builds a side-by-side inspection view of the two independently printable
 * laminate faces. It only offsets cloned preview buffers; source/export meshes
 * and the manufacturing project are never modified.
 */
export function getTwoSidedThermoformPreviewOffsets(frontPieces, rearPieces) {
  const frontBounds = xBounds(frontPieces);
  const rearBounds = xBounds(rearPieces);
  if (!frontBounds || !rearBounds) return { frontOffset: 0, rearOffset: 0, gap: 0 };
  const halfSpan = Math.max(frontBounds.width, rearBounds.width) / 2;
  const gap = Math.max(8, halfSpan * 0.2);
  const targetFrontCentre = -(halfSpan + gap / 2);
  const targetRearCentre = halfSpan + gap / 2;
  return {
    frontOffset: targetFrontCentre - frontBounds.centre,
    rearOffset: targetRearCentre - rearBounds.centre,
    gap,
  };
}

/**
 * Create a read-only rear-face preview while the real rear laminate is deferred.
 * Manufacturing solids remain owned by the worker; this only reflects copied
 * preview buffers across the real hinge axis so the lower/rear hardware is
 * visible before the final moulds are manufactured.
 */
export function createMirroredThermoformPreviewPieces(frontPieces, axis) {
  if (!Array.isArray(axis?.p) || !Array.isArray(axis?.t)
    || axis.p.length < 2 || axis.t.length < 2
    || !axis.p.slice(0, 2).every((value) => Number.isFinite(Number(value)))
    || !axis.t.slice(0, 2).every((value) => Number.isFinite(Number(value)))) return [];
  const tangentLength = Math.hypot(Number(axis.t[0]), Number(axis.t[1]));
  if (!(tangentLength > 1e-8)) return [];
  const reflectionAxis = {
    p: axis.p.slice(0, 2).map(Number),
    t: axis.t.slice(0, 2).map((value) => Number(value) / tangentLength),
  };
  const output = [];
  for (const [index, piece] of (frontPieces || []).entries()) {
    if (!piece || piece.herraje === true) continue;
    const source = piece.malla;
    if (!(source?.vert instanceof Float32Array) || !(source?.tri instanceof Uint32Array)
      || !source.vert.length || !source.tri.length || source.vert.length % 3 || source.tri.length % 3) continue;
    output.push({
      ...piece,
      id: `${piece.id ?? piece.nombre ?? `formed-${index + 1}`}-rear-preview`,
      nombre: `${piece.nombre ?? piece.id ?? `Pieza ${index + 1}`} · posterior`,
      side: 'rear',
      malla: reflectTriangleMesh(source, reflectionAxis),
    });
  }
  return output;
}

export function createTwoSidedThermoformPreviewObjects(frontPieces, rearPieces, palette) {
  const { frontOffset, rearOffset } = getTwoSidedThermoformPreviewOffsets(frontPieces, rearPieces);
  if (!frontOffset && !rearOffset) return compactThermoformPreviewObjects(frontPieces || [], palette || []);
  const shifted = [];
  for (const [pieces, offset] of [[frontPieces, frontOffset], [rearPieces, rearOffset]]) {
    for (const piece of pieces || []) {
      const source = piece?.malla;
      if (!(source?.vert instanceof Float32Array)) continue;
      const vert = source.vert.slice();
      for (let index = 0; index < vert.length; index += 3) vert[index] += offset;
      shifted.push({ ...piece, malla: { ...source, vert } });
    }
  }
  return compactThermoformPreviewObjects(shifted, palette || []);
}


/**
 * Interactive assembly view: ordinary laminate meshes remain colour-compacted,
 * while each hardware accessory stays as its own mesh so it can be moved live.
 */
export function createInteractiveTwoSidedThermoformPreviewObjects(frontPieces, rearPieces, palette) {
  const front = frontPieces || [];
  const rear = rearPieces || [];
  const { frontOffset, rearOffset } = getTwoSidedThermoformPreviewOffsets(front, rear);
  const nonHardwareFront = front.filter((piece) => piece?.herraje !== true);
  const nonHardwareRear = rear.filter((piece) => piece?.herraje !== true);
  const shiftedLaminate = [];
  for (const [pieces, offset] of [[nonHardwareFront, frontOffset], [nonHardwareRear, rearOffset]]) {
    for (const piece of pieces) {
      const source = piece?.malla;
      if (!(source?.vert instanceof Float32Array)) continue;
      const vert = source.vert.slice();
      for (let index = 0; index < vert.length; index += 3) vert[index] += offset;
      shiftedLaminate.push({ ...piece, malla: { ...source, vert } });
    }
  }
  const objects = compactThermoformPreviewObjects(shiftedLaminate, palette || []);
  for (const [pieces, offset, side] of [[front, frontOffset, 'front'], [rear, rearOffset, 'rear']]) {
    for (const piece of pieces) {
      if (piece?.herraje !== true || piece.accessoryIndex === undefined || piece.accessoryIndex === null || piece.accessoryIndex === '' || !Number.isInteger(Number(piece.accessoryIndex))) continue;
      const source = piece.malla;
      if (!(source?.vert instanceof Float32Array) || !(source?.tri instanceof Uint32Array)
        || source.vert.length % 3 || source.tri.length % 3 || !source.vert.length || !source.tri.length) continue;
      const vert = source.vert.slice();
      for (let index = 0; index < vert.length; index += 3) vert[index] += offset;
      const norm = source.norm instanceof Float32Array && source.norm.length === vert.length
        ? source.norm.slice() : calculatePreviewVertexNormals(vert, source.tri);
      const colorIndex = Number(piece.color);
      const color = palette?.[Number.isInteger(colorIndex) ? colorIndex : -1]?.color || '#AAB4BE';
      objects.push({
        mesh: { vert, tri: source.tri.slice(), norm }, color,
        accessoryIndex: Number(piece.accessoryIndex), accessorySide: side,
        accessoryRole: piece.accessoryRole || '', accessoryType: piece.accessoryType || '',
        hardwarePreview: true,
      });
    }
  }
  return objects;
}

export function countPreviewTriangles(objects) {
  return (objects || []).reduce((total, object) => total + Math.floor((object?.mesh?.tri?.length || 0) / 3), 0);
}

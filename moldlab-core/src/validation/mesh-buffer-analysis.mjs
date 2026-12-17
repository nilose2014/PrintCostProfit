/**
 * Shared, non-mutating mesh-buffer analysis for MoldLab validation/export.
 * All coordinates are millimetres. This module does not repair or reorder
 * topology: reports describe exactly the buffers supplied by the caller.
 */

export const DEFAULT_3MF_COORDINATE_PRECISION_MM = 0.0001;
export const DEFAULT_MAX_MESH_ISSUES = 20;

function isArrayLike(value) {
  return value !== null && value !== undefined
    && Number.isSafeInteger(value.length) && value.length >= 0;
}

function serialiseCoordinate(value, precisionMm) {
  const rounded = Math.round(Number(value) / precisionMm) * precisionMm;
  return Object.is(rounded, -0) ? 0 : rounded;
}

export function meshBounds(vertices, stride = 3) {
  if (!isArrayLike(vertices) || !Number.isInteger(stride) || stride < 3 || vertices.length % stride !== 0) return null;
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (let index = 0; index < vertices.length; index += stride) {
    for (let axis = 0; axis < 3; axis += 1) {
      const value = Number(vertices[index + axis]);
      if (!Number.isFinite(value)) return null;
      min[axis] = Math.min(min[axis], value);
      max[axis] = Math.max(max[axis], value);
    }
  }
  if (!min.every(Number.isFinite) || !max.every(Number.isFinite)) return null;
  return { min, max };
}

export function dimensionsFromBounds(bounds) {
  if (!bounds?.min || !bounds?.max || bounds.min.length < 3 || bounds.max.length < 3) return null;
  const dimensions = [0, 1, 2].map((axis) => Number(bounds.max[axis]) - Number(bounds.min[axis]));
  return dimensions.every(Number.isFinite) ? dimensions : null;
}

export function boundsFromManifoldSolid(solid) {
  if (!solid || typeof solid.boundingBox !== 'function') throw new TypeError('Se necesita un sólido Manifold para calcular sus límites.');
  const source = solid.boundingBox();
  const min = Array.from(source?.min ?? [], Number);
  const max = Array.from(source?.max ?? [], Number);
  if (min.length < 3 || max.length < 3 || !min.slice(0, 3).every(Number.isFinite) || !max.slice(0, 3).every(Number.isFinite)) {
    throw new TypeError('Manifold devolvió una caja delimitadora inválida.');
  }
  return { min: min.slice(0, 3), max: max.slice(0, 3) };
}

export function positiveAabbOverlap(a, b, epsilon = 1e-4) {
  if (!a?.min || !a?.max || !b?.min || !b?.max) return false;
  const eps = Number.isFinite(Number(epsilon)) && Number(epsilon) >= 0 ? Number(epsilon) : 1e-4;
  return [0, 1, 2].every((axis) => {
    const overlap = Math.min(Number(a.max[axis]), Number(b.max[axis]))
      - Math.max(Number(a.min[axis]), Number(b.min[axis]));
    return Number.isFinite(overlap) && overlap > eps;
  });
}

/**
 * Convert a native Manifold mesh to the XYZ/triangle buffers used by the 3MF
 * writer. Properties after XYZ (if any) are intentionally omitted.
 */
export function meshPayloadFromManifoldSolid(solid) {
  if (!solid || typeof solid.getMesh !== 'function') throw new TypeError('Se necesita un sólido Manifold con getMesh().');
  const source = solid.getMesh();
  const stride = Number(source?.numProp ?? 3);
  const sourceVertices = source?.vertProperties;
  const sourceTriangles = source?.triVerts;
  if (!isArrayLike(sourceVertices) || !isArrayLike(sourceTriangles)
    || !Number.isInteger(stride) || stride < 3 || sourceVertices.length % stride !== 0
    || sourceTriangles.length % 3 !== 0) {
    throw new TypeError('Manifold devolvió buffers de malla inválidos.');
  }
  const vertexCount = sourceVertices.length / stride;
  const vert = new Float32Array(vertexCount * 3);
  for (let vertex = 0; vertex < vertexCount; vertex += 1) {
    for (let axis = 0; axis < 3; axis += 1) {
      const value = Number(sourceVertices[vertex * stride + axis]);
      if (!Number.isFinite(value)) throw new TypeError(`Manifold devolvió una coordenada no finita (${vertex}, ${axis}).`);
      vert[vertex * 3 + axis] = value;
      if (!Number.isFinite(vert[vertex * 3 + axis])) {
        throw new RangeError(`La coordenada (${vertex}, ${axis}) excede el rango Float32 usado por el exportador 3MF.`);
      }
    }
  }
  const tri = new Uint32Array(sourceTriangles.length);
  for (let index = 0; index < sourceTriangles.length; index += 1) {
    const value = Number(sourceTriangles[index]);
    if (!Number.isInteger(value) || value < 0 || value >= vertexCount) {
      throw new RangeError(`Manifold devolvió un índice de triángulo inválido en ${index}.`);
    }
    tri[index] = value;
  }
  return { vert, tri };
}

/**
 * Inspect triangle buffers using the coordinate precision of PCP's 3MF writer.
 * The result is a pure report; input arrays are never modified.
 */
export function analyzeMeshPayload(mesh, {
  precisionMm = DEFAULT_3MF_COORDINATE_PRECISION_MM,
  maxIssues = DEFAULT_MAX_MESH_ISSUES,
  minTriangleAreaSquared = 1e-18,
} = {}) {
  const vertices = mesh?.vert;
  const triangles = mesh?.tri;
  const issues = [];
  const limit = Number.isSafeInteger(maxIssues) && maxIssues > 0 ? maxIssues : DEFAULT_MAX_MESH_ISSUES;
  const precision = Number(precisionMm);
  const areaThreshold = Number(minTriangleAreaSquared);
  if (!isArrayLike(vertices) || !isArrayLike(triangles)) {
    return { ok: false, vertexCount: 0, triangleCount: 0, exactDegenerateTriangles: 0, degenerateAt3mfPrecision: 0, boundsMm: null, issues: [{ code: 'missing-buffers' }] };
  }
  if (vertices.length < 9 || vertices.length % 3 !== 0 || triangles.length < 3 || triangles.length % 3 !== 0) {
    issues.push({ code: 'invalid-buffer-lengths', vertexValues: vertices.length, triangleValues: triangles.length });
  }
  if (!Number.isFinite(precision) || precision <= 0 || !Number.isFinite(areaThreshold) || areaThreshold < 0) {
    throw new RangeError('La precisión y el umbral de área deben ser finitos y positivos.');
  }

  const vertexCount = Math.floor(vertices.length / 3);
  const bounds = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
  for (let index = 0; index < vertices.length; index += 1) {
    const value = Number(vertices[index]);
    if (!Number.isFinite(value)) {
      if (issues.length < limit) issues.push({ code: 'non-finite-vertex', index, value: String(vertices[index]) });
      continue;
    }
    const axis = index % 3;
    bounds.min[axis] = Math.min(bounds.min[axis], value);
    bounds.max[axis] = Math.max(bounds.max[axis], value);
  }

  let exactDegenerateTriangles = 0;
  let degenerateAt3mfPrecision = 0;
  for (let index = 0; index + 2 < triangles.length; index += 3) {
    const a = Number(triangles[index]);
    const b = Number(triangles[index + 1]);
    const c = Number(triangles[index + 2]);
    if (![a, b, c].every((value) => Number.isInteger(value) && value >= 0 && value < vertexCount)) {
      if (issues.length < limit) issues.push({ code: 'triangle-index-out-of-range', triangle: index / 3, indices: [a, b, c] });
      continue;
    }
    if (a === b || b === c || a === c) {
      exactDegenerateTriangles += 1;
      degenerateAt3mfPrecision += 1;
      continue;
    }
    const point = (vertex) => [0, 1, 2].map((axis) => serialiseCoordinate(vertices[vertex * 3 + axis], precision));
    const pa = point(a), pb = point(b), pc = point(c);
    const ux = pb[0] - pa[0], uy = pb[1] - pa[1], uz = pb[2] - pa[2];
    const vx = pc[0] - pa[0], vy = pc[1] - pa[1], vz = pc[2] - pa[2];
    const crossX = uy * vz - uz * vy;
    const crossY = uz * vx - ux * vz;
    const crossZ = ux * vy - uy * vx;
    const areaSquared = crossX * crossX + crossY * crossY + crossZ * crossZ;
    if (areaSquared <= areaThreshold) degenerateAt3mfPrecision += 1;
  }

  const validBounds = bounds.min.every(Number.isFinite) && bounds.max.every(Number.isFinite);
  if (!validBounds && issues.length < limit) issues.push({ code: 'invalid-bounds' });
  if (!triangles.length && issues.length < limit) issues.push({ code: 'empty-triangle-buffer' });
  return {
    ok: issues.length === 0,
    vertexCount,
    triangleCount: Math.floor(triangles.length / 3),
    exactDegenerateTriangles,
    degenerateAt3mfPrecision,
    boundsMm: validBounds ? bounds : null,
    zSpanMm: validBounds ? bounds.max[2] - bounds.min[2] : null,
    issues,
  };
}

/** Compare the exact vertex order and triangle indices used by preview/export. */
export function compareMeshBuffers(source, preview, {
  sourceStride = 3,
  previewStride = 3,
  toleranceMm = 0.0002,
} = {}) {
  const sourceVertices = source?.vert ?? source?.vertices;
  const previewVertices = preview?.vert ?? preview?.vertices;
  const sourceTriangles = source?.tri ?? source?.triangles;
  const previewTriangles = preview?.tri ?? preview?.triangles;
  const issues = [];
  const tolerance = Number(toleranceMm);
  if (!Number.isFinite(tolerance) || tolerance < 0) throw new RangeError('La tolerancia de comparación debe ser no negativa.');
  const validSource = isArrayLike(sourceVertices) && Number.isInteger(sourceStride) && sourceStride >= 3 && sourceVertices.length % sourceStride === 0;
  const validPreview = isArrayLike(previewVertices) && Number.isInteger(previewStride) && previewStride >= 3 && previewVertices.length % previewStride === 0;
  if (!validSource) issues.push({ code: 'SOURCE_VERTEX_BUFFER_INVALID' });
  if (!validPreview) issues.push({ code: 'PREVIEW_VERTEX_BUFFER_INVALID' });
  if (!isArrayLike(sourceTriangles) || sourceTriangles.length % 3 !== 0) issues.push({ code: 'SOURCE_TRIANGLE_BUFFER_INVALID' });
  if (!isArrayLike(previewTriangles) || previewTriangles.length % 3 !== 0) issues.push({ code: 'PREVIEW_TRIANGLE_BUFFER_INVALID' });
  if (issues.length) return { ok: false, issues, sourceVertexCount: 0, previewVertexCount: 0, maxCoordinateDeltaMm: null, triangleCount: 0 };

  const sourceVertexCount = sourceVertices.length / sourceStride;
  const previewVertexCount = previewVertices.length / previewStride;
  if (sourceVertexCount !== previewVertexCount) issues.push({ code: 'VERTEX_COUNT_MISMATCH', expected: sourceVertexCount, actual: previewVertexCount });
  const count = Math.min(sourceVertexCount, previewVertexCount);
  let maxCoordinateDeltaMm = 0;
  for (let vertex = 0; vertex < count; vertex += 1) {
    for (let axis = 0; axis < 3; axis += 1) {
      const expected = Number(sourceVertices[vertex * sourceStride + axis]);
      const actual = Number(previewVertices[vertex * previewStride + axis]);
      if (!Number.isFinite(expected) || !Number.isFinite(actual)) {
        issues.push({ code: 'NON_FINITE_COORDINATE', vertex, axis });
        continue;
      }
      maxCoordinateDeltaMm = Math.max(maxCoordinateDeltaMm, Math.abs(expected - actual));
    }
  }
  if (maxCoordinateDeltaMm > tolerance) issues.push({ code: 'COORDINATES_MISMATCH', maxDeltaMm: maxCoordinateDeltaMm, toleranceMm: tolerance });
  if (sourceTriangles.length !== previewTriangles.length) issues.push({ code: 'TRIANGLE_COUNT_MISMATCH', expected: sourceTriangles.length / 3, actual: previewTriangles.length / 3 });
  const triangleCount = Math.min(sourceTriangles.length, previewTriangles.length) / 3;
  for (let index = 0; index < Math.min(sourceTriangles.length, previewTriangles.length); index += 1) {
    const expected = Number(sourceTriangles[index]);
    const actual = Number(previewTriangles[index]);
    if (!Number.isInteger(expected) || expected < 0 || expected >= sourceVertexCount) {
      issues.push({ code: 'SOURCE_TRIANGLE_INDEX_INVALID', index, value: expected });
      break;
    }
    if (!Number.isInteger(actual) || actual < 0 || actual >= previewVertexCount || actual !== expected) {
      issues.push({ code: 'TOPOLOGY_MISMATCH', index, expected, actual });
      break;
    }
  }
  return { ok: issues.length === 0, issues, sourceVertexCount, previewVertexCount, maxCoordinateDeltaMm, triangleCount };
}

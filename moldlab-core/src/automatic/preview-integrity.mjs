/**
 * Verifies that the mesh shown by the Thermoform viewer is the same geometry
 * consumed by the native STL/3MF exporters. Coordinates are compared in mm;
 * Float32 viewer buffers are allowed a small representation tolerance.
 */
import { compareMeshBuffers } from '../validation/mesh-buffer-analysis.mjs?build=2.1.0';

const DEFAULT_TOLERANCE_MM = 0.0002;

function number(value) { return Number(value); }
function finiteArray(values) {
  if (!values || typeof values.length !== 'number') return false;
  for (let index = 0; index < values.length; index += 1) if (!Number.isFinite(number(values[index]))) return false;
  return true;
}
function colorKey(value) { return String(value ?? '').trim().toLowerCase(); }

export function inspectAutomaticPreviewParity(workflow, { toleranceMm = DEFAULT_TOLERANCE_MM } = {}) {
  const errors = [];
  const formedBodies = Array.isArray(workflow?.formedModel?.bodies) ? workflow.formedModel.bodies : [];
  const preview = workflow?.preview?.forma;
  const previewParts = Array.isArray(preview?.piezas) ? preview.piezas : [];
  const rearBodies = Array.isArray(workflow?.rearFormedModel?.bodies) ? workflow.rearFormedModel.bodies : [];
  const rearPreview = workflow?.preview?.posterior;
  const rearPreviewParts = Array.isArray(rearPreview?.piezas) ? rearPreview.piezas : [];
  const palette = Array.isArray(workflow?.preview?.colores) ? workflow.preview.colores : [];
  const tol = Number.isFinite(Number(toleranceMm)) && Number(toleranceMm) >= 0 ? Number(toleranceMm) : DEFAULT_TOLERANCE_MM;

  if (!formedBodies.length) errors.push({ code: 'FORMED_BODIES_MISSING', detail: 'No native formed bodies are available for export.' });
  if (!preview) errors.push({ code: 'VIEWER_PREVIEW_MISSING', detail: 'The viewer preview is missing.' });
  if (formedBodies.length !== previewParts.length) errors.push({ code: 'PREVIEW_BODY_COUNT_MISMATCH', expected: formedBodies.length, actual: previewParts.length });

  const bodyIds = formedBodies.map((body) => String(body?.id ?? '').trim());
  const previewIds = previewParts.map((part) => String(part?.id ?? '').trim());
  const duplicate = (values) => [...new Set(values.filter(Boolean).filter((value, index) => values.indexOf(value) !== index))];
  const duplicateBodyIds = duplicate(bodyIds);
  const duplicatePreviewIds = duplicate(previewIds);
  if (bodyIds.some((id) => !id)) errors.push({ code: 'FORMED_BODY_ID_MISSING' });
  if (previewIds.some((id) => !id)) errors.push({ code: 'PREVIEW_BODY_ID_MISSING' });
  if (duplicateBodyIds.length) errors.push({ code: 'DUPLICATE_FORMED_BODY_IDS', ids: duplicateBodyIds });
  if (duplicatePreviewIds.length) errors.push({ code: 'DUPLICATE_PREVIEW_BODY_IDS', ids: duplicatePreviewIds });

  const byId = new Map(previewParts.map((part) => [String(part?.id ?? '').trim(), part]));
  let checkedBodies = 0, checkedVertices = 0, checkedTriangles = 0, maxCoordinateDeltaMm = 0;
  for (const body of formedBodies) {
    const id = String(body?.id ?? '').trim();
    const part = byId.get(id);
    if (!part) { errors.push({ code: 'PREVIEW_BODY_MISSING', id }); continue; }
    if (!body?.solid || typeof body.solid.getMesh !== 'function') { errors.push({ code: 'EXPORT_BODY_MESH_MISSING', id }); continue; }
    const source = body.solid.getMesh();
    const stride = Number(source?.numProp ?? 3);
    const sourceVertices = source?.vertProperties;
    const sourceTriangles = source?.triVerts;
    const sourceVertexCount = sourceVertices?.length / stride;
    const previewVertices = part?.malla?.vert;
    const previewTriangles = part?.malla?.tri;
    const previewNormals = part?.malla?.norm;

    if (!Number.isInteger(stride) || stride < 3 || !sourceVertices || sourceVertices.length % stride !== 0 || !finiteArray(sourceVertices)) {
      errors.push({ code: 'EXPORT_BODY_MESH_INVALID', id }); continue;
    }
    if (!previewVertices || previewVertices.length % 3 !== 0 || !finiteArray(previewVertices)) {
      errors.push({ code: 'PREVIEW_VERTEX_BUFFER_INVALID', id }); continue;
    }
    if (!sourceTriangles || sourceTriangles.length % 3 !== 0 || !previewTriangles || previewTriangles.length % 3 !== 0) {
      errors.push({ code: 'PREVIEW_TRIANGLE_BUFFER_INVALID', id });
    } else {
      const comparison = compareMeshBuffers(
        { vert: sourceVertices, tri: sourceTriangles },
        { vert: previewVertices, tri: previewTriangles },
        { sourceStride: stride, previewStride: 3, toleranceMm: tol },
      );
      const previewVertexCount = comparison.previewVertexCount;
      if (sourceVertexCount !== previewVertexCount) errors.push({ code: 'PREVIEW_VERTEX_COUNT_MISMATCH', id, expected: sourceVertexCount, actual: previewVertexCount });
      const bodyMaxDelta = Number(comparison.maxCoordinateDeltaMm ?? 0);
      maxCoordinateDeltaMm = Math.max(maxCoordinateDeltaMm, bodyMaxDelta);
      if (bodyMaxDelta > tol) errors.push({ code: 'PREVIEW_COORDINATES_MISMATCH', id, maxDeltaMm: Number(bodyMaxDelta.toFixed(7)), toleranceMm: tol });
      if (sourceTriangles.length !== previewTriangles.length) errors.push({ code: 'PREVIEW_TRIANGLE_COUNT_MISMATCH', id, expected: sourceTriangles.length / 3, actual: previewTriangles.length / 3 });
      const topologyIssue = comparison.issues.find((issue) => issue.code === 'TOPOLOGY_MISMATCH' || issue.code === 'SOURCE_TRIANGLE_INDEX_INVALID');
      if (topologyIssue) errors.push({ code: 'PREVIEW_TOPOLOGY_MISMATCH', id, index: topologyIssue.index, expected: topologyIssue.expected ?? topologyIssue.value, actual: topologyIssue.actual });
    }
    if (!previewNormals || previewNormals.length !== previewVertices.length || !finiteArray(previewNormals)) errors.push({ code: 'PREVIEW_NORMAL_BUFFER_INVALID', id });
    if (part.solido !== true) errors.push({ code: 'PREVIEW_BODY_NOT_SOLID', id });

    const paletteIndex = Number(part.color);
    if (!Number.isInteger(paletteIndex) || paletteIndex < 0 || paletteIndex >= palette.length) {
      errors.push({ code: 'PREVIEW_PALETTE_INDEX_INVALID', id, index: part.color });
    } else if (colorKey(palette[paletteIndex]?.color) !== colorKey(body.color)) {
      errors.push({ code: 'PREVIEW_COLOR_MISMATCH', id, expected: body.color, actual: palette[paletteIndex]?.color });
    }
    checkedBodies += 1;
    checkedVertices += sourceVertexCount;
    checkedTriangles += sourceTriangles?.length ? sourceTriangles.length / 3 : 0;
  }

  if (rearBodies.length && !rearPreview) errors.push({ code: 'REAR_VIEWER_PREVIEW_MISSING' });
  if (!rearBodies.length && rearPreviewParts.length) errors.push({ code: 'REAR_PREVIEW_WITHOUT_EXPORT_BODIES', actual: rearPreviewParts.length });
  if (rearBodies.length !== rearPreviewParts.length) errors.push({ code: 'REAR_PREVIEW_BODY_COUNT_MISMATCH', expected: rearBodies.length, actual: rearPreviewParts.length });
  const rearIds = rearBodies.map((body) => String(body?.id ?? '').trim());
  const rearPreviewIds = rearPreviewParts.map((part) => String(part?.id ?? '').trim());
  if (rearIds.some((id) => !id)) errors.push({ code: 'REAR_FORMED_BODY_ID_MISSING' });
  if (rearPreviewIds.some((id) => !id)) errors.push({ code: 'REAR_PREVIEW_BODY_ID_MISSING' });
  if (duplicate(rearIds).length) errors.push({ code: 'DUPLICATE_REAR_FORMED_BODY_IDS', ids: duplicate(rearIds) });
  if (duplicate(rearPreviewIds).length) errors.push({ code: 'DUPLICATE_REAR_PREVIEW_BODY_IDS', ids: duplicate(rearPreviewIds) });
  const rearById = new Map(rearPreviewParts.map((part) => [String(part?.id ?? '').trim(), part]));
  for (const body of rearBodies) {
    const id = String(body?.id ?? '').trim();
    const part = rearById.get(id);
    if (!part) { errors.push({ code: 'REAR_PREVIEW_BODY_MISSING', id }); continue; }
    if (!body?.solid || typeof body.solid.getMesh !== 'function') { errors.push({ code: 'REAR_EXPORT_BODY_MESH_MISSING', id }); continue; }
    const source = body.solid.getMesh();
    const stride = Number(source?.numProp ?? 3);
    const sourceVertices = source?.vertProperties;
    const sourceTriangles = source?.triVerts;
    const sourceCount = sourceVertices?.length / stride;
    const vertices = part?.malla?.vert;
    const triangles = part?.malla?.tri;
    const normals = part?.malla?.norm;
    if (!Number.isInteger(stride) || stride < 3 || !sourceVertices || sourceVertices.length % stride !== 0 || !finiteArray(sourceVertices)) {
      errors.push({ code: 'REAR_EXPORT_BODY_MESH_INVALID', id }); continue;
    }
    if (!vertices || vertices.length % 3 || !finiteArray(vertices)) { errors.push({ code: 'REAR_PREVIEW_VERTEX_BUFFER_INVALID', id }); continue; }
    if (!sourceTriangles || sourceTriangles.length % 3 || !triangles || triangles.length % 3) {
      errors.push({ code: 'REAR_PREVIEW_TRIANGLE_BUFFER_INVALID', id });
    } else {
      const comparison = compareMeshBuffers(
        { vert: sourceVertices, tri: sourceTriangles },
        { vert: vertices, tri: triangles },
        { sourceStride: stride, previewStride: 3, toleranceMm: tol },
      );
      const previewCount = comparison.previewVertexCount;
      if (sourceCount !== previewCount) errors.push({ code: 'REAR_PREVIEW_VERTEX_COUNT_MISMATCH', id, expected: sourceCount, actual: previewCount });
      const bodyDelta = Number(comparison.maxCoordinateDeltaMm ?? 0);
      maxCoordinateDeltaMm = Math.max(maxCoordinateDeltaMm, bodyDelta);
      if (bodyDelta > tol) errors.push({ code: 'REAR_PREVIEW_COORDINATES_MISMATCH', id, maxDeltaMm: Number(bodyDelta.toFixed(7)), toleranceMm: tol });
      if (sourceTriangles.length !== triangles.length) errors.push({ code: 'REAR_PREVIEW_TRIANGLE_COUNT_MISMATCH', id, expected: sourceTriangles.length / 3, actual: triangles.length / 3 });
      const topologyIssue = comparison.issues.find((issue) => issue.code === 'TOPOLOGY_MISMATCH' || issue.code === 'SOURCE_TRIANGLE_INDEX_INVALID');
      if (topologyIssue) errors.push({ code: 'REAR_PREVIEW_TOPOLOGY_MISMATCH', id, index: topologyIssue.index, expected: topologyIssue.expected ?? topologyIssue.value, actual: topologyIssue.actual });
      checkedTriangles += sourceTriangles.length / 3;
    }
    if (!normals || normals.length !== vertices.length || !finiteArray(normals)) errors.push({ code: 'REAR_PREVIEW_NORMAL_BUFFER_INVALID', id });
    if (part.solido !== true) errors.push({ code: 'REAR_PREVIEW_BODY_NOT_SOLID', id });
    const paletteIndex = Number(part.color);
    if (!Number.isInteger(paletteIndex) || paletteIndex < 0 || paletteIndex >= palette.length) {
      errors.push({ code: 'REAR_PREVIEW_PALETTE_INDEX_INVALID', id, index: part.color });
    } else if (colorKey(palette[paletteIndex]?.color) !== colorKey(body.color)) {
      errors.push({ code: 'REAR_PREVIEW_COLOR_MISMATCH', id, expected: body.color, actual: palette[paletteIndex]?.color });
    }
    checkedBodies += 1;
    checkedVertices += sourceCount;
  }

  const plate = workflow?.project?.plate;
  if (preview?.medidas && plate) {
    for (const [previewKey, projectKey] of [['ancho', 'width'], ['fondo', 'depth']]) {
      const actual = Number(preview.medidas[previewKey]), expected = Number(plate[projectKey]);
      if (!Number.isFinite(actual) || !Number.isFinite(expected) || Math.abs(actual - expected) > tol) {
        errors.push({ code: 'PREVIEW_PLATE_DIMENSION_MISMATCH', axis: previewKey, expectedMm: expected, actualMm: actual });
      }
    }
  }

  return {
    schema: 'pcp-moldlab-viewer-export-parity-1.0',
    ok: errors.length === 0,
    status: errors.length ? 'blocked' : 'passed',
    toleranceMm: tol,
    bodyCount: formedBodies.length,
    previewBodyCount: previewParts.length,
    rearBodyCount: rearBodies.length,
    rearPreviewBodyCount: rearPreviewParts.length,
    checkedBodies,
    checkedVertices,
    checkedTriangles,
    maxCoordinateDeltaMm: Number(maxCoordinateDeltaMm.toFixed(7)),
    errors,
  };
}

export function assertAutomaticPreviewParity(workflow, options = {}) {
  const report = inspectAutomaticPreviewParity(workflow, options);
  if (!report.ok) {
    const error = new Error(`MoldLab viewer/export geometry does not match (${report.errors.length} issue${report.errors.length === 1 ? '' : 's'}).`);
    error.code = 'MOLDLAB_VIEWER_EXPORT_PARITY_FAILED';
    error.details = report;
    throw error;
  }
  return report;
}

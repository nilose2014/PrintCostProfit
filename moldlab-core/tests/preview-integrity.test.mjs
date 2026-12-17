import test from 'node:test';
import assert from 'node:assert/strict';
import { inspectAutomaticPreviewParity } from '../src/automatic/preview-integrity.mjs?test=2.0.597';

const mesh = {
  vert: Float32Array.from([0,0,0, 10,0,0, 0,10,0]),
  tri: Uint32Array.from([0,1,2]),
  norm: Float32Array.from([0,0,1, 0,0,1, 0,0,1]),
};
function body(id = 'front-a', colour = '#ff0000') {
  return { id, color: colour, solid: { getMesh: () => ({ numProp: 3, vertProperties: Float64Array.from(mesh.vert), triVerts: Uint32Array.from(mesh.tri) }) } };
}
function part(id = 'front-a', colorIndex = 0, source = mesh) {
  return { id, color: colorIndex, solido: true, malla: { vert: Float32Array.from(source.vert), tri: Uint32Array.from(source.tri), norm: Float32Array.from(source.norm) } };
}
function workflow({ frontBody = body(), frontPart = part(), rearBody = null, rearPart = null } = {}) {
  return {
    formedModel: { bodies: [frontBody] },
    rearFormedModel: { bodies: rearBody ? [rearBody] : [] },
    preview: {
      forma: { piezas: [frontPart], medidas: { ancho: 120, fondo: 80 } },
      posterior: rearPart ? { piezas: [rearPart] } : null,
      colores: [{ color: '#ff0000' }],
    },
    project: { plate: { width: 120, depth: 80 } },
  };
}

test('front preview is identical to native export mesh', () => {
  const report = inspectAutomaticPreviewParity(workflow());
  assert.equal(report.ok, true, JSON.stringify(report.errors));
  assert.equal(report.checkedBodies, 1);
  assert.equal(report.checkedVertices, 3);
  assert.equal(report.checkedTriangles, 1);
  assert.equal(report.maxCoordinateDeltaMm, 0);
});

test('front parity catches coordinate drift and changed triangle winding/order', () => {
  const drift = { ...mesh, vert: Float32Array.from([0,0,0, 10.01,0,0, 0,10,0]), tri: Uint32Array.from([0,2,1]) };
  const report = inspectAutomaticPreviewParity(workflow({ frontPart: part('front-a', 0, drift) }));
  assert.equal(report.ok, false);
  assert.ok(report.errors.some((issue) => issue.code === 'PREVIEW_COORDINATES_MISMATCH'));
  assert.ok(report.errors.some((issue) => issue.code === 'PREVIEW_TOPOLOGY_MISMATCH'));
});

test('rear parity uses the same canonical buffer comparison and keeps rear-specific issue codes', () => {
  const rear = body('rear-a');
  const invalid = { ...mesh, tri: Uint32Array.from([0,2,1]) };
  const report = inspectAutomaticPreviewParity(workflow({ rearBody: rear, rearPart: part('rear-a', 0, invalid) }));
  assert.equal(report.ok, false);
  assert.ok(report.errors.some((issue) => issue.code === 'REAR_PREVIEW_TOPOLOGY_MISMATCH'));
});

test('preview parity detects invalid normals, palette drift and duplicate identifiers', () => {
  const invalid = part();
  invalid.malla.norm = Float32Array.from([0,0,1]);
  invalid.color = 1;
  const duplicateBody = body();
  const report = inspectAutomaticPreviewParity({
    ...workflow({ frontPart: invalid }),
    formedModel: { bodies: [body(), duplicateBody] },
  });
  assert.equal(report.ok, false);
  assert.ok(report.errors.some((issue) => issue.code === 'DUPLICATE_FORMED_BODY_IDS'));
  assert.ok(report.errors.some((issue) => issue.code === 'PREVIEW_NORMAL_BUFFER_INVALID'));
  assert.ok(report.errors.some((issue) => issue.code === 'PREVIEW_PALETTE_INDEX_INVALID'));
});

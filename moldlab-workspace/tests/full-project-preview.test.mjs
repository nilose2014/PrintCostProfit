import test from 'node:test';
import assert from 'node:assert/strict';
import { createFullThermoformProjectPreviewObjects } from '../full-project-preview.mjs';

function mesh(x0, y0, x1, y1, z = 0) {
  return {
    vert: new Float32Array([x0, y0, z, x1, y0, z, x0, y1, z]),
    tri: new Uint32Array([0, 1, 2]),
    norm: new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]),
  };
}
function bounds(objects) {
  const out = { minY: Infinity, maxY: -Infinity, minX: Infinity, maxX: -Infinity };
  for (const object of objects) for (let i = 0; i < object.mesh.vert.length; i += 3) {
    out.minX = Math.min(out.minX, object.mesh.vert[i]); out.maxX = Math.max(out.maxX, object.mesh.vert[i]);
    out.minY = Math.min(out.minY, object.mesh.vert[i + 1]); out.maxY = Math.max(out.maxY, object.mesh.vert[i + 1]);
  }
  return out;
}

test('full project preview includes the sheet group, both moulds and removable hardware meshes', () => {
  const sheets = [
    { mesh: mesh(-20, -8, 0, 8), color: '#155522' },
    { mesh: mesh(4, -8, 24, 8), color: '#155522' },
    { mesh: mesh(1, -3, 5, 1, 2), color: '#8899aa', hardwarePreview: true },
  ];
  const male = mesh(-15, -12, 15, 12, 0);
  const female = mesh(-15, -12, 15, 12, 4);
  const original = sheets[0].mesh.vert.slice();
  const result = createFullThermoformProjectPreviewObjects({ sheets, male, female, gapMm: 18 });
  assert.equal(result.length, 5);
  assert.equal(result.filter((item) => item.hardwarePreview).length, 1);
  assert.deepEqual([...sheets[0].mesh.vert], [...original], 'the helper must not mutate the source laminate mesh');
  const sheetBounds = bounds(result.slice(0, 3));
  const mouldBounds = bounds(result.slice(3));
  assert.ok(sheetBounds.minY > mouldBounds.maxY, 'the laminate group must be visually separated from the mould group');
  assert.ok(Math.abs((sheetBounds.minX + sheetBounds.maxX) / 2) < 1e-5);
  assert.ok(Math.abs((mouldBounds.minX + mouldBounds.maxX) / 2) < 1e-5);
});

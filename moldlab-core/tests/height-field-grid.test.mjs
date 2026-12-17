import test from 'node:test';
import assert from 'node:assert/strict';
import { blurHeightField, shrinkSignedRelief, smoothHeightField } from '../src/geometry/height-field-grid.mjs';

function plateau(value) {
  const nx = 11, ny = 11;
  const data = new Float32Array(nx * ny);
  for (let y = 3; y <= 7; y += 1) for (let x = 3; x <= 7; x += 1) data[y * nx + x] = value;
  return { data, nx, ny };
}

test('native grid relief shrink keeps signed crowns and wells and reduces narrow plateaus', () => {
  const positive = plateau(3);
  const negative = plateau(-2);
  const shrunkPositive = shrinkSignedRelief(positive.data, positive.nx, positive.ny, 1);
  const shrunkNegative = shrinkSignedRelief(negative.data, negative.nx, negative.ny, 1);
  assert.ok(Math.max(...shrunkPositive) <= 3);
  assert.ok(Math.max(...shrunkPositive) > 0);
  assert.ok(Math.min(...shrunkNegative) < 0);
  assert.ok(Math.min(...shrunkNegative) >= -2);
  assert.ok(Math.min(...shrunkNegative) < 0 && Math.max(...shrunkNegative) === 0);
});

test('ramp and rounded grid profiles use their distinct native blur pass contracts', () => {
  const source = plateau(4);
  const ramp = smoothHeightField(source.data, source.nx, source.ny, { mode: 'rampa', widthMm: 2, stepMm: 1 });
  const rounded = smoothHeightField(source.data, source.nx, source.ny, { mode: 'redondeado', widthMm: 2, stepMm: 1 });
  assert.equal(ramp.algorithm, 'moldlab-height-field-v1');
  assert.equal(ramp.radiusCells, 1);
  assert.equal(ramp.passes, 1);
  assert.equal(rounded.radiusCells, 1);
  assert.equal(rounded.passes, 3);
  assert.notDeepEqual([...ramp.values], [...rounded.values]);
});

test('recto grid profile does not alter source heights', () => {
  const source = plateau(-1.5);
  const result = smoothHeightField(source.data, source.nx, source.ny, { mode: 'recto', widthMm: 4, stepMm: 0.5 });
  assert.deepEqual([...result.values], [...source.data]);
  assert.equal(result.passes, 0);
});

test('box blur uses clamped boundaries and preserves a constant field', () => {
  const values = new Float32Array(7 * 5).fill(2.25);
  assert.ok([...blurHeightField(values, 7, 5, 2)].every((value) => Math.abs(value - 2.25) < 1e-6));
});

test('spherical dilation produces the rounded cavity offset without mutating its source', async () => {
  const { dilateHeightFieldBall } = await import('../src/geometry/height-field-grid.mjs');
  const source = new Float32Array(25); source[12] = 2;
  const result = dilateHeightFieldBall(source, 5, 5, 1, 1);
  assert.equal(source[12], 2);
  assert.equal(result[12], 3);
  assert.ok(Math.abs(result[7] - 2) < 1e-6);
  assert.equal(result[0], 1, 'the spherical kernel offsets even the zero-height plate by its radius');
});

test('closed height-field mould mesh has a complete indexed shell', async () => {
  const { buildClosedHeightFieldMesh } = await import('../src/geometry/height-field-grid.mjs');
  const values = Float32Array.from([0, 0, 0, 0, 1, 1, 0, 1, 0]);
  const mesh = buildClosedHeightFieldMesh(values, { nx: 3, ny: 3, x0: -1, y0: -1, stepMm: 1 }, -3, true);
  assert.equal(mesh.vert.length, (9 + 8 + 1) * 3);
  assert.equal(mesh.tri.length % 3, 0);
  assert.ok(mesh.tri.length > 0);
  assert.ok(mesh.tri.every((index) => index < mesh.vert.length / 3));
  const inverted = buildClosedHeightFieldMesh(values, { nx: 3, ny: 3, x0: -1, y0: -1, stepMm: 1 }, 3, false);
  assert.deepEqual([...inverted.vert], [...mesh.vert].map((value, index) => index % 3 === 2 ? (index / 3 < 9 ? value : 3) : value));
});

test('closed mould tooling follows an occupied silhouette mask instead of its rectangular sample bounds', async () => {
  const { buildClosedMaskedHeightFieldMesh } = await import('../src/geometry/height-field-grid.mjs');
  const nx = 13, ny = 13;
  const values = new Float32Array(nx * ny).fill(2);
  const mask = new Float32Array(nx * ny);
  // A connected stepped tree-like silhouette with a generous empty grid margin.
  // Boundary cells may extend by one sample, but the mesh must not retain the
  // original rectangular work envelope.
  for (let y = 3; y <= 9; y += 1) {
    const halfWidth = y <= 6 ? y - 3 : 9 - y;
    for (let x = 6 - halfWidth; x <= 6 + halfWidth; x += 1) mask[y * nx + x] = 1;
  }
  const mesh = buildClosedMaskedHeightFieldMesh(values, mask, { nx, ny, x0: 0, y0: 0, stepMm: 1 }, -3, true);
  const xs = [], ys = [];
  for (let index = 0; index < mesh.vert.length; index += 3) { xs.push(mesh.vert[index]); ys.push(mesh.vert[index + 1]); }
  assert.ok(Math.min(...xs) >= 1 && Math.max(...xs) <= nx - 2, 'empty left/right grid margins are excluded');
  assert.ok(Math.min(...ys) >= 2 && Math.max(...ys) <= ny - 3, 'empty top/bottom grid margins are excluded');
  assert.ok((Math.max(...xs) - Math.min(...xs)) < nx - 2, 'the tool footprint is narrower than the rectangular grid');
  assert.equal(mesh.metadata.footprint, 'silhouette-grid-mask');
  assert.ok(mesh.metadata.occupiedCells > 0);
  assert.equal(mesh.tri.length % 3, 0);
  // Every undirected edge must be shared by exactly two triangles: the outline
  // produces a closed shell, not a hollow/open preview proxy.
  const edgeUse = new Map();
  for (let index = 0; index < mesh.tri.length; index += 3) {
    const face = [mesh.tri[index], mesh.tri[index + 1], mesh.tri[index + 2]];
    for (let edge = 0; edge < 3; edge += 1) {
      const a = face[edge], b = face[(edge + 1) % 3];
      const key = a < b ? `${a}:${b}` : `${b}:${a}`;
      edgeUse.set(key, (edgeUse.get(key) || 0) + 1);
    }
  }
  assert.ok([...edgeUse.values()].every((count) => count === 2), 'silhouette mesh is a closed two-manifold triangle shell');
});

test('silhouette male and female tooling are both positive-volume Manifold solids', async () => {
  const { buildClosedMaskedHeightFieldMesh } = await import('../src/geometry/height-field-grid.mjs');
  const { loadManifoldRuntime } = await import('../src/geometry/manifold-runtime.mjs');
  const nx = 17, ny = 17;
  const values = new Float32Array(nx * ny).fill(2);
  const mask = new Float32Array(nx * ny);
  // Narrow, asymmetric ornament outline inside a much larger sample envelope.
  for (let y = 2; y <= 14; y += 1) {
    const halfWidth = Math.max(0, Math.floor((y < 8 ? y - 2 : 14 - y) * 0.55));
    const centre = 7 + (y > 8 ? 1 : 0);
    for (let x = centre - halfWidth; x <= centre + halfWidth; x += 1) mask[y * nx + x] = 1;
  }
  const runtime = await loadManifoldRuntime();
  const meshes = [
    buildClosedMaskedHeightFieldMesh(values, mask, { nx, ny, stepMm: 1 }, -4, true),
    buildClosedMaskedHeightFieldMesh(values, mask, { nx, ny, stepMm: 1 }, 8, false),
  ];
  const solids = [];
  try {
    for (const mesh of meshes) {
      const solid = runtime.Manifold.ofMesh({ numProp: 3, vertProperties: mesh.vert, triVerts: mesh.tri });
      solids.push(solid);
      assert.equal(solid.status(), 'NoError');
      assert.equal(solid.isEmpty(), false);
      assert.ok(solid.volume() > 0, 'both mould halves must have outward winding and positive volume');
    }
    assert.ok(meshes[0].vert.length / 3 < nx * ny * 3, 'mould vertex count is bounded by the silhouette, not the rectangular grid');
  } finally {
    for (const solid of solids) { try { solid.delete(); } catch {} }
  }
});

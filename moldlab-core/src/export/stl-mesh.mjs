/** Independent STL utilities for MoldLab Core. Mesh buffers are indexed XYZ / triangle indices. */
export function meshToBinaryStl(mesh, label = 'MoldLab mesh') {
  const vertices = mesh?.vert;
  const triangles = mesh?.tri;
  if (!vertices || !triangles || vertices.length < 9 || vertices.length % 3 || triangles.length < 3 || triangles.length % 3) {
    throw new TypeError('A valid indexed triangle mesh is required for STL export.');
  }
  const triangleCount = triangles.length / 3;
  if (triangleCount > 0xffffffff) throw new RangeError('STL triangle count exceeds the binary format limit.');
  const buffer = new ArrayBuffer(84 + triangleCount * 50);
  const view = new DataView(buffer);
  const header = new TextEncoder().encode(String(label));
  // STL headers are byte-limited, not character-limited. UTF-8 accents and
  // symbols can otherwise make an 80-character label exceed the 80-byte field.
  new Uint8Array(buffer, 0, 80).set(header.subarray(0, 80));
  view.setUint32(80, triangleCount, true);
  let offset = 84;
  for (let index = 0; index < triangles.length; index += 3) {
    const ia = Number(triangles[index]), ib = Number(triangles[index + 1]), ic = Number(triangles[index + 2]);
    const count = vertices.length / 3;
    if (![ia, ib, ic].every((v) => Number.isInteger(v) && v >= 0 && v < count)) throw new RangeError(`STL triangle ${index / 3} references a missing vertex.`);
    const a = [Number(vertices[ia * 3]), Number(vertices[ia * 3 + 1]), Number(vertices[ia * 3 + 2])];
    const b = [Number(vertices[ib * 3]), Number(vertices[ib * 3 + 1]), Number(vertices[ib * 3 + 2])];
    const c = [Number(vertices[ic * 3]), Number(vertices[ic * 3 + 1]), Number(vertices[ic * 3 + 2])];
    if (![...a, ...b, ...c].every(Number.isFinite)) throw new TypeError(`STL triangle ${index / 3} contains a non-finite vertex.`);
    const u = b.map((v, axis) => v - a[axis]);
    const w = c.map((v, axis) => v - a[axis]);
    const normal = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    const length = Math.hypot(...normal) || 1;
    for (const component of normal.map((v) => v / length)) { view.setFloat32(offset, component, true); offset += 4; }
    for (const point of [a, b, c]) for (const component of point) { view.setFloat32(offset, component, true); offset += 4; }
    view.setUint16(offset, 0, true); offset += 2;
  }
  return new Uint8Array(buffer);
}

export function placeMeshOnZ0(mesh) {
  const vertices = mesh?.vert;
  const triangles = mesh?.tri;
  if (!vertices || !triangles || vertices.length < 3) throw new TypeError('Mesh is required.');
  let minZ = Infinity;
  for (let index = 2; index < vertices.length; index += 3) minZ = Math.min(minZ, Number(vertices[index]));
  if (!Number.isFinite(minZ)) throw new TypeError('Mesh has no finite Z bounds.');
  const translated = Float32Array.from(vertices);
  for (let index = 2; index < translated.length; index += 3) translated[index] -= minZ;
  return { vert: translated, tri: triangles };
}

export function flipMeshForPrinting(mesh) {
  const vertices = mesh?.vert;
  const triangles = mesh?.tri;
  if (!vertices || !triangles || vertices.length < 3) throw new TypeError('Mesh is required.');
  const translated = new Float32Array(vertices.length);
  let minZ = Infinity;
  for (let index = 0; index < vertices.length; index += 3) {
    translated[index] = Number(vertices[index]);
    translated[index + 1] = -Number(vertices[index + 1]);
    translated[index + 2] = -Number(vertices[index + 2]);
    minZ = Math.min(minZ, translated[index + 2]);
  }
  if (!Number.isFinite(minZ)) throw new TypeError('Mesh has no finite Z bounds.');
  for (let index = 2; index < translated.length; index += 3) translated[index] -= minZ;
  return { vert: translated, tri: triangles };
}

export function formatFilamentChanges(changes, colourName = (value) => value) {
  const lines = ['Cambios de filamento (Print Cost & Profit · MoldLab)', ''];
  for (const [index, item] of (Array.isArray(changes) ? changes : []).entries()) {
    const name = colourName(item?.color);
    lines.push(index === 0
      ? `Empieza con: ${name}`
      : `A los ${Number(item?.altura || 0).toFixed(2).replace('.', ',')} mm: pausa y cambia a ${name}`);
  }
  lines.push('', 'En tu laminador: agrega una pausa o cambio de filamento en cada altura (Bambu Studio / Creality Print: clic derecho en la barra de capas).');
  return lines.join('\n');
}

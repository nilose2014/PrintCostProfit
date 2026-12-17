/** Shared low-level primitives for PCP-owned thermoform edge solids. */
export const ACCESSORY_PART_SPACING_MM = 3;

export const perfilRedondo = (x0, w, h, pasos = 16) => {
  const r = w / 2;
  const hb = Math.max(0, h - r);
  const k = (h - hb) / r;
  const points = [[x0, 0], [x0 + w, 0]];
  for (let i = 0; i <= pasos; i += 1) {
    const angle = (Math.PI * i) / pasos;
    points.push([x0 + r + r * Math.cos(angle), hb + k * r * Math.sin(angle)]);
  }
  return points;
};

export function cajaN(wasm, keep, x0, y0, z0, x1, y1, z1) {
  const dimensions = [x1 - x0, y1 - y0, z1 - z0];
  const origin = [x0, y0, z0];
  const primitive = wasm.Manifold.cube(dimensions);
  const positioned = primitive.translate(origin);
  return keep(positioned);
}

export const cilX = (wasm, keep, radius, length, y, z) =>
  keep(keep(keep(wasm.Manifold.cylinder(length, radius, radius, 40)).rotate([0, 90, 0])).translate([-length / 2, y, z]));

export const echarSobrePlano = (keep, mesh, y0) => {
  const bounds = mesh.boundingBox();
  return keep(mesh.translate([
    -(bounds.min[0] + bounds.max[0]) / 2,
    y0 - bounds.min[1],
    -bounds.min[2],
  ]));
};

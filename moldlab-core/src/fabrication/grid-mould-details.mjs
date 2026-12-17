/**
 * Grid-mould alignment pins and vacuum vents.
 *
 * This module owns only the local Manifold primitives and boolean operations for
 * those mould details. Grid generation, mould dimensions, and result packaging
 * remain in the production bridge.
 */
const finite = (value, fallback = 0) => Number.isFinite(Number(value)) ? Number(value) : fallback;
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

export function findThermoformGridExtrema(field) {
  const { H, etiqueta, nx, ny } = field;
  const groups = [];
  for (const sign of [1, -1]) {
    const candidate = new Uint8Array(H.length);
    for (let y = 1; y + 1 < ny; y += 1) for (let x = 1; x + 1 < nx; x += 1) {
      const index = y * nx + x, value = sign * H[index];
      if (etiqueta[index] < 0 || value < 1) continue;
      let peak = true;
      for (let dy = -1; dy <= 1 && peak; dy += 1) for (let dx = -1; dx <= 1; dx += 1) {
        if (sign * H[(y + dy) * nx + x + dx] > value + 1e-4) { peak = false; break; }
      }
      if (peak) candidate[index] = 1;
    }
    const visited = new Uint8Array(H.length);
    for (let start = 0; start < H.length; start += 1) {
      if (!candidate[start] || visited[start]) continue;
      const target = sign * H[start], stack = [start], component = [];
      visited[start] = 1;
      while (stack.length) {
        const index = stack.pop(); component.push(index);
        const x = index % nx, y = Math.floor(index / nx);
        for (let dy = -1; dy <= 1; dy += 1) for (let dx = -1; dx <= 1; dx += 1) {
          const xx = x + dx, yy = y + dy;
          if (xx < 0 || yy < 0 || xx >= nx || yy >= ny) continue;
          const next = yy * nx + xx;
          if (!visited[next] && candidate[next] && Math.abs(sign * H[next] - target) < 0.05 + target * 0.01) {
            visited[next] = 1; stack.push(next);
          }
        }
      }
      let sx = 0, sy = 0;
      for (const index of component) { sx += index % nx; sy += Math.floor(index / nx); }
      sx /= component.length; sy /= component.length;
      let best = component[0], bestDistance = Infinity;
      for (const index of component) {
        const distance = (index % nx - sx) ** 2 + (Math.floor(index / nx) - sy) ** 2;
        if (distance < bestDistance) { best = index; bestDistance = distance; }
      }
      groups.push({ sign, index: best, height: H[best], color: etiqueta[best], cells: component.length });
    }
  }
  return groups;
}


/** Apply alignment pins/holes and the peak/valley vent channels to grid tooling. */
export function applyThermoformGridMouldDetails(runtime, {
  male,
  female,
  field,
  femaleSurface,
  maleBaseZ,
  femaleTopZ,
  mould = {},
  arena,
} = {}) {
  if (!runtime?.Manifold || !male || !female || !field?.H || !femaleSurface || typeof arena?.keep !== 'function') {
    throw new TypeError('Grid mould solids, height field, Manifold runtime and arena are required.');
  }
  let nextMale = male;
  let nextFemale = female;
  let loosePins = null;
  const pinMode = mould.pines || 'ninguno';
  const pinDiameter = clamp(finite(mould.diametroPin, 4), 2, 12);
  const pinHeight = clamp(finite(mould.altoPin, 6), 2, 25);
  const pinClearance = clamp(finite(mould.holguraPin, 0.3), 0, 1.5);
  const points = [];
  if (pinMode !== 'ninguno') {
    const inset = Number.isFinite(Number(field.pinGridInsetMm))
      ? Number(field.pinGridInsetMm)
      : pinDiameter / 2 + pinClearance + 2.5;
    const xmax = field.x0 + (field.nx - 1) * field.paso;
    const ymax = field.y0 + (field.ny - 1) * field.paso;
    points.push(
      [field.x0 + inset, field.y0 + inset],
      [xmax - inset, field.y0 + inset],
      [xmax - inset, ymax - inset],
      [field.x0 + inset, ymax - inset],
    );
    const maleHoles = [], femaleHoles = [], malePins = [], freePinSolids = [];
    for (const [x, y] of points) {
      const ix = clamp(Math.round((x - field.x0) / field.paso), 0, field.nx - 1);
      const iy = clamp(Math.round((y - field.y0) / field.paso), 0, field.ny - 1);
      const index = iy * field.nx + ix;
      const maleZ = field.H[index], femaleZ = femaleSurface[index];
      const isFilament = pinMode === 'filamento';
      const diameter = isFilament ? 1.75 : pinDiameter;
      const radius = diameter / 2;
      const pinRadius = radius + (isFilament ? pinClearance / 2 : pinClearance);
      if (pinMode === 'impresos') {
        malePins.push(arena.keep(runtime.Manifold.cylinder(pinHeight, radius, radius, 32).translate([x, y, maleZ])));
      } else if (pinMode === 'sueltos') {
        freePinSolids.push(arena.keep(runtime.Manifold.cylinder(pinHeight, radius, radius, 32).translate([x, y, 0])));
        maleHoles.push(arena.keep(runtime.Manifold.cylinder(pinHeight + 0.5, pinRadius, pinRadius, 28).translate([x, y, maleBaseZ - 0.25])));
      } else {
        maleHoles.push(arena.keep(runtime.Manifold.cylinder(pinHeight + 0.5, pinRadius, pinRadius, 28).translate([x, y, maleBaseZ - 0.25])));
      }
      if (pinMode === 'impresos' || pinMode === 'sueltos' || isFilament) {
        femaleHoles.push(arena.keep(runtime.Manifold.cylinder(pinHeight + 1.5, pinRadius, pinRadius, 28).translate([x, y, femaleZ - 0.5])));
      }
    }
    if (malePins.length) nextMale = arena.keep(nextMale.add(arena.keep(runtime.Manifold.union(malePins))));
    if (maleHoles.length) nextMale = arena.keep(nextMale.subtract(arena.keep(runtime.Manifold.union(maleHoles))));
    if (femaleHoles.length) nextFemale = arena.keep(nextFemale.subtract(arena.keep(runtime.Manifold.union(femaleHoles))));
    if (freePinSolids.length) loosePins = arena.keep(runtime.Manifold.union(freePinSolids));
  }

  const vents = [];
  if (mould.respiraderos) {
    const radius = clamp(finite(mould.diametroRespiradero, 1.2), 0.25, 3) / 2;
    const femaleCuts = [], maleCuts = [];
    for (const peak of findThermoformGridExtrema(field)) {
      const x = field.x0 + (peak.index % field.nx) * field.paso;
      const y = field.y0 + Math.floor(peak.index / field.nx) * field.paso;
      const fromZ = peak.sign > 0 ? femaleSurface[peak.index] - 1 : maleBaseZ - 1;
      const toZ = peak.sign > 0 ? femaleTopZ + 1 : field.H[peak.index] + 1;
      if (toZ - fromZ <= 0.1) continue;
      const cutter = arena.keep(runtime.Manifold.cylinder(toZ - fromZ, radius, radius, 20).translate([x, y, fromZ]));
      (peak.sign > 0 ? femaleCuts : maleCuts).push(cutter);
      vents.push({ x, y, z: peak.height, color: peak.color, sign: peak.sign, cells: peak.cells });
    }
    if (femaleCuts.length) nextFemale = arena.keep(nextFemale.subtract(arena.keep(runtime.Manifold.union(femaleCuts))));
    if (maleCuts.length) nextMale = arena.keep(nextMale.subtract(arena.keep(runtime.Manifold.union(maleCuts))));
  }

  return {
    male: nextMale,
    female: nextFemale,
    loosePins,
    points,
    pinMode,
    pinDiameter,
    pinHeight,
    pinClearance,
    pinFlangeWidthMm: Number.isFinite(Number(field.pinFlangeWidthMm)) ? Number(field.pinFlangeWidthMm) : null,
    pinGridInsetMm: Number.isFinite(Number(field.pinGridInsetMm)) ? Number(field.pinGridInsetMm) : null,
    vents,
  };
}

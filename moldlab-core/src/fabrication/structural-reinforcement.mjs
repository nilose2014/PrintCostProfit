/** Structural backing-plate ribs for printable thermoforming tooling. */
const finite = (value, name, minimum = 0) => {
  const number = Number(value);
  if (!Number.isFinite(number) || number < minimum) throw new RangeError(`${name} must be finite and >= ${minimum}.`);
  return number;
};

/** Create a deterministic orthogonal rib layout, leaving a keep-out perimeter. */
export function planBackingRibs({
  widthMm,
  depthMm,
  edgeInsetMm = 12,
  spacingMm = 30,
  ribThicknessMm = 2.4,
  ribHeightMm = 4,
  pattern = 'cross',
  maxRibs = 80,
} = {}) {
  const width = finite(widthMm, 'widthMm', 20);
  const depth = finite(depthMm, 'depthMm', 20);
  const inset = finite(edgeInsetMm, 'edgeInsetMm', 0);
  const spacing = finite(spacingMm, 'spacingMm', 5);
  const thickness = finite(ribThicknessMm, 'ribThicknessMm', 1);
  const height = finite(ribHeightMm, 'ribHeightMm', 1);
  const limit = Math.floor(finite(maxRibs, 'maxRibs', 1));
  if (!['cross', 'x', 'y'].includes(pattern)) throw new RangeError('pattern must be cross, x or y.');
  if (inset * 2 + thickness >= Math.min(width, depth)) throw new RangeError('Reinforcement edge inset leaves no rib span.');
  const ribs = [];
  const add = (axis, center, size) => {
    ribs.push({
      id: `backing-rib-${ribs.length + 1}`,
      axis,
      centerMm: center,
      sizeMm: size,
      volumeMm3: Number((size[0] * size[1] * size[2]).toFixed(3)),
    });
  };
  if (pattern === 'cross' || pattern === 'y') {
    const span = depth - 2 * inset;
    const count = Math.max(1, Math.floor((width - 2 * inset) / spacing) + 1);
    for (let index = 0; index < count; index += 1) {
      const x = count === 1 ? 0 : -width / 2 + inset + (width - 2 * inset) * index / (count - 1);
      add('y', [x, 0, -height / 2], [thickness, span, height + 0.2]);
    }
  }
  if (pattern === 'cross' || pattern === 'x') {
    const span = width - 2 * inset;
    const count = Math.max(1, Math.floor((depth - 2 * inset) / spacing) + 1);
    for (let index = 0; index < count; index += 1) {
      const y = count === 1 ? 0 : -depth / 2 + inset + (depth - 2 * inset) * index / (count - 1);
      add('x', [0, y, -height / 2], [span, thickness, height + 0.2]);
    }
  }
  if (ribs.length > limit) throw new RangeError(`Reinforcement layout exceeds the ${limit}-rib safety limit.`);
  const totalVolume = ribs.reduce((sum, rib) => sum + rib.volumeMm3, 0);
  return {
    schema: 'pcp-moldlab-backing-ribs-1.0',
    enabled: true,
    pattern,
    dimensionsMm: { width, depth },
    edgeInsetMm: inset,
    spacingMm: spacing,
    ribThicknessMm: thickness,
    ribHeightMm: height,
    ribCount: ribs.length,
    estimatedAddedVolumeMm3: Number(totalVolume.toFixed(2)),
    ribs,
    note: 'Ribs overlap the backing plate by 0.2 mm for a robust Boolean union. Validate bed clearance and material-specific stiffness before production.',
  };
}

/** Build the planned ribs as one real Manifold solid. Caller owns the returned solid. */
export function buildBackingRibs(runtime, plan) {
  if (!runtime?.Manifold || !plan?.enabled || !Array.isArray(plan.ribs) || !plan.ribs.length) {
    throw new TypeError('A Manifold runtime and a non-empty reinforcement plan are required.');
  }
  const ribs = [];
  try {
    for (const item of plan.ribs) {
      const rib = runtime.Manifold.cube(item.sizeMm).translate(item.centerMm);
      if (rib.status() !== 'NoError' || rib.volume() <= 0) {
        rib.delete();
        throw new Error(`Could not build structural rib ${item.id}.`);
      }
      ribs.push(rib);
    }
    const united = runtime.Manifold.union(ribs);
    if (united.status() !== 'NoError' || united.volume() <= 0) {
      united.delete();
      throw new Error('Structural rib union returned invalid Manifold geometry.');
    }
    return united;
  } finally {
    for (const rib of ribs) { try { rib.delete(); } catch { /* union has consumed or copied the input */ } }
  }
}

/** A compact report suitable for the manufacturing manifest and assembly sheet. */
export function summariseBackingReinforcement(plan) {
  if (!plan?.enabled) return { enabled: false, ribCount: 0, estimatedAddedVolumeMm3: 0 };
  return {
    enabled: true,
    pattern: plan.pattern,
    ribCount: plan.ribCount,
    ribHeightMm: plan.ribHeightMm,
    ribThicknessMm: plan.ribThicknessMm,
    spacingMm: plan.spacingMm,
    estimatedAddedVolumeMm3: plan.estimatedAddedVolumeMm3,
    ribs: plan.ribs.map(({ id, axis, centerMm, sizeMm, volumeMm3 }) => ({ id, axis, centerMm, sizeMm, volumeMm3 })),
    note: plan.note,
  };
}

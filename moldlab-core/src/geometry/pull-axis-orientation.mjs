/**
 * MoldLab Core — physical pull-axis orientation for thermoforming tooling.
 *
 * Rotates all related solids so the selected extraction vector becomes +Z.
 * Each related group receives one shared Z-bed offset, preserving its relative
 * geometry. The operation creates new Manifold handles; callers own disposal.
 */
import { describeSolid } from './manifold-runtime.mjs';

const AXIS_ROTATIONS = Object.freeze({
  'x+': [0, -90, 0],
  'x-': [0, 90, 0],
  'y+': [90, 0, 0],
  'y-': [-90, 0, 0],
  'z+': [0, 0, 0],
  'z-': [180, 0, 0],
});

export function pullAxisRotation(axis) {
  const key = String(axis ?? '').toLowerCase();
  const rotationDegrees = AXIS_ROTATIONS[key];
  if (!rotationDegrees) throw new RangeError(`Unsupported pull axis for physical orientation: ${key}`);
  return [...rotationDegrees];
}

export function transformSolidForPullAxis(solid, orientation, { zOffsetMm = orientation?.formedGroupZOffsetMm ?? 0 } = {}) {
  if (!solid?.rotate || !orientation?.rotationDegrees) throw new TypeError('A Manifold solid and pull-axis orientation are required.');
  const rotated = solid.rotate(orientation.rotationDegrees);
  try {
    const transformed = rotated.translate([0, 0, Number(zOffsetMm) || 0]);
    if (transformed.status() !== 'NoError' || transformed.isEmpty()) {
      transformed.delete();
      throw new Error('The oriented Manifold solid is empty or invalid.');
    }
    return transformed;
  } finally {
    rotated.delete();
  }
}

function orientGroup(solids, rotationDegrees) {
  const valid = solids.filter((solid) => solid?.boundingBox);
  if (!valid.length) return { solids: [], zOffsetMm: 0, bounds: null };
  const rotated = [];
  const oriented = [];
  try {
    for (const solid of valid) rotated.push(solid.rotate(rotationDegrees));
    const minZ = Math.min(...rotated.map((solid) => Number(solid.boundingBox().min[2])));
    const zOffsetMm = -minZ;
    for (const solid of rotated) {
      const next = solid.translate([0, 0, zOffsetMm]);
      if (next.status() !== 'NoError' || next.isEmpty()) throw new Error('Physical pull-axis orientation produced invalid geometry.');
      oriented.push(next);
    }
    const bounds = oriented.reduce((aggregate, solid) => {
      const box = solid.boundingBox();
      if (!aggregate) return { min: [...box.min], max: [...box.max] };
      for (let axis = 0; axis < 3; axis += 1) {
        aggregate.min[axis] = Math.min(aggregate.min[axis], box.min[axis]);
        aggregate.max[axis] = Math.max(aggregate.max[axis], box.max[axis]);
      }
      return aggregate;
    }, null);
    return { solids: oriented, zOffsetMm, bounds };
  } catch (error) {
    for (const solid of oriented) try { solid.delete(); } catch { /* best effort */ }
    throw error;
  } finally {
    for (const solid of rotated) try { solid.delete(); } catch { /* best effort */ }
  }
}

/**
 * Apply one rigid rotation to the positive tooling and its components, another
 * shared bed offset to the negative tooling, and one shared transform to the
 * formed colour bodies. Original handles remain owned by their original
 * dispose closures; the returned wrapper owns every replacement handle.
 */
export function applyPhysicalPullAxisOrientation(mould, formedModel, axis) {
  const selectedAxis = String(axis ?? '').toLowerCase();
  const rotationDegrees = pullAxisRotation(selectedAxis);
  const created = [];
  const oldMouldDispose = mould.dispose.bind(mould);
  const oldFormedDispose = formedModel.dispose.bind(formedModel);
  const originalFormedSolids = formedModel.bodies.map((body) => body.solid);
  let disposed = false;

  try {
    const maleEntries = [
      ['male', mould.male?.solid],
      ['maleFrame', mould.maleFrame?.solid],
      ['loosePinsSolid', mould.loosePinsSolid],
      ...(mould.multicolorComponents ?? []).map((component, index) => [`multicolor:${index}`, component.solid]),
    ].filter((entry) => entry[1]);
    const maleGroup = orientGroup(maleEntries.map((entry) => entry[1]), rotationDegrees);
    created.push(...maleGroup.solids);
    const maleByKey = new Map(maleEntries.map(([key], index) => [key, maleGroup.solids[index]]));

    const femaleGroup = orientGroup([mould.female.solid], rotationDegrees);
    created.push(...femaleGroup.solids);
    const formedEntries = formedModel.bodies.map((body) => body.solid);
    const formedGroup = orientGroup(formedEntries, rotationDegrees);
    created.push(...formedGroup.solids);

    mould.male.solid = maleByKey.get('male');
    if (mould.maleFrame) mould.maleFrame.solid = maleByKey.get('maleFrame');
    if (mould.loosePinsSolid) mould.loosePinsSolid = maleByKey.get('loosePinsSolid');
    for (let index = 0; index < (mould.multicolorComponents ?? []).length; index += 1) {
      const component = mould.multicolorComponents[index];
      component.solid = maleByKey.get(`multicolor:${index}`);
      component.summary = describeSolid(component.solid);
    }
    mould.female.solid = femaleGroup.solids[0];
    formedModel.bodies.forEach((body, index) => { body.solid = formedGroup.solids[index]; });

    mould.male.summary = describeSolid(mould.male.solid);
    mould.female.summary = describeSolid(mould.female.solid);
    if (mould.maleFrame) mould.maleFrame.summary = describeSolid(mould.maleFrame.solid);
    formedModel.summary = formedModel.bodies.map(({ id, name, color, channel, heightMm, solid }) => ({
      id, name, color, channel,
      ...(heightMm === undefined ? {} : { heightMm }),
      triangles: solid.numTri(), volumeMm3: solid.volume(),
    }));

    const orientation = {
      schema: 'pcp-moldlab-physical-pull-axis-1.0',
      applied: true,
      sourceAxis: selectedAxis,
      targetAxis: 'z+',
      rotationDegrees,
      formedGroupZOffsetMm: formedGroup.zOffsetMm,
      positiveToolZOffsetMm: maleGroup.zOffsetMm,
      negativeToolZOffsetMm: femaleGroup.zOffsetMm,
      boundsMm: {
        formed: formedGroup.bounds,
        positiveTool: maleGroup.bounds,
        negativeTool: femaleGroup.bounds,
      },
      bedContact: 'z-min-zero',
    };
    mould.pullAxisOrientation = orientation;
    mould.metadata = { ...(mould.metadata ?? {}), pullAxisOrientation: orientation };
    mould.project.metadata = { ...(mould.project.metadata ?? {}), pullAxisOrientation: orientation };
    return {
      orientation,
      dispose() {
        if (disposed) return;
        disposed = true;
        for (const solid of created) try { solid.delete(); } catch { /* best effort */ }
        formedModel.bodies.forEach((body, index) => { body.solid = originalFormedSolids[index]; });
        oldFormedDispose();
        oldMouldDispose();
      },
    };
  } catch (error) {
    formedModel.bodies.forEach((body, index) => { body.solid = originalFormedSolids[index]; });
    for (const solid of created) try { solid.delete(); } catch { /* best effort */ }
    throw error;
  }
}

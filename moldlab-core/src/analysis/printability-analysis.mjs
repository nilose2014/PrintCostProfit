/**
 * Mesh-derived FDM printability indicators for an oriented solid.
 * These are geometric screening metrics, not a slicer simulation.
 */
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const finite = (value, name, min = 0) => {
  const number = Number(value);
  if (!Number.isFinite(number) || number < min) throw new RangeError(`${name} must be finite and >= ${min}.`);
  return number;
};

function orientPoint(point, orientation, rotateXY = false) {
  let value = point;
  if (orientation?.axisMap) {
    value = orientation.axisMap.map((axis, destinationAxis) => point[axis] * (destinationAxis === 2 && orientation.flipZ ? -1 : 1));
  }
  return rotateXY ? [value[1], -value[0], value[2]] : value;
}

/** Estimate contact, overhang and support demand from actual mesh triangles. */
export function analyzePrintability(solid, {
  orientation = null,
  rotateXY = false,
  minimumOverhangAngleDeg = 45,
  contactNormalToleranceDeg = 12,
  bedToleranceMm = 0.08,
} = {}) {
  if (!solid || typeof solid.getMesh !== 'function') throw new TypeError('Expected a Manifold solid.');
  const threshold = finite(minimumOverhangAngleDeg, 'minimumOverhangAngleDeg', 0.1);
  if (threshold >= 90) throw new RangeError('minimumOverhangAngleDeg must be < 90.');
  const tolerance = finite(contactNormalToleranceDeg, 'contactNormalToleranceDeg', 0.1);
  if (tolerance >= 90) throw new RangeError('contactNormalToleranceDeg must be < 90.');
  const bedTolerance = finite(bedToleranceMm, 'bedToleranceMm', 0);
  const mesh = solid.getMesh();
  const points = Array.from({ length: mesh.numVert }, (_, index) => orientPoint(mesh.position(index), orientation, rotateXY));
  const mins = [Infinity, Infinity, Infinity]; const maxs = [-Infinity, -Infinity, -Infinity];
  for (const point of points) for (let axis = 0; axis < 3; axis += 1) { mins[axis] = Math.min(mins[axis], point[axis]); maxs[axis] = Math.max(maxs[axis], point[axis]); }
  const minZ = mins[2]; const maxZ = maxs[2];
  const totalBounds = [0, 1].map((axis) => maxs[axis] - mins[axis]);
  const tri = mesh.triVerts;
  let surfaceAreaMm2 = 0;
  let downwardAreaMm2 = 0;
  let overhangAreaMm2 = 0;
  let overhangProjectedAreaMm2 = 0;
  let contactAreaMm2 = 0;
  let downwardFaceCount = 0;
  let overhangFaceCount = 0;
  let contactFaceCount = 0;
  const cosineContact = Math.cos(tolerance * Math.PI / 180);
  for (let index = 0; index < tri.length; index += 3) {
    const a = points[tri[index]]; const b = points[tri[index + 1]]; const c = points[tri[index + 2]];
    const u = b.map((value, axis) => value - a[axis]);
    const v = c.map((value, axis) => value - a[axis]);
    const cross = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const area = Math.hypot(...cross) / 2;
    if (area <= 1e-12) continue;
    const nz = cross[2] / (area * 2);
    const centroidZ = (a[2] + b[2] + c[2]) / 3;
    surfaceAreaMm2 += area;
    const isBedContact = centroidZ <= minZ + bedTolerance && nz <= -cosineContact;
    if (nz < 0) {
      downwardFaceCount += 1;
      downwardAreaMm2 += area;
      const planeAngleDeg = Math.acos(clamp(Math.abs(nz), 0, 1)) * 180 / Math.PI;
      // A flat underside that actually touches the build plate is not a support overhang.
      if (!isBedContact && planeAngleDeg < threshold) {
        overhangFaceCount += 1;
        overhangAreaMm2 += area;
        overhangProjectedAreaMm2 += area * Math.abs(nz);
      }
    }
    if (isBedContact) {
      contactFaceCount += 1;
      contactAreaMm2 += area * Math.abs(nz);
    }
  }
  const overhangRiskPercent = surfaceAreaMm2 ? overhangAreaMm2 / surfaceAreaMm2 * 100 : 0;
  const footprintAreaMm2 = totalBounds[0] * totalBounds[1];
  const contactRatio = footprintAreaMm2 ? contactAreaMm2 / footprintAreaMm2 : 0;
  const supportRecommended = overhangAreaMm2 > 1e-4;
  const stability = contactAreaMm2 < Math.max(25, footprintAreaMm2 * 0.025) ? 'low' : contactRatio < 0.12 ? 'medium' : 'good';
  const warnings = [];
  if (supportRecommended) warnings.push({ code: 'SUPPORT_OVERHANG', areaMm2: Number(overhangAreaMm2.toFixed(2)), percent: Number(overhangRiskPercent.toFixed(2)), message: 'Downward-facing surfaces exceed the selected overhang threshold; inspect support needs in the slicer.' });
  if (stability === 'low') warnings.push({ code: 'LOW_BED_CONTACT', contactAreaMm2: Number(contactAreaMm2.toFixed(2)), message: 'The estimated bed contact area is small; use a brim, raft or a revised orientation if needed.' });
  if (stability === 'medium') warnings.push({ code: 'LIMITED_BED_CONTACT', contactAreaMm2: Number(contactAreaMm2.toFixed(2)), message: 'Bed contact is moderate; verify adhesion and first-layer stability.' });
  return {
    schema: 'pcp-moldlab-printability-1.0',
    orientationId: orientation?.id ?? 'natural',
    minimumOverhangAngleDeg: threshold,
    surfaceAreaMm2: Number(surfaceAreaMm2.toFixed(3)),
    downwardAreaMm2: Number(downwardAreaMm2.toFixed(3)),
    overhangAreaMm2: Number(overhangAreaMm2.toFixed(3)),
    overhangProjectedAreaMm2: Number(overhangProjectedAreaMm2.toFixed(3)),
    overhangRiskPercent: Number(overhangRiskPercent.toFixed(2)),
    overhangFaceCount,
    downwardFaceCount,
    contactAreaMm2: Number(contactAreaMm2.toFixed(3)),
    contactFaceCount,
    footprintAreaMm2: Number(footprintAreaMm2.toFixed(3)),
    contactRatio: Number(contactRatio.toFixed(4)),
    stability,
    supportRecommended,
    bedMinZ: Number(minZ.toFixed(4)),
    heightMm: Number((maxZ - minZ).toFixed(3)),
    warnings,
    accuracy: 'Mesh-derived screening estimate; it does not reproduce slicer support generation, adhesion physics or material behaviour.',
  };
}

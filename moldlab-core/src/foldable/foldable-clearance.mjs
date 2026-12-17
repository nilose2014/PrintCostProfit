/**
 * MoldLab Core swept-envelope clearance solver for Apilado drawers.
 *
 * Collision checks are derived from the same dimensional contract that builds
 * each printable drawer. Floor, both curved walls, cheeks, internal bearing
 * ledges and heel are sampled and swept about the manufactured hinge axis.
 * This keeps Normal and Eco previews consistent with their STL/3MF geometry.
 */
import { resolveApiladoHingeDesign } from './foldable-apilado-hinge.mjs';
import { resolveApiladoDrawerDesign } from './foldable-apilado-drawer.mjs';

const TAU = Math.PI * 2;
const rad = (degrees) => degrees * Math.PI / 180;
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

function interpolateProfile(profile, z) {
  if (z <= profile[0][0]) return profile[0][1];
  for (let index = 1; index < profile.length; index += 1) {
    if (z <= profile[index][0]) {
      const [za, ra] = profile[index - 1];
      const [zb, rb] = profile[index];
      const ratio = (z - za) / (zb - za || 1);
      return ra + (rb - ra) * ratio;
    }
  }
  return profile[profile.length - 1][1];
}

function radialSpanAtZ(profile, z) {
  const intersections = [];
  for (let index = 0; index < profile.length; index += 1) {
    const [ra, za] = profile[index];
    const [rb, zb] = profile[(index + 1) % profile.length];
    const low = Math.min(za, zb), high = Math.max(za, zb);
    if (z < low - 1e-8 || z > high + 1e-8) continue;
    if (Math.abs(zb - za) <= 1e-8) {
      if (Math.abs(z - za) <= 1e-8) intersections.push(ra, rb);
      continue;
    }
    const ratio = (z - za) / (zb - za);
    intersections.push(ra + (rb - ra) * ratio);
  }
  if (!intersections.length) return null;
  return [Math.min(...intersections), Math.max(...intersections)];
}

/** Resolve the collision envelope from the physical drawer dimensions. */
export function resolveApiladoDrawerClearanceEnvelope(options, dimensions, floorIndex = 0) {
  const section = dimensions?.tubeSections?.[floorIndex];
  if (!section) throw new RangeError(`No existe el piso Apilado ${floorIndex + 1}.`);
  const hinge = resolveApiladoHingeDesign(options, { petalHeightMm: options.floorHeightMm });
  const innerRadius = section.footApothemMm + hinge.barrelOuterRadiusMm + 0.8;
  const outerRadius = dimensions.compartmentOuterRadiusMm;
  const baseZ = dimensions.floorBaseZsMm[floorIndex];
  const design = resolveApiladoDrawerDesign({
    startAngle: 0,
    angleWidth: rad(dimensions.petalCoverageDeg),
    z0: baseZ,
    height: options.floorHeightMm,
    innerRadius,
    outerRadius,
    hingeBarrelOuterRadius: hinge.barrelOuterRadiusMm,
    wall: options.wallMm,
    outerWallThickness: options.drawerOuterWallMm,
    floorThickness: options.drawerFloorMm,
  });
  const floorThickness = design.floorThicknessMm;
  const wallThickness = design.wallThicknessMm;
  const outerWallThickness = design.outerWallThicknessMm;
  const zWall = baseZ + floorThickness - design.wallBaseOverlapMm;
  const topZ = baseZ + design.heightMm;
  const hingeRadius = innerRadius + hinge.barrelOuterRadiusMm;
  const sideProfile = [
    [innerRadius + design.sideInnerOffsetMm, zWall - Math.min(0.05, design.wallBaseOverlapMm * 0.625)],
    [outerRadius + design.sideOuterOffsetMm, zWall - Math.min(0.05, design.wallBaseOverlapMm * 0.625)],
    [outerRadius + design.sideTopOuterOffsetMm, topZ],
    [innerRadius + design.sideTopInnerOffsetMm, topZ - design.sideTopInsetMm],
  ];
  const ledge = Object.freeze({
    startRadius: design.ledgeStartRadiusMm,
    endRadius: design.ledgeEndRadiusMm,
    bottomZ: zWall + design.supportLedgeElevationMm,
    topZ: zWall + design.supportLedgeElevationMm + design.supportLedgeThicknessMm,
    angleInsetRad: design.supportLedgeAngleInsetRad,
    halfTangentialThickness: design.supportLedgeHalfThicknessMm,
  });
  const heel = Object.freeze({
    centreRadius: innerRadius + wallThickness * 0.65,
    radialHalfWidth: design.heelRadialWidthMm,
    tangentialHalfWidth: design.heelTangentialWidthMm,
    bottomZ: baseZ,
    topZ: baseZ + design.heelHeightMm * 2,
  });
  return {
    floorIndex: floorIndex + 1,
    baseZ,
    hingeRadius,
    hingeZOffset: hinge.barrelOuterRadiusMm + 0.2,
    floorThickness,
    wallThickness,
    outerWallThickness,
    innerWallHeight: design.innerWallHeightMm,
    zWall,
    topZ,
    outerRadius,
    innerRadius,
    floorInnerRadius: innerRadius - Math.min(0.6, wallThickness * 0.375),
    floorOuterRadius: outerRadius + Math.min(0.25, outerWallThickness * 0.125),
    innerWallRootRadius: design.innerWallRootRadiusMm,
    halfAngle: rad(dimensions.petalCoverageDeg / 2),
    count: options.petalCount,
    outerProfile: design.outerWallProfile.map((station) => [
      zWall + (topZ - zWall) * station.zFraction,
      outerRadius + station.radialOffsetMm,
    ]),
    innerProfile: design.innerWallProfile.map((station) => [
      zWall + design.innerWallHeightMm * station.zFraction,
      design.innerWallRootRadiusMm + station.radialOffsetMm,
    ]),
    sideProfile,
    sideWallAngleInsetRad: design.sideWallAngleInsetRad,
    supportLedge: ledge,
    heel,
    design,
  };
}

function addPolarSamples(target, envelope, radius, z, angularSteps = 6) {
  for (let index = 0; index <= angularSteps; index += 1) {
    const angle = -envelope.halfAngle + 2 * envelope.halfAngle * index / angularSteps;
    target.push([radius * Math.cos(angle), radius * Math.sin(angle), z]);
  }
}

function createDrawerShellSamples(envelope) {
  const points = [];
  const radialSteps = 6;
  const zSteps = 5;
  const sampleProfile = (profile, thickness, steps) => {
    for (let segment = 0; segment < profile.length - 1; segment += 1) {
      const [za, ra] = profile[segment];
      const [zb, rb] = profile[segment + 1];
      for (let step = 0; step <= steps; step += 1) {
        const z = za + (zb - za) * step / steps;
        const radius = ra + (rb - ra) * step / steps;
        addPolarSamples(points, envelope, radius, z);
        addPolarSamples(points, envelope, radius - thickness, z);
      }
    }
  };

  // Bottom plate: both printable faces and the exact sector radii.
  for (let iz = 0; iz <= 1; iz += 1) {
    const z = envelope.baseZ + envelope.floorThickness * iz;
    for (let ir = 0; ir <= radialSteps; ir += 1) {
      const radius = envelope.floorInnerRadius
        + (envelope.floorOuterRadius - envelope.floorInnerRadius) * ir / radialSteps;
      addPolarSamples(points, envelope, radius, z);
    }
  }

  // Curved outside and inner return walls use the same stations as the solid builder.
  sampleProfile(envelope.outerProfile, envelope.outerWallThickness, zSteps);
  sampleProfile(envelope.innerProfile, envelope.wallThickness, 3);

  // Two cheek walls follow the actual tapered side profile, including their top inset.
  for (const sign of [-1, 1]) {
    const sideAngle = sign * (envelope.halfAngle - envelope.sideWallAngleInsetRad);
    for (let segment = 0; segment < envelope.sideProfile.length - 1; segment += 1) {
      const [ra, za] = envelope.sideProfile[segment];
      const [rb, zb] = envelope.sideProfile[segment + 1];
      for (let step = 0; step <= zSteps; step += 1) {
        const ratio = step / zSteps;
        const radius = ra + (rb - ra) * ratio;
        const z = za + (zb - za) * ratio;
        for (const offset of [-envelope.wallThickness / 2, envelope.wallThickness / 2]) {
          const angle = sideAngle + offset / Math.max(1, radius);
          points.push([radius * Math.cos(angle), radius * Math.sin(angle), z]);
        }
      }
    }
  }

  // The two bearing ledges are part of the moving shell and must be included in the sweep.
  const ledge = envelope.supportLedge;
  for (const sign of [-1, 1]) {
    const sideAngle = sign * (envelope.halfAngle - ledge.angleInsetRad);
    for (let ir = 0; ir <= radialSteps; ir += 1) {
      const radius = ledge.startRadius + (ledge.endRadius - ledge.startRadius) * ir / radialSteps;
      for (const z of [ledge.bottomZ, ledge.topZ]) {
        for (const offset of [-ledge.halfTangentialThickness, ledge.halfTangentialThickness]) {
          const angle = sideAngle + offset / Math.max(1, radius);
          points.push([radius * Math.cos(angle), radius * Math.sin(angle), z]);
        }
      }
    }
  }

  // Heel / stop block: sample the six faces of the oriented radial-tangential box.
  const heel = envelope.heel;
  for (let ix = 0; ix <= 2; ix += 1) {
    const x = heel.centreRadius - heel.radialHalfWidth + 2 * heel.radialHalfWidth * ix / 2;
    for (let iy = 0; iy <= 2; iy += 1) {
      const y = -heel.tangentialHalfWidth + 2 * heel.tangentialHalfWidth * iy / 2;
      for (const z of [heel.bottomZ, heel.topZ]) points.push([x, y, z]);
    }
  }
  return points;
}

function rotateDrawerPoint(point, envelope, hingeWorldZ, angleDeg) {
  const angle = rad(angleDeg);
  const c = Math.cos(angle), s = Math.sin(angle);
  const localX = point[0] - envelope.hingeRadius;
  const localZ = point[2] - hingeWorldZ;
  return [
    envelope.hingeRadius + localX * c + localZ * s,
    point[1],
    hingeWorldZ - localX * s + localZ * c,
  ];
}

function angleDistance(a, b) {
  let delta = a - b;
  while (delta > Math.PI) delta -= TAU;
  while (delta < -Math.PI) delta += TAU;
  return Math.abs(delta);
}

function pointInDrawerMaterial(worldPoint, envelope, liftMm, openAngleDeg, clearanceMm, centreAngle) {
  const centreCos = Math.cos(centreAngle), centreSin = Math.sin(centreAngle);
  const localWorldX = worldPoint[0] * centreCos + worldPoint[1] * centreSin;
  const localWorldY = -worldPoint[0] * centreSin + worldPoint[1] * centreCos;
  const hingeWorldZ = envelope.baseZ + liftMm + envelope.hingeZOffset;
  const dx = localWorldX - envelope.hingeRadius;
  const dz = worldPoint[2] - hingeWorldZ;
  const angle = rad(openAngleDeg);
  const c = Math.cos(angle), s = Math.sin(angle);
  const localX = dx * c - dz * s;
  const localZ = dz * c + dx * s;
  const radius = envelope.hingeRadius + localX;
  const z = hingeWorldZ + localZ;
  if (radius <= 0) return false;

  const angularDelta = Math.atan2(localWorldY, radius);
  const angularMargin = clearanceMm / Math.max(1, radius);
  if (Math.abs(angularDelta) > envelope.halfAngle + angularMargin) return false;

  // Floor plate, including the exact inset/overhang used by the STL mesh.
  if (z >= envelope.baseZ - clearanceMm
      && z <= envelope.baseZ + envelope.floorThickness + clearanceMm
      && radius >= envelope.floorInnerRadius - clearanceMm
      && radius <= envelope.floorOuterRadius + clearanceMm) return true;

  // Curved outside wall.
  if (z >= envelope.zWall - clearanceMm && z <= envelope.topZ + clearanceMm) {
    const outerAtZ = interpolateProfile(envelope.outerProfile, z);
    if (radius >= outerAtZ - envelope.outerWallThickness - clearanceMm
        && radius <= outerAtZ + clearanceMm) return true;
  }

  // Inner retaining wall.
  if (z >= envelope.zWall - clearanceMm
      && z <= envelope.zWall + envelope.innerWallHeight + clearanceMm) {
    const innerAtZ = interpolateProfile(envelope.innerProfile, z);
    if (radius >= innerAtZ - envelope.wallThickness - clearanceMm
        && radius <= innerAtZ + clearanceMm) return true;
  }

  // Tapered radial cheeks, checked against their true profile at this height.
  const sideSpan = radialSpanAtZ(envelope.sideProfile, z);
  if (sideSpan) {
    const sideBand = (envelope.wallThickness / 2 + clearanceMm) / Math.max(1, radius);
    for (const sign of [-1, 1]) {
      const sideAngle = sign * (envelope.halfAngle - envelope.sideWallAngleInsetRad);
      if (angleDistance(angularDelta, sideAngle) <= sideBand
          && radius >= sideSpan[0] - clearanceMm
          && radius <= sideSpan[1] + clearanceMm) return true;
    }
  }

  // Bearing ledges at the two inner sides.
  const ledge = envelope.supportLedge;
  if (z >= ledge.bottomZ - clearanceMm && z <= ledge.topZ + clearanceMm
      && radius >= ledge.startRadius - clearanceMm && radius <= ledge.endRadius + clearanceMm) {
    const ledgeBand = (ledge.halfTangentialThickness + clearanceMm) / Math.max(1, radius);
    for (const sign of [-1, 1]) {
      const sideAngle = sign * (envelope.halfAngle - ledge.angleInsetRad);
      if (angleDistance(angularDelta, sideAngle) <= ledgeBand) return true;
    }
  }

  // Rear heel is the physical stop that rests against the crown.
  const heel = envelope.heel;
  if (z >= heel.bottomZ - clearanceMm && z <= heel.topZ + clearanceMm
      && radius >= heel.centreRadius - heel.radialHalfWidth - clearanceMm
      && radius <= heel.centreRadius + heel.radialHalfWidth + clearanceMm
      && Math.abs(localWorldY) <= heel.tangentialHalfWidth + clearanceMm) return true;

  return false;
}

function baseContainsMaterial(point, options, dimensions, clearanceMm) {
  const radius = Math.hypot(point[0], point[1]);
  const z = point[2];
  const floorTop = dimensions.baseOriginZMm + options.baseThicknessMm;
  const wallTop = floorTop + options.baseStorageHeightMm;
  const inner = dimensions.baseStorageInnerRadiusMm;
  const outer = dimensions.baseStorageOuterRadiusMm;
  const wall = Math.max(1.6, options.baseWallMm);
  if (z >= floorTop - clearanceMm && z <= floorTop + clearanceMm
      && radius >= inner - clearanceMm && radius <= outer + wall + clearanceMm) return true;

  const outerRadiusAtZ = outer + wall - Math.max(0, z - floorTop) * Math.tan(rad(options.baseRimTaperDeg));
  if (z >= floorTop - clearanceMm && z <= wallTop + clearanceMm
      && radius >= outerRadiusAtZ - wall - clearanceMm
      && radius <= outerRadiusAtZ + clearanceMm) return true;

  if (options.baseRearWallHeightMm > 0) {
    const innerTop = Math.min(wallTop, floorTop + options.baseRearWallHeightMm);
    if (z >= floorTop - clearanceMm && z <= innerTop + clearanceMm
        && radius >= inner - clearanceMm && radius <= inner + wall + clearanceMm) return true;
  }

  const dividerHalfWidth = (wall / 2 + clearanceMm) / Math.max(1, radius);
  const step = TAU / options.petalCount;
  for (let index = 0; index < options.petalCount; index += 1) {
    const dividerAngle = (index + 0.5) * step;
    let delta = Math.atan2(point[1], point[0]) - dividerAngle;
    while (delta > Math.PI) delta -= TAU;
    while (delta < -Math.PI) delta += TAU;
    if (Math.abs(delta) <= dividerHalfWidth
        && radius >= inner - wall && radius <= outer + wall
        && z >= floorTop - clearanceMm && z <= wallTop + clearanceMm) return true;
  }
  return false;
}

function collidesWithLowerTier(point, lower, lowerLift, lowerAngle, clearanceMm) {
  for (let drawerIndex = 0; drawerIndex < lower.count; drawerIndex += 1) {
    const centreAngle = drawerIndex * TAU / lower.count;
    if (pointInDrawerMaterial(point, lower, lowerLift, lowerAngle, clearanceMm, centreAngle)) return true;
  }
  return false;
}

function isDrawerPoseSafe(angleDeg, upper, upperLift, lower, lowerLift, lowerAngle, options, dimensions) {
  const hingeWorldZ = upper.baseZ + upperLift + upper.hingeZOffset;
  const collisionClearance = Math.max(0, Number(options.drawerMotionClearanceMm) || 0);
  const worldFloor = -(collisionClearance * 0.5);
  for (const localPoint of upper.samples) {
    const worldPoint = rotateDrawerPoint([
      localPoint[0], localPoint[1], localPoint[2] + upperLift,
    ], upper, hingeWorldZ, angleDeg);
    if (worldPoint[2] < worldFloor) return false;
    const collides = lower
      ? collidesWithLowerTier(worldPoint, lower, lowerLift, lowerAngle, collisionClearance)
      : baseContainsMaterial(worldPoint, options, dimensions, collisionClearance);
    if (collides) return false;
  }
  return true;
}

function maxCollisionFreeAngle(upper, upperLift, lower, lowerLift, lowerAngle, options, dimensions) {
  const requested = clamp(Number(options.openingAngleDeg) || 0, 0, 60);
  if (requested <= 0) return 0;
  if (isDrawerPoseSafe(0, upper, upperLift, lower, lowerLift, lowerAngle, options, dimensions) === false) return 0;

  // Stop at the first collision, then refine the first-contact boundary.
  let safe = 0;
  let collision = null;
  const coarseStep = 1;
  for (let angle = coarseStep; angle <= requested + 1e-8; angle += coarseStep) {
    const candidate = Math.min(requested, angle);
    if (!isDrawerPoseSafe(candidate, upper, upperLift, lower, lowerLift, lowerAngle, options, dimensions)) {
      collision = candidate;
      break;
    }
    safe = candidate;
    if (candidate >= requested) return requested;
  }
  if (collision == null) return safe;
  let low = safe, high = collision;
  for (let iteration = 0; iteration < 12; iteration += 1) {
    const middle = (low + high) / 2;
    if (isDrawerPoseSafe(middle, upper, upperLift, lower, lowerLift, lowerAngle, options, dimensions)) low = middle;
    else high = middle;
  }
  return low < 0.25 ? 0 : low;
}

export function resolveSafeFoldableDrawerAngles(options, dimensions, liftByFloor = []) {
  if (options?.model && options.model !== 'apilado') return Object.freeze([null]);
  const floorCount = Math.max(1, Number(options.floors) || 1);
  const lift = Array.from({ length: floorCount + 1 }, (_, index) => Math.max(0, Number(liftByFloor[index]) || 0));
  const envelopes = Array.from({ length: floorCount }, (_, index) => {
    const envelope = resolveApiladoDrawerClearanceEnvelope(options, dimensions, index);
    envelope.samples = createDrawerShellSamples(envelope);
    return envelope;
  });
  const safeAngles = [null];
  for (let floorIndex = 0; floorIndex < floorCount; floorIndex += 1) {
    const upper = envelopes[floorIndex];
    const lower = floorIndex > 0 ? envelopes[floorIndex - 1] : null;
    const lowerLift = floorIndex > 0 ? lift[floorIndex] : 0;
    const lowerAngle = floorIndex > 0 ? safeAngles[floorIndex] : 0;
    const angle = maxCollisionFreeAngle(
      upper, lift[floorIndex + 1], lower, lowerLift, lowerAngle, options, dimensions,
    );
    safeAngles.push(angle);
  }
  return Object.freeze(safeAngles);
}

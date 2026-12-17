import {
  THERMOFORM_GRAPA_REFERENCE_BASE_MM,
  THERMOFORM_GRAPA_REFERENCE_HOLE_WIDTH_MM,
  THERMOFORM_GRAPA_REFERENCE_HOLE_DEPTH_MM,
  THERMOFORM_GRAPA_REFERENCE_OUTER_WEB_MM,
} from '../fabrication/thermoform-grapa-hole-profile.mjs?build=2.1.0';

export { THERMOFORM_GRAPA_REFERENCE_BASE_MM, THERMOFORM_GRAPA_REFERENCE_HOLE_WIDTH_MM, THERMOFORM_GRAPA_REFERENCE_HOLE_DEPTH_MM, THERMOFORM_GRAPA_REFERENCE_OUTER_WEB_MM };

/**
 * PCP-authored adaptive C-channel clip for two thermoformed laminate edges.
 * The clip is generated from measured contour height and mould-base thickness;
 * no external mesh or stored foreign profile is used.
 */
const finitePositive = (value, label, fallback = null) => {
  const number = Number(value);
  if (Number.isFinite(number) && number > 0) return number;
  if (fallback !== null) return fallback;
  throw new RangeError(`${label} must be a positive finite number.`);
};
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const round = (value, digits = 4) => Number(Number(value).toFixed(digits));


/**
 * Resolve the complete clip and matching seat from physical project values.
 * At a 3 mm base the D-seat remains 11.1544 x 6.0098 mm; all seat and clip
 * dimensions scale with a thinner/thicker base. The internal channel instead
 * follows the measured contour height of both mating laminate profiles.
 */
export function resolveThermoformGrapaClipDimensions({
  baseThicknessMm = THERMOFORM_GRAPA_REFERENCE_BASE_MM,
  profileHeightPerLaminateMm = 3.4,
  clipLengthMm = 5,
  totalChannelClearanceMm = 0.3,
  referenceBaseMm = THERMOFORM_GRAPA_REFERENCE_BASE_MM,
  referenceWallMm = 1.05,
  referenceMouthMm = 1.2,
} = {}) {
  const base = finitePositive(baseThicknessMm, 'baseThicknessMm');
  const referenceBase = finitePositive(referenceBaseMm, 'referenceBaseMm');
  const profileHeight = finitePositive(profileHeightPerLaminateMm, 'profileHeightPerLaminateMm');
  const baseScale = base / referenceBase;
  const pairHeight = profileHeight * 2;
  const channelClearance = clamp(Number(totalChannelClearanceMm) || 0.3, 0.15, 0.8);
  const channelHeight = pairHeight + channelClearance;
  const wall = finitePositive(referenceWallMm, 'referenceWallMm') * baseScale;
  const mouth = finitePositive(referenceMouthMm, 'referenceMouthMm') * baseScale;
  if (wall < 0.35 || mouth < 0.2) throw new RangeError('The selected base is too thin for a printable, proportionally scaled PCP C-clip.');
  const holeWidth = THERMOFORM_GRAPA_REFERENCE_HOLE_WIDTH_MM * baseScale;
  const holeDepth = THERMOFORM_GRAPA_REFERENCE_HOLE_DEPTH_MM * baseScale;
  const outerWeb = THERMOFORM_GRAPA_REFERENCE_OUTER_WEB_MM * baseScale;
  const bodyDepth = Math.max(2 * wall + 0.8 * baseScale, holeDepth - 0.08 * baseScale);
  const clipLength = finitePositive(clipLengthMm, 'clipLengthMm') * baseScale;
  const outerHeight = channelHeight + 2 * wall;
  if (bodyDepth <= 2 * wall + 0.4) throw new RangeError('The adaptive grapa is too thin for its retaining walls.');
  if (mouth >= channelHeight - 2 * wall) throw new RangeError('The grapa entry throat must remain narrower than its inner channel.');
  return Object.freeze({
    baseThicknessMm: round(base), referenceBaseMm: round(referenceBase), baseScale: round(baseScale, 6),
    profileHeightPerLaminateMm: round(profileHeight), combinedProfileHeightMm: round(pairHeight),
    channelClearanceMm: round(channelClearance), innerChannelHeightMm: round(channelHeight),
    wallMm: round(wall), mouthOpeningMm: round(mouth),
    clipDepthMm: round(bodyDepth), clipLengthMm: round(clipLength),
    clipOuterHeightMm: round(outerHeight), clipOuterWidthMm: round(bodyDepth),
    meshSeatWidthMm: round(holeWidth), meshSeatDepthMm: round(holeDepth),
    meshSeatInsetMm: round(holeDepth / 2 + outerWeb), outerWebMm: round(outerWeb),
    edgeInsertionDepthMm: round(Math.max(0, holeDepth - outerWeb)),
    sideWallMm: round(wall), geometryProfile: 'pcp-adaptive-c-channel-v1',
  });
}

function roundedRectangle(width, height, radius, segments = 6) {
  const hw = width / 2, hh = height / 2, r = clamp(radius, 0, Math.min(hw, hh));
  const corners = [
    { x: hw - r, y: hh - r, start: 0 },
    { x: -hw + r, y: hh - r, start: 90 },
    { x: -hw + r, y: -hh + r, start: 180 },
    { x: hw - r, y: -hh + r, start: 270 },
  ];
  const points = [];
  for (const corner of corners) {
    for (let index = 0; index <= segments; index += 1) {
      const angle = (corner.start + index * 90 / segments) * Math.PI / 180;
      points.push([round(corner.x + Math.cos(angle) * r, 7), round(corner.y + Math.sin(angle) * r, 7)]);
    }
  }
  return points;
}

/** Return PCP-authored loops for the C-channel profile, useful for previews and validation. */
export function createThermoformGrapaClipProfile(dimensions) {
  if (!dimensions || typeof dimensions !== 'object') throw new TypeError('Resolved grapa dimensions are required.');
  const depth = finitePositive(dimensions.clipDepthMm, 'clipDepthMm');
  const outerHeight = finitePositive(dimensions.clipOuterHeightMm, 'clipOuterHeightMm');
  const channelHeight = finitePositive(dimensions.innerChannelHeightMm, 'innerChannelHeightMm');
  const wall = finitePositive(dimensions.wallMm, 'wallMm');
  const mouth = finitePositive(dimensions.mouthOpeningMm, 'mouthOpeningMm');
  if (channelHeight + 2 * wall > outerHeight + 1e-4) throw new RangeError('The inner channel exceeds the clip outer height.');
  const innerWidth = depth - wall * 1.45;
  if (innerWidth <= wall * 0.75) throw new RangeError('The grapa has insufficient material around its channel.');
  const cavityCentreX = -wall * 0.18;
  const scale = Number(dimensions.baseScale) || 1;
  const cavity = roundedRectangle(innerWidth, channelHeight, Math.min(wall * 0.24, 0.35 * scale), 5)
    .map(([x, y]) => [round(x + cavityCentreX), y]);
  const throatWidth = wall * 1.7 + 0.35 * scale;
  const throatCentreX = depth / 2 - throatWidth / 2 + 0.06 * scale;
  const throat = roundedRectangle(throatWidth, mouth, Math.min(mouth * 0.18, 0.18 * scale), 4)
    .map(([x, y]) => [round(x + throatCentreX), y]);
  const outer = roundedRectangle(depth, outerHeight, Math.min(wall * 0.55, 0.85 * scale), 7);
  return Object.freeze({ outer, cavity, throat, winding: 'counter-clockwise' });
}

/**
 * Build the detached clip pair: one assembly solid and one bed-flat print mesh.
 * The channel receives both mating profiles axially; its retaining mouth stays
 * narrower than the channel while the walls are sized from base thickness.
 */
export function buildThermoformGrapaClip(runtime, options = {}) {
  if (!runtime?.CrossSection?.ofPolygons || !runtime?.CrossSection?.union) {
    throw new TypeError('A ready Manifold runtime with CrossSection boolean operations is required.');
  }
  const dimensions = resolveThermoformGrapaClipDimensions(options);
  const profile = createThermoformGrapaClipProfile(dimensions);
  let outer, cavity, throat, opening, section, printSolid, assemblySolid;
  try {
    outer = runtime.CrossSection.ofPolygons([profile.outer], 'Positive');
    cavity = runtime.CrossSection.ofPolygons([profile.cavity], 'Positive');
    throat = runtime.CrossSection.ofPolygons([profile.throat], 'Positive');
    opening = runtime.CrossSection.union([cavity, throat]);
    section = outer.subtract(opening);
    if (!section || section.isEmpty() || section.area() <= 0) throw new Error('The PCP C-channel profile is empty.');
    printSolid = section.extrude(dimensions.clipLengthMm);
    assemblySolid = section.extrude(dimensions.clipLengthMm)
      .rotate([90, 0, 90])
      .translate([-dimensions.clipLengthMm / 2, -dimensions.meshSeatInsetMm, 0]);
    for (const [label, solid] of [['print', printSolid], ['assembly', assemblySolid]]) {
      if (solid.status() !== 'NoError' || solid.volume() <= 0) throw new Error(`The PCP ${label} grapa is not a valid printable solid.`);
    }
    return { assemblySolid, printSolid, dimensions, profile };
  } catch (error) {
    printSolid?.delete?.(); assemblySolid?.delete?.();
    throw error;
  } finally {
    section?.delete?.(); opening?.delete?.(); cavity?.delete?.(); throat?.delete?.(); outer?.delete?.();
  }
}

/** PCP / MoldLab Core — reusable planar connectors aligned to thermoform edges. */
import { calculateEdgeRotationClearance, normaliseThermoformEdgeFrame } from './accessory-edge-frame.mjs';
const keep = (register, value) => (typeof register === 'function' ? register(value) : value);
const numberOr = (value, fallback = 0) => Number.isFinite(Number(value)) ? Number(value) : fallback;
const positive = (value, label, fallback) => {
  const result = Number.isFinite(Number(value)) ? Number(value) : fallback;
  if (result <= 0) throw new RangeError(`${label} must be positive.`);
  return result;
};
const segmentCount = (value, fallback, label) => {
  const count = Number.isInteger(Number(value)) ? Number(value) : fallback;
  if (count < 8 || count > 256) throw new RangeError(`${label} must be an integer between 8 and 256.`);
  return count;
};

/** Build a planar question-mark hook and measure contact at its curved tip. */
export function buildQuestionHookEdgeGeometry(wasm, register, {
  point, normal, tangent, innerRadiusMm, bodyWidthMm, reverse = false,
  rotationDegrees = 0, outwardOffsetMm = 0, filledSilhouette,
  insertionDepthMm = 2, tipDegrees = -35,
} = {}) {
  if (!wasm?.CrossSection || !filledSilhouette) throw new TypeError('A Manifold runtime and filled silhouette are required for hook geometry.');
  const frame = normaliseThermoformEdgeFrame({ point, normal, tangent });
  const ri = positive(innerRadiusMm, 'Hook inner radius', 0.01);
  const width = positive(bodyWidthMm, 'Hook body width', 0.01);
  const angle = numberOr(rotationDegrees);
  const offset = Math.max(0, numberOr(outwardOffsetMm));
  const rm = ri + width / 2;
  const clearance = angle ? calculateEdgeRotationClearance(width / 2, angle) : 0;
  const depth = Math.max(2.5, numberOr(insertionDepthMm, 2)) + 2 * clearance;
  const yc = rm + 0.6 * ri + 0.5 + offset;
  const stem = keep(register, new wasm.CrossSection([[[-width / 2, -depth], [width / 2, -depth], [width / 2, yc], [-width / 2, yc]]], 'Positive'));
  const outerCircle = keep(register, wasm.CrossSection.circle(ri + width, 64));
  const innerCircle = keep(register, wasm.CrossSection.circle(ri, 64));
  const ring = keep(register, keep(register, outerCircle.subtract(innerCircle)).translate([rm, yc]));
  const tipAngle = Math.max(-85, Math.min(0, numberOr(tipDegrees, -35)));
  const sector = [[rm, yc]];
  for (let degrees = tipAngle; degrees <= 180; degrees += 5) {
    const radians = (degrees * Math.PI) / 180;
    sector.push([rm + 3 * (ri + width) * Math.cos(radians), yc + 3 * (ri + width) * Math.sin(radians)]);
  }
  const sectorSection = keep(register, new wasm.CrossSection([sector], 'Positive'));
  const arc = keep(register, ring.intersect(sectorSection));
  const tipRadians = (tipAngle * Math.PI) / 180;
  const tip = keep(register, keep(register, wasm.CrossSection.circle(width / 2, 32)).translate([
    rm + rm * Math.cos(tipRadians), yc + rm * Math.sin(tipRadians),
  ]));
  const localHook = keep(register, keep(register, stem.add(arc)).add(tip));
  const tangentScale = reverse ? -1 : 1;
  const base = [frame.p[0] + frame.n[0] * clearance, frame.p[1] + frame.n[1] * clearance];
  const toWorld = ([x, y]) => [
    base[0] + frame.t[0] * x * tangentScale + frame.n[0] * y,
    base[1] + frame.t[1] * x * tangentScale + frame.n[1] * y,
  ];
  let section = keep(register, new wasm.CrossSection(localHook.toPolygons().map((points) => points.map(toWorld)), 'NonZero'));
  if (angle) {
    const trim = keep(register, filledSilhouette.offset(-depth + 2 * clearance, 'Round', 2, 32));
    section = keep(register, section.subtract(trim));
  }
  const stemClearance = keep(register, stem.offset(0.3, 'Square'));
  const curvedTip = keep(register, arc.add(tip));
  const tipWithoutStem = keep(register, curvedTip.subtract(stemClearance));
  const mappedTip = keep(register, new wasm.CrossSection(tipWithoutStem.toPolygons().map((points) => points.map(toWorld)), 'NonZero'));
  const contact = keep(register, mappedTip.intersect(filledSilhouette));
  return {
    section,
    center: toWorld([rm, yc]),
    tipContactAreaMm2: contact.area(),
    outwardClearanceMm: clearance,
    insertionDepthMm: depth,
  };
}

/** Build a circular/eyelet accessory and its joining stem along an edge. */
export function buildCircularThermoformEdgeConnector(wasm, register, {
  point, normal, outerRadiusMm, innerRadiusMm = 0, outwardOffsetMm = 0,
  hollow = true, stemDepthMm = 2.5, stemWidthFactor = 1.2,
  outerSegments = 48, innerSegments = 32,
} = {}) {
  if (!wasm?.CrossSection) throw new TypeError('A Manifold CrossSection runtime is required.');
  const frame = normaliseThermoformEdgeFrame({ point, normal });
  const outerRadius = positive(outerRadiusMm, 'Connector outer radius', 0.01);
  const innerRadius = Math.max(0, numberOr(innerRadiusMm));
  if (innerRadius >= outerRadius) throw new RangeError('Connector inner radius must be smaller than its outer radius.');
  const offset = Math.max(0, numberOr(outwardOffsetMm));
  const stemDepth = Math.max(0, numberOr(stemDepthMm, 2.5));
  const widthFactor = positive(stemWidthFactor, 'Connector stem width factor', 1.2);
  const outsideReach = outerRadius + 0.5 + offset;
  const center = [frame.p[0] + frame.n[0] * outsideReach, frame.p[1] + frame.n[1] * outsideReach];
  const connectorLength = outsideReach + stemDepth;
  const stemCenter = (outsideReach - stemDepth) / 2;
  const keepValue = (value) => keep(register, value);
  const stem = keepValue(wasm.CrossSection.square([connectorLength, outerRadius * widthFactor], true));
  const rotation = (Math.atan2(frame.n[1], frame.n[0]) * 180) / Math.PI;
  const rotated = keepValue(stem.rotate(rotation));
  const placed = keepValue(rotated.translate([
    frame.p[0] + frame.n[0] * stemCenter,
    frame.p[1] + frame.n[1] * stemCenter,
  ]));
  const outside = keepValue(keepValue(wasm.CrossSection.circle(outerRadius, segmentCount(outerSegments, 48, 'Outer segment count'))).translate(center));
  let section = keepValue(outside.add(placed));
  if (hollow && innerRadius > 0) {
    const hole = keepValue(keepValue(wasm.CrossSection.circle(innerRadius, segmentCount(innerSegments, 32, 'Inner segment count'))).translate(center));
    section = keepValue(section.subtract(hole));
  }
  return { section, center };
}

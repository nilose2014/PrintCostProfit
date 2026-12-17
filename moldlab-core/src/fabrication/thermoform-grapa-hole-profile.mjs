/**
 * Parametric through-hole for the removable thermoform edge clip.
 * The profile is PCP-authored: two cubic boundary curves and a flat heel,
 * with no stored point cloud copied from a foreign project or application.
 */
export const THERMOFORM_GRAPA_REFERENCE_BASE_MM = 3;
export const THERMOFORM_GRAPA_REFERENCE_HOLE_WIDTH_MM = 11.1544;
export const THERMOFORM_GRAPA_REFERENCE_HOLE_DEPTH_MM = 6.0098;
export const THERMOFORM_GRAPA_REFERENCE_OUTER_WEB_MM = 1.9901;
export const THERMOFORM_GRAPA_HOLE_POINT_COUNT = 180;

const finitePositive = (value, label, fallback) => {
  const number = Number(value);
  if (Number.isFinite(number) && number > 0) return number;
  if (fallback !== undefined) return fallback;
  throw new RangeError(`${label} must be a positive finite number.`);
};

function cubicBezier(p0, p1, p2, p3, count, { includeEnd = true } = {}) {
  const divisor = includeEnd ? count - 1 : count;
  return Array.from({ length: count }, (_, index) => {
    const t = index / divisor;
    const u = 1 - t;
    const a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, d = t * t * t;
    return [
      a * p0[0] + b * p1[0] + c * p2[0] + d * p3[0],
      a * p0[1] + b * p1[1] + c * p2[1] + d * p3[1],
    ];
  });
}

/**
 * Return a consistently wound, D-arch anchor hole in the local edge frame.
 * X follows the edge tangent; +Y points outwards. Bounds are centred at the
 * origin and exactly match the specified width/depth.
 */
export function createThermoformGrapaHoleRing({
  widthMm = 11.1544,
  depthMm = 6.0098,
  pointCount = THERMOFORM_GRAPA_HOLE_POINT_COUNT,
  crownOffsetRatio = -0.038,
  sideControlRatio = 0.46,
} = {}) {
  const width = finitePositive(widthMm, 'widthMm');
  const depth = finitePositive(depthMm, 'depthMm');
  if (!Number.isInteger(pointCount) || pointCount < 24 || pointCount % 2 !== 0) {
    throw new RangeError('pointCount must be an even integer of at least 24.');
  }
  const xLeft = -width / 2, xRight = width / 2;
  const xCrown = Math.max(xLeft + width * 0.2, Math.min(xRight - width * 0.2, width * crownOffsetRatio));
  const yTop = -depth / 2, yBottom = depth / 2;
  const sideControl = Math.max(0.2, Math.min(0.6, Number(sideControlRatio) || 0.46));
  const half = pointCount / 2;
  const crown = [xCrown, yTop];
  const leftFoot = [xLeft, yBottom];
  const rightFoot = [xRight, yBottom];
  const left = cubicBezier(
    crown,
    [xCrown - width * sideControl, yTop],
    [xLeft + width * 0.06, yBottom - depth * 0.19],
    leftFoot,
    half,
  );
  const right = cubicBezier(
    rightFoot,
    [xRight, yBottom - depth * 0.19],
    [xCrown + width * sideControl, yTop],
    crown,
    half,
    { includeEnd: false },
  );
  const ring = [...left, ...right];
  // CrossSection.ofPolygons(..., 'Positive') interprets the edge opening using
  // the established clockwise orientation of this local frame. Keep that
  // winding stable: reversing it changes a subtractive opening into a filled
  // island for the sheet-layout boolean pass.
  return ring.map(([x, y]) => [Number(x.toFixed(8)), Number(y.toFixed(8))]);
}

export function thermoformGrapaHoleMetrics(ring) {
  if (!Array.isArray(ring) || ring.length < 3) throw new TypeError('A closed grapa anchor ring is required.');
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity, twiceArea = 0;
  for (let index = 0; index < ring.length; index += 1) {
    const a = ring[index], b = ring[(index + 1) % ring.length];
    if (!Array.isArray(a) || !Array.isArray(b) || !Number.isFinite(a[0]) || !Number.isFinite(a[1])) {
      throw new TypeError('Grapa anchor ring contains an invalid vertex.');
    }
    minX = Math.min(minX, a[0]); minY = Math.min(minY, a[1]);
    maxX = Math.max(maxX, a[0]); maxY = Math.max(maxY, a[1]);
    twiceArea += a[0] * b[1] - b[0] * a[1];
  }
  return Object.freeze({
    widthMm: Number((maxX - minX).toFixed(4)),
    depthMm: Number((maxY - minY).toFixed(4)),
    areaMm2: Number((Math.abs(twiceArea) / 2).toFixed(4)),
    winding: twiceArea > 0 ? 'counter-clockwise' : 'clockwise',
    pointCount: ring.length,
  });
}

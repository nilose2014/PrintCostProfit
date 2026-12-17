/**
 * Manufacturing-focused vector path helpers for the MoldLab 2D editor.
 * All coordinates and distances are millimetres. Functions are deterministic
 * and DOM-free so they can be exercised independently of Electron/Workspace.
 */
const EPS = 1e-8;
const finite = (value, fallback = NaN) => Number.isFinite(Number(value)) ? Number(value) : fallback;
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

function cleanRing(ring) {
  if (!Array.isArray(ring)) throw new TypeError('A contour must be an array of points.');
  const points = [];
  for (const point of ring) {
    const x = finite(point?.[0]), y = finite(point?.[1]);
    if (!Number.isFinite(x) || !Number.isFinite(y)) throw new TypeError('Contour coordinates must be finite.');
    const previous = points.at(-1);
    if (!previous || Math.hypot(previous[0] - x, previous[1] - y) > EPS) points.push([x, y]);
  }
  if (points.length > 1 && Math.hypot(points[0][0] - points.at(-1)[0], points[0][1] - points.at(-1)[1]) <= EPS) points.pop();
  if (points.length < 3) throw new RangeError('A closed contour needs at least three distinct points.');
  return points;
}

export function insertDesignContourNode(contours, ringIndex, nodeIndex) {
  const rings = (contours || []).map(cleanRing);
  const ring = rings[ringIndex];
  if (!ring) throw new RangeError('Selected contour does not exist.');
  const index = Math.trunc(finite(nodeIndex, -1));
  if (index < 0 || index >= ring.length) throw new RangeError('Selected node does not exist.');
  const next = ring[(index + 1) % ring.length];
  const point = [(ring[index][0] + next[0]) / 2, (ring[index][1] + next[1]) / 2];
  ring.splice(index + 1, 0, point);
  return { contours: rings, ringIndex, nodeIndex: index + 1, point };
}

export function removeDesignContourNode(contours, ringIndex, nodeIndex) {
  const rings = (contours || []).map(cleanRing);
  const ring = rings[ringIndex];
  if (!ring) throw new RangeError('Selected contour does not exist.');
  const index = Math.trunc(finite(nodeIndex, -1));
  if (index < 0 || index >= ring.length) throw new RangeError('Selected node does not exist.');
  if (ring.length <= 3) throw new RangeError('A printable contour must retain at least three nodes.');
  ring.splice(index, 1);
  return { contours: rings, ringIndex, nodeIndex: Math.min(index, ring.length - 1) };
}

/** Round every corner using a sampled quadratic Bézier between adjacent edges. */
export function smoothDesignContours(contours, { tension = 0.22, segments = 6 } = {}) {
  const amount = finite(tension, 0.22), steps = Math.trunc(finite(segments, 6));
  if (!(amount > 0 && amount <= 0.49)) throw new RangeError('Curve tension must be greater than 0 and no more than 0.49.');
  if (!(steps >= 2 && steps <= 32)) throw new RangeError('Curve sampling must use between 2 and 32 segments.');
  return (contours || []).map((source) => {
    const ring = cleanRing(source), output = [];
    for (let index = 0; index < ring.length; index += 1) {
      const previous = ring[(index + ring.length - 1) % ring.length];
      const current = ring[index];
      const next = ring[(index + 1) % ring.length];
      const start = [current[0] + (previous[0] - current[0]) * amount, current[1] + (previous[1] - current[1]) * amount];
      const end = [current[0] + (next[0] - current[0]) * amount, current[1] + (next[1] - current[1]) * amount];
      for (let step = 0; step < steps; step += 1) {
        const t = step / steps, u = 1 - t;
        output.push([
          u * u * start[0] + 2 * u * t * current[0] + t * t * end[0],
          u * u * start[1] + 2 * u * t * current[1] + t * t * end[1],
        ]);
      }
    }
    return output;
  });
}

/** Build a closed ribbon around a cubic Bézier centreline. */
export function createBezierRibbonContour({ width = 60, height = 30, thickness = 3, segments = 64, bend = 0.65 } = {}) {
  const w = finite(width, NaN), h = finite(height, NaN), t = finite(thickness, NaN);
  const count = Math.trunc(finite(segments, 64)), bendRatio = finite(bend, 0.65);
  if (!(w >= 2 && w <= 1000 && h >= 0 && h <= 1000 && t >= 0.4 && t <= 100 && t < Math.max(w, h))) throw new RangeError('Bezier ribbon dimensions are outside the allowed range.');
  if (!(count >= 8 && count <= 512)) throw new RangeError('Bezier ribbon needs between 8 and 512 samples.');
  if (!(bendRatio >= 0 && bendRatio <= 1)) throw new RangeError('Bezier bend must be between 0 and 1.');
  const p0 = [-w / 2, 0], p1 = [-w / 2 + w * bendRatio, -h / 2], p2 = [w / 2 - w * bendRatio, h / 2], p3 = [w / 2, 0];
  const centre = [];
  for (let index = 0; index <= count; index += 1) {
    const u = index / count, v = 1 - u;
    centre.push([
      v ** 3 * p0[0] + 3 * v * v * u * p1[0] + 3 * v * u * u * p2[0] + u ** 3 * p3[0],
      v ** 3 * p0[1] + 3 * v * v * u * p1[1] + 3 * v * u * u * p2[1] + u ** 3 * p3[1],
    ]);
  }
  const left = [], right = [];
  for (let index = 0; index < centre.length; index += 1) {
    const before = centre[Math.max(0, index - 1)], after = centre[Math.min(centre.length - 1, index + 1)];
    const dx = after[0] - before[0], dy = after[1] - before[1], length = Math.hypot(dx, dy) || 1;
    const nx = -dy / length, ny = dx / length;
    left.push([centre[index][0] + nx * t / 2, centre[index][1] + ny * t / 2]);
    right.push([centre[index][0] - nx * t / 2, centre[index][1] - ny * t / 2]);
  }
  return [...left, ...right.reverse()];
}

function pathMetrics(path) {
  const ring = cleanRing(path);
  const points = [...ring, ring[0]], cumulative = [0];
  for (let index = 1; index < points.length; index += 1) {
    cumulative.push(cumulative.at(-1) + Math.hypot(points[index][0] - points[index - 1][0], points[index][1] - points[index - 1][1]));
  }
  return { points, cumulative, length: cumulative.at(-1) };
}
function pointAt(metrics, distance) {
  const target = ((distance % metrics.length) + metrics.length) % metrics.length;
  let low = 0, high = metrics.cumulative.length - 1;
  while (low + 1 < high) {
    const middle = (low + high) >> 1;
    if (metrics.cumulative[middle] <= target) low = middle; else high = middle;
  }
  const start = metrics.points[low], end = metrics.points[low + 1];
  const segment = metrics.cumulative[low + 1] - metrics.cumulative[low];
  const ratio = segment > EPS ? (target - metrics.cumulative[low]) / segment : 0;
  const dx = end[0] - start[0], dy = end[1] - start[1], length = Math.hypot(dx, dy) || 1;
  return {
    x: start[0] + dx * ratio,
    y: start[1] + dy * ratio,
    tx: dx / length,
    ty: dy / length,
  };
}

/** Warp filled text/vector contours along a closed guide path using arc length. */
export function warpDesignContoursAlongClosedPath(contours, guidePath, { offset = 0, margin = 0.5 } = {}) {
  const rings = (contours || []).map(cleanRing);
  if (!rings.length) throw new RangeError('Text contours are empty.');
  const metrics = pathMetrics(guidePath);
  const xs = rings.flatMap((ring) => ring.map((point) => point[0]));
  const ys = rings.flatMap((ring) => ring.map((point) => point[1]));
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
  const textWidth = maxX - minX;
  const available = metrics.length - Math.max(0, finite(margin, 0.5)) * 2;
  if (!(textWidth > EPS) || textWidth > available) throw new RangeError('Text does not fit along the selected path. Reduce its size or choose a longer path.');
  const startDistance = (metrics.length - textWidth) / 2 + finite(offset, 0);
  return rings.map((ring) => ring.map(([x, y]) => {
    const sample = pointAt(metrics, startDistance + x - minX);
    const normalX = -sample.ty, normalY = sample.tx;
    const normalDistance = y - (minY + maxY) / 2;
    return [sample.x + normalX * normalDistance, sample.y + normalY * normalDistance];
  }));
}

/** Repeat placements in manufacturing-friendly 2D patterns. */
export function createDesignPatternOffsets({ mode = 'staggered', count = 8, spacing = 12, amplitude = 5 } = {}) {
  const total = Math.trunc(finite(count, NaN)), gap = finite(spacing, NaN), wave = finite(amplitude, NaN);
  if (!(total >= 2 && total <= 200)) throw new RangeError('A repeating pattern needs between 2 and 200 items.');
  if (!(gap >= 0 && gap <= 1000) || !(wave >= 0 && wave <= 500)) throw new RangeError('Pattern spacing or amplitude is outside the allowed range.');
  if (!['linear', 'staggered', 'wave', 'alternating'].includes(mode)) throw new RangeError('Unsupported pattern mode.');
  return Array.from({ length: total - 1 }, (_, index) => {
    const i = index + 1;
    if (mode === 'staggered') return { x: i * gap, y: i % 2 ? wave : 0, angle: 0 };
    if (mode === 'wave') return { x: i * gap, y: Math.sin(i * Math.PI / 2) * wave, angle: 0 };
    if (mode === 'alternating') return { x: i * gap, y: 0, angle: i % 2 ? 180 : 0 };
    return { x: i * gap, y: 0, angle: 0 };
  });
}

/** Create a bounded grid of circular cutter contours. */
export function createDesignPerforationContours(bounds, { diameter = 3, spacingX = 8, spacingY = 8, margin = 4, staggered = false, segments = 32 } = {}) {
  const d = finite(diameter, NaN), sx = finite(spacingX, NaN), sy = finite(spacingY, NaN), m = finite(margin, NaN);
  const sides = Math.trunc(finite(segments, 32));
  if (!(d >= 0.8 && d <= 50 && sx >= d && sy >= d && m >= 0 && m <= 100)) throw new RangeError('Perforation dimensions or spacing are invalid.');
  if (!(sides >= 12 && sides <= 128)) throw new RangeError('Perforation circles must use 12 to 128 segments.');
  const radius = d / 2, x0 = bounds.x0 + m + radius, x1 = bounds.x1 - m - radius;
  const y0 = bounds.y0 + m + radius, y1 = bounds.y1 - m - radius;
  if (x1 < x0 || y1 < y0) throw new RangeError('The selected contour is too small for the requested perforations.');
  const holes = [];
  let row = 0;
  for (let y = y0; y <= y1 + EPS && holes.length < 2000; y += sy, row += 1) {
    const shift = staggered && row % 2 ? sx / 2 : 0;
    for (let x = x0 + shift; x <= x1 + EPS && holes.length < 2000; x += sx) {
      holes.push(Array.from({ length: sides }, (_, index) => {
        const angle = 2 * Math.PI * index / sides;
        return [x + radius * Math.cos(angle), y + radius * Math.sin(angle)];
      }));
    }
  }
  if (!holes.length) throw new RangeError('No perforations fit inside the selected contour.');
  return holes;
}

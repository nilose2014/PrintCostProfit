/** Core-owned 2D vector operations for the MoldLab design editor. */
const EPS = 1e-9;
const finite = (value, fallback = 0) => Number.isFinite(Number(value)) ? Number(value) : fallback;

function cleanRings(rings) {
  if (!Array.isArray(rings)) throw new TypeError('Vector contours must be an array.');
  return rings.map((ring) => {
    if (!Array.isArray(ring)) return [];
    const points = ring.map((point) => [Number(point?.[0]), Number(point?.[1])]);
    if (points.some(([x, y]) => !Number.isFinite(x) || !Number.isFinite(y))) throw new TypeError('Vector contours must contain finite coordinates.');
    const result = [];
    for (const point of points) {
      const previous = result.at(-1);
      if (!previous || Math.hypot(point[0] - previous[0], point[1] - previous[1]) > EPS) result.push(point);
    }
    if (result.length > 1 && Math.hypot(result[0][0] - result.at(-1)[0], result[0][1] - result.at(-1)[1]) <= EPS) result.pop();
    return result;
  }).filter((ring) => ring.length >= 3);
}

function polygonArea(ring) {
  let value = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) value += ring[j][0] * ring[i][1] - ring[i][0] * ring[j][1];
  return value / 2;
}

function ownArena() {
  const handles = new Set();
  return {
    keep(value) { if (value && typeof value.delete === 'function') handles.add(value); return value; },
    dispose() { for (const handle of [...handles].reverse()) { try { handle.delete(); } catch { /* release every WASM handle best-effort */ } } handles.clear(); },
  };
}

/**
 * Boolean operation on closed 2D contours. Input and output coordinates are mm.
 * Hole winding follows Manifold's CrossSection.toPolygons() contract.
 */
export function booleanDesignContours(runtime, contourSets, operation = 'union', { simplify = 0.001 } = {}) {
  if (!runtime?.CrossSection) throw new TypeError('A Manifold CrossSection runtime is required.');
  if (!Array.isArray(contourSets) || contourSets.length < 2) throw new RangeError('Select at least two vector objects.');
  if (!['union', 'subtract', 'intersect'].includes(operation)) throw new RangeError(`Unsupported vector boolean: ${operation}`);
  const arena = ownArena();
  try {
    const sections = contourSets.map((input) => {
      const rings = cleanRings(input);
      if (!rings.length) throw new RangeError('Every selected object must contain a closed contour.');
      const section = arena.keep(new runtime.CrossSection(rings, 'EvenOdd'));
      if (!section || section.isEmpty()) throw new RangeError('A selected contour is empty or invalid.');
      return section;
    });
    let result;
    if (operation === 'union') result = arena.keep(runtime.CrossSection.union(sections));
    else {
      result = sections[0];
      for (let index = 1; index < sections.length; index += 1) {
        result = arena.keep(operation === 'subtract' ? result.subtract(sections[index]) : result.intersect(sections[index]));
      }
    }
    if (!result || result.isEmpty()) throw new RangeError('The vector operation produced an empty result.');
    const tolerance = Math.max(0, Math.min(1, finite(simplify, 0.001)));
    const simplified = tolerance > EPS ? arena.keep(result.simplify(tolerance)) : result;
    const contours = cleanRings(simplified.toPolygons());
    if (!contours.length) throw new RangeError('The vector operation did not produce printable contours.');
    return { contours, area: simplified.area(), contourCount: contours.length, pointCount: contours.reduce((sum, ring) => sum + ring.length, 0) };
  } finally { arena.dispose(); }
}

/** Expand or shrink closed vector contours by a physical millimetre distance. */
export function offsetDesignContours(runtime, contours, distance, { join = 'Round', miterLimit = 2, segments = 24, simplify = 0.001 } = {}) {
  if (!runtime?.CrossSection) throw new TypeError('A Manifold CrossSection runtime is required.');
  const amount = finite(distance, NaN);
  if (!Number.isFinite(amount) || Math.abs(amount) < EPS || Math.abs(amount) > 100) throw new RangeError('Offset must be between 0.001 and 100 mm in absolute value.');
  if (!['Round', 'Miter', 'Square'].includes(join)) throw new RangeError('Unsupported offset join type.');
  const rings = cleanRings(contours);
  if (!rings.length) throw new RangeError('At least one closed contour is required.');
  const arena = ownArena();
  try {
    const source = arena.keep(new runtime.CrossSection(rings, 'EvenOdd'));
    const result = arena.keep(source.offset(amount, join, Math.max(1, finite(miterLimit, 2)), Math.max(4, Math.min(128, Math.trunc(finite(segments, 24))))));
    if (!result || result.isEmpty()) throw new RangeError('The offset removed the entire contour.');
    const tolerance = Math.max(0, Math.min(1, finite(simplify, 0.001)));
    const simplified = tolerance > EPS ? arena.keep(result.simplify(tolerance)) : result;
    const output = cleanRings(simplified.toPolygons());
    if (!output.length) throw new RangeError('The offset did not produce a valid contour.');
    return { contours: output, area: simplified.area(), contourCount: output.length, pointCount: output.reduce((sum, ring) => sum + ring.length, 0) };
  } finally { arena.dispose(); }
}

/** Reflect contours around a vertical (x) or horizontal (y) axis. */
export function mirrorDesignContours(contours, axis = 'x', origin = 0) {
  if (!['x', 'y'].includes(axis)) throw new RangeError('Mirror axis must be x or y.');
  const centre = finite(origin);
  return cleanRings(contours).map((ring) => ring.map(([x, y]) => axis === 'x' ? [2 * centre - x, y] : [x, 2 * centre - y]));
}

function pointSegmentDistanceSquared(point, start, end) {
  const dx = end[0] - start[0], dy = end[1] - start[1];
  if (dx * dx + dy * dy <= EPS) return (point[0] - start[0]) ** 2 + (point[1] - start[1]) ** 2;
  const t = Math.max(0, Math.min(1, ((point[0] - start[0]) * dx + (point[1] - start[1]) * dy) / (dx * dx + dy * dy)));
  const x = start[0] + t * dx, y = start[1] + t * dy;
  return (point[0] - x) ** 2 + (point[1] - y) ** 2;
}

function simplifyOpen(points, toleranceSquared) {
  if (points.length <= 2) return points.slice();
  const keep = new Uint8Array(points.length); keep[0] = 1; keep[points.length - 1] = 1;
  const stack = [[0, points.length - 1]];
  while (stack.length) {
    const [start, end] = stack.pop();
    let max = toleranceSquared, selected = -1;
    for (let index = start + 1; index < end; index += 1) {
      const distance = pointSegmentDistanceSquared(points[index], points[start], points[end]);
      if (distance > max) { max = distance; selected = index; }
    }
    if (selected >= 0) { keep[selected] = 1; stack.push([start, selected], [selected, end]); }
  }
  return points.filter((_, index) => keep[index]);
}

/** Simplify closed rings while preserving a closed outline and at least three vertices. */
export function simplifyDesignContours(contours, tolerance = 0.05) {
  const amount = finite(tolerance, NaN);
  if (!Number.isFinite(amount) || amount <= 0 || amount > 10) throw new RangeError('Simplification tolerance must be greater than 0 and no more than 10 mm.');
  const threshold = amount * amount;
  return cleanRings(contours).map((ring) => {
    if (ring.length <= 4) return ring;
    let farthest = 1, maximum = -1;
    for (let index = 1; index < ring.length; index += 1) {
      const distance = (ring[index][0] - ring[0][0]) ** 2 + (ring[index][1] - ring[0][1]) ** 2;
      if (distance > maximum) { maximum = distance; farthest = index; }
    }
    const first = ring.slice(0, farthest + 1);
    const second = [...ring.slice(farthest), ring[0]];
    const reduced = [...simplifyOpen(first, threshold), ...simplifyOpen(second, threshold).slice(1, -1)];
    if (reduced.length >= 3 && Math.abs(polygonArea(reduced)) > EPS) return reduced;
    return ring;
  });
}

/** Generate row/column placements for an existing group of vector objects. */
export function createDesignArrayOffsets({ columns = 2, rows = 1, spacingX = 0, spacingY = 0 } = {}) {
  const cols = Math.max(1, Math.min(100, Math.trunc(finite(columns, 2))));
  const rowCount = Math.max(1, Math.min(100, Math.trunc(finite(rows, 1))));
  if (cols * rowCount > 400) throw new RangeError('A 2D array cannot contain more than 400 copies.');
  const dx = finite(spacingX), dy = finite(spacingY);
  if (Math.abs(dx) > 5000 || Math.abs(dy) > 5000) throw new RangeError('Array spacing exceeds 5000 mm.');
  const offsets = [];
  for (let row = 0; row < rowCount; row += 1) for (let column = 0; column < cols; column += 1) {
    if (row === 0 && column === 0) continue;
    offsets.push({ x: column * dx, y: row * dy, row, column });
  }
  return offsets;
}

/** Generate deterministic angular placements for a radial array. `count`
 * includes the original item; returned angles describe only new copies. */
export function createDesignRadialArrayAngles({ count = 8, sweep = 360 } = {}) {
  const total = Math.trunc(finite(count, 8));
  const degrees = finite(sweep, NaN);
  if (!Number.isFinite(total) || total < 2 || total > 128) throw new RangeError('A radial array needs between 2 and 128 total items.');
  if (!Number.isFinite(degrees) || Math.abs(degrees) < 0.1 || Math.abs(degrees) > 360) throw new RangeError('Radial sweep must be between 0.1 and 360 degrees.');
  return Array.from({ length: total - 1 }, (_, index) => ({ angle: degrees * (index + 1) / total }));
}

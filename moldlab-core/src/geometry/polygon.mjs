import { signedTurn2D as orient } from './orientation2d.mjs?build=2.1.0';

/** Clean-room polygon primitives used by PCP MoldLab. All coordinates are mm. */

const EPS = 1e-8;

export function distanceSquared(a, b) {
  const dx = a[0] - b[0];
  const dy = a[1] - b[1];
  return dx * dx + dy * dy;
}

export function normaliseRing(input, tolerance = EPS) {
  if (!Array.isArray(input)) throw new TypeError('A contour must be an array of XY points.');
  const points = [];
  for (const point of input) {
    if (!Array.isArray(point) || point.length < 2) throw new TypeError('Each contour point must contain X and Y.');
    const x = Number(point[0]);
    const y = Number(point[1]);
    if (!Number.isFinite(x) || !Number.isFinite(y)) throw new TypeError('Contour coordinates must be finite numbers.');
    const candidate = [x, y];
    if (!points.length || distanceSquared(points.at(-1), candidate) > tolerance * tolerance) points.push(candidate);
  }
  if (points.length > 1 && distanceSquared(points[0], points.at(-1)) <= tolerance * tolerance) points.pop();
  if (points.length < 3) throw new RangeError('A contour needs at least three distinct points.');
  if (Math.abs(signedArea(points)) <= tolerance) throw new RangeError('A contour must enclose a non-zero area.');
  return points;
}

export function signedArea(ring) {
  let area = 0;
  for (let i = 0; i < ring.length; i += 1) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    area += a[0] * b[1] - b[0] * a[1];
  }
  return area / 2;
}

export function orientRing(ring, winding = 'ccw') {
  const points = normaliseRing(ring);
  const isCCW = signedArea(points) > 0;
  return (winding === 'ccw') === isCCW ? points : points.reverse();
}

function onSegment(a, b, p, epsilon = EPS) {
  return Math.abs(orient(a, b, p)) <= epsilon
    && p[0] >= Math.min(a[0], b[0]) - epsilon
    && p[0] <= Math.max(a[0], b[0]) + epsilon
    && p[1] >= Math.min(a[1], b[1]) - epsilon
    && p[1] <= Math.max(a[1], b[1]) + epsilon;
}

export function segmentsIntersect(a, b, c, d, { allowTouch = false, epsilon = EPS } = {}) {
  const o1 = orient(a, b, c);
  const o2 = orient(a, b, d);
  const o3 = orient(c, d, a);
  const o4 = orient(c, d, b);
  const proper = ((o1 > epsilon && o2 < -epsilon) || (o1 < -epsilon && o2 > epsilon))
    && ((o3 > epsilon && o4 < -epsilon) || (o3 < -epsilon && o4 > epsilon));
  if (proper) return true;
  if (allowTouch) return false;
  return (Math.abs(o1) <= epsilon && onSegment(a, b, c, epsilon))
    || (Math.abs(o2) <= epsilon && onSegment(a, b, d, epsilon))
    || (Math.abs(o3) <= epsilon && onSegment(c, d, a, epsilon))
    || (Math.abs(o4) <= epsilon && onSegment(c, d, b, epsilon));
}

export function splitRingAtRepeatedVertices(input) {
  if (!Array.isArray(input) || input.length < 3) return [];
  const pending = [input];
  const output = [];
  let guard = 0;
  while (pending.length && guard++ < 8192) {
    const ring = pending.pop();
    const seen = new Map();
    let split = false;
    for (let index = 0; index < ring.length; index += 1) {
      const point = ring[index];
      if (!Array.isArray(point) || point.length < 2) continue;
      const key = `${Number(point[0]).toPrecision(14)},${Number(point[1]).toPrecision(14)}`;
      const previous = seen.get(key);
      if (previous !== undefined) {
        const first = ring.slice(previous, index);
        const second = ring.slice(index).concat(ring.slice(0, previous));
        if (first.length >= 3 && second.length >= 3) {
          pending.push(first, second);
          split = true;
          break;
        }
      } else seen.set(key, index);
    }
    if (!split && ring.length >= 3) {
      const clean = normaliseRing(ring);
      if (Math.abs(signedArea(clean)) > EPS) output.push(clean);
    }
  }
  return output;
}

export function findSelfIntersections(ring) {
  const hits = [];
  const n = ring.length;
  if (n < 4) return hits;

  // Uniform spatial buckets avoid the pathological active-set growth of a plain
  // X sweep (for example, thousands of short vertical raster edges sharing X).
  const bounds = ring.reduce((box, point) => ({
    minX: Math.min(box.minX, point[0]), minY: Math.min(box.minY, point[1]),
    maxX: Math.max(box.maxX, point[0]), maxY: Math.max(box.maxY, point[1]),
  }), { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity });
  let perimeter = 0;
  for (let index = 0; index < n; index += 1) perimeter += Math.sqrt(distanceSquared(ring[index], ring[(index + 1) % n]));
  const diagonal = Math.hypot(bounds.maxX - bounds.minX, bounds.maxY - bounds.minY);
  const cellSize = Math.max(diagonal / Math.max(8, Math.sqrt(n)), perimeter / Math.max(n, 1) * 2, EPS * 1000);
  const buckets = new Map();
  const longEdges = [];
  const key = (x, y) => `${x},${y}`;
  const edgeAt = (index) => {
    const a = ring[index], b = ring[(index + 1) % n];
    return { index, a, b, minX: Math.min(a[0], b[0]), maxX: Math.max(a[0], b[0]), minY: Math.min(a[1], b[1]), maxY: Math.max(a[1], b[1]) };
  };
  const edges = Array.from({ length: n }, (_, index) => edgeAt(index));
  const cellsFor = (edge) => {
    const x0 = Math.floor((edge.minX - bounds.minX) / cellSize);
    const x1 = Math.floor((edge.maxX - bounds.minX) / cellSize);
    const y0 = Math.floor((edge.minY - bounds.minY) / cellSize);
    const y1 = Math.floor((edge.maxY - bounds.minY) / cellSize);
    const count = (x1 - x0 + 1) * (y1 - y0 + 1);
    if (!Number.isSafeInteger(count) || count > 512) return null;
    const cells = [];
    for (let x = x0; x <= x1; x += 1) for (let y = y0; y <= y1; y += 1) cells.push(key(x, y));
    return cells;
  };
  const checked = (edge, candidate) => {
    const i = Math.min(edge.index, candidate.index), j = Math.max(edge.index, candidate.index);
    if (j === i + 1 || (i === 0 && j === n - 1)) return;
    if (candidate.maxX < edge.minX - EPS || edge.maxX < candidate.minX - EPS
      || candidate.maxY < edge.minY - EPS || edge.maxY < candidate.minY - EPS) return;
    if (segmentsIntersect(edge.a, edge.b, candidate.a, candidate.b)) hits.push({ edgeA: i, edgeB: j });
  };

  for (const edge of edges) {
    const cells = cellsFor(edge);
    if (cells) {
      const candidates = new Set();
      for (const cell of cells) for (const candidate of buckets.get(cell) ?? []) candidates.add(candidate);
      for (const candidate of longEdges) candidates.add(candidate);
      for (const candidateIndex of candidates) checked(edge, edges[candidateIndex]);
      for (const cell of cells) {
        if (!buckets.has(cell)) buckets.set(cell, []);
        buckets.get(cell).push(edge.index);
      }
    } else {
      // Very long diagonal segments are rare in raster contours. Check them
      // against prior edges once, then index them separately for later queries.
      for (let index = 0; index < edge.index; index += 1) checked(edge, edges[index]);
      longEdges.push(edge.index);
    }
  }
  hits.sort((a, b) => a.edgeA - b.edgeA || a.edgeB - b.edgeB);
  return hits;
}



/** Compare two rings using a spatial broad phase instead of every edge pair. */
export function ringsIntersect(a, b, { includeTouch = true } = {}) {
  if (!Array.isArray(a) || !Array.isArray(b) || a.length < 2 || b.length < 2) return false;
  const all = [...a, ...b];
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const point of all) {
    minX = Math.min(minX, point[0]); minY = Math.min(minY, point[1]);
    maxX = Math.max(maxX, point[0]); maxY = Math.max(maxY, point[1]);
  }
  const bounds = (ring) => ring.reduce((box, point) => ({
    minX: Math.min(box.minX, point[0]), minY: Math.min(box.minY, point[1]),
    maxX: Math.max(box.maxX, point[0]), maxY: Math.max(box.maxY, point[1]),
  }), { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity });
  const ba = bounds(a), bb = bounds(b);
  if (ba.maxX < bb.minX - EPS || bb.maxX < ba.minX - EPS
    || ba.maxY < bb.minY - EPS || bb.maxY < ba.minY - EPS) return false;

  const diagonal = Math.hypot(maxX - minX, maxY - minY);
  let perimeter = 0;
  for (const ring of [a, b]) for (let i = 0; i < ring.length; i += 1) {
    perimeter += Math.sqrt(distanceSquared(ring[i], ring[(i + 1) % ring.length]));
  }
  const totalEdges = a.length + b.length;
  const cellSize = Math.max(diagonal / Math.max(8, Math.sqrt(totalEdges)), perimeter / totalEdges * 2, EPS * 1000);
  const key = (x, y) => `${x},${y}`;
  const cellsFor = (edge) => {
    const x0 = Math.floor((edge.minX - minX) / cellSize), x1 = Math.floor((edge.maxX - minX) / cellSize);
    const y0 = Math.floor((edge.minY - minY) / cellSize), y1 = Math.floor((edge.maxY - minY) / cellSize);
    const count = (x1 - x0 + 1) * (y1 - y0 + 1);
    if (!Number.isSafeInteger(count) || count > 512) return null;
    const cells = [];
    for (let x = x0; x <= x1; x += 1) for (let y = y0; y <= y1; y += 1) cells.push(key(x, y));
    return cells;
  };
  const edgesA = Array.from({ length: a.length }, (_, index) => {
    const p = a[index], q = a[(index + 1) % a.length];
    return { p, q, minX: Math.min(p[0], q[0]), maxX: Math.max(p[0], q[0]), minY: Math.min(p[1], q[1]), maxY: Math.max(p[1], q[1]) };
  });
  const buckets = new Map(), longEdges = [];
  for (let index = 0; index < edgesA.length; index += 1) {
    const cells = cellsFor(edgesA[index]);
    if (!cells) { longEdges.push(index); continue; }
    for (const cell of cells) {
      if (!buckets.has(cell)) buckets.set(cell, []);
      buckets.get(cell).push(index);
    }
  }
  const allowTouch = !includeTouch;
  for (let index = 0; index < b.length; index += 1) {
    const p = b[index], q = b[(index + 1) % b.length];
    const edge = { p, q, minX: Math.min(p[0], q[0]), maxX: Math.max(p[0], q[0]), minY: Math.min(p[1], q[1]), maxY: Math.max(p[1], q[1]) };
    const cells = cellsFor(edge);
    const candidates = new Set(longEdges);
    if (cells) for (const cell of cells) for (const candidate of buckets.get(cell) ?? []) candidates.add(candidate);
    else for (let candidate = 0; candidate < edgesA.length; candidate += 1) candidates.add(candidate);
    for (const candidate of candidates) {
      const other = edgesA[candidate];
      if (other.maxX < edge.minX - EPS || edge.maxX < other.minX - EPS
        || other.maxY < edge.minY - EPS || edge.maxY < other.minY - EPS) continue;
      if (segmentsIntersect(other.p, other.q, edge.p, edge.q, { allowTouch })) return true;
    }
  }
  return false;
}

export function pointInRing(point, ring, { includeBoundary = true } = {}) {
  const [x, y] = point;
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[j];
    const b = ring[i];
    if (onSegment(a, b, point)) return includeBoundary;
    const crosses = ((b[1] > y) !== (a[1] > y))
      && (x < ((a[0] - b[0]) * (y - b[1])) / (a[1] - b[1]) + b[0]);
    if (crosses) inside = !inside;
  }
  return inside;
}

export function boundsOfRing(ring) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const point of ring ?? []) {
    const x = Number(point?.[0]), y = Number(point?.[1]);
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    minX = Math.min(minX, x); minY = Math.min(minY, y);
    maxX = Math.max(maxX, x); maxY = Math.max(maxY, y);
  }
  if (minX === Infinity) throw new RangeError('A ring must contain at least one finite XY point.');
  return { minX, minY, maxX, maxY };
}

export function ringWithinRectangle(ring, width, depth, tolerance = EPS) {
  const halfW = width / 2;
  const halfD = depth / 2;
  return ring.every(([x, y]) => x >= -halfW - tolerance && x <= halfW + tolerance
    && y >= -halfD - tolerance && y <= halfD + tolerance);
}

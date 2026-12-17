import { pointInTriangle2D, signedTurn2D } from '../geometry/orientation2d.mjs?build=2.1.0';

/**
 * Rasterised orthographic mesh silhouette for conservative concave print footprints.
 * The outline is an approximation at a stated grid resolution. Internal holes are
 * deliberately filled so the result errs on the safe side during plate packing.
 */
const finite = (value, name, minimum = 0) => {
  const number = Number(value);
  if (!Number.isFinite(number) || number < minimum) throw new RangeError(`${name} must be finite and >= ${minimum}.`);
  return number;
};

function orientPoint(point, orientation) {
  if (!orientation?.axisMap) return [...point];
  return orientation.axisMap.map((axis, destinationAxis) => point[axis] * (destinationAxis === 2 && orientation.flipZ ? -1 : 1));
}

function triangleContains(px, py, a, b, c) {
  return pointInTriangle2D([px, py], a, b, c);
}

function simplifyOrthogonalRing(points) {
  if (points.length < 4) return points;
  const result = [];
  for (let index = 0; index < points.length; index += 1) {
    const previous = points[(index + points.length - 1) % points.length];
    const current = points[index];
    const next = points[(index + 1) % points.length];
    const collinear = (Math.abs(previous[0] - current[0]) < 1e-8 && Math.abs(current[0] - next[0]) < 1e-8)
      || (Math.abs(previous[1] - current[1]) < 1e-8 && Math.abs(current[1] - next[1]) < 1e-8);
    if (!collinear) result.push(current);
  }
  return result;
}

const keyOf = (x, y) => `${x},${y}`;
function outlineFromOccupied(grid, columns, rows, x0, y0, cell) {
  const edges = new Map();
  const add = (sx, sy, ex, ey) => {
    const start = keyOf(sx, sy); const edge = { sx, sy, ex, ey, used: false };
    if (!edges.has(start)) edges.set(start, []);
    edges.get(start).push(edge);
  };
  const occupied = (x, y) => x >= 0 && y >= 0 && x < columns && y < rows && grid[y * columns + x] === 1;
  for (let y = 0; y < rows; y += 1) for (let x = 0; x < columns; x += 1) {
    if (!occupied(x, y)) continue;
    // Counter-clockwise boundary edges around every occupied cell.
    if (!occupied(x, y - 1)) add(x, y, x + 1, y);
    if (!occupied(x + 1, y)) add(x + 1, y, x + 1, y + 1);
    if (!occupied(x, y + 1)) add(x + 1, y + 1, x, y + 1);
    if (!occupied(x - 1, y)) add(x, y + 1, x, y);
  }
  const rings = [];
  const allEdges = [...edges.values()].flat();
  for (const first of allEdges) {
    if (first.used) continue;
    const ring = [[first.sx, first.sy]];
    let edge = first;
    let guard = 0;
    while (edge && !edge.used && guard++ <= allEdges.length + 1) {
      edge.used = true;
      ring.push([edge.ex, edge.ey]);
      if (edge.ex === first.sx && edge.ey === first.sy) break;
      const candidates = (edges.get(keyOf(edge.ex, edge.ey)) ?? []).filter((candidate) => !candidate.used);
      if (!candidates.length) { edge = null; break; }
      // At a grid junction prefer the sharpest left turn. This keeps diagonal
      // contacts from joining unrelated raster boundary loops.
      const dx = edge.ex - edge.sx; const dy = edge.ey - edge.sy;
      candidates.sort((a, b) => {
        const turn = (candidate) => {
          const ndx = candidate.ex - candidate.sx; const ndy = candidate.ey - candidate.sy;
          return Math.atan2(dx * ndy - dy * ndx, dx * ndx + dy * ndy);
        };
        return turn(b) - turn(a);
      });
      edge = candidates[0];
    }
    if (ring.length >= 5 && ring.at(-1)[0] === ring[0][0] && ring.at(-1)[1] === ring[0][1]) {
      const simplified = simplifyOrthogonalRing(ring.slice(0, -1));
      if (simplified.length >= 3) rings.push(simplified.map(([x, y]) => [x0 + x * cell, y0 + y * cell]));
    }
  }
  const signedArea = (ring) => ring.reduce((sum, point, index) => {
    const next = ring[(index + 1) % ring.length];
    return sum + point[0] * next[1] - next[0] * point[1];
  }, 0) / 2;
  // The boundary walker orients outer islands counter-clockwise and holes
  // clockwise. Holes may be filled conservatively, but separate islands must
  // never be silently dropped: that would understate the occupied bed area.
  const outerRings = rings.filter((ring) => signedArea(ring) > 1e-7).sort((a, b) => Math.abs(signedArea(b)) - Math.abs(signedArea(a)));
  const holeRings = rings.filter((ring) => signedArea(ring) < -1e-7);
  return {
    polygon: outerRings[0] ?? [],
    disconnectedIslandCount: Math.max(0, outerRings.length - 1),
    discardedLoopCount: holeRings.length,
  };
}

/**
 * Create a concave orthographic footprint from a closed Manifold mesh.
 * resolutionMm is the maximum nominal grid size; maxGridCells bounds memory use.
 */
export function createSolidConcavePrintFootprint(solid, orientation, {
  resolutionMm = 0.5,
  maxGridCells = 260_000,
  maxGridDimension = 768,
} = {}) {
  if (!solid || typeof solid.getMesh !== 'function') throw new TypeError('A Manifold solid is required to create a concave footprint.');
  const requestedCell = finite(resolutionMm, 'resolutionMm', 0.05);
  const cellLimit = Math.floor(finite(maxGridCells, 'maxGridCells', 256));
  const dimensionLimit = Math.floor(finite(maxGridDimension, 'maxGridDimension', 16));
  const mesh = solid.getMesh();
  if (!mesh?.triVerts || !mesh?.position || !mesh.numVert) throw new TypeError('Manifold mesh does not expose triangle and vertex data.');
  const points = Array.from({ length: mesh.numVert }, (_, index) => orientPoint(mesh.position(index), orientation));
  // Meshes from image-derived geometry can contain hundreds of thousands of
  // vertices. Scan incrementally instead of expanding them as function args.
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const point of points) {
    if (point[0] < minX) minX = point[0];
    if (point[0] > maxX) maxX = point[0];
    if (point[1] < minY) minY = point[1];
    if (point[1] > maxY) maxY = point[1];
  }
  const width = maxX - minX; const depth = maxY - minY;
  if (!(width > 0 && depth > 0)) throw new RangeError('Projected mesh footprint is degenerate.');
  const cell = Math.max(requestedCell, width / dimensionLimit, depth / dimensionLimit, Math.sqrt(width * depth / cellLimit));
  const columns = Math.max(1, Math.ceil(width / cell));
  const rows = Math.max(1, Math.ceil(depth / cell));
  if (columns * rows > cellLimit * 1.02) throw new RangeError('Concave footprint grid exceeds its safety limit.');
  const x0 = minX - cell / 2; const y0 = minY - cell / 2;
  const occupied = new Uint8Array(columns * rows);
  const tri = mesh.triVerts;
  for (let index = 0; index < tri.length; index += 3) {
    const a = points[tri[index]]; const b = points[tri[index + 1]]; const c = points[tri[index + 2]];
    const orientedArea = signedTurn2D(a, b, c);
    if (Math.abs(orientedArea) < 1e-10) continue;
    const ix0 = Math.max(0, Math.floor((Math.min(a[0], b[0], c[0]) - x0) / cell));
    const ix1 = Math.min(columns - 1, Math.floor((Math.max(a[0], b[0], c[0]) - x0) / cell));
    const iy0 = Math.max(0, Math.floor((Math.min(a[1], b[1], c[1]) - y0) / cell));
    const iy1 = Math.min(rows - 1, Math.floor((Math.max(a[1], b[1], c[1]) - y0) / cell));
    for (let y = iy0; y <= iy1; y += 1) for (let x = ix0; x <= ix1; x += 1) {
      const px = x0 + (x + 0.5) * cell; const py = y0 + (y + 0.5) * cell;
      if (triangleContains(px, py, a, b, c)) occupied[y * columns + x] = 1;
    }
  }
  if (!occupied.some((value) => value === 1)) throw new Error('Could not rasterise the projected Manifold silhouette.');
  const outline = outlineFromOccupied(occupied, columns, rows, x0, y0, cell);
  if (outline.disconnectedIslandCount > 0) {
    throw new Error(`Projected mesh contains ${outline.disconnectedIslandCount + 1} disconnected footprint islands; use the conservative convex fallback.`);
  }
  if (outline.polygon.length < 3) throw new Error('Could not trace a closed concave footprint.');
  let outlineMinX = Infinity, outlineMinY = Infinity;
  for (const point of outline.polygon) {
    if (point[0] < outlineMinX) outlineMinX = point[0];
    if (point[1] < outlineMinY) outlineMinY = point[1];
  }
  const shifted = outline.polygon.map(([x, y]) => [Number((x - outlineMinX).toFixed(4)), Number((y - outlineMinY).toFixed(4))]);
  const areaMm2 = Math.abs(shifted.reduce((sum, point, index) => {
    const next = shifted[(index + 1) % shifted.length];
    return sum + point[0] * next[1] - next[0] * point[1];
  }, 0)) / 2;
  return {
    polygon: shifted,
    metadata: {
      mode: 'raster-concave-outline',
      requestedResolutionMm: requestedCell,
      effectiveResolutionMm: Number(cell.toFixed(4)),
      gridSize: [columns, rows],
      triangleCount: tri.length / 3,
      vertexCount: mesh.numVert,
      areaMm2: Number(areaMm2.toFixed(3)),
      outlineVertexCount: shifted.length,
      discardedLoopCount: outline.discardedLoopCount,
      disconnectedIslandCount: outline.disconnectedIslandCount,
      holesConservativelyFilled: true,
      warning: 'Raster silhouette is an approximation; internal holes are filled conservatively and the slicer remains the final authority for bed fit.'
    }
  };
}

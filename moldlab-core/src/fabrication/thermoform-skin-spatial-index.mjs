// Uniform-grid acceleration for nearest-boundary queries during skin normal blending.
// A string grid key avoids coordinate-domain collisions from packed numeric keys.

const cellKey = (x, y) => `${x}:${y}`;

export function createSkinSegmentIndex(edges, cellSize) {
  if (!(Number.isFinite(cellSize) && cellSize > 0)) return null;

  const grid = new Map();
  const segments = new Float64Array(edges.length * 4);
  const add = (x, y, segmentIndex) => {
    const key = cellKey(x, y);
    let occupants = grid.get(key);
    if (!occupants) grid.set(key, (occupants = []));
    if (occupants[occupants.length - 1] !== segmentIndex) occupants.push(segmentIndex);
  };

  edges.forEach(({ a, b }, index) => {
    segments.set([a[0], a[1], b[0], b[1]], index * 4);
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const pieces = Math.max(1, Math.ceil(Math.hypot(dx, dy) / cellSize));
    for (let piece = 0; piece < pieces; piece += 1) {
      const x0 = a[0] + (dx * piece) / pieces;
      const y0 = a[1] + (dy * piece) / pieces;
      const x1 = a[0] + (dx * (piece + 1)) / pieces;
      const y1 = a[1] + (dy * (piece + 1)) / pieces;
      const minX = Math.floor(Math.min(x0, x1) / cellSize);
      const maxX = Math.floor(Math.max(x0, x1) / cellSize);
      const minY = Math.floor(Math.min(y0, y1) / cellSize);
      const maxY = Math.floor(Math.max(y0, y1) / cellSize);
      for (let x = minX; x <= maxX; x += 1) {
        for (let y = minY; y <= maxY; y += 1) add(x, y, index);
      }
    }
  });

  return { cellSize, grid, segments };
}

export function nearestSkinBoundary(index, x, y) {
  if (!index || !Number.isFinite(x) || !Number.isFinite(y)) return null;
  const { cellSize, grid, segments } = index;
  const cellX = Math.floor(x / cellSize);
  const cellY = Math.floor(y / cellSize);
  const maxDistanceSquared = cellSize * cellSize;
  let bestDistanceSquared = maxDistanceSquared;
  let closestX = 0;
  let closestY = 0;
  let found = false;

  for (let offsetX = -1; offsetX <= 1; offsetX += 1) {
    for (let offsetY = -1; offsetY <= 1; offsetY += 1) {
      const candidates = grid.get(cellKey(cellX + offsetX, cellY + offsetY));
      if (!candidates) continue;
      for (const segmentIndex of candidates) {
        const base = segmentIndex * 4;
        const ax = segments[base];
        const ay = segments[base + 1];
        const vx = segments[base + 2] - ax;
        const vy = segments[base + 3] - ay;
        const lengthSquared = vx * vx + vy * vy;
        const projection = lengthSquared > 1e-16
          ? Math.max(0, Math.min(1, ((x - ax) * vx + (y - ay) * vy) / lengthSquared))
          : 0;
        const px = ax + vx * projection;
        const py = ay + vy * projection;
        const dx = px - x;
        const dy = py - y;
        const distanceSquared = dx * dx + dy * dy;
        if (distanceSquared <= bestDistanceSquared) {
          bestDistanceSquared = distanceSquared;
          closestX = px;
          closestY = py;
          found = true;
        }
      }
    }
  }

  if (!found) return null;
  const distance = Math.sqrt(bestDistanceSquared);
  return distance > 1e-9
    ? { w: distance, ux: (closestX - x) / distance, uy: (closestY - y) / distance }
    : { w: 0, ux: 0, uy: 0 };
}

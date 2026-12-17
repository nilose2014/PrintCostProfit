/**
 * PCP-authored sampled geometry used by the legacy laminate orchestrator.
 * Pure polygon/grid and relief analysis live in MoldLab Core; the host retains
 * CrossSection/Manifold ownership and the application-specific build sequence.
 */
import { smoothHeightField } from '../geometry/height-field-grid.mjs';

/** Bounds of polygon rings expressed as [x,y] pairs. */
export function polygonBounds(polygonsByRegion = []) {
  const bounds = { min: [Infinity, Infinity], max: [-Infinity, -Infinity] };
  for (const polygon of polygonsByRegion || []) {
    for (const ring of polygon || []) {
      for (const point of ring || []) {
        const x = Number(point?.[0]), y = Number(point?.[1]);
        if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
        if (x < bounds.min[0]) bounds.min[0] = x;
        if (y < bounds.min[1]) bounds.min[1] = y;
        if (x > bounds.max[0]) bounds.max[0] = x;
        if (y > bounds.max[1]) bounds.max[1] = y;
      }
    }
  }
  return bounds;
}

/** Even/odd polygon fill at grid vertices. Later polygons preserve overwrite order. */
export function rasterizeEvenOddGrid(polygons, grid, marks, value) {
  const { nx, ny, x0, y0, paso } = grid || {};
  if (!Number.isInteger(nx) || !Number.isInteger(ny) || nx < 1 || ny < 1 || !(paso > 0)
    || !marks || marks.length !== nx * ny) {
    throw new TypeError('A valid grid and a marks buffer matching nx × ny are required.');
  }
  const rows = Array.from({ length: ny }, () => []);
  for (const ring of polygons || []) {
    if (!Array.isArray(ring) || ring.length < 3) continue;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const a = ring[j], b = ring[i];
      const ax = Number(a?.[0]), ay = Number(a?.[1]), bx = Number(b?.[0]), by = Number(b?.[1]);
      if (![ax, ay, bx, by].every(Number.isFinite) || ay === by) continue;
      const ymin = Math.min(ay, by), ymax = Math.max(ay, by);
      const firstRow = Math.max(0, Math.ceil((ymin - y0) / paso));
      const lastRow = Math.min(ny - 1, Math.floor((ymax - y0) / paso - 1e-9));
      for (let row = firstRow; row <= lastRow; row += 1) {
        const y = y0 + row * paso;
        if (y < ymin || y >= ymax) continue;
        rows[row].push(ax + (y - ay) * (bx - ax) / (by - ay));
      }
    }
  }
  for (let row = 0; row < ny; row += 1) {
    const xs = rows[row].sort((a, b) => a - b);
    for (let pair = 0; pair + 1 < xs.length; pair += 2) {
      const first = Math.max(0, Math.ceil((xs[pair] - x0) / paso));
      const last = Math.min(nx - 1, Math.floor((xs[pair + 1] - x0) / paso));
      for (let column = first; column <= last; column += 1) marks[row * nx + column] = value;
    }
  }
  return marks;
}

/**
 * Rasterise ordered colour regions, exclude the border and smooth signed relief.
 * Region order is intentionally preserved to match the historical PCP renderer.
 */
export function createThermoformHeightField({
  grid,
  regions = [],
  bandPolygons = [],
  smoothingMode = 'recto',
  smoothingWidthMm = 0,
} = {}) {
  const { nx, ny, paso } = grid || {};
  if (!Number.isInteger(nx) || !Number.isInteger(ny) || nx < 2 || ny < 2 || !(paso > 0)) {
    throw new TypeError('A valid thermoform grid is required.');
  }
  const cellCount = nx * ny;
  const labels = new Int16Array(cellCount).fill(-1);
  const targetByColour = new Map();
  for (const region of regions) {
    const colourIndex = Number(region?.colourIndex);
    if (!Number.isInteger(colourIndex) || colourIndex < 0 || colourIndex > 32767) continue;
    rasterizeEvenOddGrid(region.polygons || [], grid, labels, colourIndex);
    targetByColour.set(colourIndex, Number(region.targetHeight) || 0);
  }
  const inBand = new Uint8Array(cellCount);
  if (bandPolygons?.length) rasterizeEvenOddGrid(bandPolygons, grid, inBand, 1);
  const target = new Float32Array(cellCount);
  for (let index = 0; index < cellCount; index += 1) {
    const colourIndex = labels[index];
    if (colourIndex >= 0 && !inBand[index]) target[index] = targetByColour.get(colourIndex) || 0;
  }
  const smoothing = smoothHeightField(target, nx, ny, {
    mode: smoothingMode,
    widthMm: smoothingWidthMm,
    stepMm: paso,
  });
  let heights = smoothing.values;
  if (bandPolygons?.length) {
    heights = Float32Array.from(heights);
    for (let index = 0; index < cellCount; index += 1) if (inBand[index]) heights[index] = 0;
  }
  return { labels, inBand, target, heights, smoothing, targetByColour };
}

/** Maximum local slope in degrees, sampled with central differences. */
export function measureHeightFieldSlope(heights, labels, grid) {
  const { nx, ny, paso } = grid || {};
  if (!(heights instanceof Float32Array) || !(labels instanceof Int16Array)
    || !Number.isInteger(nx) || !Number.isInteger(ny) || heights.length !== nx * ny || labels.length !== heights.length || !(paso > 0)) {
    throw new TypeError('Matching height and colour-label fields are required.');
  }
  let maximum = 0;
  for (let row = 1; row + 1 < ny; row += 1) {
    for (let column = 1; column + 1 < nx; column += 1) {
      const index = row * nx + column;
      if (labels[index] < 0) continue;
      const gx = (heights[index + 1] - heights[index - 1]) / (2 * paso);
      const gy = (heights[index + nx] - heights[index - nx]) / (2 * paso);
      const slope = Math.atan(Math.hypot(gx, gy)) * 180 / Math.PI;
      if (slope > maximum) maximum = slope;
    }
  }
  return maximum;
}

/** Finds connected same-colour regions whose achieved relief is below target. */
export function findUnreachedHeightRegions({
  heights, labels, inBand, targetByColour, grid, stepMm, minAreaMm2 = 2, reachRatio = 0.8,
} = {}) {
  const width = grid?.nx;
  if (!(heights instanceof Float32Array) || !(labels instanceof Int16Array)
    || !Number.isInteger(width) || width < 1 || heights.length !== labels.length || heights.length % width !== 0
    || (inBand && inBand.length !== heights.length) || !(stepMm > 0)) {
    throw new TypeError('Matching height, label, band fields and a valid grid are required.');
  }
  const seen = new Uint8Array(heights.length);
  const byColour = new Map();
  const targetFor = (colour) => targetByColour instanceof Map
    ? Number(targetByColour.get(colour) || 0)
    : Number(targetByColour?.[colour] || 0);
  for (let index = 0; index < labels.length; index += 1) {
    const colour = labels[index];
    if (colour < 0 || seen[index] || inBand?.[index]) continue;
    const target = Math.abs(targetFor(colour));
    const stack = [index]; seen[index] = 1;
    let achieved = 0, cells = 0;
    while (stack.length) {
      const current = stack.pop();
      cells += 1;
      achieved = Math.max(achieved, Math.abs(heights[current]));
      const column = current % width;
      const neighbours = [column > 0 ? current - 1 : -1, column < width - 1 ? current + 1 : -1, current - width, current + width];
      for (const next of neighbours) {
        if (next >= 0 && next < labels.length && !seen[next] && labels[next] === colour && !inBand?.[next]) {
          seen[next] = 1; stack.push(next);
        }
      }
    }
    if (target >= 0.5 && cells * stepMm * stepMm > minAreaMm2 && achieved < target * reachRatio) {
      const previous = byColour.get(colour) || { colourIndex: colour, regions: 0, minReachedMm: Infinity, targetMm: target };
      previous.regions += 1;
      previous.minReachedMm = Math.min(previous.minReachedMm, achieved);
      byColour.set(colour, previous);
    }
  }
  return [...byColour.values()];
}

/** Peak/valley plateaus used to place one vent at each trapped-air extreme. */
export function findHeightFieldPeaks(heights, grid, sign, labels) {
  const { nx, ny } = grid || {};
  if (!(heights instanceof Float32Array) || !(labels instanceof Int16Array)
    || !Number.isInteger(nx) || !Number.isInteger(ny) || heights.length !== nx * ny || labels.length !== heights.length
    || ![1, -1].includes(sign)) throw new TypeError('A matching height field, grid, labels and sign are required.');
  const value = (index) => sign * heights[index];
  const tolerance = 0.05;
  const isPeak = new Uint8Array(heights.length);
  for (let row = 1; row + 1 < ny; row += 1) for (let column = 1; column + 1 < nx; column += 1) {
    const index = row * nx + column;
    if (labels[index] < 0 || value(index) < 1) continue;
    let local = true;
    for (let dy = -1; dy <= 1 && local; dy += 1) for (let dx = -1; dx <= 1; dx += 1) {
      if (value(index + dy * nx + dx) > value(index) + 1e-4) { local = false; break; }
    }
    if (local) isPeak[index] = 1;
  }
  const visited = new Uint8Array(heights.length), peaks = [];
  for (let index = 0; index < heights.length; index += 1) {
    if (!isPeak[index] || visited[index]) continue;
    const stack = [index], group = [];
    visited[index] = 1;
    const level = value(index);
    while (stack.length) {
      const current = stack.pop(); group.push(current);
      const x = current % nx, y = Math.floor(current / nx);
      for (let dy = -1; dy <= 1; dy += 1) for (let dx = -1; dx <= 1; dx += 1) {
        const xx = x + dx, yy = y + dy;
        if (xx < 0 || yy < 0 || xx >= nx || yy >= ny) continue;
        const next = yy * nx + xx;
        if (!visited[next] && labels[next] >= 0 && Math.abs(value(next) - level) < tolerance + level * 0.01) {
          visited[next] = 1; stack.push(next);
        }
      }
    }
    let escapes = false;
    for (const current of group) {
      const x = current % nx, y = Math.floor(current / nx);
      for (let dy = -1; dy <= 1 && !escapes; dy += 1) for (let dx = -1; dx <= 1; dx += 1) {
        const xx = x + dx, yy = y + dy;
        if (xx < 0 || yy < 0 || xx >= nx || yy >= ny) continue;
        if (value(yy * nx + xx) > level + tolerance + level * 0.01) { escapes = true; break; }
      }
      if (escapes) break;
    }
    if (escapes) continue;
    let meanX = 0, meanY = 0;
    for (const current of group) { meanX += current % nx; meanY += Math.floor(current / nx); }
    meanX /= group.length; meanY /= group.length;
    let best = group[0], bestDistance = Infinity;
    for (const current of group) {
      const distance = (current % nx - meanX) ** 2 + (Math.floor(current / nx) - meanY) ** 2;
      if (distance < bestDistance) { bestDistance = distance; best = current; }
    }
    peaks.push({ i: best, celdas: group.length });
  }
  return peaks;
}

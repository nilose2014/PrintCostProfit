import { splitRingAtRepeatedVertices } from '../geometry/polygon.mjs?build=2.1.0';
import { squaredRgbDistance } from '../color/rgb-distance.mjs?build=2.1.0';
import { findWhiteHaloComponents } from './white-halo.mjs';
/**
 * MoldLab 2.5.0 — deterministic raster palette and connected-region analysis.
 * Input: RGBA bytes (for example ImageData.data), width and height.
 * This module analyses source pixels only; it does not infer physical depth.
 */
const clampInt = (value, min, max, name) => {
  const n = Number(value);
  if (!Number.isFinite(n)) throw new TypeError(`${name} must be a finite number`);
  return Math.max(min, Math.min(max, Math.round(n)));
};
const hex = ([r, g, b]) => `#${[r, g, b].map(v => Math.round(v).toString(16).padStart(2, '0')).join('').toUpperCase()}`;


function simplifyContour(points) {
  if (points.length < 4) return points;
  const out = [];
  for (let i = 0; i < points.length; i++) {
    const a = points[(i - 1 + points.length) % points.length];
    const b = points[i];
    const c = points[(i + 1) % points.length];
    const cross = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
    if (cross !== 0) out.push(b);
  }
  return out.length >= 3 ? out : points;
}

function signedRingArea(ring) {
  let area = 0;
  for (let i = 0; i < ring.length; i += 1) {
    const a = ring[i], b = ring[(i + 1) % ring.length];
    area += a[0] * b[1] - b[0] * a[1];
  }
  return area / 2;
}

/** Split pixel-boundary walks at repeated vertices before region classification. */
const splitRepeatedVertexLoops = splitRingAtRepeatedVertices;

function pointInsidePixelRing(point, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[j], b = ring[i];
    const cross = (b[0] - a[0]) * (point[1] - a[1]) - (b[1] - a[1]) * (point[0] - a[0]);
    if (Math.abs(cross) < 1e-8
      && point[0] >= Math.min(a[0], b[0]) - 1e-8 && point[0] <= Math.max(a[0], b[0]) + 1e-8
      && point[1] >= Math.min(a[1], b[1]) - 1e-8 && point[1] <= Math.max(a[1], b[1]) + 1e-8) return true;
    if (((a[1] > point[1]) !== (b[1] > point[1]))
      && point[0] < ((b[0] - a[0]) * (point[1] - a[1])) / ((b[1] - a[1]) || Number.EPSILON) + a[0]) inside = !inside;
  }
  return inside;
}

function ringCentroid(ring) {
  let crossSum = 0, cx = 0, cy = 0;
  for (let i = 0; i < ring.length; i += 1) {
    const a = ring[i], b = ring[(i + 1) % ring.length];
    const cross = a[0] * b[1] - b[0] * a[1];
    crossSum += cross;
    cx += (a[0] + b[0]) * cross;
    cy += (a[1] + b[1]) * cross;
  }
  if (Math.abs(crossSum) < 1e-9) return [ring.reduce((sum, p) => sum + p[0], 0) / ring.length, ring.reduce((sum, p) => sum + p[1], 0) / ring.length];
  return [cx / (3 * crossSum), cy / (3 * crossSum)];
}

function contourGroups(contours) {
  const measured = contours.map((ring) => ({ ring, signedArea: signedRingArea(ring), area: Math.abs(signedRingArea(ring)) }));
  let outers = measured.filter((item) => item.signedArea > 0);
  let holes = measured.filter((item) => item.signedArea < 0);
  if (!outers.length && measured.length) {
    const largest = [...measured].sort((a, b) => b.area - a.area)[0];
    outers = [largest];
    holes = measured.filter((item) => item !== largest);
  }
  const groups = outers.map((outer) => ({ outer, holes: [] }));
  for (const hole of holes) {
    const containers = groups.filter((group) => hole.ring.every((point) => pointInsidePixelRing(point, group.outer.ring)));
    if (containers.length) containers.sort((a, b) => a.outer.area - b.outer.area)[0].holes.push(hole);
    // A negative cycle without a containing outer is malformed source noise;
    // it is not passed to Manifold as a cut-out that could invert the region.
  }
  return groups;
}

function traceComponentContours(componentMap, componentId, pixels, width, height) {
  const edges = [];
  const add = (x1, y1, x2, y2) => edges.push({ x1, y1, x2, y2, used: false, dir: x2 > x1 ? 0 : y2 > y1 ? 1 : x2 < x1 ? 2 : 3 });
  const same = (x, y) => x >= 0 && y >= 0 && x < width && y < height && componentMap[y * width + x] === componentId;
  for (let p = 0; p < pixels.length; p++) {
    const index = pixels[p], x = index % width, y = Math.floor(index / width);
    if (!same(x, y - 1)) add(x, y, x + 1, y);
    if (!same(x + 1, y)) add(x + 1, y, x + 1, y + 1);
    if (!same(x, y + 1)) add(x + 1, y + 1, x, y + 1);
    if (!same(x - 1, y)) add(x, y + 1, x, y);
  }
  const key = (x, y) => `${x},${y}`;
  const outgoing = new Map();
  edges.forEach((edge, index) => {
    const k = key(edge.x1, edge.y1);
    if (!outgoing.has(k)) outgoing.set(k, []);
    outgoing.get(k).push(index);
  });
  const rings = [];
  for (let first = 0; first < edges.length; first++) {
    if (edges[first].used) continue;
    const ring = [[edges[first].x1, edges[first].y1]];
    let current = first, guard = 0;
    while (guard++ <= edges.length + 2) {
      const edge = edges[current];
      if (edge.used) break;
      edge.used = true;
      ring.push([edge.x2, edge.y2]);
      if (edge.x2 === ring[0][0] && edge.y2 === ring[0][1]) break;
      const candidates = (outgoing.get(key(edge.x2, edge.y2)) || []).filter(index => !edges[index].used);
      if (!candidates.length) break;
      const turnRank = (candidate) => {
        const delta = (edges[candidate].dir - edge.dir + 4) % 4;
        return delta === 1 ? 0 : delta === 0 ? 1 : delta === 3 ? 2 : 3;
      };
      candidates.sort((a, b) => turnRank(a) - turnRank(b));
      current = candidates[0];
    }
    if (ring.length >= 4 && ring.at(-1)[0] === ring[0][0] && ring.at(-1)[1] === ring[0][1]) {
      ring.pop();
      const clean = simplifyContour(ring);
      for (const simple of splitRepeatedVertexLoops(clean)) {
        const area = Math.abs(signedRingArea(simple));
        if (simple.length >= 3 && area > 0) rings.push({ points: simple, area });
      }
    }
  }
  rings.sort((a, b) => b.area - a.area);
  return rings.map(ring => ring.points);
}


/** Removes only border-connected near-white pixels (typical sticker halo), never
 * interior white details unless they are physically connected to the outside. */
function removeWhiteBorderPixels(data, width, height, options = {}) {
  if (options.removeWhiteBorder === false) return { removedPixels: 0 };
  const threshold = Math.max(200, Math.min(255, Number(options.whiteBorderThreshold ?? 235)));
  const chroma = Math.max(0, Math.min(80, Number(options.whiteBorderChroma ?? 24)));
  const isWhite = (idx) => {
    const p = idx * 4, r = data[p], g = data[p + 1], b = data[p + 2];
    return data[p + 3] > 0 && Math.min(r, g, b) >= threshold && Math.max(r, g, b) - Math.min(r, g, b) <= chroma;
  };
  const isForeground = (idx) => data[idx * 4 + 3] > 0 && !isWhite(idx);
  const found = findWhiteHaloComponents({
    width, height, isWhite, isForeground,
    minimumPixels: Math.max(8, Math.floor(width * height * 0.00008)),
  });
  for (const index of found.pixels) data[index * 4 + 3] = 0;
  return {
    removedPixels: found.pixels.length,
    removedBorderConnectedPixels: found.borderConnectedCount,
    removedEnclosedWhiteComponents: found.detachedHaloCount,
    removedWhiteComponents: found.componentCount,
  };
}

function buildHistogram(data, pixelCount, minAlpha) {
  const bins = new Map();
  let validPixels = 0;
  for (let i = 0; i < pixelCount; i++) {
    const p = i * 4;
    if (data[p + 3] < minAlpha) continue;
    validPixels++;
    const r = data[p], g = data[p + 1], b = data[p + 2];
    const key = (r >> 3) << 10 | (g >> 3) << 5 | (b >> 3);
    let v = bins.get(key);
    if (!v) bins.set(key, v = { r: 0, g: 0, b: 0, count: 0 });
    v.r += r; v.g += g; v.b += b; v.count++;
  }
  return { bins: [...bins.values()].map(v => ({
    rgb: [v.r / v.count, v.g / v.count, v.b / v.count], count: v.count,
  })), validPixels };
}

function medianCut(histogram, maxColors) {
  if (!histogram.length) return [];
  const boxes = [histogram];
  while (boxes.length < maxColors) {
    let selected = -1, selectedScore = -1, selectedAxis = 0;
    for (let i = 0; i < boxes.length; i++) {
      const box = boxes[i];
      if (box.length < 2) continue;
      const ranges = [0, 1, 2].map(axis => {
        let min = 255, max = 0;
        for (const item of box) { min = Math.min(min, item.rgb[axis]); max = Math.max(max, item.rgb[axis]); }
        return max - min;
      });
      const axis = ranges.indexOf(Math.max(...ranges));
      const score = ranges[axis] * box.reduce((sum, item) => sum + item.count, 0);
      if (score > selectedScore) { selected = i; selectedScore = score; selectedAxis = axis; }
    }
    if (selected < 0) break;
    const box = boxes.splice(selected, 1)[0].sort((a, b) => a.rgb[selectedAxis] - b.rgb[selectedAxis]);
    const total = box.reduce((sum, item) => sum + item.count, 0);
    let accumulated = 0, split = 1;
    for (; split < box.length; split++) {
      accumulated += box[split - 1].count;
      if (accumulated >= total / 2) break;
    }
    split = Math.max(1, Math.min(box.length - 1, split));
    boxes.push(box.slice(0, split), box.slice(split));
  }
  return boxes.map(box => {
    const total = box.reduce((sum, item) => sum + item.count, 0);
    const rgb = [0, 1, 2].map(axis => box.reduce((sum, item) => sum + item.rgb[axis] * item.count, 0) / total);
    return { rgb, color: hex(rgb), histogramPixels: total };
  });
}


/**
 * MoldLab connected-region cleanup.
 *
 * The raster is segmented into 4-connected components. Tiny components are
 * merged as complete regions using their shared boundary; narrow components
 * are refined locally, pixel by pixel, against adjacent stable palette colours.
 * Every pass reads a fixed label snapshot and writes into a separate buffer,
 * so scan order cannot change the result.
 */
function cleanSmallLabelIslands(input, width, height, minRegionPixels, minStripWidthPixels, rasterData, palette) {
  const pixelCount = width * height;
  const stripLimit = Math.max(0, Number(minStripWidthPixels) || 0);
  if (minRegionPixels <= 1 && stripLimit <= 0) return input;

  let labels = Int16Array.from(input);
  const queue = new Int32Array(pixelCount);
  const componentAt = new Int32Array(pixelCount);
  const maxPasses = 8;

  for (let pass = 0; pass < maxPasses; pass += 1) {
    componentAt.fill(-1);
    const components = [];

    // Build connected regions and their exact four-sided adjacency counts.
    for (let seed = 0; seed < pixelCount; seed += 1) {
      if (componentAt[seed] !== -1) continue;
      const label = labels[seed];
      const id = components.length;
      let head = 0, tail = 0, perimeter = 0;
      queue[tail++] = seed;
      componentAt[seed] = id;

      while (head < tail) {
        const at = queue[head++];
        const x = at % width;
        const y = Math.floor(at / width);
        const neighbours = [
          x ? at - 1 : -1,
          x + 1 < width ? at + 1 : -1,
          y ? at - width : -1,
          y + 1 < height ? at + width : -1,
        ];
        for (const next of neighbours) {
          if (next < 0 || labels[next] !== label) {
            perimeter += 1;
          } else if (componentAt[next] === -1) {
            componentAt[next] = id;
            queue[tail++] = next;
          }
        }
      }
      components.push({ id, label, pixels: queue.slice(0, tail), size: tail, perimeter });
    }

    const unstable = new Uint8Array(components.length);
    let unstableCount = 0;
    for (const region of components) {
      const narrow = stripLimit > 0 && region.perimeter > 0
        && (2 * region.size) / region.perimeter < stripLimit;
      if (region.label >= 0 && (region.size < minRegionPixels || narrow)) {
        unstable[region.id] = narrow ? 2 : 1;
        unstableCount += 1;
      }
    }
    if (!unstableCount) break;

    const adjacency = components.map(() => new Map());
    for (const region of components) {
      if (!unstable[region.id]) continue;
      for (const at of region.pixels) {
        const x = at % width, y = Math.floor(at / width);
        const neighbours = [
          x ? at - 1 : -1,
          x + 1 < width ? at + 1 : -1,
          y ? at - width : -1,
          y + 1 < height ? at + width : -1,
        ];
        for (const next of neighbours) {
          if (next < 0) continue;
          const otherId = componentAt[next];
          if (otherId === region.id || unstable[otherId]) continue;
          const otherLabel = labels[next];
          adjacency[region.id].set(otherLabel, (adjacency[region.id].get(otherLabel) || 0) + 1);
        }
      }
    }

    const nextLabels = Int16Array.from(labels);
    let changed = false;
    for (const region of components) {
      if (!unstable[region.id]) continue;
      const neighbours = [...adjacency[region.id]];
      if (!neighbours.length) continue;

      // For small islands, prefer the colour with the longest shared edge.
      // Colour distance resolves equal-boundary ties consistently.
      const boundaryWinner = neighbours.sort((left, right) => {
        if (right[1] !== left[1]) return right[1] - left[1];
        const a = palette[left[0]]?.rgb || [0, 0, 0];
        const b = palette[right[0]]?.rgb || [0, 0, 0];
        const source = palette[region.label]?.rgb || [0, 0, 0];
        return squaredRgbDistance(source, a) - squaredRgbDistance(source, b) || left[0] - right[0];
      })[0][0];

      if (unstable[region.id] === 1) {
        for (const at of region.pixels) nextLabels[at] = boundaryWinner;
      } else {
        // Thin structures retain local colour detail: each pixel chooses the
        // nearest palette colour that actually touches this component.
        const candidateLabels = neighbours.map(([label]) => label);
        for (const at of region.pixels) {
          const p = at * 4;
          const rgb = [rasterData[p], rasterData[p + 1], rasterData[p + 2]];
          let winner = boundaryWinner, best = Infinity;
          for (const candidate of candidateLabels) {
            const target = palette[candidate]?.rgb;
            if (!target) continue;
            const score = squaredRgbDistance(rgb, target);
            if (score < best || (score === best && candidate < winner)) {
              best = score;
              winner = candidate;
            }
          }
          nextLabels[at] = winner;
        }
      }
      if (region.pixels.some((at) => nextLabels[at] !== labels[at])) changed = true;
    }

    labels = nextLabels;
    if (!changed) break;
  }
  return Int8Array.from(labels);
}

/** Analyse an RGBA raster and return quantized colours plus 4-connected regions. */
export function analyzeRasterImage({ data, width, height, maxColors = 8, minRegionPixels = 3, minStripWidthPixels = 0, minAlpha = 16, removeWhiteBorder = true, whiteBorderThreshold = 235, whiteBorderChroma = 24 } = {}) {
  const w = clampInt(width, 1, 100000, 'width');
  const h = clampInt(height, 1, 100000, 'height');
  const n = w * h;
  if (!Number.isSafeInteger(n) || n > 1_000_000) throw new RangeError('Image is too large; analyse a raster with at most 1,000,000 pixels');
  if (!data || data.length !== n * 4) throw new TypeError('data must contain exactly width * height * 4 RGBA values');
  const limit = clampInt(maxColors, 1, 16, 'maxColors');
  const minArea = clampInt(minRegionPixels, 1, n, 'minRegionPixels');
  const alphaLimit = clampInt(minAlpha, 0, 255, 'minAlpha');
  // Clone only when enabled: callers' source image bytes are never mutated.
  const rasterData = removeWhiteBorder ? new Uint8ClampedArray(data) : data;
  const backgroundResult = removeWhiteBorder ? removeWhiteBorderPixels(rasterData, w, h, { whiteBorderThreshold, whiteBorderChroma }) : { removedPixels: 0 };
  const { bins, validPixels } = buildHistogram(rasterData, n, alphaLimit);
  if (!validPixels) return { schema: 'pcp-moldlab-image-analysis-2.5.1', width: w, height: h, palette: [], regions: [], summary: { validPixels: 0, transparentPixels: n, removedWhiteBorderPixels: backgroundResult.removedPixels, colorCount: 0, regionCount: 0, discardedRegions: 0 } };

  const palette = medianCut(bins, limit);
  let labels = new Int8Array(n); labels.fill(-1);
  const palettePixels = new Uint32Array(palette.length);
  for (let i = 0; i < n; i++) {
    const p = i * 4;
    if (rasterData[p + 3] < alphaLimit) continue;
    const rgb = [rasterData[p], rasterData[p + 1], rasterData[p + 2]];
    let best = 0, bestDistance = Infinity;
    for (let k = 0; k < palette.length; k++) {
      const d = squaredRgbDistance(rgb, palette[k].rgb);
      if (d < bestDistance) { bestDistance = d; best = k; }
    }
    labels[i] = best;
    palettePixels[best]++;
  }
  labels = cleanSmallLabelIslands(labels, w, h, minArea, Math.max(0, Number(minStripWidthPixels) || 0), rasterData, palette);
  palettePixels.fill(0);
  for (let index = 0; index < labels.length; index += 1) {
    if (labels[index] >= 0) palettePixels[labels[index]] += 1;
  }
  palette.forEach((entry, index) => { entry.index = index; entry.pixels = palettePixels[index]; entry.percent = +(100 * entry.pixels / validPixels).toFixed(2); });

  const visited = new Uint8Array(n);
  const queue = new Int32Array(n);
  const componentMap = new Uint32Array(n);
  const regions = [];
  let discardedRegions = 0, nextRegionId = 1, nextComponentId = 1;
  for (let start = 0; start < n; start++) {
    const colorIndex = labels[start];
    if (colorIndex < 0 || visited[start]) continue;
    let head = 0, tail = 0;
    queue[tail++] = start; visited[start] = 1;
    let minX = w, minY = h, maxX = -1, maxY = -1, perimeter = 0, sumX = 0, sumY = 0;
    while (head < tail) {
      const at = queue[head++], x = at % w, y = Math.floor(at / w);
      minX = Math.min(minX, x); minY = Math.min(minY, y); maxX = Math.max(maxX, x); maxY = Math.max(maxY, y);
      sumX += x + 0.5; sumY += y + 0.5;
      const neighbours = [x > 0 ? at - 1 : -1, x + 1 < w ? at + 1 : -1, y > 0 ? at - w : -1, y + 1 < h ? at + w : -1];
      for (const nb of neighbours) {
        if (nb < 0 || labels[nb] !== colorIndex) { perimeter++; continue; }
        if (!visited[nb]) { visited[nb] = 1; queue[tail++] = nb; }
      }
    }
    // The original engine merges specks but does not erase any small feature
    // that remains after the four cleanup passes. Preserve those residual details.
    if (tail < 1) { discardedRegions++; continue; }
    const componentId = nextComponentId++;
    for (let i = 0; i < tail; i++) componentMap[queue[i]] = componentId;
    const contoursPixel = traceComponentContours(componentMap, componentId, queue.subarray(0, tail), w, h);
    if (!contoursPixel.length) { discardedRegions++; continue; }
    const p = palette[colorIndex];
    const groups = contourGroups(contoursPixel);
    if (!groups.length) { discardedRegions++; continue; }
    if (groups.length === 1) {
      regions.push({
        id: `region-${nextRegionId++}`, paletteIndex: colorIndex, color: p.color,
        areaPixels: tail, areaPercent: +(100 * tail / validPixels).toFixed(2),
        perimeterPixels: perimeter,
        bounds: { x: minX, y: minY, width: maxX - minX + 1, height: maxY - minY + 1 },
        centroid: { x: +(sumX / tail).toFixed(2), y: +(sumY / tail).toFixed(2) },
        contoursPixel: [groups[0].outer.ring, ...groups[0].holes.map((hole) => hole.ring)],
      });
    } else {
      // A weakly-simple component may resolve into several outer loops which
      // touch at a vertex. Publish independent regions so no self-touching ring
      // is sent into the Manifold cross-section constructor.
      const groupAreas = groups.map((group) => Math.max(1e-6, group.outer.area - group.holes.reduce((sum, hole) => sum + hole.area, 0)));
      const areaTotal = groupAreas.reduce((sum, area) => sum + area, 0) || 1;
      groups.forEach((group, groupIndex) => {
        const outer = group.outer.ring;
        const holeItems = group.holes;
        const box = { x: Infinity, y: Infinity, maxX: -Infinity, maxY: -Infinity };
        for (const [x, y] of outer) { box.x = Math.min(box.x, x); box.y = Math.min(box.y, y); box.maxX = Math.max(box.maxX, x); box.maxY = Math.max(box.maxY, y); }
        const outerCentroid = ringCentroid(outer);
        let cx = outerCentroid[0] * group.outer.area, cy = outerCentroid[1] * group.outer.area;
        for (const hole of holeItems) {
          const centroid = ringCentroid(hole.ring);
          cx -= centroid[0] * hole.area; cy -= centroid[1] * hole.area;
        }
        const area = groupAreas[groupIndex];
        const fraction = area / areaTotal;
        regions.push({
          id: `region-${nextRegionId++}`, paletteIndex: colorIndex, color: p.color,
          areaPixels: Math.max(1, Math.round(tail * fraction)), areaPercent: +(100 * tail * fraction / validPixels).toFixed(2),
          perimeterPixels: outer.reduce((sum, point, i) => { const next = outer[(i + 1) % outer.length]; return sum + Math.hypot(next[0] - point[0], next[1] - point[1]); }, 0),
          bounds: { x: box.x, y: box.y, width: box.maxX - box.x, height: box.maxY - box.y },
          centroid: { x: +(cx / Math.max(area, 1e-6)).toFixed(2), y: +(cy / Math.max(area, 1e-6)).toFixed(2) },
          contoursPixel: [outer, ...holeItems.map((hole) => hole.ring)],
        });
      });
    }
  }
  regions.sort((a, b) => b.areaPixels - a.areaPixels);
  const usedPalette = palette.map((entry, index) => ({ ...entry, index, pixels: palettePixels[index], percent: +(100 * palettePixels[index] / validPixels).toFixed(2) }))
    .filter(entry => entry.pixels > 0);
  const paletteIndexMap = new Map(usedPalette.map((entry, index) => [entry.index, index]));
  for (const region of regions) region.paletteIndex = paletteIndexMap.get(region.paletteIndex);
  usedPalette.forEach((entry, index) => { entry.index = index; });
  return {
    schema: 'pcp-moldlab-image-analysis-2.5.1', width: w, height: h,
    palette: usedPalette, regions,
    summary: {
      validPixels, transparentPixels: n - validPixels, removedWhiteBorderPixels: backgroundResult.removedPixels,
      colorCount: palettePixels.filter(count => count > 0).length,
      regionCount: regions.length, discardedRegions,
      coveredPercent: +(100 * regions.reduce((sum, region) => sum + region.areaPixels, 0) / validPixels).toFixed(2),
    },
  };
}

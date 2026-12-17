/**
 * Detects white raster components that are the exterior sticker/print halo.
 * Interior white details are retained: a detached component is removed only
 * when it has a thin outline profile and encloses most of the non-white subject.
 * The predicates are supplied by the caller so this works for RGBA rasters and
 * Thermoform's already-quantized colour-label map alike.
 */
export function findWhiteHaloComponents({ width, height, isWhite, isForeground, minimumPixels = 8 } = {}) {
  const w = Math.trunc(Number(width)), h = Math.trunc(Number(height));
  if (!Number.isInteger(w) || !Number.isInteger(h) || w < 1 || h < 1 || typeof isWhite !== 'function' || typeof isForeground !== 'function') {
    throw new TypeError('A valid raster size and pixel predicates are required.');
  }
  const n = w * h;
  const seen = new Uint8Array(n), queue = new Uint32Array(n);
  // Integral image of opaque/non-white subject pixels. Rectangle queries are O(1).
  const stride = w + 1, integral = new Uint32Array((w + 1) * (h + 1));
  let foregroundTotal = 0;
  for (let y = 0; y < h; y += 1) {
    let row = 0;
    for (let x = 0; x < w; x += 1) {
      if (isForeground(y * w + x)) { row += 1; foregroundTotal += 1; }
      integral[(y + 1) * stride + x + 1] = integral[y * stride + x + 1] + row;
    }
  }
  const rectSum = (x0, y0, x1, y1) => {
    const a = y0 * stride + x0, b = y0 * stride + x1 + 1;
    const c = (y1 + 1) * stride + x0, d = (y1 + 1) * stride + x1 + 1;
    return integral[d] - integral[b] - integral[c] + integral[a];
  };
  const removed = [];
  let componentCount = 0, borderConnectedCount = 0, detachedHaloCount = 0;
  for (let start = 0; start < n; start += 1) {
    if (seen[start] || !isWhite(start)) continue;
    let head = 0, tail = 0;
    queue[tail++] = start; seen[start] = 1;
    let minX = w, minY = h, maxX = -1, maxY = -1;
    let touchesImageEdge = false;
    while (head < tail) {
      const index = queue[head++], x = index % w, y = Math.floor(index / w);
      minX = Math.min(minX, x); maxX = Math.max(maxX, x);
      minY = Math.min(minY, y); maxY = Math.max(maxY, y);
      if (x === 0 || y === 0 || x === w - 1 || y === h - 1) touchesImageEdge = true;
      const add = (next) => {
        if (!seen[next] && isWhite(next)) { seen[next] = 1; queue[tail++] = next; }
      };
      if (x > 0) add(index - 1);
      if (x + 1 < w) add(index + 1);
      if (y > 0) add(index - w);
      if (y + 1 < h) add(index + w);
    }
    componentCount += 1;
    const boxWidth = maxX - minX + 1, boxHeight = maxY - minY + 1;
    const boxArea = boxWidth * boxHeight;
    const density = tail / Math.max(1, boxArea);
    const enclosedForeground = rectSum(minX, minY, maxX, maxY);
    const enclosedFraction = enclosedForeground / Math.max(1, foregroundTotal);
    const foregroundDensity = enclosedForeground / Math.max(1, boxArea);
    // Detached white halos are outlines around the subject, not solid white
    // objects: broad bounds, low fill ratio and most coloured subject pixels
    // contained inside. This also catches thin outlines below 0.2% of canvas.
    const isDetachedOutline = tail >= minimumPixels
      && boxWidth >= 8 && boxHeight >= 8
      && density <= 0.52
      && foregroundDensity >= 0.08
      && enclosedForeground >= 12
      && enclosedFraction >= 0.55;
    if (touchesImageEdge || isDetachedOutline) {
      for (let i = 0; i < tail; i += 1) removed.push(queue[i]);
      if (touchesImageEdge) borderConnectedCount += tail;
      else detachedHaloCount += tail;
    }
  }
  return { pixels: removed, componentCount, borderConnectedCount, detachedHaloCount, foregroundTotal };
}

/** Removes white background/halo labels from a quantized Thermoform map. */
export function removeWhiteHaloLabels(labels, width, height, colours, options = {}) {
  if (options.removeWhiteHalo === false) return { removedPixels: 0, removedBorderPixels: 0, removedDetachedPixels: 0 };
  const white = (colour) => {
    const match = /^#?([0-9a-f]{6})(?:[0-9a-f]{2})?$/i.exec(String(colour || ''));
    if (!match) return false;
    const value = match[1];
    const r = parseInt(value.slice(0, 2), 16), g = parseInt(value.slice(2, 4), 16), b = parseInt(value.slice(4, 6), 16);
    return Math.min(r, g, b) >= (options.whiteBorderThreshold ?? 235)
      && Math.max(r, g, b) - Math.min(r, g, b) <= (options.whiteBorderChroma ?? 24);
  };
  const whiteLabels = new Uint8Array(colours.length);
  colours.forEach((colour, index) => { whiteLabels[index] = white(colour) ? 1 : 0; });
  const found = findWhiteHaloComponents({
    width, height,
    isWhite: (index) => { const label = labels[index]; return label >= 0 && whiteLabels[label] === 1; },
    isForeground: (index) => { const label = labels[index]; return label >= 0 && whiteLabels[label] !== 1; },
    minimumPixels: Math.max(8, Math.floor(width * height * 0.00008)),
  });
  for (const index of found.pixels) labels[index] = -1;
  return {
    removedPixels: found.pixels.length,
    removedBorderPixels: found.borderConnectedCount,
    removedDetachedPixels: found.detachedHaloCount,
    removedComponents: found.componentCount,
  };
}

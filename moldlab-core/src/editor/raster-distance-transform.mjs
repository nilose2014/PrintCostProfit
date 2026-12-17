/**
 * Exact separable Euclidean distance transform for raster masks.
 *
 * The input is a flat label map: every negative label is a zero-distance seed.
 * A virtual one-pixel transparent frame is added around the canvas so image
 * edges have the same one-pixel clearance as transparent neighbouring pixels.
 * The squared transform is evaluated as two one-dimensional lower-envelope
 * passes (columns, then rows), avoiding a pixel-by-pixel search over all seeds.
 */
const INFINITY = 1e30;

function transformLine(input, output, length, sites, boundaries) {
  let envelope = 0;
  sites[0] = 0;
  boundaries[0] = -Infinity;
  boundaries[1] = Infinity;

  for (let q = 1; q < length; q += 1) {
    let intersection;
    while (true) {
      const site = sites[envelope];
      intersection = ((input[q] + q * q) - (input[site] + site * site)) / (2 * (q - site));
      if (intersection > boundaries[envelope] || envelope === 0) break;
      envelope -= 1;
    }
    if (envelope === 0 && intersection <= boundaries[0]) {
      sites[0] = q;
      boundaries[1] = Infinity;
      continue;
    }
    envelope += 1;
    sites[envelope] = q;
    boundaries[envelope] = intersection;
    boundaries[envelope + 1] = Infinity;
  }

  let active = 0;
  for (let q = 0; q < length; q += 1) {
    while (boundaries[active + 1] < q) active += 1;
    const delta = q - sites[active];
    output[q] = delta * delta + input[sites[active]];
  }
}

/**
 * Return exact pixel-centre distances from every pixel to transparent space
 * or to the virtual exterior frame. Distances are measured in pixels.
 */
export function distanceToOutside(labels, width, height) {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1) {
    throw new RangeError('Raster dimensions must be positive integers.');
  }
  if (!labels || labels.length !== width * height) {
    throw new RangeError('Raster labels and dimensions are incompatible.');
  }

  const paddedWidth = width + 2;
  const paddedHeight = height + 2;
  const intermediate = new Float64Array(paddedWidth * paddedHeight);
  const input = new Float64Array(Math.max(paddedWidth, paddedHeight));
  const output = new Float64Array(Math.max(paddedWidth, paddedHeight));
  const sites = new Int32Array(Math.max(paddedWidth, paddedHeight));
  const boundaries = new Float64Array(Math.max(paddedWidth, paddedHeight) + 1);

  // First pass: closest seed along each column.
  for (let x = 0; x < paddedWidth; x += 1) {
    for (let y = 0; y < paddedHeight; y += 1) {
      if (x === 0 || x === paddedWidth - 1 || y === 0 || y === paddedHeight - 1) input[y] = 0;
      else input[y] = labels[(y - 1) * width + (x - 1)] < 0 ? 0 : INFINITY;
    }
    transformLine(input, output, paddedHeight, sites, boundaries);
    for (let y = 0; y < paddedHeight; y += 1) intermediate[y * paddedWidth + x] = output[y];
  }

  // Second pass: closest seed along each row; sum of squared axis distances
  // gives the exact Euclidean metric rather than a 3-4 or 8-neighbour chamfer.
  const squared = new Float64Array(paddedWidth * paddedHeight);
  for (let y = 0; y < paddedHeight; y += 1) {
    const row = y * paddedWidth;
    for (let x = 0; x < paddedWidth; x += 1) input[x] = intermediate[row + x];
    transformLine(input, output, paddedWidth, sites, boundaries);
    for (let x = 0; x < paddedWidth; x += 1) squared[row + x] = output[x];
  }

  const distances = new Float64Array(width * height);
  for (let y = 0; y < height; y += 1) {
    const sourceRow = (y + 1) * paddedWidth + 1;
    const targetRow = y * width;
    for (let x = 0; x < width; x += 1) distances[targetRow + x] = Math.sqrt(squared[sourceRow + x]);
  }
  return distances;
}

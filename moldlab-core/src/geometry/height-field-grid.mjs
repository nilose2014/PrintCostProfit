/**
 * Native MoldLab sampled relief field.
 * The separable box filter and signed morphological shrink preserve the
 * historical Thermoform grid-height behaviour without importing its motor.
 */
const integer = (value, minimum = 0) => Math.max(minimum, Math.trunc(Number(value) || 0));

function assertField(values, nx, ny) {
  if (!(values instanceof Float32Array) || !Number.isInteger(nx) || !Number.isInteger(ny)
    || nx < 2 || ny < 2 || values.length !== nx * ny) {
    throw new TypeError('A Float32 height field and valid grid dimensions are required.');
  }
}

/** Two-pass separable box blur with clamped edge sampling. */
export function blurHeightField(values, nx, ny, radius) {
  assertField(values, nx, ny);
  const r = integer(radius);
  if (r < 1) return Float32Array.from(values);
  const tmp = new Float32Array(values.length), out = new Float32Array(values.length), width = 2 * r + 1;
  for (let y = 0; y < ny; y += 1) {
    const row = y * nx;
    const at = (x) => values[row + Math.max(0, Math.min(nx - 1, x))];
    let sum = 0;
    for (let x = -r; x <= r; x += 1) sum += at(x);
    for (let x = 0; x < nx; x += 1) {
      tmp[row + x] = sum / width;
      sum += at(x + r + 1) - at(x - r);
    }
  }
  for (let x = 0; x < nx; x += 1) {
    const at = (y) => tmp[Math.max(0, Math.min(ny - 1, y)) * nx + x];
    let sum = 0;
    for (let y = -r; y <= r; y += 1) sum += at(y);
    for (let y = 0; y < ny; y += 1) {
      out[y * nx + x] = sum / width;
      sum += at(y + r + 1) - at(y - r);
    }
  }
  return out;
}

function minimumFilter(values, nx, ny, radius) {
  const r = integer(radius);
  if (r < 1) return Float32Array.from(values);
  const tmp = new Float32Array(values.length), out = new Float32Array(values.length);
  for (let y = 0; y < ny; y += 1) {
    const row = y * nx;
    for (let x = 0; x < nx; x += 1) {
      let minimum = Infinity;
      for (let delta = -r; delta <= r; delta += 1) {
        const xx = x + delta;
        const value = xx < 0 || xx >= nx ? 0 : values[row + xx];
        if (value < minimum) minimum = value;
      }
      tmp[row + x] = minimum;
    }
  }
  for (let y = 0; y < ny; y += 1) {
    for (let x = 0; x < nx; x += 1) {
      let minimum = Infinity;
      for (let delta = -r; delta <= r; delta += 1) {
        const yy = y + delta;
        const value = yy < 0 || yy >= ny ? 0 : tmp[yy * nx + x];
        if (value < minimum) minimum = value;
      }
      out[y * nx + x] = minimum;
    }
  }
  return out;
}

/** Shrink positive crowns and negative wells by the same signed radius. */
export function shrinkSignedRelief(values, nx, ny, radius) {
  assertField(values, nx, ny);
  const r = integer(radius);
  if (r < 1) return Float32Array.from(values);
  const positive = new Float32Array(values.length), negative = new Float32Array(values.length);
  for (let index = 0; index < values.length; index += 1) {
    positive[index] = Math.max(0, values[index]);
    negative[index] = -Math.min(0, values[index]);
  }
  const p = minimumFilter(positive, nx, ny, r), n = minimumFilter(negative, nx, ny, r);
  const result = new Float32Array(values.length);
  for (let index = 0; index < result.length; index += 1) result[index] = p[index] - n[index];
  return result;
}

/**
 * Reproduce the original relief profile strategy on MoldLab's native field:
 * erosion before box filtering, with three smaller passes for rounded edges.
 */
export function smoothHeightField(values, nx, ny, { mode = 'recto', widthMm = 0, stepMm = 1 } = {}) {
  assertField(values, nx, ny);
  const width = Math.max(0, Number(widthMm) || 0);
  const step = Math.max(1e-6, Number(stepMm) || 1);
  const ratio = width / step;
  if (mode === 'recto' || ratio < 1) {
    return { values: Float32Array.from(values), radiusCells: 0, passes: 0, algorithm: 'moldlab-height-field-v1' };
  }
  const radius = Math.max(1, Math.round(ratio / 2));
  let result = shrinkSignedRelief(values, nx, ny, radius);
  let passes = 0;
  if (mode === 'rampa') {
    result = blurHeightField(result, nx, ny, radius);
    passes = 1;
  } else if (mode === 'redondeado') {
    const blurRadius = Math.max(1, Math.round(radius / Math.sqrt(3)));
    for (let pass = 0; pass < 3; pass += 1) result = blurHeightField(result, nx, ny, blurRadius);
    passes = 3;
  } else {
    return { values: Float32Array.from(values), radiusCells: 0, passes: 0, algorithm: 'moldlab-height-field-v1' };
  }
  return { values: result, radiusCells: radius, passes, algorithm: 'moldlab-height-field-v1' };
}


/** Exact sampled spherical dilation used to offset the female cavity surface. */
export function dilateHeightFieldBall(values, nx, ny, stepMm, radiusMm) {
  assertField(values, nx, ny);
  const step = Math.max(1e-6, Number(stepMm) || 1);
  const radius = Math.max(0, Number(radiusMm) || 0);
  if (radius <= 1e-8) return Float32Array.from(values);
  const reach = Math.ceil(radius / step);
  const offsets = [];
  for (let dy = -reach; dy <= reach; dy += 1) {
    for (let dx = -reach; dx <= reach; dx += 1) {
      const distance2 = (dx * dx + dy * dy) * step * step;
      if (distance2 <= radius * radius + 1e-9) offsets.push([dx, dy, Math.sqrt(Math.max(0, radius * radius - distance2))]);
    }
  }
  // Bound pathological requests before entering a multi-billion-operation loop.
  if (values.length * offsets.length > 45_000_000) {
    const error = new RangeError('Height-field spherical offset exceeds the native grid work budget. Increase grid resolution spacing or reduce sheet thickness/clearance.');
    error.code = 'HEIGHT_FIELD_OFFSET_BUDGET';
    error.details = { cells: values.length, kernelSamples: offsets.length, operations: values.length * offsets.length };
    throw error;
  }
  const out = new Float32Array(values.length);
  for (let y = 0; y < ny; y += 1) {
    for (let x = 0; x < nx; x += 1) {
      let maximum = -Infinity;
      for (const [dx, dy, rise] of offsets) {
        const xx = x + dx, yy = y + dy;
        if (xx < 0 || yy < 0 || xx >= nx || yy >= ny) continue;
        const candidate = values[yy * nx + xx] + rise;
        if (candidate > maximum) maximum = candidate;
      }
      out[y * nx + x] = Number.isFinite(maximum) ? maximum : values[y * nx + x];
    }
  }
  return out;
}

/**
 * Turn a sampled surface into a closed, manifold-oriented rectangular solid.
 * `topFace=true` puts the sampled surface on the upper side (male mould),
 * while false reverses it for the lower cavity-facing side (female mould).
 */
export function buildClosedHeightFieldMesh(values, { nx, ny, x0 = 0, y0 = 0, stepMm = 1 }, planeZ, topFace = true) {
  assertField(values, nx, ny);
  const step = Math.max(1e-6, Number(stepMm) || 1);
  if (!Number.isFinite(Number(planeZ))) throw new TypeError('A finite base plane is required.');
  const perimeter = [];
  for (let x = 0; x < nx; x += 1) perimeter.push(x);
  for (let y = 1; y < ny; y += 1) perimeter.push(y * nx + nx - 1);
  for (let x = nx - 2; x >= 0; x -= 1) perimeter.push((ny - 1) * nx + x);
  for (let y = ny - 2; y >= 1; y -= 1) perimeter.push(y * nx);
  const base = nx * ny, centre = base + perimeter.length;
  const vert = new Float32Array((centre + 1) * 3);
  for (let y = 0; y < ny; y += 1) for (let x = 0; x < nx; x += 1) {
    const index = y * nx + x, offset = index * 3;
    vert[offset] = x0 + x * step;
    vert[offset + 1] = y0 + y * step;
    vert[offset + 2] = values[index];
  }
  perimeter.forEach((index, edgeIndex) => {
    const source = index * 3, target = (base + edgeIndex) * 3;
    vert[target] = vert[source]; vert[target + 1] = vert[source + 1]; vert[target + 2] = planeZ;
  });
  vert[centre * 3] = x0 + (nx - 1) * step / 2;
  vert[centre * 3 + 1] = y0 + (ny - 1) * step / 2;
  vert[centre * 3 + 2] = planeZ;
  const triangleCount = (nx - 1) * (ny - 1) * 2 + perimeter.length * 3;
  const tri = new Uint32Array(triangleCount * 3);
  let cursor = 0;
  const push = (a, b, c) => { tri[cursor++] = a; tri[cursor++] = b; tri[cursor++] = c; };
  for (let y = 0; y + 1 < ny; y += 1) for (let x = 0; x + 1 < nx; x += 1) {
    const a = y * nx + x, b = a + 1, c = a + nx + 1, d = a + nx;
    if (topFace) { push(a, b, c); push(a, c, d); }
    else { push(a, c, b); push(a, d, c); }
  }
  for (let edgeIndex = 0; edgeIndex < perimeter.length; edgeIndex += 1) {
    const a = perimeter[edgeIndex], b = perimeter[(edgeIndex + 1) % perimeter.length];
    const A = base + edgeIndex, B = base + (edgeIndex + 1) % perimeter.length;
    if (topFace) { push(a, A, B); push(a, B, b); push(centre, B, A); }
    else { push(a, B, A); push(a, b, B); push(centre, A, B); }
  }
  return { vert, tri };
}

/**
 * Build a closed height-field solid from occupied grid cells instead of the
 * full rectangular sample bounds. `mask` is the sampled silhouette/material
 * field (positive values are inside the manufactured outline). The boundary
 * follows that silhouette at the grid resolution, so the resulting tool uses
 * only the material needed around the part rather than a square plate.
 */
export function buildClosedMaskedHeightFieldMesh(values, mask, { nx, ny, x0 = 0, y0 = 0, stepMm = 1 }, planeZ, topFace = true) {
  assertField(values, nx, ny);
  assertField(mask, nx, ny);
  const step = Math.max(1e-6, Number(stepMm) || 1);
  const baseZ = Number(planeZ);
  if (!Number.isFinite(baseZ)) throw new TypeError('A finite base plane is required.');

  const active = (index) => Number.isFinite(Number(mask[index])) && Number(mask[index]) > 0;
  const occupied = new Uint8Array((nx - 1) * (ny - 1));
  const cellIndex = (x, y) => y * (nx - 1) + x;
  let occupiedCount = 0;
  for (let y = 0; y + 1 < ny; y += 1) {
    for (let x = 0; x + 1 < nx; x += 1) {
      const a = y * nx + x, b = a + 1, d = a + nx, c = d + 1;
      // A boundary cell is retained when any of its sampled corners belongs
      // to the silhouette. This limits the contour error to one grid cell and
      // avoids shrinking narrow, but printable, regions by a full cell.
      if (active(a) || active(b) || active(c) || active(d)) {
        occupied[cellIndex(x, y)] = 1;
        occupiedCount += 1;
      }
    }
  }
  if (!occupiedCount) throw new RangeError('The mould silhouette has no occupied grid cells.');

  const vertices = [];
  const triangles = [];
  const topMap = new Map();
  const baseMap = new Map();
  const topVertex = (gridIndex) => {
    if (topMap.has(gridIndex)) return topMap.get(gridIndex);
    const x = gridIndex % nx, y = Math.floor(gridIndex / nx), index = vertices.length / 3;
    vertices.push(x0 + x * step, y0 + y * step, Number(values[gridIndex]) || 0);
    topMap.set(gridIndex, index);
    return index;
  };
  const baseVertex = (gridIndex) => {
    if (baseMap.has(gridIndex)) return baseMap.get(gridIndex);
    const x = gridIndex % nx, y = Math.floor(gridIndex / nx), index = vertices.length / 3;
    vertices.push(x0 + x * step, y0 + y * step, baseZ);
    baseMap.set(gridIndex, index);
    return index;
  };
  const push = (a, b, c) => triangles.push(a, b, c);
  const isOccupied = (x, y) => x >= 0 && y >= 0 && x < nx - 1 && y < ny - 1 && occupied[cellIndex(x, y)] === 1;

  for (let y = 0; y + 1 < ny; y += 1) {
    for (let x = 0; x + 1 < nx; x += 1) {
      if (!isOccupied(x, y)) continue;
      const a = y * nx + x, b = a + 1, d = a + nx, c = d + 1;
      const A = topVertex(a), B = topVertex(b), C = topVertex(c), D = topVertex(d);
      const a0 = baseVertex(a), b0 = baseVertex(b), c0 = baseVertex(c), d0 = baseVertex(d);
      if (topFace) {
        push(A, B, C); push(A, C, D);
        push(a0, c0, b0); push(a0, d0, c0);
      } else {
        push(A, C, B); push(A, D, C);
        push(a0, b0, c0); push(a0, c0, d0);
      }
      // CCW perimeter edge orientation gives outward-facing side walls.
      if (!isOccupied(x, y - 1)) {
        if (topFace) { push(A, a0, b0); push(A, b0, B); }
        else { push(A, B, b0); push(A, b0, a0); }
      }
      if (!isOccupied(x + 1, y)) {
        if (topFace) { push(B, b0, c0); push(B, c0, C); }
        else { push(B, C, c0); push(B, c0, b0); }
      }
      if (!isOccupied(x, y + 1)) {
        if (topFace) { push(C, c0, d0); push(C, d0, D); }
        else { push(C, D, d0); push(C, d0, c0); }
      }
      if (!isOccupied(x - 1, y)) {
        if (topFace) { push(D, d0, a0); push(D, a0, A); }
        else { push(D, A, a0); push(D, a0, d0); }
      }
    }
  }

  return { vert: Float32Array.from(vertices), tri: Uint32Array.from(triangles), metadata: {
    footprint: 'silhouette-grid-mask', occupiedCells: occupiedCount,
    gridResolutionMm: Number(step.toFixed(4)),
  } };
}

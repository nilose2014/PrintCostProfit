/**
 * Calculate non-overlapping build-plate positions for independent printable parts.
 * Coordinates in input bounds are millimetres in world space. Returned offsets
 * place every part with its minimum Z on the bed and keep a configurable gap.
 */
export function calculateSeparatedPrintLayout(
  boundsList,
  { bedWidth = 220, bedDepth = 220, margin = 10, gap = 8 } = {},
) {
  if (!Array.isArray(boundsList) || boundsList.length === 0) return [];
  for (const [name, value] of Object.entries({ bedWidth, bedDepth, margin, gap })) {
    if (!Number.isFinite(Number(value)) || Number(value) < (name === 'gap' ? 0 : 1)) {
      throw new RangeError(`${name} must be a finite positive measurement.`);
    }
  }
  const usableWidth = bedWidth - margin * 2;
  const usableDepth = bedDepth - margin * 2;
  if (usableWidth <= 0 || usableDepth <= 0) throw new RangeError('The build plate has no usable area after margins.');

  const items = boundsList.map((bounds, index) => {
    const min = bounds?.min || {};
    const max = bounds?.max || {};
    const values = [min.x, min.y, min.z, max.x, max.y, max.z].map(Number);
    if (!values.every(Number.isFinite)) throw new TypeError(`Part ${index + 1} has invalid bounds.`);
    const [minX, minY, minZ, maxX, maxY, maxZ] = values;
    const width = maxX - minX, depth = maxY - minY, height = maxZ - minZ;
    if (!(width > 0 && depth > 0 && height > 0)) throw new RangeError(`Part ${index + 1} has zero or negative dimensions.`);
    if (width > usableWidth + 1e-6 || depth > usableDepth + 1e-6) {
      throw new RangeError(`Part ${bounds.name || index + 1} (${width.toFixed(1)} × ${depth.toFixed(1)} mm) does not fit the ${usableWidth.toFixed(0)} × ${usableDepth.toFixed(0)} mm print area.`);
    }
    return { bounds, minX, minY, minZ, width, depth, height };
  });

  if (items.length === 1) {
    const part = items[0];
    return [{
      x: (bedWidth - part.width) / 2 - part.minX,
      y: (bedDepth - part.depth) / 2 - part.minY,
      z: -part.minZ,
    }];
  }

  const placements = [];
  let cursorX = margin;
  let cursorY = margin;
  let rowDepth = 0;
  for (const part of items) {
    if (cursorX > margin && cursorX + part.width > bedWidth - margin + 1e-6) {
      cursorX = margin;
      cursorY += rowDepth + gap;
      rowDepth = 0;
    }
    if (cursorY + part.depth > bedDepth - margin + 1e-6) {
      throw new RangeError('The independent parts do not fit together on one 220 × 220 mm build plate. Export fewer pieces at a time.');
    }
    placements.push({ x: cursorX - part.minX, y: cursorY - part.minY, z: -part.minZ });
    cursorX += part.width + gap;
    rowDepth = Math.max(rowDepth, part.depth);
  }
  return placements;
}

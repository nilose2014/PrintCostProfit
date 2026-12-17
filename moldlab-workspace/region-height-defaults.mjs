/**
 * Keeps the editable-region height hints aligned with MoldLab Core's classic
 * form rule: the palette colour with the largest combined visible area is the
 * lowest, then smaller colours rise in area-rank order.
 */
function finiteArea(value) {
  const area = Number(value);
  return Number.isFinite(area) && area > 0 ? area : 0;
}

function normaliseHex(value) {
  const colour = String(value ?? '').trim().toUpperCase();
  return /^#[0-9A-F]{6}$/.test(colour) ? colour : '';
}

export function buildClassicRegionHeightMap({
  regions = [],
  palette = [],
  edits = {},
  reliefMinHeightMm = 1.2,
  reliefMaxHeightMm = 3.2,
  fallbackHeightMm = 2.4,
} = {}) {
  if (!Array.isArray(regions) || !Array.isArray(palette)) {
    throw new TypeError('Classic region heights require region and palette arrays.');
  }
  const min = Number(reliefMinHeightMm);
  const max = Number(reliefMaxHeightMm);
  const fallback = Number(fallbackHeightMm);
  if (![min, max, fallback].every(Number.isFinite) || min <= 0 || max < min || fallback <= 0) {
    throw new RangeError('Classic region height settings must be finite positive millimetre values.');
  }

  const customIndexes = new Map();
  const paletteIndexFor = (region, edit) => {
    const custom = normaliseHex(edit?.customColor);
    if (custom) {
      const existing = palette.findIndex((entry) => String(entry?.color ?? '').toUpperCase() === custom);
      if (existing >= 0) return existing;
      if (!customIndexes.has(custom)) customIndexes.set(custom, palette.length + customIndexes.size);
      return customIndexes.get(custom);
    }
    const candidate = Number(edit?.paletteIndex ?? region?.paletteIndex ?? 0);
    return Number.isInteger(candidate) && candidate >= 0 && candidate < palette.length ? candidate : 0;
  };

  const areaByPalette = new Map();
  const paletteByRegion = new Map();
  for (const region of regions) {
    const id = String(region?.id ?? '');
    const edit = edits?.[id] ?? {};
    if (edit.enabled === false) continue;
    const index = paletteIndexFor(region, edit);
    paletteByRegion.set(id, index);
    areaByPalette.set(index, (areaByPalette.get(index) ?? 0) + finiteArea(region?.areaPixels));
  }

  const ranked = [...areaByPalette.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0]);
  const heights = new Map(ranked.map(([paletteIndex], rank) => [
    paletteIndex,
    ranked.length > 1 ? min + (rank / (ranked.length - 1)) * (max - min) : fallback,
  ]));
  const regionHeightMm = {};
  for (const region of regions) {
    const id = String(region?.id ?? '');
    const edit = edits?.[id] ?? {};
    if (edit.enabled === false) continue;
    const index = paletteByRegion.get(id) ?? paletteIndexFor(region, edit);
    regionHeightMm[id] = Number((heights.get(index) ?? fallback).toFixed(2));
  }
  return regionHeightMm;
}

export function defaultClassicRegionHeight(region, options = {}) {
  const map = buildClassicRegionHeightMap(options);
  return map[String(region?.id ?? '')] ?? Number(options.fallbackHeightMm ?? 2.4);
}

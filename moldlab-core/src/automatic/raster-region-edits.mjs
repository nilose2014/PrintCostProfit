/**
 * MoldLab — validates manual edits to segmented raster regions before fabrication.
 * The source analysis stays immutable: callers receive an edited copy plus
 * per-region physical heights for the automatic thermoforming pipeline.
 */
const MIN_HEIGHT_MM = 0.4;
const MAX_HEIGHT_MM = 60;
const MAX_REGION_NAME = 80;

function normaliseHexColor(value) {
  const color = String(value ?? '').trim().toUpperCase();
  if (!/^#[0-9A-F]{6}$/.test(color)) throw new RangeError('El color de la región debe usar un código hexadecimal de seis dígitos.');
  return color;
}

function colorRgb(color) {
  return [1, 3, 5].map((index) => Number.parseInt(color.slice(index, index + 2), 16));
}

function finiteNumber(value, name, min, max) {
  const number = Number(value);
  if (!Number.isFinite(number) || number < min || number > max) {
    throw new RangeError(`${name} must be between ${min} and ${max}`);
  }
  return number;
}

function safeRegionName(value, regionId) {
  if (value == null || String(value).trim() === '') return null;
  const name = String(value).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!name) return null;
  if (name.length > MAX_REGION_NAME) throw new RangeError(`Region name for ${regionId} must be at most ${MAX_REGION_NAME} characters`);
  return name;
}

/**
 * @param {object} analysis Original image segmentation from analyzeRasterImage.
 * @param {Record<string, {enabled?: boolean, name?: string, paletteIndex?: number, heightMm?: number}>} edits
 * @returns {{analysis: object, regionHeightMm: Record<string, number>, summary: object}}
 */
export function applyRasterRegionEdits(analysis, edits = {}) {
  if (!analysis || !Array.isArray(analysis.regions) || !Array.isArray(analysis.palette)) {
    throw new TypeError('A complete raster analysis with regions and palette is required.');
  }
  if (!edits || typeof edits !== 'object' || Array.isArray(edits)) {
    throw new TypeError('Region edits must be an object keyed by region id.');
  }
  const ids = new Set(analysis.regions.map((region) => String(region.id)));
  for (const id of Object.keys(edits)) {
    if (!ids.has(id)) throw new RangeError(`Unknown raster region: ${id}`);
  }

  const regionHeightMm = Object.create(null);
  const regions = [];
  const palette = analysis.palette.map((entry) => ({ ...entry }));
  for (const source of analysis.regions) {
    const id = String(source.id);
    const edit = edits[id] ?? {};
    if (!edit || typeof edit !== 'object' || Array.isArray(edit)) throw new TypeError(`Invalid edit for region ${id}`);
    if (edit.enabled !== undefined && typeof edit.enabled !== 'boolean') throw new TypeError(`enabled for region ${id} must be boolean`);
    if (edit.enabled === false) continue;

    const originalPaletteIndex = Number(source.paletteIndex ?? 0);
    const paletteIndex = edit.paletteIndex === undefined ? originalPaletteIndex : Number(edit.paletteIndex);
    if (!Number.isInteger(paletteIndex) || paletteIndex < 0 || paletteIndex >= analysis.palette.length || !analysis.palette[paletteIndex]) {
      throw new RangeError(`paletteIndex for region ${id} does not exist`);
    }

    let effectivePaletteIndex = paletteIndex;
    let color = String(palette[paletteIndex].color ?? source.color ?? '#808080');
    if (edit.customColor !== undefined && edit.customColor !== null && edit.customColor !== '') {
      color = normaliseHexColor(edit.customColor);
      effectivePaletteIndex = palette.findIndex((entry) => String(entry.color).toUpperCase() === color);
      if (effectivePaletteIndex < 0) {
        effectivePaletteIndex = palette.length;
        palette.push({ index: effectivePaletteIndex, color, rgb: colorRgb(color), pixels: 0, percent: 0, custom: true });
      }
    }
    const region = { ...source, paletteIndex: effectivePaletteIndex, color };
    const name = safeRegionName(edit.name, id);
    if (name) region.name = name;
    if (edit.heightMm !== undefined && edit.heightMm !== null && edit.heightMm !== '') {
      regionHeightMm[id] = finiteNumber(edit.heightMm, `heightMm for region ${id}`, MIN_HEIGHT_MM, MAX_HEIGHT_MM);
    }
    regions.push(region);
  }
  if (!regions.length) throw new RangeError('At least one printable region must remain enabled.');
  const activePaletteIndexes = [...new Set(regions.map((region) => region.paletteIndex))].sort((a, b) => a - b);
  const paletteIndexMap = new Map(activePaletteIndexes.map((oldIndex, newIndex) => [oldIndex, newIndex]));
  const compactPalette = activePaletteIndexes.map((oldIndex, newIndex) => ({ ...palette[oldIndex], index: newIndex }));
  const compactRegions = regions.map((region) => ({ ...region, paletteIndex: paletteIndexMap.get(region.paletteIndex) }));
  const adjusted = {
    ...analysis,
    palette: compactPalette,
    regions: compactRegions,
    summary: {
      ...(analysis.summary ?? {}),
      regionCount: compactRegions.length,
      colorCount: compactPalette.length,
    },
  };
  return {
    analysis: adjusted,
    regionHeightMm: { ...regionHeightMm },
    summary: { regionCount: compactRegions.length, colorCount: compactPalette.length, excludedRegionCount: analysis.regions.length - compactRegions.length },
  };
}

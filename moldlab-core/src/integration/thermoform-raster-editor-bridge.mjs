import { squaredRgbDistance } from '../color/rgb-distance.mjs?build=2.1.0';
/**
 * PCP Thermoform raster-to-vector bridge.
 *
 * Consumes the user's already-labelled pixel map (after colour grouping,
 * background removal and manual painting) and reconstructs printable colour
 * regions with MoldLab's contour analysis and Manifold topology.  It does not
 * infer depth from the raster; the later production bridge assigns relief.
 */
import { analyzeRasterImage } from '../automatic/image-analysis.mjs';
import { removeWhiteHaloLabels } from '../automatic/white-halo.mjs';
import {
  buildVectorZoneMapFromRegions,
  vectorZoneMapRegions,
  stretchVectorZoneMap,
  borderVectorZoneMap,
  restoreVectorZoneMap,
  recolourVectorZoneMap,
} from '../editor/vector-document.mjs';

const ENGINE_VERSION = '2.63.0';
const MAX_COLORS = 16;
const MAX_PIXELS = 1_000_000;
const OUTSIDE = -1;

function now() { return globalThis.performance?.now?.() ?? Date.now(); }
function elapsed(start) { return Math.max(0, now() - start); }
function clamp(value, min, max) { return Math.max(min, Math.min(max, Number(value) || 0)); }
function syntheticRgb(index) {
  // 4x4 colour code, deliberately far apart in RGB so median-cut cannot merge
  // two user channels merely because their real-world colours are similar.
  return [(index % 4) * 85, (Math.floor(index / 4) % 4) * 85, 127];
}
function hex(rgb) { return `#${rgb.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('').toUpperCase()}`; }
function nearestSyntheticIndex(rgb, palette) {
  let best = -1, distance = Infinity;
  for (let index = 0; index < palette.length; index += 1) {
    const c = palette[index];
    const d = squaredRgbDistance(rgb, c);
    if (d < distance) { distance = d; best = index; }
  }
  return best;
}
function inspect(map) {
  return {
    generatedRegions: vectorZoneMapRegions(map).filter((region) => region.area > 0).length,
    sharedEdges: map.fronteras?.filter((edge) => edge.izq >= 0 && edge.der >= 0).length || 0,
    boundaryEdges: map.fronteras?.length || 0,
    topologyInconsistencies: map.inconsistencias || 0,
    edgeConflicts: map.encimados || 0,
  };
}
function serialiseMap(map) {
  return {
    nodos: map.nodos, fronteras: map.fronteras, colores: map.colores,
    ancho: map.ancho, alto: map.alto, engine: 'moldlab-core',
    ...(map.dibujo ? { dibujo: map.dibujo } : {}),
    ...(Number.isFinite(map.huecosChicos) ? { huecosChicos: map.huecosChicos } : {}),
  };
}
function dominantLabel(etq, par, fr, index) {
  const base = Number(etq[index]);
  const other = Number(par?.[index] ?? -2);
  const fraction = Number(fr?.[index] ?? 0);
  // Thermoform's antialias override stores the dominant label in `etq` and a
  // sub-pixel secondary label in `par` with a weight <= 0.5.  Keep the dominant
  // pixel class for stable topology; record how many soft edges were simplified.
  if (other !== -2 && Number.isFinite(fraction) && fraction > 0.5) return other;
  return base;
}

/** Build a shared-edge MoldLab map from Thermoform's edited raster labels. */
export function buildThermoformRasterEditorMap(runtime, input = {}) {
  const started = now();
  const { etq, par, fr, w, h } = input;
  const width = Math.trunc(Number(w)), height = Math.trunc(Number(h));
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1) return { supported: false, reason: 'invalid-raster-dimensions' };
  const pixels = width * height;
  if (!Number.isSafeInteger(pixels) || pixels > MAX_PIXELS) return { supported: false, reason: 'raster-pixel-limit' };
  if (!etq || etq.length !== pixels) return { supported: false, reason: 'invalid-raster-label-buffer' };
  const colours = Array.isArray(input.colores) ? input.colores.map((value) => String(value || '#000000').toLowerCase()) : [];
  if (!colours.length) return { supported: false, reason: 'empty-raster-palette' };
  if (colours.length > MAX_COLORS) return { supported: false, reason: 'raster-colour-limit' };
  try {
    const synthetic = colours.map((_, index) => syntheticRgb(index));
    const rgba = new Uint8ClampedArray(pixels * 4);
    const labels = new Int32Array(pixels);
    let activePixels = 0, softEdgesSimplified = 0;
    for (let index = 0; index < pixels; index += 1) labels[index] = dominantLabel(etq, par, fr, index);
    const whiteHalo = removeWhiteHaloLabels(labels, width, height, colours, {
      removeWhiteHalo: input.removeWhiteHalo !== false,
      whiteBorderThreshold: input.whiteBorderThreshold ?? 235,
      whiteBorderChroma: input.whiteBorderChroma ?? 24,
    });
    for (let index = 0; index < pixels; index += 1) {
      const label = labels[index];
      const offset = index * 4;
      if (!Number.isInteger(label) || label < 0 || label >= colours.length) {
        rgba[offset + 3] = 0;
        continue;
      }
      const rgb = synthetic[label];
      rgba[offset] = rgb[0]; rgba[offset + 1] = rgb[1]; rgba[offset + 2] = rgb[2]; rgba[offset + 3] = 255;
      activePixels += 1;
      if (Number(par?.[index] ?? -2) !== -2) softEdgesSimplified += 1;
    }
    if (!activePixels) return { supported: false, reason: 'empty-raster-label-map' };
    const smoothing = clamp(input.nivel, 0, 10);
    const analysis = analyzeRasterImage({ data: rgba, width, height, maxColors: colours.length, minRegionPixels: 1, minAlpha: 16 });
    if (!analysis.regions.length) return { supported: false, reason: 'raster-no-closed-regions' };

    const syntheticIndex = new Map(synthetic.map((rgb, index) => [hex(rgb).toLowerCase(), index]));
    const scale = Number(input.ancho) > 0 ? Number(input.ancho) / width : 100 / width;
    const minArea = Math.max(0.01, Number(input.minAreaMm2) || 0.05);
    const regionsByColour = colours.map((color) => ({ color, area: 0, poligonos: [] }));
    let discardedTinyRegions = 0, keptComponents = 0;
    for (const component of analysis.regions) {
      const originalIndex = syntheticIndex.get(String(component.color).toLowerCase());
      if (!Number.isInteger(originalIndex) || !regionsByColour[originalIndex]) continue;
      if (component.areaPixels * scale * scale < minArea) { discardedTinyRegions += 1; continue; }
      const destination = regionsByColour[originalIndex];
      for (const ring of component.contoursPixel || []) {
        if (!Array.isArray(ring) || ring.length < 3) continue;
        destination.poligonos.push(ring.map(([x, y]) => [Number((x * scale).toFixed(5)), Number(((height - y) * scale).toFixed(5))]));
      }
      destination.area += component.areaPixels * scale * scale;
      keptComponents += 1;
    }
    if (!regionsByColour.some((region) => region.poligonos.length)) return { supported: false, reason: 'raster-contour-conversion-empty' };

    // A small simplification tolerance is derived from the existing 0..10
    // smoothing control.  It removes raster stair-step noise without moving
    // the topology into a separate, legacy vectorizer.
    const simplifyMm = 0.005 + (smoothing / 10) * 0.035;
    const prepared = [];
    for (const region of regionsByColour) {
      if (!region.poligonos.length) { prepared.push(region); continue; }
      const section = new runtime.CrossSection(region.poligonos, 'EvenOdd');
      try {
        const simplified = section.simplify(simplifyMm);
        try {
          const polygons = simplified.toPolygons();
          prepared.push({ color: region.color, area: simplified.area(), poligonos: polygons });
        } finally { simplified.delete(); }
      } finally { section.delete(); }
    }
    let map = buildVectorZoneMapFromRegions(prepared.filter((region) => region.poligonos.length), colours, { snapEps: Math.max(1e-4, scale * 0.015) });
    if (Number(input.estirarY) > 0 && Math.abs(Number(input.estirarY) - 1) > 1e-9) {
      map = stretchVectorZoneMap(runtime, map, 1, Number(input.estirarY), { snapEps: Math.max(1e-4, scale * 0.015) });
    }
    if (input.borde && Number(input.borde.ancho) > 0 && Number.isInteger(Number(input.borde.k))) {
      map = borderVectorZoneMap(runtime, map, Number(input.borde.ancho), Number(input.borde.k), input.borde.hacia === 'adentro' ? 'inside' : 'outside',
        input.borde.huecos ? { active: !!input.borde.huecos.activo, minimum: Math.max(0, Number(input.borde.huecos.minimo) || 0) } : null,
        { snapEps: Math.max(1e-4, scale * 0.015) });
    }
    map.engine = 'moldlab-core';
    const diagnostics = inspect(map);
    if (diagnostics.topologyInconsistencies > 0) return { supported: false, reason: 'raster-topology-inconsistent', diagnostics };
    const regions = vectorZoneMapRegions(map);
    return {
      supported: true, map: serialiseMap(map), regions,
      dibujo: map.dibujo || null, huecosChicos: map.huecosChicos || 0,
      motor: {
        id: 'moldlab-core', version: ENGINE_VERSION, input: 'thermoform-raster-editor-map', elapsedMs: elapsed(started),
        metadata: {
          ...diagnostics, sourceWidth: width, sourceHeight: height, sourcePixels: pixels,
          activePixels, sourceColours: colours.length, retainedComponents: keptComponents,
          removedWhiteHaloPixels: whiteHalo.removedPixels, removedWhiteBorderPixels: whiteHalo.removedBorderPixels, removedDetachedHaloPixels: whiteHalo.removedDetachedPixels,
          discardedTinyRegions, softEdgesSimplified, smoothing, simplifyMm, minAreaMm2: minArea,
          mmPerPixel: scale,
        },
      },
      avisos: [
        'Raster contours are reconstructed from the edited dominant pixel labels. Sub-pixel antialias fractions are simplified to their dominant label.',
        'Smoothing uses Manifold cross-section simplification; it does not reproduce the legacy Gaussian boundary fitter exactly.',
      ],
    };
  } catch (error) {
    return { supported: false, reason: 'native-raster-map-failed', error: error?.message || String(error) };
  }
}

/** Rebuild a native raster map after the same colour/scale/border edits as SVG. */
export function rebuildThermoformRasterEditorMap(runtime, mapInput, options = {}) {
  const started = now();
  if (mapInput?.engine !== 'moldlab-core') return { supported: false, reason: 'non-native-raster-map' };
  const colours = Array.isArray(options.colours) ? options.colours.map((value) => String(value)) : [];
  if (!Array.isArray(options.colourMap) || !colours.length || colours.length > 32) return { supported: false, reason: 'invalid-raster-colour-assignment' };
  try {
    let map = recolourVectorZoneMap(runtime, mapInput, options.colourMap, colours, { snapEps: 1e-4 });
    const scaleY = Number(options.scaleY ?? 1);
    if (!(scaleY > 0) || !Number.isFinite(scaleY)) return { supported: false, reason: 'invalid-raster-scale' };
    if (Math.abs(scaleY - 1) > 1e-9) map = stretchVectorZoneMap(runtime, map, 1, scaleY, { snapEps: 1e-4 });
    if (options.border && Number(options.border.width) > 0) {
      map = borderVectorZoneMap(runtime, map, Number(options.border.width), Number(options.border.colourIndex), options.border.direction === 'inside' ? 'inside' : 'outside', options.border.holes || null, { snapEps: 1e-4 });
    }
    map.engine = 'moldlab-core';
    const diagnostics = inspect(map);
    if (diagnostics.topologyInconsistencies > 0) return { supported: false, reason: 'raster-edit-topology-inconsistent', diagnostics };
    const regions = vectorZoneMapRegions(map);
    return {
      supported: true, map: serialiseMap(map), regions, dibujo: map.dibujo || null, huecosChicos: map.huecosChicos || 0,
      motor: { id: 'moldlab-core', version: ENGINE_VERSION, input: 'thermoform-raster-editor-edit', elapsedMs: elapsed(started), metadata: { ...diagnostics, targetChannels: colours.length, activeChannels: regions.filter((region) => region.poligonos.length).length, scaleY, borderWidth: Number(options.border?.width) || 0 } },
    };
  } catch (error) {
    return { supported: false, reason: 'native-raster-edit-failed', error: error?.message || String(error) };
  }
}

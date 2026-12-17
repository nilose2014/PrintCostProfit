/**
 * Native SVG/vector-editor bridge for the professional Thermoform colour step.
 *
 * SVG XML, styles, transforms and path flattening are parsed by the Core-owned
 * `src/vector/svg-import.mjs` reader. This bridge owns painted-region booleans,
 * shared-edge topology, colour regrouping, stretching and the printable border.
 * Returned records keep the worker-safe map contract used by the existing UI.
 */
import {
  buildVectorZoneMap,
  vectorZoneMapRegions,
  stretchVectorZoneMap,
  recolourVectorZoneMap,
  borderVectorZoneMap,
} from '../editor/vector-document.mjs';

const ENGINE_VERSION = '2.63.0';
const MAX_SHAPES = 20000;
const MAX_POINTS = 500000;

function now() { return globalThis.performance?.now?.() ?? Date.now(); }
function elapsed(start) { return Math.max(0, now() - start); }

function serialiseMap(map) {
  return {
    nodos: map.nodos,
    fronteras: map.fronteras,
    colores: map.colores,
    ancho: map.ancho,
    alto: map.alto,
    engine: 'moldlab-core',
    ...(map.dibujo ? { dibujo: map.dibujo } : {}),
    ...(Number.isFinite(map.huecosChicos) ? { huecosChicos: map.huecosChicos } : {}),
    ...(Number.isFinite(map.inconsistencias) ? { inconsistencias: map.inconsistencias } : {}),
    ...(Number.isFinite(map.encimados) ? { encimados: map.encimados } : {}),
  };
}

function inspectMap(map) {
  return {
    generatedRegions: map.zonas?.length || 0,
    sharedEdges: map.fronteras?.filter((edge) => edge.izq >= 0 && edge.der >= 0).length || 0,
    boundaryEdges: map.fronteras?.length || 0,
    topologyInconsistencies: map.inconsistencias || 0,
    edgeConflicts: map.encimados || 0,
  };
}

function rejectMap(map) {
  if (!map || !Array.isArray(map.zonas) || !map.zonas.length) return 'empty-vector-map';
  if ((map.inconsistencias || 0) > 0) return 'vector-topology-inconsistent';
  if ((map.encimados || 0) > 0) return 'vector-edge-conflicts';
  return null;
}

/** Build native shared-boundary regions from the ordered filled SVG shape list. */
export function buildThermoformSvgEditorMap(runtime, shapes) {
  const started = now();
  if (!Array.isArray(shapes) || !shapes.length) return { supported: false, reason: 'empty-svg-shapes' };
  if (shapes.length > MAX_SHAPES) return { supported: false, reason: 'svg-shape-limit' };
  const pointCount = shapes.reduce((sum, shape) => sum + (shape?.contornos || []).reduce((n, ring) => n + (ring?.length || 0), 0), 0);
  if (pointCount > MAX_POINTS) return { supported: false, reason: 'svg-point-limit' };
  try {
    const map = buildVectorZoneMap(runtime, shapes, { minArea: 0.01, simplify: 0.001, snapEps: 1e-4 });
    const reason = rejectMap(map);
    if (reason) return { supported: false, reason, diagnostics: inspectMap(map) };
    const regions = vectorZoneMapRegions(map);
    if (!regions.some((region) => region.area > 0 && region.poligonos.length)) return { supported: false, reason: 'empty-svg-regions' };
    const diagnostics = inspectMap(map);
    return {
      supported: true,
      map: serialiseMap(map),
      regions,
      motor: {
        id: 'moldlab-core', version: ENGINE_VERSION, input: 'thermoform-svg-editor-import', elapsedMs: elapsed(started),
        metadata: { ...diagnostics, sourceShapes: shapes.length, sourcePoints: pointCount },
      },
    };
  } catch (error) {
    return { supported: false, reason: 'native-svg-import-failed', error: error?.message || String(error) };
  }
}

/** Apply colour grouping, proportional stretch and border edits to a MoldLab SVG map. */
export function rebuildThermoformSvgEditorMap(runtime, mapInput, options = {}) {
  const started = now();
  if (mapInput?.engine !== 'moldlab-core') return { supported: false, reason: 'non-native-svg-map' };
  const colourMap = options.colourMap;
  const colours = Array.isArray(options.colours) ? options.colours : [];
  if (!Array.isArray(colourMap) || !colours.length) return { supported: false, reason: 'missing-svg-colour-assignment' };
  if (colours.length > 32) return { supported: false, reason: 'svg-colour-limit' };
  try {
    const scaleY = Number(options.scaleY ?? 1);
    if (!(scaleY > 0) || !Number.isFinite(scaleY)) return { supported: false, reason: 'invalid-svg-scale' };
    const scaled = Math.abs(scaleY - 1) > 1e-9 ? stretchVectorZoneMap(runtime, mapInput, 1, scaleY, { snapEps: 1e-4 }) : mapInput;

    // Unique internal IDs preserve distinct colour channels even when two target
    // channels intentionally display the same HEX value.
    const palette = colours.map((_, index) => `__moldlab_channel_${index}__`);
    let map = recolourVectorZoneMap(runtime, scaled, colourMap, palette, { snapEps: 1e-4 });
    const border = options.border;
    if (border && Number(border.width) > 0 && Number.isInteger(Number(border.colourIndex)) && Number(border.colourIndex) >= 0) {
      map = borderVectorZoneMap(
        runtime,
        map,
        Number(border.width),
        Number(border.colourIndex),
        border.direction === 'inside' ? 'inside' : 'outside',
        border.holes ? { active: !!border.holes.active, minimum: Math.max(0, Number(border.holes.minimum) || 0) } : null,
        { snapEps: 1e-4 },
      );
    }
    const reason = rejectMap(map);
    if (reason) return { supported: false, reason, diagnostics: inspectMap(map) };
    const nativeRegions = vectorZoneMapRegions(map);
    const regions = colours.map((colour, index) => ({
      color: colour,
      area: nativeRegions[index]?.area || 0,
      poligonos: nativeRegions[index]?.poligonos || [],
    }));
    const diagnostics = inspectMap(map);
    return {
      supported: true,
      map: serialiseMap(map),
      regions,
      dibujo: map.dibujo || null,
      huecosChicos: map.huecosChicos || 0,
      motor: {
        id: 'moldlab-core', version: ENGINE_VERSION, input: 'thermoform-svg-editor-edit', elapsedMs: elapsed(started),
        metadata: { ...diagnostics, targetChannels: colours.length, activeChannels: regions.filter((region) => region.poligonos.length).length, scaleY, borderWidth: Number(border?.width) || 0 },
      },
    };
  } catch (error) {
    return { supported: false, reason: 'native-svg-edit-failed', error: error?.message || String(error) };
  }
}

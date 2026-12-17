/**
 * MoldLab independent 2D vector document operations for PCP Thermoform.
 *
 * The module owns the geometric path from filled SVG shapes to colour regions,
 * editable shared-boundary maps, regrouping and uniform borders. SVG parsing and
 * the canvas editor remain UI/import concerns; all boolean geometry is evaluated
 * with Manifold CrossSection handles here.
 */
import { signedArea, pointInRing, normaliseRing } from '../geometry/polygon.mjs';

export const VECTOR_MAP_OUTSIDE = -1;
const DEFAULT_MIN_AREA_MM2 = 0.05;
const DEFAULT_SNAP_MM = 1e-4;
const EPS = 1e-9;

function ownArena() {
  const handles = [];
  return {
    keep(value) { if (value && typeof value.delete === 'function') handles.push(value); return value; },
    dispose() { for (let i = handles.length - 1; i >= 0; i -= 1) { try { handles[i].delete(); } catch { /* best effort WASM cleanup */ } } handles.length = 0; },
  };
}

function cleanPolygons(polygons, minArea = DEFAULT_MIN_AREA_MM2) {
  return (polygons || []).map((ring) => {
    try { return normaliseRing(ring); } catch { return null; }
  }).filter((ring) => ring?.length >= 3 && Math.abs(signedArea(ring)) >= minArea * 0.01);
}

function crossSection(runtime, polygons, rule = 'EvenOdd') {
  if (!Array.isArray(polygons) || !polygons.length) return null;
  return new runtime.CrossSection(polygons, rule);
}

/**
 * Resolve SVG paint-order into non-overlapping colour regions.
 * Later shapes cover earlier colours exactly like the SVG painter's model.
 */
export function buildPaintedVectorRegions(runtime, shapes, { minArea = DEFAULT_MIN_AREA_MM2, simplify = 0.01, sortByArea = true } = {}) {
  if (!Array.isArray(shapes)) throw new TypeError('Vector shapes must be an array.');
  const arena = ownArena(), byColour = new Map();
  try {
    for (const shape of shapes) {
      if (!shape || !Array.isArray(shape.contornos) || !shape.contornos.length) continue;
      let incoming;
      try { incoming = arena.keep(crossSection(runtime, shape.contornos, shape.regla === 'evenodd' ? 'EvenOdd' : 'NonZero')); }
      catch { continue; }
      if (!incoming || incoming.isEmpty() || incoming.area() < minArea * 0.01) continue;
      for (const [colour, previous] of [...byColour.entries()]) {
        if (colour === shape.color) continue;
        const clipped = arena.keep(previous.subtract(incoming));
        byColour.set(colour, clipped);
      }
      const previous = byColour.get(shape.color);
      byColour.set(shape.color, previous ? arena.keep(previous.add(incoming)) : incoming);
    }
    const result = [];
    for (const [color, section] of byColour) {
      if (!section || section.isEmpty()) continue;
      const simplified = arena.keep(section.simplify(simplify));
      const area = simplified.area();
      if (area < minArea) continue;
      result.push({ color, area, poligonos: cleanPolygons(simplified.toPolygons(), minArea) });
    }
    return sortByArea ? result.sort((a, b) => b.area - a.area) : result;
  } finally { arena.dispose(); }
}

/** Merge existing colour regions by a source-colour -> target-group assignment. */
export function mergeVectorRegions(runtime, regions, assignment, groupCount, { minArea = DEFAULT_MIN_AREA_MM2 } = {}) {
  if (!Array.isArray(regions)) throw new TypeError('Vector regions must be an array.');
  const count = Math.max(1, Math.min(8, Math.trunc(Number(groupCount) || 1)));
  const arena = ownArena(), groups = new Array(count).fill(null);
  try {
    for (const region of regions) {
      const target = assignment instanceof Map ? assignment.get(region.color) : assignment?.[region.color];
      if (!Number.isInteger(Number(target)) || Number(target) < 0 || Number(target) >= count || !region.poligonos?.length) continue;
      const k = Number(target);
      const shape = arena.keep(crossSection(runtime, region.poligonos, 'EvenOdd'));
      if (!shape || shape.isEmpty()) continue;
      groups[k] = groups[k] ? arena.keep(groups[k].add(shape)) : shape;
    }
    return groups.map((section, grupo) => {
      if (!section || section.isEmpty()) return { grupo, area: 0, poligonos: [] };
      const simple = arena.keep(section.simplify(0.01));
      return { grupo, area: simple.area(), poligonos: cleanPolygons(simple.toPolygons(), minArea) };
    });
  } finally { arena.dispose(); }
}

/**
 * Add a uniform border to the outside silhouette, retaining the same per-colour
 * region contract consumed by the current Thermoform viewer.
 */
export function borderVectorRegions(runtime, regions, width, borderColourIndex, { direction = 'outside', join = 'Round' } = {}) {
  const distance = Math.max(0, Math.min(30, Number(width) || 0));
  if (!(distance > EPS) || !regions?.[borderColourIndex]) return regions;
  const arena = ownArena();
  try {
    const sections = regions.map((region) => region.poligonos?.length ? arena.keep(crossSection(runtime, region.poligonos, 'EvenOdd')) : null);
    const live = sections.filter(Boolean);
    if (!live.length) return regions;
    const silhouette = arena.keep(runtime.CrossSection.union(live));
    const inward = direction === 'inside';
    const inner = arena.keep(silhouette.offset(-distance, join, 2, 24));
    const outer = inward ? silhouette : arena.keep(silhouette.offset(distance, join, 2, 24));
    const band = inward ? arena.keep(silhouette.subtract(inner)) : arena.keep(outer.subtract(silhouette));
    return regions.map((region, index) => {
      let result = sections[index];
      if (inward && result) result = arena.keep(result.intersect(inner));
      if (index === borderColourIndex) result = result ? arena.keep(result.add(band)) : band;
      if (!result || result.isEmpty()) return { ...region, area: 0, poligonos: [] };
      const simple = arena.keep(result.simplify(0.01));
      return { ...region, area: simple.area(), poligonos: cleanPolygons(simple.toPolygons()) };
    });
  } finally { arena.dispose(); }
}

function pointKey(point, eps) { return `${Math.round(point[0] / eps)},${Math.round(point[1] / eps)}`; }
function cellKey(x, y) { return `${x}:${y}`; }

function makeVertexIndex(points, eps, cellSize) {
  const cells = new Map();
  points.forEach((point, id) => {
    const x = Math.floor(point[0] / cellSize), y = Math.floor(point[1] / cellSize), key = cellKey(x, y);
    if (!cells.has(key)) cells.set(key, []);
    cells.get(key).push(id);
  });
  return (minX, minY, maxX, maxY) => {
    const x0 = Math.floor(minX / cellSize), y0 = Math.floor(minY / cellSize);
    const x1 = Math.floor(maxX / cellSize), y1 = Math.floor(maxY / cellSize);
    const ids = [];
    const nx = x1 - x0 + 1, ny = y1 - y0 + 1;
    if (nx * ny > 4096) return points.map((_, id) => id);
    for (let y = y0; y <= y1; y += 1) for (let x = x0; x <= x1; x += 1) ids.push(...(cells.get(cellKey(x, y)) || []));
    return ids;
  };
}

function buildHalfEdgeTopology(nodes, edges, colours, bounds) {
  const outgoing = nodes.map(() => []);
  edges.forEach((edge, index) => {
    if (edge.a === edge.b) return;
    const forward = 2 * index, reverse = forward + 1;
    const angleForward = Math.atan2(nodes[edge.b][1] - nodes[edge.a][1], nodes[edge.b][0] - nodes[edge.a][0]);
    const angleReverse = Math.atan2(nodes[edge.a][1] - nodes[edge.b][1], nodes[edge.a][0] - nodes[edge.b][0]);
    outgoing[edge.a].push([angleForward, forward]);
    outgoing[edge.b].push([angleReverse, reverse]);
  });
  const position = new Int32Array(edges.length * 2);
  for (const list of outgoing) { list.sort((a, b) => a[0] - b[0]); list.forEach(([, half], index) => { position[half] = index; }); }
  const destination = (half) => half & 1 ? edges[half >> 1].a : edges[half >> 1].b;
  const next = (half) => {
    const list = outgoing[destination(half)];
    if (!list?.length) return -1;
    const reverse = half ^ 1, pos = position[reverse];
    return list[(pos - 1 + list.length) % list.length][1];
  };
  const colourOf = (half) => half & 1 ? edges[half >> 1].right : edges[half >> 1].left;
  const pointsOf = (half) => half & 1 ? [nodes[edges[half >> 1].b], nodes[edges[half >> 1].a]] : [nodes[edges[half >> 1].a], nodes[edges[half >> 1].b]];
  const seen = new Uint8Array(edges.length * 2), faces = [];
  let inconsistencies = 0;
  for (let start = 0; start < seen.length; start += 1) {
    if (seen[start]) continue;
    const colour = colourOf(start), halfEdges = [], ring = [];
    let current = start, guard = 0, invalid = false;
    do {
      if (current < 0 || current >= seen.length || (seen[current] && current !== start)) { invalid = true; break; }
      seen[current] = 1; halfEdges.push(current);
      if (colourOf(current) !== colour) { inconsistencies += 1; invalid = true; }
      const segment = pointsOf(current);
      if (!ring.length) ring.push(segment[0]);
      ring.push(segment[1]);
      current = next(current);
      guard += 1;
      if (guard > seen.length + 2) { invalid = true; inconsistencies += 1; break; }
    } while (current !== start);
    if (ring.length > 1 && Math.hypot(ring[0][0] - ring.at(-1)[0], ring[0][1] - ring.at(-1)[1]) < 1e-7) ring.pop();
    if (ring.length >= 3) faces.push({ color: colour, anillo: ring, area: signedArea(ring), medias: halfEdges, ...(invalid ? { mala: true } : {}) });
  }

  const zones = [];
  for (const face of faces) if (face.color !== VECTOR_MAP_OUTSIDE && face.area > EPS) {
    zones.push({ color: face.color, anillos: [face.anillo], area: face.area, exterior: face.area, medias: [...face.medias] });
  }
  for (const face of faces) {
    if (face.color === VECTOR_MAP_OUTSIDE || face.area >= -EPS) continue;
    const ring = face.anillo, p0 = ring[0], p1 = ring[1] || p0;
    const sample = [(p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2];
    let owner = null;
    for (const zone of zones) {
      if (zone.color !== face.color || (owner && zone.exterior >= owner.exterior)) continue;
      if (pointInRing(sample, zone.anillos[0], { includeBoundary: true })) owner = zone;
    }
    if (owner) { owner.anillos.push(ring); owner.area += face.area; owner.medias.push(...face.medias); }
    else { inconsistencies += 1; face.mala = true; }
  }
  return { nodos: nodes, fronteras: edges.map((edge) => ({ a: edge.a, b: edge.b, pts: [nodes[edge.a], nodes[edge.b]], izq: edge.left, der: edge.right })), colores: colours, ancho: bounds.maxX - bounds.minX, alto: bounds.maxY - bounds.minY, caras: faces, zonas: zones, inconsistencias: inconsistencies, carasMalas: faces.filter((face) => face.mala) };
}

/** Build a shared-boundary zone map from already non-overlapping vector regions. */
export function buildVectorZoneMapFromRegions(regions, colours = null, { snapEps = DEFAULT_SNAP_MM } = {}) {
  const palette = colours || [...new Set((regions || []).map((region) => region.color))];
  const colourIndex = new Map(palette.map((colour, index) => [colour, index]));
  const points = [], vertexIds = new Map(), rings = [];
  const eps = Math.max(1e-7, Number(snapEps) || DEFAULT_SNAP_MM);
  const addVertex = (point) => {
    const key = pointKey(point, eps);
    if (vertexIds.has(key)) return vertexIds.get(key);
    const id = points.length; points.push([Number(point[0]), Number(point[1])]); vertexIds.set(key, id); return id;
  };
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const region of regions || []) {
    const index = colourIndex.get(region.color);
    if (index == null) continue;
    for (const rawRing of region.poligonos || []) {
      const ring = cleanPolygons([rawRing], 0)[0];
      if (!ring || ring.length < 3) continue;
      const ids = ring.map((point) => addVertex(point));
      const area = signedArea(ring);
      if (Math.abs(area) < EPS) continue;
      for (const [x, y] of ring) { minX = Math.min(minX, x); minY = Math.min(minY, y); maxX = Math.max(maxX, x); maxY = Math.max(maxY, y); }
      rings.push({ ids, area, color: index });
    }
  }
  if (!rings.length) return buildHalfEdgeTopology([], [], palette, { minX: 0, minY: 0, maxX: 0, maxY: 0 });

  const diagonal = Math.hypot(maxX - minX, maxY - minY);
  const cellSize = Math.max(eps * 8, diagonal / 256, 0.25);
  const candidatesFor = makeVertexIndex(points, eps, cellSize);
  const edgesByKey = new Map();
  for (const ring of rings) {
    const ownsLeftInTraversal = ring.area > 0;
    for (let s = 0; s < ring.ids.length; s += 1) {
      const from = ring.ids[s], to = ring.ids[(s + 1) % ring.ids.length];
      if (from === to) continue;
      const a = points[from], b = points[to], vx = b[0] - a[0], vy = b[1] - a[1], length2 = vx * vx + vy * vy;
      if (length2 < eps * eps) continue;
      const candidates = candidatesFor(Math.min(a[0], b[0]) - eps, Math.min(a[1], b[1]) - eps, Math.max(a[0], b[0]) + eps, Math.max(a[1], b[1]) + eps)
        .map((id) => {
          const p = points[id], t = ((p[0] - a[0]) * vx + (p[1] - a[1]) * vy) / length2;
          const distance = Math.abs(vx * (a[1] - p[1]) - (a[0] - p[0]) * vy) / Math.sqrt(length2);
          return { id, t, distance };
        })
        .filter((item) => item.t > 1e-8 && item.t < 1 - 1e-8 && item.distance <= eps * 2)
        .sort((p, q) => p.t - q.t);
      const chain = [from, ...candidates.map((item) => item.id), to];
      for (let j = 0; j + 1 < chain.length; j += 1) {
        const p = chain[j], q = chain[j + 1];
        if (p === q) continue;
        const forward = p < q, leftColour = forward ? ring.color : VECTOR_MAP_OUTSIDE;
        const rightColour = forward ? VECTOR_MAP_OUTSIDE : ring.color;
        const key = forward ? `${p}:${q}` : `${q}:${p}`;
        const edge = edgesByKey.get(key) || { a: Math.min(p, q), b: Math.max(p, q), left: VECTOR_MAP_OUTSIDE, right: VECTOR_MAP_OUTSIDE };
        if (leftColour !== VECTOR_MAP_OUTSIDE) {
          if (edge.left !== VECTOR_MAP_OUTSIDE && edge.left !== leftColour) edge.conflict = true;
          edge.left = leftColour;
        }
        if (rightColour !== VECTOR_MAP_OUTSIDE) {
          if (edge.right !== VECTOR_MAP_OUTSIDE && edge.right !== rightColour) edge.conflict = true;
          edge.right = rightColour;
        }
        edgesByKey.set(key, edge);
      }
    }
  }
  const edges = [...edgesByKey.values()].filter((edge) => edge.left !== edge.right).map((edge) => ({ ...edge }));
  const result = buildHalfEdgeTopology(points, edges, palette, { minX, minY, maxX, maxY });
  result.encimados = edges.filter((edge) => edge.conflict).length;
  result.engine = 'moldlab-core';
  return result;
}

export function buildVectorZoneMap(runtime, shapes, options = {}) {
  const regions = buildPaintedVectorRegions(runtime, shapes, options);
  const colours = [...new Set(regions.map((region) => region.color))];
  const map = buildVectorZoneMapFromRegions(regions, colours, options);
  map.regiones = regions;
  return map;
}

/** Rebuild topology after a worker-safe serialisation that omitted derived faces/zones. */
export function restoreVectorZoneMap(map) {
  if (!map || !Array.isArray(map.nodos) || !Array.isArray(map.fronteras) || !Array.isArray(map.colores)) {
    throw new TypeError('A serialised MoldLab vector zone map is required.');
  }
  if (Array.isArray(map.zonas) && Array.isArray(map.caras)) return map;
  const nodes = map.nodos.map((point) => [Number(point[0]), Number(point[1])]);
  const edges = map.fronteras.map((edge) => ({
    a: Number(edge.a), b: Number(edge.b), left: Number(edge.izq ?? VECTOR_MAP_OUTSIDE), right: Number(edge.der ?? VECTOR_MAP_OUTSIDE),
  }));
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const point of nodes) {
    if (point[0] < minX) minX = point[0]; if (point[0] > maxX) maxX = point[0];
    if (point[1] < minY) minY = point[1]; if (point[1] > maxY) maxY = point[1];
  }
  return {
    ...buildHalfEdgeTopology(nodes, edges, map.colores.slice(), {
      minX: nodes.length ? minX : 0, minY: nodes.length ? minY : 0,
      maxX: nodes.length ? maxX : 0, maxY: nodes.length ? maxY : 0,
    }),
    ...(map.dibujo ? { dibujo: map.dibujo } : {}),
    ...(Number.isFinite(map.huecosChicos) ? { huecosChicos: map.huecosChicos } : {}),
    engine: map.engine || 'moldlab-core',
  };
}

export function vectorZoneMapRegions(mapInput) {
  const map = restoreVectorZoneMap(mapInput);
  const colours = map?.colores || [];
  return colours.map((color, index) => {
    const zones = (map?.zonas || []).filter((zone) => zone.color === index);
    const poligonos = zones.flatMap((zone) => zone.anillos);
    return { color, area: zones.reduce((sum, zone) => sum + zone.area, 0), poligonos };
  });
}

function mapRegionsToColourSections(runtime, map, colourMap = null, targetColours = null) {
  const arena = ownArena(), sections = new Map();
  try {
    for (const zone of map.zonas || []) {
      const target = colourMap ? (colourMap instanceof Map ? colourMap.get(zone.color) : colourMap?.[zone.color]) : zone.color;
      if (!Number.isInteger(Number(target)) || Number(target) < 0) continue;
      const k = Number(target), shape = arena.keep(crossSection(runtime, zone.anillos, 'EvenOdd'));
      if (!shape || shape.isEmpty()) continue;
      sections.set(k, sections.has(k) ? arena.keep(sections.get(k).add(shape)) : shape);
    }
    const palette = targetColours || map.colores;
    const regions = [...sections.entries()].map(([index, section]) => {
      const simple = arena.keep(section.simplify(0.01));
      return { color: palette[index] ?? palette.at(-1) ?? '#000000', area: simple.area(), poligonos: cleanPolygons(simple.toPolygons()) };
    });
    return regions;
  } finally { arena.dispose(); }
}

export function recolourVectorZoneMap(runtime, mapInput, colourMap, colours = mapInput.colores, options = {}) {
  const map = restoreVectorZoneMap(mapInput);
  const regions = mapRegionsToColourSections(runtime, map, colourMap, colours);
  // Keep the caller's target-channel order, including empty channels. This is
  // important for the Thermoform filament picker: region index must continue to
  // address the same colour/channel after regrouping.
  const palette = Array.isArray(colours) ? colours.slice() : [...new Set(regions.map((region) => region.color))];
  return buildVectorZoneMapFromRegions(regions, palette, options);
}

export function stretchVectorZoneMap(runtime, mapInput, scaleX = 1, scaleY = 1, options = {}) {
  const map = restoreVectorZoneMap(mapInput);
  const sx = Number(scaleX), sy = Number(scaleY);
  if (!(sx > 0) || !(sy > 0) || !Number.isFinite(sx + sy)) throw new RangeError('Vector-map scale factors must be positive finite numbers.');
  const regions = vectorZoneMapRegions(map).map((region) => ({
    ...region,
    poligonos: region.poligonos.map((ring) => ring.map(([x, y]) => [x * sx, y * sy])),
  }));
  return buildVectorZoneMapFromRegions(regions, regions.map((region) => region.color), options);
}

export function borderVectorZoneMap(runtime, mapInput, width, borderColourIndex, direction = 'outside', holes = null, options = {}) {
  const map = restoreVectorZoneMap(mapInput);
  const distance = Math.max(0, Math.min(30, Number(width) || 0));
  if (!(distance > EPS) || borderColourIndex < 0 || borderColourIndex >= map.colores.length || !map.zonas?.length) return map;
  const arena = ownArena();
  try {
    const regions = vectorZoneMapRegions(map);
    const sections = regions.map((region) => region.poligonos.length ? arena.keep(crossSection(runtime, region.poligonos, 'EvenOdd')) : null);
    const live = sections.filter(Boolean);
    if (!live.length) return map;
    const silhouette = arena.keep(runtime.CrossSection.union(live));
    const allPolygons = silhouette.toPolygons();
    const outers = allPolygons.filter((ring) => signedArea(ring) > 0);
    const holeRings = allPolygons.filter((ring) => signedArea(ring) < 0);
    const filledOuter = arena.keep(new runtime.CrossSection(outers, 'Positive'));
    const outward = direction !== 'inside';
    const largeHoles = [], minimum = holes?.active ? Math.max(0, Number(holes.minimum) || 0) : 0;
    let smallHoleCount = 0;
    if (holes?.active) {
      for (const ring of holeRings) {
        const hole = arena.keep(new runtime.CrossSection([ring.slice().reverse()], 'Positive'));
        const testRadius = minimum / 2 + (outward ? distance : 0);
        const fit = testRadius <= EPS || !arena.keep(hole.offset(-testRadius, 'Round', 2, 24)).isEmpty();
        if (fit) largeHoles.push(ring);
        else smallHoleCount += 1;
      }
    } else smallHoleCount = holeRings.filter((ring) => Math.abs(signedArea(ring)) > 0.5).length;
    const holeMask = largeHoles.length ? arena.keep(new runtime.CrossSection(largeHoles.map((ring) => ring.slice().reverse()), 'Positive')) : null;
    let interior, band;
    if (outward) {
      // Add material outside the outer silhouette, plus an inward rim only in
      // holes that passed the configured minimum-diameter check.
      const expanded = arena.keep(filledOuter.offset(distance, 'Round', 2, 24));
      band = arena.keep(expanded.subtract(filledOuter));
      if (holeMask) {
        const erodedHole = arena.keep(holeMask.offset(-distance, 'Round', 2, 24));
        const holeBand = arena.keep(holeMask.subtract(erodedHole));
        band = arena.keep(band.add(holeBand));
      }
      interior = silhouette;
    } else {
      const innerOuter = arena.keep(filledOuter.offset(-distance, 'Round', 2, 24));
      interior = holeMask ? arena.keep(innerOuter.subtract(arena.keep(holeMask.offset(distance, 'Round', 2, 24)))) : innerOuter;
      band = arena.keep(silhouette.subtract(interior));
    }
    const output = sections.map((section, index) => {
      let current = section;
      if (!outward && current) current = arena.keep(current.intersect(interior));
      if (index === borderColourIndex) current = current ? arena.keep(current.add(band)) : band;
      if (!current || current.isEmpty()) return { color: regions[index].color, area: 0, poligonos: [] };
      const simple = arena.keep(current.simplify(0.01));
      return { color: regions[index].color, area: simple.area(), poligonos: cleanPolygons(simple.toPolygons()) };
    });
    const mapResult = buildVectorZoneMapFromRegions(output.filter((region) => region.poligonos.length), map.colores, options);
    mapResult.ancho = mapResult.ancho;
    mapResult.alto = mapResult.alto;
    mapResult.dibujo = [...outers, ...largeHoles];
    mapResult.huecosChicos = smallHoleCount;
    mapResult.engine = 'moldlab-core';
    return mapResult;
  } finally { arena.dispose(); }
}

export function analyseVectorDocument(shapes) {
  const entries = (shapes || []).map((shape, index) => ({
    index, colour: shape.color, fillRule: shape.regla === 'evenodd' ? 'evenodd' : 'nonzero',
    contourCount: shape.contornos?.length || 0,
    pointCount: (shape.contornos || []).reduce((sum, ring) => sum + (ring?.length || 0), 0),
  }));
  return {
    engine: 'moldlab-core',
    shapeCount: entries.length,
    contourCount: entries.reduce((sum, entry) => sum + entry.contourCount, 0),
    pointCount: entries.reduce((sum, entry) => sum + entry.pointCount, 0),
    colours: [...new Set(entries.map((entry) => entry.colour))],
    unsupportedShapes: entries.filter((entry) => entry.pointCount < 3),
    entries,
  };
}

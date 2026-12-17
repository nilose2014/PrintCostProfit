/**
 * Native MoldLab/Core topology operations for raster-derived regions.
 * Every edit is performed as a real Manifold cross-section boolean; no pixel
 * bounding-box approximation is written back into the manufacturing model.
 */
const EPSILON = 1e-7;

function finite(value, label) {
  const number = Number(value);
  if (!Number.isFinite(number)) throw new TypeError(`${label} must be a finite number.`);
  return number;
}

function signedArea(ring) {
  let sum = 0;
  for (let i = 0; i < ring.length; i += 1) {
    const a = ring[i], b = ring[(i + 1) % ring.length];
    sum += a[0] * b[1] - b[0] * a[1];
  }
  return sum / 2;
}

function ringPerimeter(ring) {
  let sum = 0;
  for (let i = 0; i < ring.length; i += 1) {
    const a = ring[i], b = ring[(i + 1) % ring.length];
    sum += Math.hypot(b[0] - a[0], b[1] - a[1]);
  }
  return sum;
}

function pointInRing(point, ring) {
  let inside = false;
  const [x, y] = point;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    const crosses = (yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / ((yj - yi) || Number.EPSILON) + xi;
    if (crosses) inside = !inside;
  }
  return inside;
}

function ringCentroid(ring) {
  let crossSum = 0, xSum = 0, ySum = 0;
  for (let i = 0; i < ring.length; i += 1) {
    const [x0, y0] = ring[i], [x1, y1] = ring[(i + 1) % ring.length];
    const cross = x0 * y1 - x1 * y0;
    crossSum += cross;
    xSum += (x0 + x1) * cross;
    ySum += (y0 + y1) * cross;
  }
  if (Math.abs(crossSum) < EPSILON) {
    return [ring.reduce((sum, p) => sum + p[0], 0) / ring.length, ring.reduce((sum, p) => sum + p[1], 0) / ring.length];
  }
  return [xSum / (3 * crossSum), ySum / (3 * crossSum)];
}

function classifyContours(section) {
  const loops = (section.toPolygons() ?? []).filter((ring) => Array.isArray(ring) && ring.length >= 3)
    .map((ring) => ring.map(([x, y]) => [Number(x), Number(y)]))
    .filter((ring) => ring.every(([x, y]) => Number.isFinite(x) && Number.isFinite(y)) && Math.abs(signedArea(ring)) > EPSILON);
  if (!loops.length) return [];
  // Manifold exports positive outer loops and negative holes. Retain a
  // deterministic fallback for libraries/builds which reverse all contours.
  let outers = loops.filter((ring) => signedArea(ring) > 0);
  let holes = loops.filter((ring) => signedArea(ring) < 0);
  if (!outers.length) {
    const largest = loops.reduce((best, ring) => Math.abs(signedArea(ring)) > Math.abs(signedArea(best)) ? ring : best);
    outers = [largest];
    holes = loops.filter((ring) => ring !== largest);
  }
  const groups = outers.map((outer) => ({ outer, holes: [] }));
  for (const hole of holes) {
    const point = hole[0];
    const candidates = groups.filter((group) => pointInRing(point, group.outer))
      .sort((a, b) => Math.abs(signedArea(a.outer)) - Math.abs(signedArea(b.outer)));
    if (candidates.length) candidates[0].holes.push(hole);
  }
  return groups;
}

function regionFromGroup(source, group, id, validPixels) {
  const contoursPixel = [group.outer, ...group.holes];
  const weighted = contoursPixel.map((ring) => {
    const area = signedArea(ring);
    const centroid = ringCentroid(ring);
    return { signed: area, centroid };
  });
  const signedTotal = weighted.reduce((sum, item) => sum + item.signed, 0);
  const area = Math.max(EPSILON, Math.abs(signedTotal));
  const centroid = [
    weighted.reduce((sum, item) => sum + item.centroid[0] * item.signed, 0) / (signedTotal || 1),
    weighted.reduce((sum, item) => sum + item.centroid[1] * item.signed, 0) / (signedTotal || 1),
  ];
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const ring of contoursPixel) for (const [x, y] of ring) {
    minX = Math.min(minX, x); minY = Math.min(minY, y);
    maxX = Math.max(maxX, x); maxY = Math.max(maxY, y);
  }
  const perimeter = contoursPixel.reduce((sum, ring) => sum + ringPerimeter(ring), 0);
  return {
    ...source,
    id,
    contoursPixel,
    areaPixels: Math.max(1, Math.round(area)),
    areaPercent: +(100 * area / Math.max(1, validPixels)).toFixed(2),
    perimeterPixels: +perimeter.toFixed(2),
    bounds: { x: minX, y: minY, width: maxX - minX, height: maxY - minY },
    centroid: { x: +centroid[0].toFixed(2), y: +centroid[1].toFixed(2) },
  };
}

function reSummarise(analysis, regions) {
  const activePaletteIndexes = [...new Set(regions.map((region) => Number(region.paletteIndex) || 0))].sort((a, b) => a - b);
  const paletteMap = new Map(activePaletteIndexes.map((oldIndex, index) => [oldIndex, index]));
  const palette = activePaletteIndexes.map((oldIndex, index) => ({ ...analysis.palette[oldIndex], index }));
  const compact = regions.map((region) => ({ ...region, paletteIndex: paletteMap.get(Number(region.paletteIndex) || 0) ?? 0 }));
  const validPixels = Math.max(1, Number(analysis.summary?.validPixels) || analysis.width * analysis.height);
  const covered = compact.reduce((sum, region) => sum + (Number(region.areaPixels) || 0), 0);
  return {
    ...analysis,
    palette,
    regions: compact,
    summary: {
      ...(analysis.summary ?? {}),
      regionCount: compact.length,
      colorCount: palette.length,
      coveredPercent: +(100 * covered / validPixels).toFixed(2),
    },
  };
}

function buildSection(runtime, region) {
  if (!Array.isArray(region?.contoursPixel) || !region.contoursPixel.length) throw new TypeError(`La región ${region?.id ?? ''} no tiene contornos válidos.`);
  const section = runtime.CrossSection.ofPolygons(region.contoursPixel, 'EvenOdd');
  if (!section || section.isEmpty() || !(section.area() > EPSILON)) {
    try { section?.delete?.(); } catch { /* best effort */ }
    throw new RangeError(`La región ${region.id} no tiene una superficie geométrica válida.`);
  }
  return section;
}

function splitRegion(runtime, analysis, region, { axis = 'vertical', ratio = 0.5 } = {}) {
  if (!['vertical', 'horizontal'].includes(axis)) throw new RangeError('El corte debe ser vertical u horizontal.');
  const position = finite(ratio, 'ratio');
  if (position < 0.1 || position > 0.9) throw new RangeError('La posición del corte debe estar entre 0,1 y 0,9.');
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const ring of region.contoursPixel) for (const [x, y] of ring) {
    minX = Math.min(minX, x); minY = Math.min(minY, y);
    maxX = Math.max(maxX, x); maxY = Math.max(maxY, y);
  }
  const cut = axis === 'vertical' ? minX + (maxX - minX) * position : minY + (maxY - minY) * position;
  const pad = Math.max(1, maxX - minX, maxY - minY) + 1;
  const source = buildSection(runtime, region);
  const clips = axis === 'vertical'
    ? [
      [[minX - pad, minY - pad], [cut, minY - pad], [cut, maxY + pad], [minX - pad, maxY + pad]],
      [[cut, minY - pad], [maxX + pad, minY - pad], [maxX + pad, maxY + pad], [cut, maxY + pad]],
    ]
    : [
      [[minX - pad, minY - pad], [maxX + pad, minY - pad], [maxX + pad, cut], [minX - pad, cut]],
      [[minX - pad, cut], [maxX + pad, cut], [maxX + pad, maxY + pad], [minX - pad, maxY + pad]],
    ];
  const results = [];
  try {
    for (let side = 0; side < 2; side += 1) {
      const clip = runtime.CrossSection.ofPolygons([clips[side]], 'EvenOdd');
      let intersected;
      try {
        intersected = source.intersect(clip);
        if (!intersected.isEmpty() && intersected.area() > EPSILON) {
          for (const group of classifyContours(intersected)) results.push(group);
        }
      } finally {
        try { intersected?.delete?.(); } catch { /* best effort */ }
        try { clip.delete(); } catch { /* best effort */ }
      }
    }
  } finally { try { source.delete(); } catch { /* best effort */ } }
  if (results.length < 2) throw new RangeError('El corte no divide la región en dos superficies imprimibles.');
  const sourceIndex = analysis.regions.findIndex((item) => String(item.id) === String(region.id));
  const used = new Set(analysis.regions.map((item) => String(item.id)));
  const validPixels = Number(analysis.summary?.validPixels) || analysis.width * analysis.height;
  const children = results.map((group, index) => {
    const suffix = index < 26 ? String.fromCharCode(97 + index) : `part-${index + 1}`;
    let id = `${region.id}-${suffix}`, serial = 2;
    while (used.has(id)) id = `${region.id}-${suffix}-${serial++}`;
    used.add(id);
    return regionFromGroup(region, group, id, validPixels);
  });
  const regions = analysis.regions.slice();
  regions.splice(sourceIndex, 1, ...children);
  return { regions, sourceMap: Object.fromEntries(children.map((child) => [child.id, String(region.id)])), details: { axis, ratio: position, sourceRegionId: String(region.id), createdRegionIds: children.map((item) => item.id) } };
}

function mergeRegions(runtime, analysis, regionIds) {
  if (!Array.isArray(regionIds) || regionIds.length < 2) throw new RangeError('Selecciona al menos dos regiones para fusionar.');
  const ids = [...new Set(regionIds.map(String))];
  if (ids.length !== regionIds.length) throw new RangeError('No se puede seleccionar dos veces la misma región.');
  const selected = ids.map((id) => analysis.regions.find((region) => String(region.id) === id));
  if (selected.some((region) => !region)) throw new RangeError('Una de las regiones seleccionadas ya no existe.');
  const sections = [];
  let merged;
  try {
    for (const region of selected) sections.push(buildSection(runtime, region));
    merged = runtime.CrossSection.union(sections);
    const groups = classifyContours(merged);
    if (groups.length !== 1) throw new RangeError('Solo se pueden fusionar regiones que estén en contacto y formen una única superficie conectada.');
    const base = selected[0];
    const validPixels = Number(analysis.summary?.validPixels) || analysis.width * analysis.height;
    let id = `merged-${ids.join('-').slice(0, 60)}`;
    const selectedSet = new Set(ids);
    if (analysis.regions.some((region) => String(region.id) === id && !selectedSet.has(String(region.id)))) id = `${id}-${analysis.regions.length}`;
    const result = regionFromGroup(base, groups[0], id, validPixels);
    const regions = analysis.regions.filter((region) => !selectedSet.has(String(region.id)));
    regions.splice(Math.min(...selected.map((region) => analysis.regions.indexOf(region))), 0, result);
    return { regions, sourceMap: { [id]: ids[0] }, details: { sourceRegionIds: ids, createdRegionId: id } };
  } finally {
    try { merged?.delete?.(); } catch { /* best effort */ }
    for (const section of sections) try { section.delete(); } catch { /* best effort */ }
  }
}

export function applyRasterTopologyEdit(runtime, analysis, operation = {}) {
  if (!runtime?.CrossSection?.ofPolygons || !runtime?.CrossSection?.union) throw new TypeError('MoldLab Core requires a Manifold CrossSection runtime.');
  if (!analysis || !Array.isArray(analysis.regions) || !Array.isArray(analysis.palette)) throw new TypeError('Se necesita un análisis raster completo.');
  if (!operation || typeof operation !== 'object') throw new TypeError('La edición topológica no es válida.');
  let result;
  if (operation.type === 'split') {
    const region = analysis.regions.find((item) => String(item.id) === String(operation.regionId));
    if (!region) throw new RangeError('No existe la región seleccionada.');
    result = splitRegion(runtime, analysis, region, operation);
  } else if (operation.type === 'merge') {
    result = mergeRegions(runtime, analysis, operation.regionIds);
  } else throw new RangeError(`Operación topológica no admitida: ${operation.type}`);
  const nextAnalysis = reSummarise(analysis, result.regions);
  return {
    analysis: nextAnalysis,
    sourceMap: result.sourceMap,
    operation: result.details,
    summary: { regionCount: nextAnalysis.regions.length, colorCount: nextAnalysis.palette.length },
  };
}

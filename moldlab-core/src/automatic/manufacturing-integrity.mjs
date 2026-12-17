import { boundsOfRing as polygonBoundsOfRing, findSelfIntersections, pointInRing as polygonPointInRing, ringsIntersect, signedArea as polygonSignedArea } from '../geometry/polygon.mjs?build=2.1.0';
/** MoldLab 2.63.0 — topology, plate-boundary and release-risk preflight. */
const n = (value, fallback = 0) => Number.isFinite(Number(value)) ? Number(value) : fallback;
const EPS = 1e-8;

function ringArea(ring) {
  if (!Array.isArray(ring) || ring.length < 3) return 0;
  return Math.abs(polygonSignedArea(ring));
}

function ringBounds(ring) {
  const bounds = polygonBoundsOfRing(ring);
  return { ...bounds, width: bounds.maxX - bounds.minX, height: bounds.maxY - bounds.minY };
}

function ringsHaveProperIntersection(a, b) {
  return ringsIntersect(a, b, { includeTouch: false });
}
function ringSelfIntersections(ring) {
  return findSelfIntersections(ring).map(({ edgeA, edgeB }) => [edgeA, edgeB]);
}

function ringIssues(ring, regionId, ringName, options) {
  const issues = [];
  if (!Array.isArray(ring) || ring.length < 3) return [{ code: 'RING_TOO_FEW_POINTS', severity: 'error', regionId, ring: ringName, points: ring?.length ?? 0 }];
  const invalidIndex = ring.findIndex((point) => !Array.isArray(point) || point.length < 2 || !Number.isFinite(Number(point[0])) || !Number.isFinite(Number(point[1])));
  if (invalidIndex >= 0) return [{ code: 'RING_INVALID_COORDINATE', severity: 'error', regionId, ring: ringName, index: invalidIndex }];
  for (let i = 0; i < ring.length; i += 1) {
    const point = ring[i], next = ring[(i + 1) % ring.length];
    if (!Array.isArray(point) || point.length < 2 || !Number.isFinite(Number(point[0])) || !Number.isFinite(Number(point[1]))) {
      issues.push({ code: 'RING_INVALID_COORDINATE', severity: 'error', regionId, ring: ringName, index: i });
      continue;
    }
    if (!Array.isArray(next) || next.length < 2 || !Number.isFinite(Number(next[0])) || !Number.isFinite(Number(next[1]))) continue;
    const edgeLength = Math.hypot(n(point[0]) - n(next[0]), n(point[1]) - n(next[1]));
    if (edgeLength < EPS) issues.push({ code: 'RING_ZERO_LENGTH_EDGE', severity: 'warning', regionId, ring: ringName, index: i });
    else if (edgeLength < options.nozzleWidthMm * 0.25) issues.push({ code: 'RING_EDGE_BELOW_RESOLUTION', severity: 'warning', regionId, ring: ringName, index: i, edgeLengthMm: +edgeLength.toFixed(4), recommendedMm: +(options.nozzleWidthMm * 0.25).toFixed(4) });
  }
  const intersections = ringSelfIntersections(ring);
  if (intersections.length) issues.push({
    code: 'RING_SELF_INTERSECTION',
    // Raster-label regions are rebuilt with Manifold's explicit EvenOdd fill.
    // Keep the finding visible, but do not block export when that repair path
    // has already generated a non-empty solid successfully. Vector projects
    // remain strict because their contour semantics are user-authored.
    severity: options.allowRasterEvenOddRepair ? 'warning' : 'error',
    repair: options.allowRasterEvenOddRepair ? 'manifold-even-odd' : null,
    regionId, ring: ringName, count: intersections.length, edges: intersections.slice(0, 12),
  });
  // A bow-tie can have zero signed shoelace area while its EvenOdd fill has
  // real two-dimensional area. Only exempt raster loops that were accepted by
  // the successful Manifold EvenOdd construction; ordinary/vector zero-area
  // rings remain blocking.
  if (ringArea(ring) < 1e-5 && !(options.allowRasterEvenOddRepair && intersections.length)) {
    issues.push({ code: 'RING_ZERO_AREA', severity: 'error', regionId, ring: ringName });
  }
  return issues;
}
function ringOverlap(a, b) {
  const ba = ringBounds(a), bb = ringBounds(b);
  if (ba.maxX <= bb.minX + EPS || bb.maxX <= ba.minX + EPS || ba.maxY <= bb.minY + EPS || bb.maxY <= ba.minY + EPS) return false;
  return ringsHaveProperIntersection(a, b) || polygonPointInRing(a[0], b) || polygonPointInRing(b[0], a);
}
function ringInside(inner, outer) {
  if (!Array.isArray(inner) || !inner.length || !Array.isArray(outer) || outer.length < 3) return false;
  return polygonPointInRing(inner[0], outer) && !ringsHaveProperIntersection(inner, outer);
}

function overlappingRingPairs(rings) {
  const ordered = rings.map((entry, index) => ({ entry, index, bounds: ringBounds(entry.ring) }))
    .sort((a, b) => a.bounds.minX - b.bounds.minX || a.bounds.minY - b.bounds.minY);
  const pairs = [];
  for (let i = 0; i < ordered.length; i += 1) {
    const a = ordered[i];
    for (let j = i + 1; j < ordered.length; j += 1) {
      const b = ordered[j];
      if (b.bounds.minX > a.bounds.maxX + EPS) break;
      if (a.bounds.maxY < b.bounds.minY - EPS || b.bounds.maxY < a.bounds.minY - EPS) continue;
      if (ringOverlap(a.entry.ring, b.entry.ring)) pairs.push([a.entry, b.entry]);
    }
  }
  return pairs;
}
function approximateDraftAngle(region, minimumDimension) {
  const height = n(region.height, 0);
  const scale = n(region.topScale, 1);
  if (height <= EPS || minimumDimension <= EPS) return 0;
  const radialChange = Math.abs(1 - scale) * minimumDimension / 2;
  return Math.atan(radialChange / height) * 180 / Math.PI;
}

/**
 * Deterministic geometric preflight for image-derived thermoform projects.
 * Topology failures block export; release analysis and feature-size findings remain
 * review items because these checks are not a physical forming simulation.
 */
export function inspectManufacturingIntegrity(project, options = {}) {
  if (!project || !Array.isArray(project.regions)) throw new TypeError('A MoldLab project with regions is required.');
  const nozzleWidthMm = n(options.nozzleWidthMm, 0.4);
  const minimumWallMm = n(options.minimumWallMm, Math.max(1.2, nozzleWidthMm * 3));
  const minimumReliefMm = n(options.minimumReliefMm, Math.max(0.4, nozzleWidthMm));
  const plate = project.plate ?? {};
  const plateWidth = n(plate.width), plateDepth = n(plate.depth);
  const findings = [], regionReports = [];
  const ids = new Set(), validRegions = [];
  const topology = { selfIntersections: 0, holesOutside: 0, overlappingHolePairs: 0, overlappingRegionPairs: 0, regionsOutsidePlate: 0, shortEdges: 0 };
  const emit = (finding) => {
    findings.push(finding);
    if (finding.code === 'RING_SELF_INTERSECTION') topology.selfIntersections += finding.count ?? 1;
    if (finding.code === 'HOLE_OUTSIDE_OUTER_CONTOUR') topology.holesOutside += 1;
    if (finding.code === 'HOLES_OVERLAP') topology.overlappingHolePairs = (topology.overlappingHolePairs ?? 0) + 1;
    if (finding.code === 'REGIONS_OVERLAP') topology.overlappingRegionPairs += 1;
    if (finding.code === 'REGION_OUTSIDE_PLATE') topology.regionsOutsidePlate += 1;
    if (finding.code === 'RING_EDGE_BELOW_RESOLUTION') topology.shortEdges += 1;
  };
  const rasterRepair = project.metadata?.rasterLabelPartition === true;
  const ringOptions = { nozzleWidthMm, allowRasterEvenOddRepair: rasterRepair };

  for (const [index, region] of project.regions.entries()) {
    const id = String(region?.id ?? `region-${index + 1}`);
    if (ids.has(id)) emit({ code: 'DUPLICATE_REGION_ID', severity: 'error', regionId: id });
    ids.add(id);
    const outer = region?.contour;
    const holes = Array.isArray(region?.holes) ? region.holes : [];
    ringIssues(outer, id, 'outer', ringOptions).forEach(emit);
    holes.forEach((hole, holeIndex) => ringIssues(hole, id, `hole-${holeIndex + 1}`, ringOptions).forEach(emit));
    if (!Array.isArray(outer) || outer.length < 3 || outer.some((point) => !Array.isArray(point) || point.length < 2 || !Number.isFinite(Number(point[0])) || !Number.isFinite(Number(point[1])))) continue;

    const bounds = ringBounds(outer);
    const minimumDimension = Math.min(bounds.width, bounds.height);
    const relief = n(region?.height, 0);
    const topScale = n(region?.topScale, 1);
    if (minimumDimension < minimumWallMm) emit({ code: 'REGION_FEATURE_BELOW_MINIMUM', severity: 'warning', regionId: id, minimumDimensionMm: +minimumDimension.toFixed(4), recommendedMm: minimumWallMm });
    if (relief < minimumReliefMm) emit({ code: 'RELIEF_BELOW_MINIMUM', severity: 'warning', regionId: id, reliefMm: relief, recommendedMm: minimumReliefMm });
    if (!Number.isFinite(Number(region?.height)) || relief <= 0 || relief > 60) emit({ code: 'REGION_HEIGHT_INVALID', severity: 'error', regionId: id, heightMm: region?.height });
    if (!Number.isFinite(Number(region?.topScale)) || topScale < 0.5 || topScale > 1.5) emit({ code: 'DRAFT_SCALE_OUT_OF_RANGE', severity: 'error', regionId: id, topScale: region?.topScale });
    if (holes.some((hole) => ringArea(hole) >= ringArea(outer))) emit({ code: 'HOLE_AREA_NOT_INSIDE_OUTER_BOUNDS', severity: 'warning', regionId: id });
    holes.forEach((hole, holeIndex) => {
      if (Array.isArray(hole) && hole.length >= 3 && hole.every((point) => Array.isArray(point) && point.length >= 2 && Number.isFinite(Number(point[0])) && Number.isFinite(Number(point[1])) ) && !ringInside(hole, outer)) emit({ code: 'HOLE_OUTSIDE_OUTER_CONTOUR', severity: rasterRepair ? 'warning' : 'error', ...(rasterRepair ? { repair: 'manifold-clipped-hole-subtraction' } : {}), regionId: id, holeIndex });
    });
    const validHoles = holes.map((ring, holeIndex) => ({ ring, holeIndex })).filter(({ ring }) => Array.isArray(ring) && ring.length >= 3
      && ring.every((point) => Array.isArray(point) && point.length >= 2 && Number.isFinite(Number(point[0])) && Number.isFinite(Number(point[1]))));
    for (const [a, b] of overlappingRingPairs(validHoles)) {
      emit({ code: 'HOLES_OVERLAP', severity: rasterRepair ? 'warning' : 'error', ...(rasterRepair ? { repair: 'manifold-hole-union' } : {}), regionId: id, holes: [a.holeIndex, b.holeIndex] });
    }
    const outside = bounds.minX < -plateWidth / 2 - 0.01 || bounds.maxX > plateWidth / 2 + 0.01
      || bounds.minY < -plateDepth / 2 - 0.01 || bounds.maxY > plateDepth / 2 + 0.01;
    if (plateWidth > 0 && plateDepth > 0 && outside) emit({ code: 'REGION_OUTSIDE_PLATE', severity: 'error', regionId: id, bounds: { minX: bounds.minX, minY: bounds.minY, maxX: bounds.maxX, maxY: bounds.maxY }, plate: { width: plateWidth, depth: plateDepth } });

    regionReports.push({
      regionId: id,
      areaMm2: +ringArea(outer).toFixed(4),
      bboxWidthMm: +bounds.width.toFixed(4),
      bboxHeightMm: +bounds.height.toFixed(4),
      reliefMm: relief,
      topScale,
      approximateDraftAngleDeg: +approximateDraftAngle(region, minimumDimension).toFixed(3),
      holes: holes.length,
      withinPlate: !outside,
    });
    validRegions.push({ id, contour: outer });
  }

  // Raster labels form an exclusive partition: pairwise ring testing would be
  // redundant and grows quadratically with the number of detected components.
  if (project.metadata?.rasterLabelPartition !== true) {
    const regionEntries = validRegions.map((region) => ({ ...region, ring: region.contour }));
    for (const [a, b] of overlappingRingPairs(regionEntries)) {
      emit({ code: 'REGIONS_OVERLAP', severity: 'warning', regionIds: [a.id, b.id] });
    }
  }

  if (plateWidth <= 0 || plateDepth <= 0 || n(plate.thickness) <= 0) emit({ code: 'PLATE_DIMENSIONS_INVALID', severity: 'error', dimensions: { width: plate.width, depth: plate.depth, thickness: plate.thickness } });

  const releaseAnalysis = options.releaseAnalysis ?? null;
  const releaseWarnings = Array.isArray(releaseAnalysis?.warnings) ? releaseAnalysis.warnings : [];
  for (const warning of releaseWarnings) emit({
    code: warning.code ?? 'TOOL_RELEASE_REVIEW',
    severity: warning.level === 'error' ? 'warning' : 'warning',
    source: 'tool-release-analysis',
    count: warning.count ?? null,
    areaPercent: warning.areaPercent ?? null,
  });
  if (releaseAnalysis?.error) emit({ code: 'TOOL_RELEASE_ANALYSIS_FAILED', severity: 'warning', source: 'tool-release-analysis' });

  const errors = findings.filter((item) => item.severity === 'error');
  const warnings = findings.filter((item) => item.severity !== 'error');
  const releaseSummary = releaseAnalysis?.summary ? {
    recommendedAxis: releaseAnalysis.summary.recommendedAxis ?? null,
    confidence: releaseAnalysis.summary.confidence ?? 'unknown',
    undercutAreaPercent: releaseAnalysis.summary.undercutAreaPercent ?? null,
    lowDraftAreaPercent: releaseAnalysis.summary.lowDraftAreaPercent ?? null,
    undercutFaces: releaseAnalysis.summary.undercutFaces ?? 0,
    lowDraftFaces: releaseAnalysis.summary.lowDraftFaces ?? 0,
    warningCount: releaseWarnings.length,
  } : { recommendedAxis: null, confidence: 'unavailable', undercutAreaPercent: null, lowDraftAreaPercent: null, undercutFaces: 0, lowDraftFaces: 0, warningCount: releaseWarnings.length };
  return {
    schema: 'pcp-moldlab-manufacturing-integrity-1.1',
    ok: errors.length === 0,
    readyForExport: errors.length === 0,
    errors,
    warnings,
    findings,
    regions: regionReports,
    topology,
    release: releaseSummary,
    summary: {
      regionCount: project.regions.length,
      errorCount: errors.length,
      warningCount: warnings.length,
      minWallRecommendedMm: minimumWallMm,
      minReliefRecommendedMm: minimumReliefMm,
      nozzleWidthMm,
      ...topology,
      recommendedPullAxis: releaseSummary.recommendedAxis,
    },
    notice: 'Automated checks are conservative geometric heuristics. Release findings are sampled diagnostics, not a guarantee of physical demoulding. Confirm local wall thickness, vacuum distribution, sheet draw and physical release with test pieces.',
  };
}

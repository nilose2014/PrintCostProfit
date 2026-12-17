import { cross3 as cross } from '../geometry/vector3.mjs?build=2.1.0';
/**
 * MoldLab 2.7.0 — directional release analysis for closed Manifold solids.
 *
 * The report samples triangle centroids and uses Manifold ray casting along a
 * candidate tool-pull direction. Reverse-facing faces hidden behind another
 * intersection are reported as blocked undercut candidates. This is a geometric
 * release diagnostic, not a thermoforming or mould-flow simulation.
 */

const AXES = [
  { id: 'z+', label: '+Z', vector: [0, 0, 1] },
  { id: 'z-', label: '−Z', vector: [0, 0, -1] },
  { id: 'x+', label: '+X', vector: [1, 0, 0] },
  { id: 'x-', label: '−X', vector: [-1, 0, 0] },
  { id: 'y+', label: '+Y', vector: [0, 1, 0] },
  { id: 'y-', label: '−Y', vector: [0, -1, 0] },
];

const dot = (a, b) => a.reduce((sum, value, index) => sum + value * b[index], 0);
const sub = (a, b) => a.map((value, index) => value - b[index]);
const length = (v) => Math.hypot(...v);
const unit = (v, name = 'direction') => {
  if (!Array.isArray(v) || v.length !== 3 || v.some((x) => !Number.isFinite(Number(x)))) throw new TypeError(`${name} must contain three finite numbers.`);
  const values = v.map(Number);
  const magnitude = length(values);
  if (magnitude < 1e-9) throw new RangeError(`${name} cannot be zero.`);
  return values.map((x) => x / magnitude);
};
const num = (value, name, min, max = Infinity) => {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < min || parsed > max) throw new RangeError(`${name} must be between ${min} and ${max}.`);
  return parsed;
};

function meshFaces(mesh) {
  if (!mesh?.triVerts || !mesh?.position) throw new TypeError('Expected a Manifold mesh.');
  const count = mesh.triVerts.length / 3;
  const faces = new Array(count);
  const bounds = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
  for (let vertex = 0; vertex < mesh.numVert; vertex += 1) {
    const p = mesh.position(vertex);
    for (let axis = 0; axis < 3; axis += 1) {
      bounds.min[axis] = Math.min(bounds.min[axis], p[axis]);
      bounds.max[axis] = Math.max(bounds.max[axis], p[axis]);
    }
  }
  for (let index = 0; index < count; index += 1) {
    const ids = [mesh.triVerts[index * 3], mesh.triVerts[index * 3 + 1], mesh.triVerts[index * 3 + 2]];
    const a = mesh.position(ids[0]), b = mesh.position(ids[1]), c = mesh.position(ids[2]);
    const normalRaw = cross(sub(b, a), sub(c, a));
    const doubleArea = length(normalRaw);
    const centroid = [0, 1, 2].map((axis) => (a[axis] + b[axis] + c[axis]) / 3);
    faces[index] = {
      index,
      centroid,
      normal: doubleArea > 1e-12 ? normalRaw.map((x) => x / doubleArea) : [0, 0, 0],
      areaMm2: doubleArea / 2,
    };
  }
  const spans = bounds.min.map((value, axis) => bounds.max[axis] - value);
  return { faces, bounds, spans, diagonal: Math.hypot(...spans) };
}

function evaluateDirection(solid, data, direction, options) {
  const { maxSampleFaces, minimumDraftDegrees, ignoreBaseBandRatio, occlusionTolerance } = options;
  const { faces, bounds, spans, diagonal } = data;
  const projection = (point) => dot(point, direction);
  const projectedMin = projection(bounds.min.map((v, i) => (v + bounds.max[i]) / 2))
    - spans.reduce((sum, span, i) => sum + Math.abs(direction[i]) * span / 2, 0);
  const projectedMax = projectedMin + spans.reduce((sum, span, i) => sum + Math.abs(direction[i]) * span, 0);
  const projectedSpan = Math.max(1e-8, projectedMax - projectedMin);
  const step = Math.max(1, Math.ceil(faces.length / maxSampleFaces));
  const rayLength = Math.max(diagonal * 1.75, 1);
  let sampled = 0;
  let sampleArea = 0;
  let reverseArea = 0;
  let undercutArea = 0;
  let lowDraftArea = 0;
  let sideArea = 0;
  let releaseArea = 0;
  const undercuts = [];
  const lowDraft = [];

  for (let index = 0; index < faces.length; index += step) {
    const face = faces[index];
    if (face.areaMm2 <= 1e-10) continue;
    sampled += 1;
    const area = face.areaMm2 * Math.min(step, faces.length - index);
    sampleArea += area;
    const alignment = Math.max(-1, Math.min(1, dot(face.normal, direction)));
    const draftAngle = Math.asin(Math.min(1, Math.abs(alignment))) * 180 / Math.PI;
    const projectionRatio = (projection(face.centroid) - projectedMin) / projectedSpan;
    const isBaseBand = projectionRatio <= ignoreBaseBandRatio;

    if (alignment > 0.02) releaseArea += area;
    if (Math.abs(alignment) <= 0.2) sideArea += area;
    if (draftAngle < minimumDraftDegrees && !isBaseBand) {
      lowDraftArea += area;
      lowDraft.push({ triangle: index, position: face.centroid, normal: face.normal, draftAngleDeg: +draftAngle.toFixed(3), areaMm2: +area.toFixed(4) });
    }
    if (alignment >= -0.02 || isBaseBand) continue;

    reverseArea += area;
    let blocked = false;
    let firstHit = null;
    if (typeof solid.rayCast === 'function') {
      const origin = face.centroid.map((value, axis) => value + direction[axis] * rayLength);
      const endpoint = face.centroid.map((value, axis) => value - direction[axis] * rayLength);
      const hits = solid.rayCast(origin, endpoint) ?? [];
      firstHit = hits.find((hit) => Number.isFinite(hit.distance)) ?? null;
      blocked = Boolean(firstHit && firstHit.distance < 0.5 - occlusionTolerance);
    } else {
      // Fallback is deliberately conservative when the runtime lacks rayCast.
      blocked = true;
    }
    if (blocked) {
      undercutArea += area;
      undercuts.push({ triangle: index, position: face.centroid, normal: face.normal, normalPullDot: +alignment.toFixed(4), areaMm2: +area.toFixed(4), firstBlockingHit: firstHit ? { position: firstHit.position, distanceAlongRay: firstHit.distance } : null });
    }
  }

  const percent = (value) => sampleArea > 0 ? +(value / sampleArea * 100).toFixed(2) : 0;
  const undercutPercent = percent(undercutArea);
  const lowDraftPercent = percent(lowDraftArea);
  const reversePercent = percent(reverseArea);
  const score = +(undercutPercent * 5 + lowDraftPercent * 1.7 + reversePercent * 0.15).toFixed(3);
  return {
    direction,
    faceCount: faces.length,
    sampledFaces: sampled,
    sampledSurfaceAreaMm2: +sampleArea.toFixed(3),
    undercutFaces: undercuts.length,
    undercutAreaMm2: +undercutArea.toFixed(3),
    undercutAreaPercent: undercutPercent,
    reverseFacingAreaPercent: reversePercent,
    lowDraftFaces: lowDraft.length,
    lowDraftAreaMm2: +lowDraftArea.toFixed(3),
    lowDraftAreaPercent: lowDraftPercent,
    releaseFacingAreaMm2: +releaseArea.toFixed(3),
    sideFacingAreaMm2: +sideArea.toFixed(3),
    minimumDraftDegrees,
    score,
    undercuts,
    lowDraftRegions: lowDraft,
    projectionRangeMm: [+projectedMin.toFixed(4), +projectedMax.toFixed(4)],
  };
}

/** Validate shared sampling options once for all requested directions. */
function releaseSettings(options = {}) {
  return {
    minimumDraftDegrees: num(options.minimumDraftDegrees ?? 3, 'minimumDraftDegrees', 0, 30),
    maxSampleFaces: Math.floor(num(options.maxSampleFaces ?? 800, 'maxSampleFaces', 24, 10000)),
    ignoreBaseBandRatio: num(options.ignoreBaseBandRatio ?? 0.025, 'ignoreBaseBandRatio', 0, 0.2),
    occlusionTolerance: num(options.occlusionTolerance ?? 0.005, 'occlusionTolerance', 0, 0.1),
  };
}

function reportForDirection(solid, data, direction, settings) {
  const report = evaluateDirection(solid, data, unit(direction, 'pullDirection'), settings);
  return {
    schema: 'pcp-moldlab-tool-release-2.7.0',
    version: '2.7.0',
    method: 'Sampled face-normal and Manifold ray-cast visibility analysis',
    ...report,
    notes: [
      'Undercut candidates are reverse-facing sampled faces with a nearer ray-cast intersection along the selected pull direction.',
      'The lowest projection band is excluded as the mounting/base contact face.',
      'Sampling is approximate; inspect flagged faces in the model and confirm demoulding with a physical test.',
    ],
  };
}

/** Analyze one pull direction using face normals plus ray-cast occlusion. */
export function analyzeToolRelease(solid, options = {}) {
  if (!solid || typeof solid.getMesh !== 'function' || typeof solid.rayCast !== 'function') throw new TypeError('Expected a Manifold solid with getMesh() and rayCast().');
  const settings = releaseSettings(options);
  const data = meshFaces(solid.getMesh());
  if (!data.faces.length || data.spans.some((span) => span <= 1e-8)) throw new Error('The solid has no usable three-dimensional surface.');
  return reportForDirection(solid, data, options.pullDirection ?? [0, 0, 1], settings);
}

function rankFromSharedMesh(solid, data, options = {}) {
  // One mesh extraction/normal pass is shared by all six directions. The former
  // implementation rebuilt the full face table six times for the same solid.
  const sampleLimit = Math.min(500, Math.max(48, Number(options.maxSampleFaces) || 160));
  const settings = releaseSettings({ ...options, maxSampleFaces: sampleLimit });
  const candidates = AXES.map((axis) => ({
    id: axis.id,
    label: axis.label,
    ...reportForDirection(solid, data, axis.vector, settings),
  })).sort((a, b) => a.score - b.score || a.label.localeCompare(b.label));
  const best = candidates[0];
  const second = candidates[1];
  const margin = second ? +(second.score - best.score).toFixed(3) : null;
  return {
    schema: 'pcp-moldlab-pull-ranking-2.7.0',
    version: '2.7.0',
    candidates,
    recommended: best,
    scoreMargin: margin,
    confidence: margin == null ? 'not-comparable' : margin > 12 ? 'high' : margin > 3 ? 'medium' : 'ambiguous',
    notes: ['The recommended axis is a geometric ranking, not a guarantee of successful physical demoulding.'],
  };
}

/** Rank six orthogonal directions; lower scores indicate fewer release risks. */
export function rankToolPullDirections(solid, options = {}) {
  if (!solid || typeof solid.getMesh !== 'function' || typeof solid.rayCast !== 'function') throw new TypeError('Expected a Manifold solid with getMesh() and rayCast().');
  const data = meshFaces(solid.getMesh());
  if (!data.faces.length || data.spans.some((span) => span <= 1e-8)) throw new Error('The solid has no usable three-dimensional surface.');
  return rankFromSharedMesh(solid, data, options);
}

function axisIdForDirection(direction) {
  if (!Array.isArray(direction) || direction.length !== 3) return null;
  const magnitude = Math.hypot(...direction.map(Number));
  if (!Number.isFinite(magnitude) || magnitude < 1e-9) return null;
  const unitDirection = direction.map((value) => Number(value) / magnitude);
  const axis = AXES.map((entry) => ({ id: entry.id, dot: dot(unitDirection, entry.vector) }))
    .sort((a, b) => b.dot - a.dot)[0];
  return axis && axis.dot > 0.999999 ? axis.id : null;
}

/** Single package consumed by the PCP workflow and the manufacturing manifest. */
export function buildToolReleaseReport(solid, options = {}) {
  if (!solid || typeof solid.getMesh !== 'function' || typeof solid.rayCast !== 'function') throw new TypeError('Expected a Manifold solid with getMesh() and rayCast().');
  const data = meshFaces(solid.getMesh());
  if (!data.faces.length || data.spans.some((span) => span <= 1e-8)) throw new Error('The solid has no usable three-dimensional surface.');
  const ranking = rankFromSharedMesh(solid, data, options);
  const preferredDirection = options.preferredDirection;
  const preferredAxis = preferredDirection ? axisIdForDirection(preferredDirection) : null;
  const preferredCandidate = preferredAxis ? ranking.candidates.find((candidate) => candidate.id === preferredAxis) : null;
  const preferred = preferredCandidate ?? (preferredDirection
    ? reportForDirection(solid, data, preferredDirection, releaseSettings(options))
    : ranking.recommended);
  const warnings = [];
  if (preferred.undercutFaces) warnings.push({ code: 'TOOL_RELEASE_UNDERCUT', level: 'error', count: preferred.undercutFaces, areaPercent: preferred.undercutAreaPercent });
  if (preferred.lowDraftFaces) warnings.push({ code: 'TOOL_RELEASE_LOW_DRAFT', level: 'warning', count: preferred.lowDraftFaces, areaPercent: preferred.lowDraftAreaPercent, minimumDraftDegrees: preferred.minimumDraftDegrees });
  if (ranking.confidence === 'ambiguous') warnings.push({ code: 'TOOL_PULL_AMBIGUOUS', level: 'warning' });
  return {
    schema: 'pcp-moldlab-tool-release-report-2.7.0',
    version: '2.7.0',
    recommendedPull: { id: ranking.recommended.id, label: ranking.recommended.label, direction: ranking.recommended.direction },
    preferredDirection: preferred,
    ranking,
    warnings,
    summary: {
      recommendedAxis: ranking.recommended.label,
      confidence: ranking.confidence,
      undercutAreaPercent: preferred.undercutAreaPercent,
      lowDraftAreaPercent: preferred.lowDraftAreaPercent,
      undercutFaces: preferred.undercutFaces,
      lowDraftFaces: preferred.lowDraftFaces,
      warningCount: warnings.length,
    },
  };
}

export const TOOL_PULL_AXES = AXES.map((axis) => ({ ...axis, vector: [...axis.vector] }));

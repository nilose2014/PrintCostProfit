/**
 * MoldLab 2.63.0 — actionable, six-axis tooling release comparison.
 *
 * This module does not rotate or rewrite solids. It converts the sampled release
 * ranking into a stable decision-support plan for the PCP UI and manufacturing JSON.
 */
const AXIS_ORDER = ['z+', 'z-', 'x+', 'x-', 'y+', 'y-'];
const AXIS_LABELS = { 'z+': '+Z', 'z-': '−Z', 'x+': '+X', 'x-': '−X', 'y+': '+Y', 'y-': '−Y' };
const finite = (value, fallback = 0) => Number.isFinite(Number(value)) ? Number(value) : fallback;
const clampPercent = (value) => Math.max(0, Math.min(100, finite(value)));

function vectorAxis(vector) {
  if (!Array.isArray(vector) || vector.length !== 3 || vector.some((value) => !Number.isFinite(Number(value)))) return null;
  const values = vector.map(Number);
  const magnitude = Math.hypot(...values);
  if (magnitude < 1e-9) return null;
  const unit = values.map((value) => value / magnitude);
  const axes = [
    ['x+', [1, 0, 0]], ['x-', [-1, 0, 0]],
    ['y+', [0, 1, 0]], ['y-', [0, -1, 0]],
    ['z+', [0, 0, 1]], ['z-', [0, 0, -1]],
  ];
  return axes.map(([id, axis]) => ({ id, dot: unit.reduce((sum, value, index) => sum + value * axis[index], 0) }))
    .sort((a, b) => b.dot - a.dot)[0]?.id ?? null;
}

function riskOf(candidate) {
  const undercut = clampPercent(candidate.undercutAreaPercent);
  const lowDraft = clampPercent(candidate.lowDraftAreaPercent);
  if (undercut >= 5 || lowDraft >= 25) return { level: 'high', undercutAreaPercent: undercut, lowDraftAreaPercent: lowDraft };
  if (undercut >= 1 || lowDraft >= 10) return { level: 'moderate', undercutAreaPercent: undercut, lowDraftAreaPercent: lowDraft };
  return { level: 'low', undercutAreaPercent: undercut, lowDraftAreaPercent: lowDraft };
}

/** Build a normalized orientation comparison and review actions from a release report. */
export function buildSmartToolingPlan(releaseAnalysis, { selectedAxis = 'auto' } = {}) {
  const rawCandidates = releaseAnalysis?.ranking?.candidates;
  if (releaseAnalysis?.error || !Array.isArray(rawCandidates) || rawCandidates.length === 0) {
    return {
      schema: 'pcp-moldlab-smart-tooling-plan-1.0',
      available: false,
      status: 'unavailable',
      candidates: [],
      recommendedAxis: null,
      selectedAxis: null,
      confidence: 'unknown',
      actions: [{ code: 'RELEASE_ANALYSIS_UNAVAILABLE' }],
      note: 'The directional release comparison could not be produced for this geometry.',
    };
  }

  const byAxis = new Map();
  for (const candidate of rawCandidates) {
    const id = String(candidate?.id ?? '').toLowerCase();
    if (!AXIS_ORDER.includes(id) || byAxis.has(id)) continue;
    byAxis.set(id, {
      id,
      label: AXIS_LABELS[id],
      score: Math.max(0, finite(candidate.score, Number.MAX_SAFE_INTEGER)),
      undercutAreaPercent: clampPercent(candidate.undercutAreaPercent),
      lowDraftAreaPercent: clampPercent(candidate.lowDraftAreaPercent),
      undercutFaces: Math.max(0, Math.floor(finite(candidate.undercutFaces))),
      lowDraftFaces: Math.max(0, Math.floor(finite(candidate.lowDraftFaces))),
      sampledFaces: Math.max(0, Math.floor(finite(candidate.sampledFaces))),
    });
  }
  const candidates = [...byAxis.values()].sort((a, b) => a.score - b.score || AXIS_ORDER.indexOf(a.id) - AXIS_ORDER.indexOf(b.id));
  if (!candidates.length) return {
    schema: 'pcp-moldlab-smart-tooling-plan-1.0', available: false, status: 'unavailable',
    candidates: [], recommendedAxis: null, selectedAxis: null, confidence: 'unknown',
    actions: [{ code: 'RELEASE_ANALYSIS_UNAVAILABLE' }],
    note: 'No usable pull-axis candidates were returned by the release analysis.',
  };

  const recommended = candidates[0];
  const reportSelected = vectorAxis(releaseAnalysis.preferredDirection?.direction);
  const requestedSelected = AXIS_ORDER.includes(String(selectedAxis).toLowerCase()) ? String(selectedAxis).toLowerCase() : null;
  const selectedId = requestedSelected ?? reportSelected ?? recommended.id;
  const selected = candidates.find((candidate) => candidate.id === selectedId) ?? recommended;
  const actions = [];
  if (selected.id !== recommended.id && (selected.score - recommended.score) > 0.01) {
    actions.push({ code: 'CONSIDER_BETTER_PULL_AXIS', currentAxis: selected.id, recommendedAxis: recommended.id, scoreDifference: +(selected.score - recommended.score).toFixed(3) });
  }
  if (selected.id !== recommended.id && selected.undercutAreaPercent >= 1) actions.push({ code: 'REVIEW_SELECTED_UNDERCUT_ZONES', axis: selected.id, areaPercent: selected.undercutAreaPercent });
  if (selected.id !== recommended.id && selected.lowDraftAreaPercent >= 10) actions.push({ code: 'REVIEW_SELECTED_DRAFT_ANGLE', axis: selected.id, areaPercent: selected.lowDraftAreaPercent });
  if (recommended.undercutAreaPercent >= 1) actions.push({ code: 'REVIEW_UNDERCUT_ZONES', axis: recommended.id, areaPercent: recommended.undercutAreaPercent });
  if (recommended.lowDraftAreaPercent >= 10) actions.push({ code: 'REVIEW_DRAFT_ANGLE', axis: recommended.id, areaPercent: recommended.lowDraftAreaPercent });
  if (releaseAnalysis.ranking?.confidence === 'ambiguous') actions.push({ code: 'COMPARE_AMBIGUOUS_AXES' });
  if (!actions.length) actions.push({ code: 'NO_MAJOR_SAMPLED_RELEASE_RISK' });

  return {
    schema: 'pcp-moldlab-smart-tooling-plan-1.0',
    available: true,
    status: actions.some((action) => ['REVIEW_SELECTED_UNDERCUT_ZONES', 'REVIEW_SELECTED_DRAFT_ANGLE', 'REVIEW_UNDERCUT_ZONES', 'REVIEW_DRAFT_ANGLE', 'COMPARE_AMBIGUOUS_AXES'].includes(action.code)) ? 'review-required' : 'comparison-ready',
    candidateCount: candidates.length,
    candidates: candidates.map((candidate) => ({ ...candidate, risk: riskOf(candidate) })),
    recommendedAxis: recommended.id,
    recommendedLabel: recommended.label,
    selectedAxis: selected.id,
    selectedLabel: selected.label,
    recommendedRisk: riskOf(recommended),
    selectedRisk: riskOf(selected),
    selectedScore: selected.score,
    recommendedScore: recommended.score,
    scoreDifference: +(selected.score - recommended.score).toFixed(3),
    confidence: releaseAnalysis.ranking?.confidence ?? 'unknown',
    actions,
    note: 'The six axes are compared on the source solid. Applying an axis rebuilds and physically reorients the formed part and tooling so the selected extraction vector aligns with +Z.',
  };
}

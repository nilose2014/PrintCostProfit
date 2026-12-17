import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSmartToolingPlan } from '../src/analysis/smart-tooling-plan.mjs';

const releaseReport = {
  ranking: {
    confidence: 'high',
    candidates: [
      { id: 'z+', score: 22, undercutAreaPercent: 2, lowDraftAreaPercent: 12, undercutFaces: 4, lowDraftFaces: 10, sampledFaces: 100 },
      { id: 'z-', score: 2, undercutAreaPercent: 0, lowDraftAreaPercent: 1, undercutFaces: 0, lowDraftFaces: 1, sampledFaces: 100 },
      { id: 'x+', score: 11, undercutAreaPercent: 1, lowDraftAreaPercent: 8, undercutFaces: 2, lowDraftFaces: 8, sampledFaces: 100 },
      { id: 'x-', score: 14, undercutAreaPercent: 1.5, lowDraftAreaPercent: 10, undercutFaces: 3, lowDraftFaces: 9, sampledFaces: 100 },
      { id: 'y+', score: 16, undercutAreaPercent: 2, lowDraftAreaPercent: 10, undercutFaces: 4, lowDraftFaces: 8, sampledFaces: 100 },
      { id: 'y-', score: 8, undercutAreaPercent: 0.5, lowDraftAreaPercent: 5, undercutFaces: 1, lowDraftFaces: 5, sampledFaces: 100 },
    ],
  },
  preferredDirection: { direction: [0, 0, 1] },
};

test('smart tooling plan compares all six axes and recommends the lowest sampled risk', () => {
  const plan = buildSmartToolingPlan(releaseReport, { selectedAxis: 'auto' });
  assert.equal(plan.available, true);
  assert.equal(plan.candidateCount, 6);
  assert.equal(plan.recommendedAxis, 'z-');
  assert.equal(plan.selectedAxis, 'z+');
  assert.ok(plan.actions.some((action) => action.code === 'CONSIDER_BETTER_PULL_AXIS'));
  assert.ok(plan.actions.some((action) => action.code === 'REVIEW_SELECTED_UNDERCUT_ZONES'));
  assert.equal(plan.candidates[0].risk.level, 'low');
});

test('an explicit axis is selected and matched against the comparison', () => {
  const plan = buildSmartToolingPlan(releaseReport, { selectedAxis: 'x+' });
  assert.equal(plan.selectedAxis, 'x+');
  assert.equal(plan.recommendedAxis, 'z-');
  assert.equal(plan.selectedScore, 11);
  assert.ok(plan.scoreDifference > 0);
});

test('preferred direction vector is mapped to its nearest orthogonal axis', () => {
  const plan = buildSmartToolingPlan({ ...releaseReport, preferredDirection: { direction: [0.99, 0.01, 0] } });
  assert.equal(plan.selectedAxis, 'x+');
});

test('missing or failed release analysis returns an unavailable plan without throwing', () => {
  const unavailable = buildSmartToolingPlan({ error: 'ray casting unavailable' });
  assert.equal(unavailable.available, false);
  assert.equal(unavailable.status, 'unavailable');
  assert.equal(unavailable.actions[0].code, 'RELEASE_ANALYSIS_UNAVAILABLE');
});

test('scores are deterministic and risk percentages are bounded', () => {
  const malformed = { ranking: { candidates: [{ id: 'z+', score: -1, undercutAreaPercent: 150, lowDraftAreaPercent: -2 }] } };
  const plan = buildSmartToolingPlan(malformed);
  assert.equal(plan.candidates[0].score, 0);
  assert.equal(plan.candidates[0].undercutAreaPercent, 100);
  assert.equal(plan.candidates[0].lowDraftAreaPercent, 0);
  assert.equal(plan.candidates[0].risk.level, 'high');
});

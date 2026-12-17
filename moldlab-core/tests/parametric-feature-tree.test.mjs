import test from 'node:test';
import assert from 'node:assert/strict';
import { createFeature, createFeatureTree, addFeature, updateFeature, removeFeature, moveFeature, suppressFeature, validateFeatureTree, rebuildFeatureTree, featureTreeSummary } from '../src/parametric/feature-tree.mjs';

test('feature tree creation and validation', () => {
  const tree = createFeatureTree([createFeature('extrude', { height: 20 }, { id: 'e1' })]);
  assert.equal(validateFeatureTree(tree).ok, true);
  assert.equal(featureTreeSummary(tree)[0].type, 'extrude');
});
test('feature add/update/move/suppress/remove are immutable', () => {
  const base = createFeatureTree([createFeature('extrude', { height: 10 }, { id: 'a' }), createFeature('relief', { depth: 2 }, { id: 'b' })]);
  const added = addFeature(base, createFeature('fillet', { radius: 1 }, { id: 'c' }));
  assert.equal(base.features.length, 2); assert.equal(added.features.length, 3);
  const updated = updateFeature(added, 'a', { params: { height: 25 }, name: 'Tall extrusion' });
  assert.equal(updated.features[0].params.height, 25); assert.equal(base.features[0].params.height, 10);
  const moved = moveFeature(updated, 'c', 0); assert.equal(moved.features[0].id, 'c');
  const suppressed = suppressFeature(moved, 'b'); assert.equal(suppressed.features.find(f => f.id === 'b').enabled, false);
  const removed = removeFeature(suppressed, 'a'); assert.equal(removed.features.some(f => f.id === 'a'), false);
});
test('rebuild executes handlers, respects suppression and stops on failure', async () => {
  const tree = createFeatureTree([createFeature('extrude', { height: 3 }, { id: 'one' }), createFeature('relief', { depth: 2 }, { id: 'two' }), createFeature('fillet', {}, { id: 'three', enabled: false })]);
  const handlers = { extrude: async (n, p) => (n ?? 0) + p.height, relief: async (n, p) => n - p.depth };
  const result = await rebuildFeatureTree(tree, handlers, 0);
  assert.equal(result.ok, true); assert.equal(result.result, 1); assert.deepEqual(result.statuses.map(s => s.status), ['success', 'success', 'suppressed']);
  const failing = await rebuildFeatureTree(tree, { extrude: () => { throw new Error('bad operation'); } });
  assert.equal(failing.ok, false); assert.equal(failing.failedFeatureId, 'one');
});
test('feature tree rejects invalid and duplicate IDs', () => {
  assert.throws(() => createFeature('made-up'), /Unsupported/);
  assert.throws(() => createFeatureTree([createFeature('extrude', {}, { id: 'x' }), createFeature('relief', {}, { id: 'x' })]), /unique/);
});

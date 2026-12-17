import test from 'node:test';
import assert from 'node:assert/strict';
import { createProject } from '../src/domain/project-schema.mjs';
import { createMoldLabSession } from '../src/workflow/moldlab-session.mjs';

test('session creates clean validated state and serializable export', () => {
  const session = createMoldLabSession(createProject());
  const view = session.view();
  assert.equal(view.dirty, false);
  assert.equal(view.revision, 0);
  assert.equal(view.project.units, 'mm');
  const exportData = session.exportState();
  assert.equal(exportData.schema, 'pcp-moldlab-session');
  assert.equal(exportData.state.revision, 0);
});

test('feature add/update/move/remove are immutable and revisioned', () => {
  const session = createMoldLabSession(createProject());
  session.add('mould-base', { width: 100, depth: 80, height: 10 }, { id: 'base' });
  session.add('ventilation', { diameter: 1.2, depth: 5 }, { id: 'vents' });
  assert.deepEqual(session.view().features.map((f) => f.id), ['base', 'vents']);
  session.update('vents', { params: { diameter: 2 } });
  assert.equal(session.view().featureTree.features[1].params.diameter, 2);
  session.move('vents', 0);
  assert.equal(session.view().features[0].id, 'vents');
  session.remove('base');
  assert.deepEqual(session.view().features.map((f) => f.id), ['vents']);
  assert.equal(session.view().revision, 5);
});

test('undo and redo restore full snapshots without reusing revisions', () => {
  const session = createMoldLabSession(createProject());
  session.add('mould-base', { width: 100 }, { id: 'base' });
  const afterAdd = session.view().revision;
  session.update('base', { params: { width: 120 } });
  const afterEdit = session.view().revision;
  assert.equal(session.view().featureTree.features[0].params.width, 120);
  session.undo();
  assert.equal(session.view().featureTree.features[0].params.width, 100);
  assert.ok(session.view().revision > afterEdit);
  session.redo();
  assert.equal(session.view().featureTree.features[0].params.width, 120);
  assert.ok(session.view().revision > afterAdd);
});

test('saving marks the current revision clean and later edits dirty', () => {
  const session = createMoldLabSession(createProject());
  session.add('mould-base', {}, { id: 'base' });
  assert.equal(session.view().dirty, true);
  session.markSaved();
  assert.equal(session.view().dirty, false);
  session.update('base', { name: 'Base reforzada' });
  assert.equal(session.view().dirty, true);
});

test('invalid project replacement is rejected atomically', () => {
  const session = createMoldLabSession(createProject());
  const before = session.view();
  const invalid = createProject({ plate: { width: 1 } });
  assert.throws(() => session.replaceProject(invalid), { code: 'INVALID_PROJECT' });
  assert.deepEqual(session.view().project, before.project);
  assert.equal(session.view().revision, before.revision);
});

test('suppression toggles feature enabled state and is undoable', () => {
  const session = createMoldLabSession(createProject(), { features: [{ id: 'f1', type: 'mould-base', name: 'Base', enabled: true, params: {}, status: 'pending', result: null, error: null }] });
  session.suppress('f1', true);
  assert.equal(session.view().featureTree.features[0].enabled, false);
  session.undo();
  assert.equal(session.view().featureTree.features[0].enabled, true);
});

test('rebuild executes handlers in sequence and reports failure without mutating session', async () => {
  const session = createMoldLabSession(createProject(), { features: [
    { id: 'a', type: 'mould-base', name: 'A', enabled: true, params: { n: 2 }, status: 'pending', result: null, error: null },
    { id: 'b', type: 'translate', name: 'B', enabled: true, params: { add: 3 }, status: 'pending', result: null, error: null },
  ] });
  const result = await session.rebuild({ 'mould-base': async (_prev, p) => p.n, translate: async (prev, p) => prev + p.add });
  assert.equal(result.ok, true);
  assert.equal(result.result, 5);
  const failed = await session.rebuild({ 'mould-base': async () => 1, translate: async () => { throw new Error('boom'); } });
  assert.equal(failed.ok, false);
  assert.equal(failed.failedFeatureId, 'b');
  assert.equal(session.view().revision, 0);
});

test('history limit is bounded and empty undo/redo are harmless', () => {
  const session = createMoldLabSession(createProject(), { maxHistory: 2 });
  session.undo(); session.redo();
  for (let i = 0; i < 4; i++) session.add('mould-base', { iteration: i }, { id: `f${i}` });
  assert.equal(session.view().history.undo, 2);
  session.undo(); session.undo(); session.undo();
  assert.equal(session.view().features.length, 2);
});

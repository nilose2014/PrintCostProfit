import { createFeature, createFeatureTree, addFeature, updateFeature, removeFeature, moveFeature, suppressFeature, validateFeatureTree, rebuildFeatureTree, featureTreeSummary } from '../parametric/feature-tree.mjs';
import { validateProject } from '../domain/project-schema.mjs';

const clone = (value) => structuredClone(value);
const LIMIT = 80;


/**
 * Independent MoldLab editor session state. It stores editable project data and
 * feature history only; geometry handles remain owned by the caller/engine.
 * Every edit is atomic and undo/redo restores a complete, validated snapshot.
 */
export function createMoldLabSession(project, options = {}) {
  const projectCheck = validateProject(project);
  if (!projectCheck.ok) throw coded('INVALID_PROJECT', 'Initial project is invalid.', projectCheck.errors);
  const sessionId = options.sessionId ?? `mld-session-${Date.now().toString(36)}`;
  let current = { project: clone(project), tree: createFeatureTree(options.features ?? []), revision: 0, savedRevision: 0 };
  const undoStack = [];
  const redoStack = [];
  const events = [];
  const maxHistory = Math.max(1, Math.min(LIMIT, Number(options.maxHistory) || 40));

  function snapshot() { return clone(current); }
  function record(label, mutate) {
    const before = snapshot();
    const candidate = mutate(clone(current));
    validateState(candidate);
    if (JSON.stringify(candidate) === JSON.stringify(current)) return view();
    undoStack.push({ label, state: before });
    if (undoStack.length > maxHistory) undoStack.shift();
    redoStack.length = 0;
    candidate.revision = current.revision + 1;
    current = candidate;
    events.push({ type: 'edit', label, revision: current.revision, at: Date.now() });
    return view();
  }
  function validateState(state) {
    const p = validateProject(state.project);
    if (!p.ok) throw coded('INVALID_PROJECT', 'Edit would leave project invalid.', p.errors);
    const t = validateFeatureTree(state.tree);
    if (!t.ok) throw coded('INVALID_FEATURE_TREE', 'Edit would leave feature tree invalid.', t.errors);
  }
  function view() {
    return { sessionId, revision: current.revision, savedRevision: current.savedRevision, dirty: current.revision !== current.savedRevision, project: clone(current.project), featureTree: clone(current.tree), features: featureTreeSummary(current.tree), history: { undo: undoStack.length, redo: redoStack.length, max: maxHistory } };
  }
  function undo() {
    if (!undoStack.length) return view();
    redoStack.push({ label: 'redo', state: snapshot() });
    const entry = undoStack.pop();
    current = clone(entry.state);
    current.revision = Math.max(current.revision, ...events.map((e) => e.revision ?? 0)) + 1;
    events.push({ type: 'undo', label: entry.label, revision: current.revision, at: Date.now() });
    return view();
  }
  function redo() {
    if (!redoStack.length) return view();
    undoStack.push({ label: 'undo', state: snapshot() });
    const entry = redoStack.pop();
    current = clone(entry.state);
    current.revision = Math.max(current.revision, ...events.map((e) => e.revision ?? 0)) + 1;
    events.push({ type: 'redo', label: entry.label, revision: current.revision, at: Date.now() });
    return view();
  }
  function markSaved() { current.savedRevision = current.revision; events.push({ type: 'save', revision: current.revision, at: Date.now() }); return view(); }
  function exportState() { return { schema: 'pcp-moldlab-session', schemaVersion: 1, sessionId, state: snapshot(), events: clone(events) }; }
  function add(type, params, featureOptions) { return record('add-feature', (s) => { s.tree = addFeature(s.tree, createFeature(type, params, featureOptions)); return s; }); }
  function update(id, patch) { return record('update-feature', (s) => { s.tree = updateFeature(s.tree, id, patch); return s; }); }
  function remove(id) { return record('remove-feature', (s) => { s.tree = removeFeature(s.tree, id); return s; }); }
  function move(id, index) { return record('move-feature', (s) => { s.tree = moveFeature(s.tree, id, index); return s; }); }
  function suppress(id, suppressed = true) { return record('suppress-feature', (s) => { s.tree = suppressFeature(s.tree, id, suppressed); return s; }); }
  function replaceProject(nextProject) { return record('replace-project', (s) => { s.project = clone(nextProject); return s; }); }
  async function rebuild(handlers, initial = null, context = {}) { const result = await rebuildFeatureTree(clone(current.tree), handlers, initial, context); events.push({ type: 'rebuild', revision: current.revision, ok: result.ok, at: Date.now(), failedFeatureId: result.failedFeatureId ?? null }); return result; }
  function dispose() { undoStack.length = 0; redoStack.length = 0; events.length = 0; }
  return Object.freeze({ view, add, update, remove, move, suppress, replaceProject, undo, redo, markSaved, exportState, rebuild, dispose });
}
function coded(code, message, details) { const e = new Error(message); e.code = code; e.details = details; return e; }

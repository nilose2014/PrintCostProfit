/**
 * PCP MoldLab Parametric Feature Tree — 0.5.0
 * Original, dependency-free project operation model. Geometry execution is delegated
 * to registered handlers; this module stores, validates and rebuilds operations.
 */
const clone = (value) => structuredClone(value);

const slug = (name) => String(name || 'feature').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'feature';

export const FEATURE_TYPES = Object.freeze([
  'import-profile', 'extrude', 'relief', 'mould-base', 'draft', 'ventilation',
  'vacuum-channel', 'fillet', 'boolean-union', 'boolean-subtract', 'boolean-intersect', 'split', 'connector', 'translate', 'rotate', 'scale'
]);


export function createFeature(type, params = {}, options = {}) {
  if (!FEATURE_TYPES.includes(type)) throw new Error(`Unsupported feature type: ${type}`);
  return {
    id: options.id ?? `feat-${slug(type)}-${Math.random().toString(36).slice(2, 9)}`,
    type,
    name: options.name ?? type.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
    enabled: options.enabled !== false,
    params: clone(params),
    status: 'pending',
    result: null,
    error: null,
  };
}


export function createFeatureTree(features = []) {
  const ids = new Set();
  const list = features.map((f) => clone(f));
  for (const f of list) {
    if (!f.id || ids.has(f.id)) throw new Error('Feature IDs must be present and unique');
    ids.add(f.id);
    if (!FEATURE_TYPES.includes(f.type)) throw new Error(`Unsupported feature type: ${f.type}`);
    f.enabled ??= true;
    f.params ??= {};
    f.status ??= 'pending';
    f.result ??= null;
    f.error ??= null;
  }
  return { version: 1, features: list, activeFeatureId: list.at(-1)?.id ?? null };
}


export function addFeature(tree, feature, index = tree.features.length) {
  if (tree.features.some((f) => f.id === feature.id)) throw new Error(`Duplicate feature id: ${feature.id}`);
  if (!FEATURE_TYPES.includes(feature.type)) throw new Error(`Unsupported feature type: ${feature.type}`);
  const next = clone(tree);
  const safeIndex = Math.max(0, Math.min(next.features.length, Number(index) || 0));
  next.features.splice(safeIndex, 0, clone(feature));
  next.activeFeatureId = feature.id;
  return next;
}

export function updateFeature(tree, id, patch = {}) {
  const next = clone(tree);
  const feature = next.features.find((f) => f.id === id);
  if (!feature) throw new Error(`Feature not found: ${id}`);
  if (patch.type && !FEATURE_TYPES.includes(patch.type)) throw new Error(`Unsupported feature type: ${patch.type}`);
  if (patch.params) feature.params = { ...feature.params, ...clone(patch.params) };
  for (const key of ['name', 'enabled', 'type']) if (key in patch) feature[key] = patch[key];
  feature.status = 'pending'; feature.error = null; feature.result = null;
  next.activeFeatureId = id;
  return next;
}
export function removeFeature(tree, id) {
  const next = clone(tree);
  const index = next.features.findIndex((f) => f.id === id);
  if (index < 0) throw new Error(`Feature not found: ${id}`);
  next.features.splice(index, 1);
  next.activeFeatureId = next.features[Math.min(index, next.features.length - 1)]?.id ?? null;
  return next;
}
export function moveFeature(tree, id, targetIndex) {
  const next = clone(tree);
  const from = next.features.findIndex((f) => f.id === id);
  if (from < 0) throw new Error(`Feature not found: ${id}`);
  const [feature] = next.features.splice(from, 1);
  const to = Math.max(0, Math.min(next.features.length, Math.floor(Number(targetIndex) || 0)));
  next.features.splice(to, 0, feature);
  next.activeFeatureId = id;
  return next;
}
export function suppressFeature(tree, id, suppressed = true) {
  return updateFeature(tree, id, { enabled: !suppressed });
}
export function validateFeatureTree(tree) {
  const errors = [];
  if (!tree || !Array.isArray(tree.features)) return { ok: false, errors: [{ code: 'FEATURE_TREE_INVALID' }] };
  const seen = new Set();
  tree.features.forEach((f, index) => {
    if (!f?.id || seen.has(f.id)) errors.push({ code: 'FEATURE_ID_INVALID', index, id: f?.id });
    seen.add(f?.id);
    if (!FEATURE_TYPES.includes(f?.type)) errors.push({ code: 'FEATURE_TYPE_INVALID', index, type: f?.type });
    if (!f.params || typeof f.params !== 'object' || Array.isArray(f.params)) errors.push({ code: 'FEATURE_PARAMS_INVALID', index });
  });
  return { ok: errors.length === 0, errors };
}
/** Rebuild sequentially. Handler receives (previousResult, params, feature, context). */
export async function rebuildFeatureTree(tree, handlers, initial = null, context = {}) {
  const validation = validateFeatureTree(tree);
  if (!validation.ok) throw new Error(`Invalid feature tree: ${validation.errors.map((e) => e.code).join(', ')}`);
  let result = initial;
  const statuses = [];
  for (const feature of tree.features) {
    if (!feature.enabled) { statuses.push({ id: feature.id, status: 'suppressed' }); continue; }
    const handler = handlers?.[feature.type];
    if (typeof handler !== 'function') {
      statuses.push({ id: feature.id, status: 'skipped', reason: 'handler-missing' });
      continue;
    }
    try {
      result = await handler(result, clone(feature.params), clone(feature), context);
      statuses.push({ id: feature.id, status: 'success' });
    } catch (error) {
      statuses.push({ id: feature.id, status: 'failed', error: error?.message ?? String(error) });
      return { ok: false, result, statuses, failedFeatureId: feature.id };
    }
  }
  return { ok: true, result, statuses };
}
export function featureTreeSummary(tree) {
  return tree.features.map((f, index) => ({ index: index + 1, id: f.id, type: f.type, name: f.name, enabled: f.enabled, status: f.status }));
}

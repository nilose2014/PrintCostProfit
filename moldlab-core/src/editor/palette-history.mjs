/**
 * Bounded, branch-aware history primitives for the palette editor.
 * Snapshots are supplied by the owning controller so geometry and browser
 * resources remain outside this module. The editor follows copy-on-write for
 * typed pixel buffers, which lets history retain immutable snapshot references.
 */
export function recordPaletteHistory(history, future, snapshot, type = undefined, limit = 60) {
  if (!Array.isArray(history) || !Array.isArray(future)) throw new TypeError('Palette history stacks must be arrays');
  const max = Number.isFinite(limit) ? Math.max(1, Math.floor(limit)) : 60;
  history.push(type === undefined ? { ...snapshot } : { ...snapshot, tipo: type });
  if (history.length > max) history.splice(0, history.length - max);
  future.length = 0;
  return history.length;
}

export function takePaletteUndo(history, future, currentSnapshot) {
  if (!Array.isArray(history) || !Array.isArray(future)) throw new TypeError('Palette history stacks must be arrays');
  if (!history.length) return null;
  const previous = history.pop();
  future.push({ ...currentSnapshot, tipo: previous.tipo });
  return previous;
}

export function takePaletteRedo(history, future, currentSnapshot) {
  if (!Array.isArray(history) || !Array.isArray(future)) throw new TypeError('Palette history stacks must be arrays');
  if (!future.length) return null;
  const next = future.pop();
  history.push({ ...currentSnapshot, tipo: next.tipo });
  return next;
}

export function clearPaletteHistory(history, future) {
  if (Array.isArray(history)) history.length = 0;
  if (Array.isArray(future)) future.length = 0;
}

export function paletteHistoryState(history, future) {
  return Object.freeze({ canUndo: !!history?.length, canRedo: !!future?.length, undoDepth: history?.length || 0, redoDepth: future?.length || 0 });
}

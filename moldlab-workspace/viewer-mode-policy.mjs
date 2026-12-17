const VALID_MODES = new Set(['full', 'formed', 'rear', 'male', 'female', 'pair']);

/**
 * Selects the initial/preserved Step 4 viewer mode. Once tooling is ready,
 * show both laminate faces, both moulds and the hardware in one inspection view.
 */
export function resolveThermoformViewerMode({ toolingReady = false, preferredMode = null, hasRearFace = false } = {}) {
  if (!toolingReady) return 'formed';
  if (!preferredMode || !VALID_MODES.has(preferredMode)) return 'full';
  if (preferredMode === 'rear' && !hasRearFace) return 'full';
  return preferredMode;
}

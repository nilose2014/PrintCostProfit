/**
 * PCP / MoldLab Core — controlled loading of the local design font.
 * Resource acquisition, decoding, cache invalidation and repaint are injected
 * so the controller owns lifecycle decisions without embedding the loader.
 */
export async function loadDesignFontResource({
  fetchResource,
  url,
  target,
  key,
  decode,
  invalidateCache = () => {},
  isVisible = () => false,
  repaint = () => {},
  notify = () => {},
  logError = () => {},
} = {}) {
  try {
    if (typeof fetchResource !== 'function') throw new TypeError('fetchResource must be a function');
    if (!target || typeof target !== 'object') throw new TypeError('target font registry is required');
    if (typeof decode !== 'function') throw new TypeError('font decoder must be a function');

    const response = await fetchResource(url);
    if (!response?.ok) {
      const status = Number.isFinite(response?.status) ? ` (${response.status})` : '';
      throw new Error(`No se pudo cargar la fuente local${status}.`);
    }

    const bytes = await response.arrayBuffer();
    const font = decode(bytes);
    target[key] = font;
    invalidateCache();
    if (isVisible()) repaint();
    return { loaded: true, font };
  } catch (error) {
    logError(error);
    notify('No se pudo cargar la fuente de las letras.', 'error');
    return { loaded: false, error };
  }
}

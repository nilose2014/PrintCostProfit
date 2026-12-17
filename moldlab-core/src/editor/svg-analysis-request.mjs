/** Owns the asynchronous boundary between the palette editor and its SVG analysis worker. */
export async function requestSvgAnalysis({ calculate, text, strictNative, setBusy, translate, notify }) {
  if (typeof calculate !== 'function') throw new TypeError('SVG analysis requires a calculation service.');
  setBusy?.(translate('tf.c.leyendo-svg'));
  let response;
  try {
    response = await calculate('svgMapa', { texto: text, strictNative: strictNative === true });
  } catch (error) {
    notify?.(error?.message || String(error), 'error');
    return null;
  } finally {
    setBusy?.(null);
  }
  if (!response || response.cancelado) return null;
  if (response.error) {
    notify?.(response.error, 'error');
    return null;
  }
  return response.resultado ?? null;
}

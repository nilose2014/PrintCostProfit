/**
 * Domain snapshots for palette undo/redo.
 * Small editable records are copied; large immutable raster/vector buffers
 * remain shared under the controller's copy-on-write contract.
 */
export function capturePaletteFrame(state) {
  if (!state || typeof state !== 'object') throw new TypeError('Palette state is required');
  return {
    colores: Array.isArray(state.colores) ? state.colores.map((entry) => ({ ...entry })) : [],
    cantidad: state.cantidad,
    nivel: state.nivel,
    e: state.e ?? null,
    asignacion: state.asignacion ?? null,
    fondo: state.fondo ?? null,
    borde: { ...(state.borde || {}) },
    regionesSVG: state.regionesSVG ?? null,
    grupos: Array.isArray(state.grupos) ? state.grupos.map((group) => ({ ...group })) : [],
    gid: state._gid ?? 0,
    tam: typeof state.tamano === 'function' ? state.tamano() : undefined,
    rSVG: state._rSVG,
    dibujoSVG: state.dibujoSVG,
  };
}

/** Apply a previously captured frame without invoking UI or rendering work. */
export function applyPaletteFrame(state, frame) {
  if (!state || typeof state !== 'object') throw new TypeError('Palette state is required');
  if (!frame || typeof frame !== 'object' || !frame.borde || !Array.isArray(frame.colores)) {
    throw new TypeError('Invalid palette history frame');
  }
  const dimensionEdit = frame.tipo === 'medida';
  const currentBorderWidth = state.borde?.ancho;
  const nextBorder = { ...frame.borde };
  if (!dimensionEdit && currentBorderWidth != null) nextBorder.ancho = currentBorderWidth;

  state.colores = frame.colores;
  state.cantidad = frame.cantidad;
  state.nivel = frame.nivel ?? state.nivel;
  state.e = frame.e;
  state.asignacion = frame.asignacion;
  state.fondo = frame.fondo;
  state.borde = nextBorder;
  state.regionesSVG = frame.regionesSVG;
  state.grupos = frame.grupos || [];
  state._gid = frame.gid ?? state._gid;
  state.sel = null;

  if (dimensionEdit && frame.tam != null && typeof state.ponerTamano === 'function') state.ponerTamano(frame.tam);
  if (Number.isFinite(frame.rSVG)) state._rSVG = frame.rSVG;
  if (Object.hasOwn(frame, 'dibujoSVG')) state.dibujoSVG = frame.dibujoSVG;

  return Object.freeze({
    dimensionEdit,
    hasSvgGeometry: Number.isFinite(frame.rSVG) || Object.hasOwn(frame, 'dibujoSVG'),
    restoredBorderWidth: nextBorder.ancho,
  });
}

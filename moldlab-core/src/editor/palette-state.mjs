/** Domain operations for the palette ledger; independent of the DOM and rendering pipeline. */

const indiceValido = (colores, indice) => Number.isInteger(indice) && indice >= 0 && indice < colores.length;

export function resolvePaletteIndex(colores, indice) {
  if (indice == null || !Number.isInteger(indice) || indice < 0) return indice;
  const visitados = new Set();
  let actual = indice;
  while (indiceValido(colores, actual)) {
    if (visitados.has(actual)) return null;
    visitados.add(actual);
    const siguiente = colores[actual]?.juntadoEn;
    if (siguiente == null) return actual;
    if (!indiceValido(colores, siguiente)) return null;
    actual = siguiente;
  }
  return null;
}

export function visiblePaletteEntries(colores) {
  return (colores || []).map((color, indice) => ({ c: color, k: indice }))
    .filter(({ c }) => c && c.juntadoEn == null && !c.quitado && c.grupo == null);
}

export function createPaletteEntries(hexes) {
  return (hexes || []).map((color) => ({
    color,
    sugerido: color,
    quitado: false,
    juntadoEn: null,
    extra: false,
  }));
}

export function recolorPaletteEntry(colores, indice, nuevoColor) {
  if (!indiceValido(colores, indice)) throw new RangeError('El color seleccionado no existe en la paleta.');
  const siguiente = colores.map((color) => color ? { ...color } : color);
  siguiente[indice] = { ...siguiente[indice], color: nuevoColor };
  for (let cursor = 0; cursor < siguiente.length; cursor++) {
    const muestra = siguiente[cursor];
    if (muestra?.grupo != null && muestra.de === indice) {
      siguiente[cursor] = { ...muestra, color: nuevoColor, sugerido: nuevoColor };
    }
  }
  return siguiente;
}

/**
 * Merge one palette slot into another without mutating state owned by the UI/history.
 * Pixel assignments, manual overrides and border ownership move together with the swatch.
 */
export function mergePaletteEntries({
  colores,
  grupo = null,
  over = null,
  colorBorde = null,
  origen,
  destino,
}) {
  if (!indiceValido(colores, origen) || !indiceValido(colores, destino)) {
    throw new RangeError('No se puede fusionar una muestra que no existe.');
  }
  if (origen === destino) return {
    colores,
    grupo,
    over,
    colorBorde,
    destino: resolvePaletteIndex(colores, destino),
  };

  const objetivo = resolvePaletteIndex(colores, destino);
  if (!indiceValido(colores, objetivo) || objetivo === origen) {
    throw new Error('La fusión produciría una referencia circular en la paleta.');
  }
  const tono = colores[objetivo].color;
  const siguientes = colores.map((color) => color ? { ...color } : color);
  siguientes[origen] = { ...siguientes[origen], juntadoEn: objetivo };
  for (let cursor = 0; cursor < siguientes.length; cursor++) {
    const muestra = siguientes[cursor];
    if (muestra?.grupo != null && muestra.de === origen) {
      siguientes[cursor] = { ...muestra, de: objetivo, color: tono, sugerido: tono };
    }
  }

  const remapear = (origenArray) => {
    if (!origenArray) return origenArray;
    const copia = origenArray.slice();
    for (let indice = 0; indice < copia.length; indice++) if (copia[indice] === origen) copia[indice] = objetivo;
    return copia;
  };
  return {
    colores: siguientes,
    grupo: remapear(grupo),
    over: remapear(over),
    colorBorde: colorBorde === origen ? objetivo : colorBorde,
    destino: objetivo,
  };
}

export function setPaletteEntryDisabled(colores, indice, disabled) {
  if (!indiceValido(colores, indice)) throw new RangeError('El color seleccionado no existe en la paleta.');
  const apagado = Boolean(disabled);
  return colores.map((color, posicion) => {
    if (!color) return color;
    if (posicion === indice || (color.grupo != null && color.de === indice)) return { ...color, quitado: apagado };
    return color;
  });
}

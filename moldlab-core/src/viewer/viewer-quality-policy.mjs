// Presupuesto de render para la vista interactiva. Las mallas y sus medidas
// permanecen intactas; únicamente se adapta la resolución del canvas.
export function ratioPorCarga(triangulos, nitidez = 1) {
  const n = Math.max(0, Number(triangulos) || 0);
  const dpr = Math.max(0.5, Number(nitidez) || 1);
  if (n >= 3_000_000) return 0.5;
  if (n >= 1_000_000) return 0.65;
  if (n >= 300_000) return 0.85;
  if (n >= 150_000) return Math.min(dpr, 1);
  return dpr;
}

export function ratioDuranteMovimiento(ratioCarga, movimientoActivo) {
  const ratio = Math.max(0.5, Number(ratioCarga) || 1);
  return movimientoActivo ? Math.max(0.5, ratio / 2) : ratio;
}

export function siguienteRatioAdaptativo(actual, msRender, intentos, limiteIntentos = 3) {
  const ratio = Math.max(0.5, Number(actual) || 1);
  const duracion = Math.max(0, Number(msRender) || 0);
  if (duracion <= 45 || Number(intentos) >= limiteIntentos) return null;
  const siguiente = Math.max(0.5, Math.min(ratio * 0.75, 0.85));
  return siguiente < ratio - 0.01 ? siguiente : null;
}

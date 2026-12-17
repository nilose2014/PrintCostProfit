// Política temporal del recorrido visual PCP. Solo transforma progreso en fases;
// no modifica geometría de fabricación ni las mallas exportables.
export const ETAPAS = Object.freeze([
  Object.freeze({ hasta: 0.18, texto: '01 · Estaciones de piezas' }),
  Object.freeze({ hasta: 0.38, texto: '02 · Alineación vertical' }),
  Object.freeze({ hasta: 0.56, texto: '03 · Control de holgura' }),
  Object.freeze({ hasta: 0.80, texto: '04 · Inspección de la pieza' }),
  Object.freeze({ hasta: 1.01, texto: '05 · Presentación final' }),
]);

export function suavizar(u) {
  const t = Number.isFinite(Number(u)) ? Math.max(0, Math.min(1, Number(u))) : 0;
  return t * t * (3 - 2 * t);
}

export function tramo(progreso, inicio, fin) {
  const a = Number(inicio), b = Number(fin), k = Number(progreso);
  if (!Number.isFinite(k) || !Number.isFinite(a) || !Number.isFinite(b)) return 0;
  if (b <= a) return k >= b ? 1 : 0;
  return suavizar((k - a) / (b - a));
}

export function girarVector2([x, y], grados) {
  const rad = (Number(grados) * Math.PI) / 180;
  const c = Math.cos(rad), s = Math.sin(rad);
  return [x * c - y * s, x * s + y * c];
}

export function etapaEn(progreso) {
  const k = Math.max(0, Math.min(1, Number(progreso) || 0));
  return ETAPAS.findIndex((etapa) => k < etapa.hasta) >= 0
    ? ETAPAS.findIndex((etapa) => k < etapa.hasta)
    : ETAPAS.length - 1;
}

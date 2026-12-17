// Geometría 2D utilizada por el visor de MoldLab.
// No depende de Three.js ni del DOM: las mismas reglas sirven para selección y previsualización.

const EPS = 1e-9;

export function normalizarAnillos(anillos) {
  if (!Array.isArray(anillos)) return [];
  const salida = [];
  for (const anillo of anillos) {
    if (!Array.isArray(anillo)) continue;
    const puntos = [];
    for (const punto of anillo) {
      if (!Array.isArray(punto) || !Number.isFinite(Number(punto[0])) || !Number.isFinite(Number(punto[1]))) continue;
      const actual = [Number(punto[0]), Number(punto[1])];
      const anterior = puntos[puntos.length - 1];
      if (!anterior || Math.hypot(actual[0] - anterior[0], actual[1] - anterior[1]) > EPS) puntos.push(actual);
    }
    if (puntos.length > 1 && Math.hypot(puntos[0][0] - puntos.at(-1)[0], puntos[0][1] - puntos.at(-1)[1]) <= EPS) puntos.pop();
    if (puntos.length >= 3) salida.push(puntos);
  }
  return salida;
}

function distanciaSegmento2(p, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const largo2 = dx * dx + dy * dy;
  const t = largo2 > EPS ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / largo2)) : 0;
  const x = a[0] + dx * t - p[0], y = a[1] + dy * t - p[1];
  return x * x + y * y;
}

// Regla par-impar: funciona con varios contornos, huecos y anillos anidados.
// Los puntos exactamente sobre el borde se consideran seleccionables.
export function dentroDe(anillosEntrada, punto) {
  if (!Array.isArray(punto) || !Number.isFinite(Number(punto[0])) || !Number.isFinite(Number(punto[1]))) return false;
  if (!Array.isArray(anillosEntrada) || !anillosEntrada.length) return false;
  const x = Number(punto[0]), y = Number(punto[1]);
  let dentro = false;
  for (const anillo of anillosEntrada) {
    if (!Array.isArray(anillo) || anillo.length < 3) continue;
    for (let i = 0, j = anillo.length - 1; i < anillo.length; j = i++) {
      const a = anillo[j], b = anillo[i];
      if (distanciaSegmento2([x, y], a, b) <= EPS * EPS) return true;
      if ((a[1] > y) !== (b[1] > y)) {
        const cruce = a[0] + ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]);
        if (x < cruce) dentro = !dentro;
      }
    }
  }
  return dentro;
}

export function distanciaA(anillosEntrada, punto) {
  if (!Array.isArray(punto) || !Number.isFinite(Number(punto[0])) || !Number.isFinite(Number(punto[1]))) return Infinity;
  let minima2 = Infinity;
  if (!Array.isArray(anillosEntrada)) return Infinity;
  for (const anillo of anillosEntrada) {
    if (!Array.isArray(anillo) || anillo.length < 2) continue;
    for (let i = 0, j = anillo.length - 1; i < anillo.length; j = i++) {
      minima2 = Math.min(minima2, distanciaSegmento2(punto, anillo[j], anillo[i]));
    }
  }
  return Math.sqrt(minima2);
}

function crucesEnY(anillos, y) {
  const cruces = [];
  for (const anillo of anillos) {
    for (let i = 0, j = anillo.length - 1; i < anillo.length; j = i++) {
      const a = anillo[j], b = anillo[i];
      if ((a[1] > y) !== (b[1] > y)) cruces.push(a[0] + ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]));
    }
  }
  return cruces.sort((a, b) => a - b);
}

// Devuelve un punto interior de verdad (nunca un vértice de borde elegido a ciegas).
// Se exploran las bandas horizontales definidas por los vértices; para cada banda
// se prueba el centro de cada tramo par-impar y se elige el de mayor holgura al borde.
export function puntoDentro(anillosEntrada) {
  const anillos = normalizarAnillos(anillosEntrada);
  if (!anillos.length) return null;
  const ys = [...new Set(anillos.flatMap((anillo) => anillo.map((p) => p[1])))].sort((a, b) => a - b);
  if (ys.length < 2) return null;
  const bandas = [];
  for (let i = 0; i + 1 < ys.length; i++) {
    if (ys[i + 1] - ys[i] > EPS) bandas.push((ys[i] + ys[i + 1]) / 2);
  }
  // Añade líneas interiores desplazadas para polígonos con bandas muy estrechas.
  const minY = ys[0], maxY = ys.at(-1);
  for (const f of [0.5, 0.38196601125, 0.61803398875, 0.25, 0.75]) bandas.push(minY + (maxY - minY) * f);

  let mejor = null, mejorHolgura = -Infinity;
  for (const y of bandas) {
    const cruces = crucesEnY(anillos, y);
    for (let i = 0; i + 1 < cruces.length; i++) {
      const izquierda = cruces[i], derecha = cruces[i + 1];
      if (derecha - izquierda <= EPS) continue;
      const candidato = [(izquierda + derecha) / 2, y];
      if (!dentroDe(anillos, candidato)) continue;
      const holgura = Math.min((derecha - izquierda) / 2, distanciaA(anillos, candidato));
      if (holgura > mejorHolgura) { mejor = candidato; mejorHolgura = holgura; }
    }
  }
  return mejor;
}

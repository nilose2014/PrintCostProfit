/**
 * Operaciones de color y regiones de MoldLab.
 *
 * El módulo mantiene la frontera pública del editor, pero separa tres responsabilidades:
 *  - geometría plana de regiones (CrossSection de Manifold),
 *  - ciencia de color sRGB, CIELAB y CIEDE2000,
 *  - agrupación determinista de muestras para paletas multicolor.
 */

const AREA_MINIMA = 0.05;
const UMBRAL_TONO = 20;
const EPSILON = 1e-9;

const limitar = (valor, minimo, maximo) => Math.min(maximo, Math.max(minimo, valor));
const areaValida = (valor) => Number.isFinite(valor) && valor > 0;

export function rgb(valor) {
  const color = normalizarHex(valor);
  return [1, 3, 5].map((posicion) => Number.parseInt(color.slice(posicion, posicion + 2), 16));
}

export function hex(canales) {
  if ((!Array.isArray(canales) && !ArrayBuffer.isView(canales)) || canales.length < 3) throw new TypeError('Se necesitan tres canales RGB.');
  const bytes = canales.slice(0, 3).map((canal) => limitar(Math.round(Number(canal) || 0), 0, 255));
  return `#${bytes.map((canal) => canal.toString(16).padStart(2, '0')).join('')}`;
}

function normalizarHex(valor) {
  if (typeof valor !== 'string') throw new TypeError('El color debe ser una cadena hexadecimal.');
  let texto = valor.trim().toLowerCase();
  if (/^#[\da-f]{3}$/.test(texto)) texto = `#${[...texto.slice(1)].map((canal) => canal + canal).join('')}`;
  if (/^#[\da-f]{8}$/.test(texto)) texto = texto.slice(0, 7);
  if (!/^#[\da-f]{6}$/.test(texto)) throw new TypeError(`Color hexadecimal no válido: ${valor}`);
  return texto;
}

function srgbLineal(canal) {
  const v = limitar(canal / 255, 0, 1);
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
}

function xyzD65(color) {
  const [r, g, b] = rgb(color).map(srgbLineal);
  // Matriz sRGB IEC 61966-2-1; punto blanco D65.
  return [
    (0.4124564 * r + 0.3575761 * g + 0.1804375 * b) / 0.95047,
    0.2126729 * r + 0.7151522 * g + 0.0721750 * b,
    (0.0193339 * r + 0.1191920 * g + 0.9503041 * b) / 1.08883,
  ];
}

function labDesdeXYZ([x, y, z]) {
  const delta = 6 / 29;
  const delta3 = delta ** 3;
  const transformar = (v) => v > delta3 ? Math.cbrt(v) : v / (3 * delta ** 2) + 4 / 29;
  const fx = transformar(x), fy = transformar(y), fz = transformar(z);
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}

export function lab(color) {
  return labDesdeXYZ(xyzD65(color));
}

function cromaYAngulo([, a, b]) {
  const c = Math.hypot(a, b);
  const h = (Math.atan2(b, a) * 180 / Math.PI + 360) % 360;
  return { c, h };
}

/** CIEDE2000: diferencia perceptual entre dos muestras sRGB convertidas a CIELAB. */
export function distanciaColor(colorA, colorB) {
  const [l1, a1, b1] = lab(colorA);
  const [l2, a2, b2] = lab(colorB);
  const c1 = Math.hypot(a1, b1), c2 = Math.hypot(a2, b2);
  const cMedio = (c1 + c2) / 2;
  const g = 0.5 * (1 - Math.sqrt((cMedio ** 7) / (cMedio ** 7 + 25 ** 7)));
  const ap1 = (1 + g) * a1, ap2 = (1 + g) * a2;
  const cp1 = Math.hypot(ap1, b1), cp2 = Math.hypot(ap2, b2);
  const hp = (a, b) => {
    if (Math.hypot(a, b) < EPSILON) return 0;
    return (Math.atan2(b, a) * 180 / Math.PI + 360) % 360;
  };
  const hp1 = hp(ap1, b1), hp2 = hp(ap2, b2);
  const dL = l2 - l1, dC = cp2 - cp1;
  let dh = hp2 - hp1;
  if (cp1 * cp2 < EPSILON) dh = 0;
  else if (dh > 180) dh -= 360;
  else if (dh < -180) dh += 360;
  const dH = 2 * Math.sqrt(cp1 * cp2) * Math.sin((dh * Math.PI / 180) / 2);
  const lBar = (l1 + l2) / 2, cBar = (cp1 + cp2) / 2;
  let hBar = hp1 + hp2;
  if (cp1 * cp2 < EPSILON) hBar = hp1 + hp2;
  else if (Math.abs(hp1 - hp2) <= 180) hBar /= 2;
  else if (hp1 + hp2 < 360) hBar = (hp1 + hp2 + 360) / 2;
  else hBar = (hp1 + hp2 - 360) / 2;
  const t = 1
    - 0.17 * Math.cos((hBar - 30) * Math.PI / 180)
    + 0.24 * Math.cos((2 * hBar) * Math.PI / 180)
    + 0.32 * Math.cos((3 * hBar + 6) * Math.PI / 180)
    - 0.20 * Math.cos((4 * hBar - 63) * Math.PI / 180);
  const sl = 1 + (0.015 * (lBar - 50) ** 2) / Math.sqrt(20 + (lBar - 50) ** 2);
  const sc = 1 + 0.045 * cBar;
  const sh = 1 + 0.015 * cBar * t;
  const theta = 30 * Math.exp(-(((hBar - 275) / 25) ** 2));
  const rc = 2 * Math.sqrt((cBar ** 7) / (cBar ** 7 + 25 ** 7));
  const rt = -rc * Math.sin(2 * theta * Math.PI / 180);
  const x = dL / sl, y = dC / sc, z = dH / sh;
  return Math.sqrt(Math.max(0, x * x + y * y + z * z + rt * y * z));
}

function seccion(wasm, poligonos, regla = 'EvenOdd') {
  if (!wasm?.CrossSection) throw new TypeError('El motor geométrico no proporciona CrossSection.');
  return new wasm.CrossSection(poligonos, regla);
}

function ejecutarConRecursos(trabajo) {
  const recursos = [];
  const tomar = (recurso) => { if (recurso) recursos.push(recurso); return recurso; };
  try { return trabajo(tomar); }
  finally {
    for (let i = recursos.length - 1; i >= 0; i--) {
      try { recursos[i].delete?.(); } catch { /* el WASM puede haber liberado el objeto al propagar una excepción */ }
    }
  }
}

/** Convierte formas apiladas en regiones planas; la última forma dibujada queda por encima. */
export function regionesDeFormas(wasm, formas) {
  if (!Array.isArray(formas) || formas.length === 0) return [];
  return ejecutarConRecursos((tomar) => {
    const porColor = new Map();
    formas.forEach((forma) => {
      if (!forma || !Array.isArray(forma.contornos) || forma.contornos.length === 0) return;
      let figura;
      try { figura = tomar(seccion(wasm, forma.contornos, forma.regla === 'evenodd' ? 'EvenOdd' : 'NonZero')); }
      catch { return; }
      if (figura.isEmpty()) return;
      const color = normalizarHex(forma.color);
      for (const [otroColor, region] of porColor) {
        if (otroColor === color) continue;
        porColor.set(otroColor, tomar(region.subtract(figura)));
      }
      const anterior = porColor.get(color);
      porColor.set(color, anterior ? tomar(anterior.add(figura)) : figura);
    });
    return [...porColor.entries()].map(([color, region], orden) => {
      const reducida = tomar(region.simplify(0.005));
      return { color, area: reducida.area(), poligonos: reducida.toPolygons(), orden };
    }).filter((region) => areaValida(region.area) && region.area >= AREA_MINIMA)
      .sort((a, b) => b.area - a.area || a.orden - b.orden)
      .map(({ orden, ...region }) => region);
  });
}

// ---------- organización de muestras ----------
export const UMBRAL_TONO_GRADOS = UMBRAL_TONO;

function prepararMuestras(muestras) {
  if (!Array.isArray(muestras)) return [];
  return muestras.map((muestra, indice) => {
    const color = normalizarHex(muestra.color);
    const valorLab = lab(color);
    const { c, h } = cromaYAngulo(valorLab);
    return {
      indice,
      color,
      area: areaValida(Number(muestra.area)) ? Number(muestra.area) : 0,
      lab: valorLab,
      croma: c,
      tono: h,
    };
  });
}

function raizDe(padres, indice) {
  let actual = indice;
  while (padres[actual] !== actual) {
    padres[actual] = padres[padres[actual]];
    actual = padres[actual];
  }
  return actual;
}

function unir(padres, a, b) {
  const ra = raizDe(padres, a), rb = raizDe(padres, b);
  if (ra === rb) return;
  // La raíz menor conserva la estabilidad del orden de entrada.
  if (ra < rb) padres[rb] = ra;
  else padres[ra] = rb;
}

function distanciaMedia(familiaA, familiaB, muestras) {
  let suma = 0, peso = 0;
  for (const a of familiaA) for (const b of familiaB) {
    const w = Math.sqrt(Math.max(1, muestras[a].area) * Math.max(1, muestras[b].area));
    suma += distanciaColor(muestras[a].color, muestras[b].color) * w;
    peso += w;
  }
  return peso ? suma / peso : Infinity;
}

/** Forma familias cromáticas y después limita su número mediante distancia perceptual. */
export function familiasDeColores(colores, maximo = 4) {
  const muestras = prepararMuestras(colores);
  if (!muestras.length) return [];
  const limite = Math.max(1, Math.min(muestras.length, Math.floor(Number(maximo) || 1)));
  const padres = muestras.map((muestra) => muestra.indice);
  for (let i = 0; i < muestras.length; i++) {
    for (let j = i + 1; j < muestras.length; j++) {
      const a = muestras[i], b = muestras[j];
      const casiAcromaticos = a.croma < 12 && b.croma < 12;
      if (casiAcromaticos) {
        if (Math.abs(a.lab[0] - b.lab[0]) < 25) unir(padres, i, j);
        continue;
      }
      if (a.croma < 12 || b.croma < 12) continue;
      const diferencia = Math.abs(a.tono - b.tono);
      if (Math.min(diferencia, 360 - diferencia) <= UMBRAL_TONO) unir(padres, i, j);
    }
  }
  const indiceFamilia = new Map();
  muestras.forEach((muestra, indice) => {
    const raiz = raizDe(padres, indice);
    if (!indiceFamilia.has(raiz)) indiceFamilia.set(raiz, []);
    indiceFamilia.get(raiz).push(indice);
  });
  let familias = [...indiceFamilia.values()];
  while (familias.length > limite) {
    let mejor = { distancia: Infinity, a: -1, b: -1 };
    for (let a = 0; a < familias.length; a++) for (let b = a + 1; b < familias.length; b++) {
      const distancia = distanciaMedia(familias[a], familias[b], muestras);
      if (distancia < mejor.distancia - EPSILON) mejor = { distancia, a, b };
    }
    if (mejor.a < 0) break;
    familias[mejor.a] = [...familias[mejor.a], ...familias[mejor.b]];
    familias.splice(mejor.b, 1);
  }
  return familias.map((familia) => familia
    .sort((a, b) => muestras[b].area - muestras[a].area || a - b));
}

function distanciaLab(a, b) {
  return distanciaColor(a, b);
}

/** Agrupa colores en k representantes reales; la asignación siempre es reproducible. */
export function sugerirGrupos(colores, cantidad) {
  const muestras = prepararMuestras(colores).filter((muestra) => muestra.area > 0);
  if (!muestras.length) return { grupos: [], asignacion: {} };
  const k = Math.max(1, Math.min(muestras.length, Math.floor(Number(cantidad) || 1)));

  // Inicialización por dispersión ponderada: evita que tonos muy pequeños ocupen un grupo por accidente.
  const orden = muestras.map((muestra, indice) => indice)
    .sort((a, b) => muestras[b].area - muestras[a].area || a - b);
  const medoides = [orden[0]];
  while (medoides.length < k) {
    let elegido = -1, mejorPuntuacion = -Infinity;
    for (const candidato of orden) {
      if (medoides.includes(candidato)) continue;
      const distancia = Math.min(...medoides.map((medoide) => distanciaLab(muestras[candidato].color, muestras[medoide].color)));
      const puntuacion = distancia * Math.sqrt(muestras[candidato].area);
      if (puntuacion > mejorPuntuacion + EPSILON) { mejorPuntuacion = puntuacion; elegido = candidato; }
    }
    if (elegido < 0) break;
    medoides.push(elegido);
  }

  let asignados = new Array(muestras.length).fill(0);
  for (let iteracion = 0; iteracion < 24; iteracion++) {
    const siguientes = muestras.map((muestra) => {
      let destino = 0, menor = Infinity;
      medoides.forEach((medoide, indice) => {
        const distancia = distanciaLab(muestra.color, muestras[medoide].color);
        if (distancia < menor - EPSILON) { menor = distancia; destino = indice; }
      });
      return destino;
    });
    const cubetas = medoides.map(() => []);
    siguientes.forEach((grupo, indice) => cubetas[grupo].push(indice));
    let cambio = false;
    cubetas.forEach((miembros, grupo) => {
      if (!miembros.length) return;
      let mejorMedoide = medoides[grupo], mejorCoste = Infinity;
      for (const candidato of miembros) {
        let coste = 0;
        for (const otro of miembros) coste += distanciaLab(muestras[candidato].color, muestras[otro].color) * muestras[otro].area;
        if (coste < mejorCoste - EPSILON) { mejorCoste = coste; mejorMedoide = candidato; }
      }
      if (mejorMedoide !== medoides[grupo]) { medoides[grupo] = mejorMedoide; cambio = true; }
    });
    asignados = siguientes;
    if (!cambio) break;
  }

  // Reasignación final tras el último movimiento de medoides.
  asignados = muestras.map((muestra) => {
    let destino = 0, menor = Infinity;
    medoides.forEach((medoide, indice) => {
      const distancia = distanciaLab(muestra.color, muestras[medoide].color);
      if (distancia < menor - EPSILON) { menor = distancia; destino = indice; }
    });
    return destino;
  });

  const cubetas = medoides.map(() => []);
  asignados.forEach((grupo, indice) => cubetas[grupo].push(indice));
  const resultados = cubetas.map((miembros, ordenGrupo) => {
    if (!miembros.length) return null;
    const representante = miembros.reduce((mejor, indice) => muestras[indice].area > muestras[mejor].area ? indice : mejor, miembros[0]);
    return {
      ordenGrupo,
      color: muestras[representante].color,
      area: miembros.reduce((suma, indice) => suma + muestras[indice].area, 0),
      miembros,
    };
  }).filter(Boolean).sort((a, b) => b.area - a.area || a.ordenGrupo - b.ordenGrupo);
  const nuevoIndice = new Map();
  resultados.forEach((grupo, indice) => grupo.miembros.forEach((miembro) => nuevoIndice.set(miembro, indice)));
  const asignacion = {};
  muestras.forEach((muestra, indice) => { asignacion[colores[muestra.indice].color] = nuevoIndice.get(indice) ?? 0; });
  return {
    grupos: resultados.map(({ color, area }) => ({ color, area })),
    asignacion,
  };
}

/** Fusiona las regiones que pertenecen a la misma muestra final. */
export function juntarRegiones(wasm, regiones, asignacion, cantidadGrupos) {
  const total = Math.max(0, Math.floor(Number(cantidadGrupos) || 0));
  if (!total) return [];
  return ejecutarConRecursos((tomar) => {
    const acumuladas = Array.from({ length: total }, () => null);
    for (const region of regiones || []) {
      if (!region?.poligonos?.length) continue;
      const clave = region.color;
      const destino = asignacion instanceof Map ? asignacion.get(clave) : asignacion?.[clave];
      if (!Number.isInteger(destino) || destino < 0 || destino >= total) continue;
      const figura = tomar(seccion(wasm, region.poligonos));
      if (figura.isEmpty()) continue;
      acumuladas[destino] = acumuladas[destino] ? tomar(acumuladas[destino].add(figura)) : figura;
    }
    return acumuladas.map((figura, grupo) => {
      if (!figura || figura.isEmpty()) return { grupo, area: 0, poligonos: [] };
      const limpia = tomar(figura.simplify(0.005));
      return { grupo, area: limpia.area(), poligonos: limpia.toPolygons() };
    });
  });
}

/** Añade una banda de borde a una región, recortando las demás con la silueta interior. */
export function bordearRegiones(wasm, regiones, ancho, indiceColor) {
  if (!Number.isFinite(ancho) || ancho <= 0 || !regiones?.[indiceColor]) return regiones;
  return ejecutarConRecursos((tomar) => {
    const formas = regiones.map((region) => region?.poligonos?.length ? tomar(seccion(wasm, region.poligonos)) : null);
    const presentes = formas.filter(Boolean);
    if (!presentes.length) return regiones;
    const silueta = tomar(wasm.CrossSection.union(presentes));
    const interior = tomar(silueta.offset(-ancho, 'Round'));
    const banda = tomar(silueta.subtract(interior));
    return regiones.map((region, indice) => {
      let resultado = formas[indice] ? tomar(formas[indice].intersect(interior)) : null;
      if (indice === indiceColor) resultado = resultado ? tomar(resultado.add(banda)) : banda;
      if (!resultado || resultado.isEmpty()) return { ...region, area: 0, poligonos: [] };
      const simple = tomar(resultado.simplify(0.005));
      return { ...region, area: simple.area(), poligonos: simple.toPolygons() };
    });
  });
}

const NOMBRES_COLOR = Object.freeze([
  ['sage-green', 'Verde salvia', '#6f9b89'], ['terracotta', 'Terracota', '#9f5952'], ['soft-yellow', 'Amarillo suave', '#e0cc6e'], ['amber-orange', 'Naranja ámbar', '#edaa58'],
  ['black-charcoal', 'Negro carbón', '#1c1c1c'], ['graphite', 'Grafito', '#4a4a4a'], ['stone-gray', 'Gris piedra', '#8c8c8c'], ['pearl-gray', 'Gris perla', '#c8c8c8'], ['snow-white', 'Blanco nieve', '#fafafa'],
  ['ivory', 'Marfil', '#eadbb8'], ['sand', 'Arena', '#d9c29a'], ['cocoa-brown', 'Marrón cacao', '#7a4a2a'], ['caramel', 'Caramelo', '#a8764a'], ['bright-red', 'Rojo vivo', '#d23a2e'],
  ['burgundy', 'Borgoña', '#7c1d24'], ['dusty-rose', 'Rosa palo', '#e39a9a'], ['fuchsia', 'Fucsia', '#d63384'], ['tangerine', 'Naranja mandarina', '#ec8a2a'], ['lemon-yellow', 'Amarillo limón', '#f2d33a'],
  ['golden-ochre', 'Ocre dorado', '#c9a33a'], ['leaf-green', 'Verde hoja', '#3a9549'], ['lime-green', 'Verde lima', '#9ccc65'], ['forest-green', 'Verde bosque', '#1f5a2a'], ['turquoise', 'Turquesa', '#2ab3a6'],
  ['sky-blue', 'Azul cielo', '#7fc3ea'], ['cobalt-blue', 'Azul cobalto', '#2f5b9a'], ['midnight-blue', 'Azul noche', '#1b2a5a'], ['violet', 'Violeta', '#6b3fa0'], ['lavender', 'Lavanda', '#b89ad6'],
]);

function muestraColorMasCercano(color) {
  const muestra = normalizarHex(color);
  let mejor = NOMBRES_COLOR[0], distancia = Infinity;
  for (const candidato of NOMBRES_COLOR) {
    const actual = distanciaColor(muestra, candidato[2]);
    if (actual < distancia) { distancia = actual; mejor = candidato; }
  }
  return mejor;
}

export function nombreColor(color) { return muestraColorMasCercano(color)[1]; }
export function identificadorColor(color) { return muestraColorMasCercano(color)[0]; }

export { UMBRAL_TONO };

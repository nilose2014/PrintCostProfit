// PCP MoldLab — utilidades de colocación y recorrido de accesorios sobre contornos 2D.
// Estas funciones son compartidas por el visor 3D y el motor de fabricación; no dependen de Three.js ni del DOM.

// PCP accessory catalogue records use named manufacturing dimensions. A single
// projection creates the runtime shape consumed by fabrication and the viewer.
const ACCESSORY_CATALOGUE = Object.freeze([
  ['argolla', 'Argolla para colgar', 5, 2.5, null],
  ['arito', 'Arito de unión', 3.5, 1.6, null],
  ['rosca', 'Rosca (tornillo M3)', 4.5, 1.25, 6],
  ['gancho', 'Gancho', 6, 3, null],
  ['cuello', 'Conector roscado', 5, 0, 5],
  ['bisagra', 'Bisagra', 5, 0, 5],
  ['grapa', 'Grapa (unión fija)', 0, 0, null],
  ['saliente', 'Saliente (unión fija)', 0, 0, null],
]);
export const ACCESORIOS = Object.freeze(Object.fromEntries(
  ACCESSORY_CATALOGUE.map(([key, label, outsideDiameter, openingDiameter, height]) => [key, {
    nombre: label,
    exterior: outsideDiameter,
    interior: openingDiameter,
    ...(height === null ? {} : { alto: height }),
  }]),
));

export const SEPARACION_MAX = 8;
// The panel contract is expressed as two independent families: outward offsets
// share one bound, while hinge spacing and fixed-tab projection have their own units.
const OUTWARD_OFFSET_TYPES = Object.freeze(['cuello', 'rosca', 'argolla', 'arito', 'gancho']);
const LENGTH_CONTROL_BY_TYPE = Object.freeze([
  ...OUTWARD_OFFSET_TYPES.map((type) => [type, 'afuera', 'Más afuera', 10]),
  ['bisagra', 'separacion', 'Separación', SEPARACION_MAX],
  ['saliente', 'sale', 'Cuánto sale', 10],
]);
export const LARGO_3D = Object.freeze(Object.fromEntries(
  LENGTH_CONTROL_BY_TYPE.map(([type, key, label, maximum]) => [type, { clave: key, nombre: label, max: maximum }]),
));
export const GIRO_MAX = 45;
export const GIRAN = new Set(['cuello', 'bisagra', 'saliente', 'gancho']);

// El origen del perímetro es el vértice más alto y, en empate, el más a la izquierda.
function anilloOrdenado(anillo) {
  if (!Array.isArray(anillo) || anillo.length < 2) return [];
  const puntos = [];
  for (const punto of anillo) {
    if (!Array.isArray(punto) || !Number.isFinite(+punto[0]) || !Number.isFinite(+punto[1])) continue;
    const xy = [+punto[0], +punto[1]], previo = puntos[puntos.length - 1];
    if (!previo || Math.hypot(xy[0] - previo[0], xy[1] - previo[1]) > 1e-12) puntos.push(xy);
  }
  if (puntos.length > 1 && Math.hypot(puntos[0][0] - puntos.at(-1)[0], puntos[0][1] - puntos.at(-1)[1]) <= 1e-12) puntos.pop();
  if (puntos.length < 2) return [];
  let inicio = 0;
  for (let i = 1; i < puntos.length; i++) {
    const a = puntos[i], b = puntos[inicio];
    if (a[1] > b[1] + 1e-10 || (Math.abs(a[1] - b[1]) <= 1e-10 && a[0] < b[0] - 1e-10)) inicio = i;
  }
  return [...puntos.slice(inicio), ...puntos.slice(0, inicio)];
}
function segmentosBorde(anillo) {
  const puntos = anilloOrdenado(anillo), segmentos = [];
  let total = 0;
  for (let i = 0; i < puntos.length; i++) {
    const a = puntos[i], b = puntos[(i + 1) % puntos.length];
    const dx = b[0] - a[0], dy = b[1] - a[1], largo = Math.hypot(dx, dy);
    if (largo <= 1e-12) continue;
    segmentos.push({ a, b, dx, dy, largo, desde: total });
    total += largo;
  }
  return { segmentos, total };
}

// Punto del borde a una fracción del perímetro, con normal exterior y tangente.
export function puntoEnBorde(anillo, f) {
  const { segmentos, total } = segmentosBorde(anillo);
  if (!segmentos.length || total <= 1e-12) return { p: [0, 0], n: [0, 1], t: [1, 0], perimetro: 0 };
  let objetivo = (((Number.isFinite(+f) ? +f : 0) % 1) + 1) % 1 * total;
  for (let i = 0; i < segmentos.length; i++) {
    const s = segmentos[i];
    if (objetivo <= s.largo || i === segmentos.length - 1) {
      const u = Math.max(0, Math.min(1, objetivo / s.largo));
      const dx = s.dx / s.largo, dy = s.dy / s.largo;
      return { p: [s.a[0] + s.dx * u, s.a[1] + s.dy * u], n: [dy, -dx], t: [dx, dy], perimetro: total };
    }
    objetivo -= s.largo;
  }
  return { p: segmentos[0].a.slice(), n: [0, 1], t: [1, 0], perimetro: total };
}

// Proyecta el cursor al segmento más cercano sin muestreo ni saltos en contornos largos.
export function fraccionMasCercana(anillo, q) {
  if (!Array.isArray(q) || !Number.isFinite(+q[0]) || !Number.isFinite(+q[1])) return 0;
  const { segmentos, total } = segmentosBorde(anillo);
  if (!segmentos.length || total <= 1e-12) return 0;
  const x = +q[0], y = +q[1];
  let mejor = 0, distancia2 = Infinity;
  for (const s of segmentos) {
    const l2 = s.largo * s.largo;
    const u = Math.max(0, Math.min(1, ((x - s.a[0]) * s.dx + (y - s.a[1]) * s.dy) / l2));
    const px = s.a[0] + s.dx * u, py = s.a[1] + s.dy * u;
    const dx = px - x, dy = py - y, d2 = dx * dx + dy * dy;
    if (d2 < distancia2 - 1e-12) {
      distancia2 = d2;
      mejor = (s.desde + s.largo * u) / total;
    }
  }
  return Math.max(0, Math.min(1 - Number.EPSILON, mejor));
}

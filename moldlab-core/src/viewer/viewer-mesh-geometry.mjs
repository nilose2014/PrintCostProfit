import { cross3Into } from '../geometry/vector3.mjs?build=2.1.0';
// Adaptadores de mallas de fabricación a BufferGeometry para visualización.
// La resolución y los datos de las mallas fuente no se alteran.
import * as THREE from 'three';
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';

const MAX_EXPANSION_TRIANGLES = 400_000;
const ALTURA_ESCALON = 0.5;

function comprobarMalla({ vert, tri, norm }) {
  if (!ArrayBuffer.isView(vert) || vert.length % 3 !== 0) throw new TypeError('La malla necesita vértices XYZ en un array tipado.');
  if (!ArrayBuffer.isView(tri) || tri.length % 3 !== 0) throw new TypeError('La malla necesita índices triangulares en un array tipado.');
  if (norm != null && (!ArrayBuffer.isView(norm) || norm.length !== vert.length)) throw new TypeError('Las normales deben corresponder a todos los vértices.');
  return { vert, tri, norm };
}

export function geometriaDeMalla(malla, { pliegue = true, anguloPliegue = Math.PI / 6 } = {}) {
  const { vert, tri, norm } = comprobarMalla(malla);
  const geometria = new THREE.BufferGeometry();
  geometria.setAttribute('position', new THREE.BufferAttribute(vert, 3));
  geometria.setIndex(new THREE.BufferAttribute(tri, 1));
  if (norm) {
    geometria.setAttribute('normal', new THREE.BufferAttribute(norm, 3));
    return geometria;
  }
  if (pliegue && tri.length / 3 < MAX_EXPANSION_TRIANGLES) {
    const plegada = toCreasedNormals(geometria, anguloPliegue);
    geometria.dispose();
    return plegada;
  }
  geometria.computeVertexNormals();
  return geometria;
}

function acumularNormales({ vert, tri }) {
  const cantidad = vert.length / 3;
  const normales = new Float64Array(cantidad * 3);
  const borde = new Uint8Array(cantidad);
  const plano = new Uint8Array(cantidad);
  const faceNormal = new Float64Array(3);
  for (let i = 0; i < tri.length; i += 3) {
    const a = tri[i], b = tri[i + 1], c = tri[i + 2];
    const ax = vert[3 * a], ay = vert[3 * a + 1], az = vert[3 * a + 2];
    const ux = vert[3 * b] - ax, uy = vert[3 * b + 1] - ay, uz = vert[3 * b + 2] - az;
    const vx = vert[3 * c] - ax, vy = vert[3 * c + 1] - ay, vz = vert[3 * c + 2] - az;
    cross3Into(faceNormal, 0, ux, uy, uz, vx, vy, vz);
    const nx = faceNormal[0], ny = faceNormal[1], nz = faceNormal[2];
    const magnitud = Math.hypot(nx, ny, nz);
    if (magnitud <= 1e-14) continue;
    const zMin = Math.min(vert[3 * a + 2], vert[3 * b + 2], vert[3 * c + 2]);
    const zMax = Math.max(vert[3 * a + 2], vert[3 * b + 2], vert[3 * c + 2]);
    const vertical = Math.abs(nz) < 0.2 * magnitud;
    if (vertical && zMax - zMin > ALTURA_ESCALON) borde[a] = borde[b] = borde[c] = 1;
    if (!vertical) plano[a] = plano[b] = plano[c] = 1;
    // La normal sin normalizar pondera la suma por el área del triángulo.
    for (const v of [a, b, c]) {
      normales[3 * v] += nx;
      normales[3 * v + 1] += ny;
      normales[3 * v + 2] += nz;
    }
  }
  return { normales, borde, plano };
}

function normalizarEn(normales, indice, destino, offset) {
  const x = normales[3 * indice], y = normales[3 * indice + 1], z = normales[3 * indice + 2];
  const largo = Math.hypot(x, y, z);
  if (largo <= 1e-14) return false;
  destino[offset] = x / largo;
  destino[offset + 1] = y / largo;
  destino[offset + 2] = z / largo;
  return true;
}

function estaEnCaja(malla, caja, tolerancia = 1e-3) {
  if (!caja) return () => false;
  const { vert } = malla;
  const x0 = Number(caja.x0), x1 = Number(caja.x1), y0 = Number(caja.y0), y1 = Number(caja.y1);
  if (![x0, x1, y0, y1].every(Number.isFinite)) return () => false;
  const lados = [x0, x1, y0, y1];
  return (v) => {
    const x = vert[3 * v], y = vert[3 * v + 1];
    return Math.min(Math.abs(x - lados[0]), Math.abs(x - lados[1]), Math.abs(y - lados[2]), Math.abs(y - lados[3])) < tolerancia;
  };
}

export function geometriaDeMolde(mallaEntrada, caja) {
  const malla = comprobarMalla(mallaEntrada);
  const { vert, tri, norm } = malla;
  // El worker ya puede entregar normales ponderadas por área. Evita recorrer
  // cientos de miles de triángulos en el hilo de interfaz cuando están disponibles.
  if (norm instanceof Float32Array && norm.length === vert.length) return geometriaDeMalla(malla, { pliegue: false });

  const { normales, borde, plano } = acumularNormales(malla);
  const enLado = estaEnCaja(malla, caja);
  for (let v = 0; v < borde.length; v++) if (enLado(v)) borde[v] = 1;

  if (tri.length / 3 >= MAX_EXPANSION_TRIANGLES) {
    const suaves = new Float32Array(vert.length);
    for (let v = 0; v < vert.length / 3; v++) normalizarEn(normales, v, suaves, 3 * v);
    return geometriaDeMalla({ vert, tri, norm: suaves }, { pliegue: false });
  }

  const geometria = geometriaDeMalla(malla);
  const normalesEsquina = geometria.attributes.normal.array;
  // toCreasedNormals devuelve una normal por esquina; suavizamos solamente
  // escalones horizontales que no pertenezcan a paredes o laterales rígidos.
  for (let i = 0; i < tri.length; i++) {
    const v = tri[i];
    if (plano[v] && !borde[v]) normalizarEn(normales, v, normalesEsquina, 3 * i);
  }
  geometria.attributes.normal.needsUpdate = true;
  return geometria;
}

export function geometriaDePiel(malla) {
  return geometriaDeMalla(malla, { pliegue: true });
}

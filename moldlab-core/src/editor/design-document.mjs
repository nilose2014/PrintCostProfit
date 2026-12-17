/** Core-owned immutable operations for the PCP Design 2D document model. */
import { FORMAS } from './design-shapes.mjs?build=2.1.0';
import { FUENTE_PREDEFINIDA } from './design-text.mjs?build=2.1.0';

const clone = (value) => JSON.parse(JSON.stringify(value));
const finite = (value, fallback = 0) => Number.isFinite(Number(value)) ? Number(value) : fallback;

export function normaliseDesignElements(input) {
  if (!Array.isArray(input)) throw new TypeError('El documento debe contener una lista de elementos.');
  return input.map((raw, index) => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new TypeError(`Elemento ${index + 1} no válido.`);
    const element = clone(raw);
    if (!['forma', 'texto', 'trazo'].includes(element.tipo)) throw new TypeError(`Tipo de elemento no compatible: ${element.tipo}`);
    if (element.tipo === 'forma' && !FORMAS[element.forma]) throw new RangeError(`Forma no compatible: ${element.forma}`);
    element.x = finite(element.x); element.y = finite(element.y); element.giro = finite(element.giro);
    element.color = String(element.color || '#808080');
    if (element.tipo === 'texto') {
      element.texto = String(element.texto ?? '');
      element.fuente = String(element.fuente || FUENTE_PREDEFINIDA);
      element.alto = Math.max(0.1, finite(element.alto, 10));
      element.espaciado = finite(element.espaciado);
    }
    if (element.tipo === 'forma') {
      element.ancho = Math.max(0.1, finite(element.ancho, FORMAS[element.forma].ancho));
      element.alto = Math.max(0.1, finite(element.alto, FORMAS[element.forma].alto));
    }
    if (element.tipo === 'trazo') {
      if (!Array.isArray(element.anillos)) throw new TypeError(`El trazo ${index + 1} no contiene contornos.`);
      element.anillos = element.anillos.map((ring) => ring.map((point) => [finite(point?.[0]), finite(point?.[1])]));
    }
    return element;
  });
}

export function createDesignShape(shape, { x = 0, y = 0, color = '#808080' } = {}) {
  const definition = FORMAS[shape];
  if (!definition) throw new RangeError(`Forma desconocida: ${shape}`);
  const element = { tipo: 'forma', forma: shape, ancho: definition.ancho, alto: definition.alto, x: finite(x), y: finite(y), giro: 0, color: String(color) };
  for (const key of ['radio', 'puntas', 'interior', 'lados']) if (definition[key] != null) element[key] = definition[key];
  return element;
}

export function createDesignText(text = 'Texto', { x = 0, y = 0, color = '#808080', alto = 10 } = {}) {
  return { tipo: 'texto', texto: String(text), fuente: FUENTE_PREDEFINIDA, alto: Math.max(0.1, finite(alto, 10)), espaciado: 0, x: finite(x), y: finite(y), giro: 0, color: String(color) };
}

export function duplicateDesignElement(elements, index, { offset = 5 } = {}) {
  if (!Array.isArray(elements) || !Number.isInteger(index) || !elements[index]) return { elements: clone(elements || []), selectedIndex: null };
  const next = clone(elements);
  const copy = clone(next[index]);
  copy.x = Math.round((finite(copy.x) + finite(offset, 5)) * 100) / 100;
  copy.y = Math.round((finite(copy.y) + finite(offset, 5)) * 100) / 100;
  next.push(copy);
  return { elements: next, selectedIndex: next.length - 1 };
}

export function removeDesignElement(elements, index) {
  const next = clone(elements || []);
  if (!Number.isInteger(index) || index < 0 || index >= next.length) return { elements: next, selectedIndex: null };
  next.splice(index, 1);
  return { elements: next, selectedIndex: null };
}

export function reorderDesignElement(elements, index, direction) {
  const next = clone(elements || []);
  if (!Number.isInteger(index) || index < 0 || index >= next.length) return { elements: next, selectedIndex: null };
  const [selected] = next.splice(index, 1);
  if (direction > 0) next.push(selected); else next.unshift(selected);
  return { elements: next, selectedIndex: direction > 0 ? next.length - 1 : 0 };
}

export function setDesignElementColour(elements, index, colour) {
  const next = clone(elements || []);
  if (!Number.isInteger(index) || index < 0 || index >= next.length) return next;
  next[index].color = String(colour || '#808080');
  return next;
}

export function snapshotDesignDocument(elements) {
  return JSON.stringify(normaliseDesignElements(elements || []));
}
export function restoreDesignSnapshot(serialised) {
  const parsed = typeof serialised === 'string' ? JSON.parse(serialised) : serialised;
  return normaliseDesignElements(parsed || []);
}
export function cloneDesignElements(elements) { return normaliseDesignElements(elements || []); }

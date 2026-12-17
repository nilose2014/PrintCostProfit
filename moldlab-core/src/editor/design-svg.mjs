/** Core-owned Design 2D document geometry and SVG serialisation. */
import { FORMAS, contornoForma, colocar, cajaDe } from './design-shapes.mjs?build=2.1.0';
import { contornosTexto, FUENTE_PREDEFINIDA } from './design-text.mjs?build=2.1.0';

export function contornosDe(element, fonts = {}) {
  if (!element || element.visible === false) return [];
  let rings = [];
  if (element.tipo === 'forma') {
    const outline = contornoForma(element.forma, element);
    rings = outline.length >= 3 ? [outline] : [];
  } else if (element.tipo === 'texto') {
    const fontId = element.fuente || FUENTE_PREDEFINIDA;
    const font = fonts[fontId];
    if (!font) throw new Error(`Falta la fuente «${fontId}».`);
    rings = contornosTexto(font, element.texto, {
      alto: element.alto, espaciado: element.espaciado, ancho: element.ancho,
    }).anillos;
  } else if (element.tipo === 'trazo') {
    rings = (element.anillos || []).filter((ring) => Array.isArray(ring) && ring.length >= 3);
  }
  return colocar(rings, element);
}

function formatNumber(value, decimals) {
  const fixed = Number(value).toFixed(decimals);
  return fixed.includes('.') ? fixed.replace(/\.?0+$/, '') : fixed;
}
function pathFromRings(rings, decimals) {
  return rings.map((ring) => `M${ring.map(([x, y]) => `${formatNumber(x, decimals)} ${formatNumber(y, decimals)}`).join('L')}Z`).join('');
}
function safeFill(value) {
  const colour = String(value || '#808080').trim();
  return /^(#[0-9a-f]{3,8}|rgba?\([\d.,%\s]+\)|[a-z]{1,24})$/i.test(colour) ? colour : '#808080';
}

export function disenoASVG(elements, fonts = {}, { margen = 0, dec = 3 } = {}) {
  if (!Array.isArray(elements)) throw new TypeError('La lista de elementos del diseño no es válida.');
  const margin = Math.max(0, Number(margen) || 0);
  const decimals = Math.max(0, Math.min(6, Math.trunc(Number(dec) || 0)));
  const parts = elements.map((element) => ({ element, rings: contornosDe(element, fonts) })).filter((part) => part.rings.length);
  if (!parts.length) return { texto: null, ancho: 0, alto: 0, elementos: 0 };
  const bounds = cajaDe(parts.flatMap((part) => part.rings));
  const shiftX = margin - bounds.x0, shiftY = margin - bounds.y0;
  const width = bounds.x1 - bounds.x0 + margin * 2;
  const height = bounds.y1 - bounds.y0 + margin * 2;
  const paths = parts.map(({ element, rings }) => {
    const moved = rings.map((ring) => ring.map(([x, y]) => [x + shiftX, y + shiftY]));
    return `<path fill="${safeFill(element.color)}" fill-rule="nonzero" d="${pathFromRings(moved, decimals)}"/>`;
  });
  const w = formatNumber(width, decimals), h = formatNumber(height, decimals);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}mm" height="${h}mm" viewBox="0 0 ${w} ${h}">${paths.join('')}</svg>`;
  return { texto: svg, ancho: width, alto: height, elementos: parts.length };
}

export function ejemploEtiquetaTecnica() {
  return [
    { tipo: 'forma', forma: 'cuadrado', ancho: 92, alto: 50, radio: 7, x: 0, y: 0, giro: 0, color: '#173B46' },
    { tipo: 'forma', forma: 'cuadrado', ancho: 84, alto: 42, radio: 5, x: 0, y: 0, giro: 0, color: '#E8E2D2' },
    { tipo: 'forma', forma: 'cuadrado', ancho: 5, alto: 32, radio: 1.5, x: -34, y: 0, giro: 0, color: '#D98745' },
    { tipo: 'forma', forma: 'circulo', ancho: 5, alto: 5, x: 31, y: -11, giro: 0, color: '#2B8C83' },
    { tipo: 'forma', forma: 'circulo', ancho: 5, alto: 5, x: 31, y: 0, giro: 0, color: '#D98745' },
    { tipo: 'texto', texto: 'SERIE 01', fuente: FUENTE_PREDEFINIDA, alto: 8, x: 1, y: -5, giro: 0, color: '#173B46' },
    { tipo: 'texto', texto: 'PCP · TALLER 3D', fuente: FUENTE_PREDEFINIDA, alto: 4.5, x: 1, y: 8, giro: 0, color: '#45616A' },
  ];
}

export const EJEMPLOS_DISENO = Object.freeze([
  { id: 'etiqueta-tecnica', clave: 'tf.design.preset.label', elementos: () => ejemploEtiquetaTecnica() },
  { id: 'ficha-hexagonal', clave: 'tf.design.preset.hex', elementos: () => [
    { tipo: 'forma', forma: 'hexagono', ancho: 72, alto: 62, x: 0, y: 0, giro: 0, color: '#1C3944' },
    { tipo: 'forma', forma: 'hexagono', ancho: 63, alto: 53, x: 0, y: 0, giro: 0, color: '#E8D8B6' },
    { tipo: 'forma', forma: 'circulo', ancho: 17, alto: 17, x: -17, y: 0, giro: 0, color: '#D98745' },
    { tipo: 'texto', texto: 'LOTE 24', fuente: FUENTE_PREDEFINIDA, alto: 7, x: 15, y: -2, giro: 0, color: '#1C3944' },
    { tipo: 'texto', texto: 'CONTROL', fuente: FUENTE_PREDEFINIDA, alto: 4, x: 15, y: 8, giro: 0, color: '#45616A' },
  ] },
  { id: 'marcador-ovalado', clave: 'tf.design.preset.oval', elementos: () => [
    { tipo: 'forma', forma: 'ovalo', ancho: 94, alto: 44, x: 0, y: 0, giro: 0, color: '#205B52' },
    { tipo: 'forma', forma: 'ovalo', ancho: 86, alto: 36, x: 0, y: 0, giro: 0, color: '#EDE7D8' },
    { tipo: 'forma', forma: 'circulo', ancho: 18, alto: 18, x: -29, y: 0, giro: 0, color: '#D98745' },
    { tipo: 'texto', texto: 'MATERIAL A', fuente: FUENTE_PREDEFINIDA, alto: 7, x: 11, y: -3, giro: 0, color: '#205B52' },
    { tipo: 'texto', texto: 'U1 / PCP', fuente: FUENTE_PREDEFINIDA, alto: 4.2, x: 11, y: 8, giro: 0, color: '#45616A' },
  ] },
  { id: 'panel-control', clave: 'tf.design.preset.panel', elementos: () => [
    { tipo: 'forma', forma: 'cuadrado', ancho: 66, alto: 66, radio: 8, x: 0, y: 0, giro: 0, color: '#233F55' },
    { tipo: 'forma', forma: 'cuadrado', ancho: 58, alto: 58, radio: 5, x: 0, y: 0, giro: 0, color: '#E7E5D9' },
    { tipo: 'forma', forma: 'cuadrado', ancho: 34, alto: 4, radio: 2, x: 0, y: -17, giro: 0, color: '#D98745' },
    { tipo: 'forma', forma: 'circulo', ancho: 7, alto: 7, x: -12, y: -3, giro: 0, color: '#2B8C83' },
    { tipo: 'forma', forma: 'circulo', ancho: 7, alto: 7, x: 0, y: -3, giro: 0, color: '#D98745' },
    { tipo: 'forma', forma: 'circulo', ancho: 7, alto: 7, x: 12, y: -3, giro: 0, color: '#5D8DB5' },
    { tipo: 'texto', texto: 'PCP 01', fuente: FUENTE_PREDEFINIDA, alto: 7, x: 0, y: 13, giro: 0, color: '#233F55' },
  ] },
  { id: 'molde-bombones', label: 'Molde de bombones', clave: 'tf.design.preset.chocolate', elementos: () => [
    { tipo: 'forma', forma: 'cuadrado', ancho: 112, alto: 82, radio: 8, x: 0, y: 0, giro: 0, color: '#315B58' },
    ...[-36, 0, 36].flatMap((x) => [-23, 23].map((y) => ({ tipo: 'forma', forma: 'circulo', ancho: 25, alto: 25, x, y, giro: 0, color: '#E5C5A0' }))),
    { tipo: 'texto', texto: 'CHOCOLATE', fuente: FUENTE_PREDEFINIDA, alto: 5, x: 0, y: -48, giro: 0, color: '#315B58' },
  ] },
  { id: 'caja-compartimentos', label: 'Caja con compartimentos', clave: 'tf.design.preset.box', elementos: () => [
    { tipo: 'forma', forma: 'cuadrado', ancho: 116, alto: 86, radio: 5, x: 0, y: 0, giro: 0, color: '#36546A' },
    { tipo: 'forma', forma: 'cuadrado', ancho: 108, alto: 78, radio: 3, x: 0, y: 0, giro: 0, color: '#E5E1D4' },
    { tipo: 'forma', forma: 'cuadrado', ancho: 2.5, alto: 70, x: -18, y: 0, giro: 0, color: '#36546A' },
    { tipo: 'forma', forma: 'cuadrado', ancho: 2.5, alto: 70, x: 18, y: 0, giro: 0, color: '#36546A' },
    { tipo: 'forma', forma: 'cuadrado', ancho: 100, alto: 2.5, x: 0, y: 12, giro: 0, color: '#36546A' },
    { tipo: 'texto', texto: 'ORGANIZADOR', fuente: FUENTE_PREDEFINIDA, alto: 4.5, x: 0, y: -31, giro: 0, color: '#36546A' },
  ] },
  { id: 'placa-fotografia', label: 'Placa para fotografía', clave: 'tf.design.preset.photo', elementos: () => [
    { tipo: 'forma', forma: 'cuadrado', ancho: 92, alto: 72, radio: 7, x: 0, y: 0, giro: 0, color: '#254E58' },
    { tipo: 'forma', forma: 'cuadrado', ancho: 72, alto: 50, radio: 3, x: 0, y: 4, giro: 0, color: '#EDE4D2' },
    { tipo: 'forma', forma: 'circulo', ancho: 4, alto: 4, x: -35, y: -26, giro: 0, color: '#D98745' },
    { tipo: 'forma', forma: 'circulo', ancho: 4, alto: 4, x: 35, y: -26, giro: 0, color: '#D98745' },
    { tipo: 'texto', texto: 'MI FOTO', fuente: FUENTE_PREDEFINIDA, alto: 5, x: 0, y: 29, giro: 0, color: '#254E58' },
  ] },
  { id: 'panel-botones', label: 'Panel con botones', clave: 'tf.design.preset.buttons', elementos: () => [
    { tipo: 'forma', forma: 'cuadrado', ancho: 104, alto: 64, radio: 6, x: 0, y: 0, giro: 0, color: '#394A62' },
    { tipo: 'forma', forma: 'cuadrado', ancho: 96, alto: 56, radio: 4, x: 0, y: 0, giro: 0, color: '#DCE3E1' },
    ...[-30, 0, 30].map((x) => ({ tipo: 'forma', forma: 'circulo', ancho: 14, alto: 14, x, y: -4, giro: 0, color: x === 0 ? '#D98745' : '#2B8C83' })),
    { tipo: 'texto', texto: 'CONTROL', fuente: FUENTE_PREDEFINIDA, alto: 5, x: 0, y: 19, giro: 0, color: '#394A62' },
  ] },
  { id: 'molde-monedas', label: 'Molde de monedas', clave: 'tf.design.preset.coins', elementos: () => [
    { tipo: 'forma', forma: 'cuadrado', ancho: 116, alto: 86, radio: 7, x: 0, y: 0, giro: 0, color: '#365B56' },
    ...[-36, 0, 36].flatMap((x) => [-22, 22].map((y) => ({ tipo: 'forma', forma: 'circulo', ancho: 22, alto: 22, x, y, giro: 0, color: '#E8D9B9' }))),
    { tipo: 'texto', texto: 'COLECCIÓN', fuente: FUENTE_PREDEFINIDA, alto: 5, x: 0, y: -46, giro: 0, color: '#365B56' },
  ] },
  { id: 'bandeja-piezas', label: 'Bandeja de piezas', clave: 'tf.design.preset.parts-tray', elementos: () => [
    { tipo: 'forma', forma: 'cuadrado', ancho: 120, alto: 92, radio: 5, x: 0, y: 0, giro: 0, color: '#40566D' },
    { tipo: 'forma', forma: 'cuadrado', ancho: 112, alto: 84, radio: 3, x: 0, y: 0, giro: 0, color: '#E6E4DC' },
    ...[-38, 0, 38].map((x) => ({ tipo: 'forma', forma: 'cuadrado', ancho: 2.5, alto: 76, x, y: 0, giro: 0, color: '#40566D' })),
    ...[-25, 0, 25].map((y) => ({ tipo: 'forma', forma: 'cuadrado', ancho: 108, alto: 2.5, x: 0, y, giro: 0, color: '#40566D' })),
    { tipo: 'texto', texto: 'PIEZAS', fuente: FUENTE_PREDEFINIDA, alto: 4.5, x: 0, y: -45, giro: 0, color: '#40566D' },
  ] },
]);

// Ensure the form catalogue and SVG serializer stay one contract.
export const DESIGN_SHAPE_IDS = Object.freeze(Object.keys(FORMAS));

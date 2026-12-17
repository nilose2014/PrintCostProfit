/** Parametric, PCP-authored product blanks for the 2D design editor. */
import { contornoForma } from './design-shapes.mjs?build=2.1.0';

const roundHole = (radius, cx = 0, cy = 0, segments = 48) => Array.from({ length: segments }, (_, index) => {
  const angle = (Math.PI * 2 * index) / segments;
  return [cx + Math.cos(angle) * radius, cy + Math.sin(angle) * radius];
});
const reverse = (ring) => ring.slice().reverse();
const pathElement = (anillos, color) => ({
  tipo: 'trazo', anillos, x: 0, y: 0, giro: 0, color,
});
const textElement = (texto, x, y, alto, color = '#173B46') => ({
  tipo: 'texto', texto, fuente: 'fredoka', alto, espaciado: 0,
  x, y, giro: 0, color,
});
const shapeElement = (forma, ancho, alto, x, y, color, extra = {}) => ({
  tipo: 'forma', forma, ancho, alto, x, y, giro: 0, color, ...extra,
});
const bodyWithHole = (forma, width, height, radius, holes, color) => {
  const outer = contornoForma(forma, { ancho: width, alto: height, radio: radius });
  return pathElement([outer, ...holes.map(({ radius: holeRadius, x = 0, y = 0 }) => reverse(roundHole(holeRadius, x, y)))], color);
};

const DEFINITIONS = Object.freeze({
  marcapaginas: {
    label: 'Marcapáginas', image: { widthMm: 32, maxHeightMm: 94, x: 0, y: 0 },
    create: () => [
      bodyWithHole('cuadrado', 45, 160, 4, [{ radius: 2.6, y: 68 }], '#17424A'),
      shapeElement('estrella', 8, 8, 0, -57, '#D98745', { puntas: 5, interior: 0.42 }),
      shapeElement('circulo', 2.4, 2.4, -13, -57, '#E8D8B6'),
      shapeElement('circulo', 2.4, 2.4, 13, -57, '#E8D8B6'),
      textElement('MI LECTURA', 0, -68, 4.2, '#E8D8B6'),
    ],
  },
  llaveroRedondo: {
    label: 'Llavero redondo', image: { widthMm: 20, maxHeightMm: 17, x: 0, y: 2 },
    create: () => [
      pathElement([contornoForma('circulo', { ancho: 46, alto: 46 }), reverse(roundHole(2.7, 0, 17))], '#1D5960'),
      textElement('NOMBRE', 0, -15, 4.5, '#E7D9BD'),
    ],
  },
  llaveroRectangular: {
    label: 'Llavero rectangular', image: { widthMm: 26, maxHeightMm: 13, x: 4, y: 3 },
    create: () => [
      bodyWithHole('cuadrado', 60, 34, 6, [{ radius: 2.7, x: -25 }], '#203E54'),
      shapeElement('cuadrado', 44, 26, 5, 0, '#E8E2D2', { radio: 3 }),
      textElement('NOMBRE', 6, -13, 4.2, '#203E54'),
    ],
  },
  placaMascota: {
    label: 'Placa para mascota', image: { widthMm: 26, maxHeightMm: 16, x: -2, y: 4 },
    create: () => [
      bodyWithHole('ovalo', 66, 42, 0, [{ radius: 3, x: 27 }], '#17424A'),
      shapeElement('ovalo', 54, 32, -2, 0, '#E8E2D2'),
      textElement('MASCOTA', -1, -14, 4, '#17424A'),
    ],
  },
  imanNevera: {
    label: 'Imán de nevera', image: { widthMm: 42, maxHeightMm: 28, x: 0, y: 4 },
    create: () => [
      pathElement([contornoForma('cuadrado', { ancho: 72, alto: 52, radio: 7 })], '#285B55'),
      shapeElement('cuadrado', 64, 44, 0, 0, '#F0E7D6', { radio: 5 }),
      textElement('RECUERDO', 0, -20, 4.2, '#285B55'),
    ],
  },
  posavasos: {
    label: 'Posavasos', image: { widthMm: 55, maxHeightMm: 40, x: 0, y: 8 },
    create: () => [
      pathElement([contornoForma('circulo', { ancho: 90, alto: 90 })], '#214A50'),
      pathElement([roundHole(42), reverse(roundHole(39))], '#D7A36A'),
      textElement('CAFÉ', 0, -27, 6, '#F0E7D6'),
    ],
  },
  etiquetaPlantas: {
    label: 'Etiqueta para plantas', image: { widthMm: 16, maxHeightMm: 34, x: 0, y: 8 },
    create: () => [
      pathElement([[[-13, 51.5], [13, 51.5], [13, -31.5], [0, -51.5], [-13, -31.5]]], '#35664B'),
      textElement('PLANTA', 0, -37, 4.4, '#F0E7D6'),
      shapeElement('circulo', 3, 3, 0, 37, '#D7A36A'),
    ],
  },
  etiquetaEquipaje: {
    label: 'Etiqueta de equipaje', image: { widthMm: 32, maxHeightMm: 22, x: -3, y: 3 },
    create: () => [
      bodyWithHole('cuadrado', 76, 48, 7, [{ radius: 3, x: 29 }], '#4D3D59'),
      shapeElement('cuadrado', 58, 38, -5, 0, '#F0E7D6', { radio: 5 }),
      textElement('EQUIPAJE', -5, -15, 4.5, '#4D3D59'),
    ],
  },
  placaPuerta: {
    label: 'Placa para puerta', image: { widthMm: 55, maxHeightMm: 22, x: 0, y: 2 },
    create: () => [
      bodyWithHole('cuadrado', 120, 42, 8, [{ radius: 2.2, x: -51 }, { radius: 2.2, x: 51 }], '#244B59'),
      shapeElement('cuadrado', 102, 32, 0, 0, '#E8E2D2', { radio: 5 }),
      textElement('BIENVENIDOS', 0, -11, 5, '#244B59'),
      textElement('CASA / TALLER', 0, 8, 3.5, '#55717A'),
    ],
  },
  marcoFoto: {
    label: 'Marco para foto', image: { widthMm: 38, maxHeightMm: 48, x: 0, y: 0 },
    create: () => [
      pathElement([contornoForma('cuadrado', { ancho: 92, alto: 112, radio: 8 }), reverse(contornoForma('cuadrado', { ancho: 72, alto: 92, radio: 4 }))], '#244B59'),
      shapeElement('estrella', 8, 8, -36, 44, '#D98745', { puntas: 5, interior: 0.42 }),
      shapeElement('estrella', 8, 8, 36, 44, '#D98745', { puntas: 5, interior: 0.42 }),
      textElement('RECUERDOS', 0, -49, 4.2, '#244B59'),
    ],
  },
  etiquetaCable: {
    label: 'Etiqueta para cables', image: { widthMm: 18, maxHeightMm: 10, x: 4, y: 0 },
    create: () => [
      bodyWithHole('cuadrado', 52, 18, 5, [{ radius: 2.2, x: -21 }], '#285B55'),
      shapeElement('cuadrado', 35, 12, 4, 0, '#F0E7D6', { radio: 3 }),
      textElement('USB-C', 5, 0, 3.5, '#285B55'),
    ],
  },
  fichaInventario: {
    label: 'Ficha de inventario', image: { widthMm: 34, maxHeightMm: 25, x: 0, y: 0 },
    create: () => [
      bodyWithHole('cuadrado', 84, 58, 6, [{ radius: 2.5, x: -35, y: -21 }, { radius: 2.5, x: 35, y: -21 }], '#3C5064'),
      shapeElement('cuadrado', 72, 46, 0, 0, '#E9E5D9', { radio: 4 }),
      textElement('INVENTARIO', 0, -12, 4.5, '#3C5064'),
      textElement('REF. 0001', 0, 5, 4, '#55717A'),
      textElement('LOTE / FECHA', 0, 16, 3, '#55717A'),
    ],
  },
  tarjetaVisita: {
    label: 'Tarjeta de visita', image: { widthMm: 90, maxHeightMm: 55, x: 0, y: 0 },
    create: () => [
      pathElement([contornoForma('cuadrado', { ancho: 90, alto: 55, radio: 3 })], '#203E54'),
      shapeElement('cuadrado', 86, 51, 0, 0, '#F5F0E5', { radio: 2 }),
      shapeElement('cuadrado', 18, 51, -34, 0, '#1D5960', { radio: 2 }),
      shapeElement('circulo', 8, 8, -34, -15, '#E8B66D'),
      textElement('TU NOMBRE', 10, -15, 5, '#203E54'),
      textElement('TU NEGOCIO', 10, -3, 3.8, '#1D5960'),
      textElement('TEL. · WEB · EMAIL', 10, 15, 3.1, '#55717A'),
    ],
  },
  tarjetaFelicitacion: {
    label: 'Tarjeta de felicitación', image: { widthMm: 100, maxHeightMm: 70, x: 0, y: 0 },
    create: () => [
      pathElement([contornoForma('cuadrado', { ancho: 100, alto: 70, radio: 5 })], '#754D6B'),
      pathElement([contornoForma('cuadrado', { ancho: 94, alto: 64, radio: 3 })], '#FFF1DC'),
      shapeElement('estrella', 12, 12, -32, -19, '#E5A34D', { puntas: 5, interior: 0.42 }),
      shapeElement('estrella', 8, 8, 30, -22, '#D57C79', { puntas: 5, interior: 0.42 }),
      textElement('¡FELICIDADES!', 0, -8, 6, '#754D6B'),
      textElement('ESCRIBE TU MENSAJE', 0, 12, 3.5, '#8D6868'),
    ],
  },
  placaMensaje: {
    label: 'Placa para escribir un mensaje', image: { widthMm: 120, maxHeightMm: 55, x: 0, y: 0 },
    create: () => [
      bodyWithHole('cuadrado', 120, 55, 6, [{ radius: 2.4, x: -51 }, { radius: 2.4, x: 51 }], '#294B57'),
      shapeElement('cuadrado', 108, 43, 0, 0, '#F6F0DF', { radio: 3 }),
      textElement('TÍTULO', 0, -12, 4.8, '#294B57'),
      textElement('ESCRIBE AQUÍ', 0, 5, 4, '#6F7F7C'),
      textElement('SEGUNDA LÍNEA', 0, 16, 3.2, '#8A9790'),
    ],
  },
  placaBuzon: {
    label: 'Placa para buzón', image: { widthMm: 140, maxHeightMm: 42, x: 0, y: 0 },
    create: () => [
      bodyWithHole('cuadrado', 140, 42, 5, [{ radius: 2.2, x: -62 }, { radius: 2.2, x: 62 }], '#3A5666'),
      shapeElement('cuadrado', 128, 32, 0, 0, '#F3EBDD', { radio: 3 }),
      textElement('APELLIDOS', 0, -7, 5, '#3A5666'),
      textElement('PISO · PUERTA', 0, 11, 3.5, '#71818A'),
    ],
  },
  placaEscritorio: {
    label: 'Placa de escritorio', image: { widthMm: 130, maxHeightMm: 48, x: 0, y: 0 },
    create: () => [
      pathElement([contornoForma('trapecio', { ancho: 130, alto: 48 })], '#254B54'),
      shapeElement('cuadrado', 116, 35, 0, -2, '#EFE5D0', { radio: 3 }),
      textElement('TU NOMBRE', 0, -9, 5.2, '#254B54'),
      textElement('CARGO / DEPARTAMENTO', 0, 9, 3.4, '#718078'),
    ],
  },
  tarjetaRegalo: {
    label: 'Tarjeta regalo', image: { widthMm: 95, maxHeightMm: 55, x: 0, y: 0 },
    create: () => [
      bodyWithHole('cuadrado', 95, 55, 5, [{ radius: 2.5, x: -39, y: -18 }], '#A94E5B'),
      shapeElement('cuadrado', 78, 42, 5, 0, '#FFF0D7', { radio: 4 }),
      textElement('PARA TI', 7, -9, 6, '#A94E5B'),
      textElement('DE: __________', 7, 8, 3.5, '#6F6460'),
    ],
  },
  placaIdentificacion: {
    label: 'Placa de identificación', image: { widthMm: 90, maxHeightMm: 38, x: 0, y: 0 },
    create: () => [
      bodyWithHole('ovalo', 90, 38, 0, [{ radius: 2.4, x: 37 }], '#2F5962'),
      shapeElement('ovalo', 74, 28, -3, 0, '#F2EBDD'),
      textElement('NOMBRE', -3, -6, 4.5, '#2F5962'),
      textElement('TELÉFONO', -3, 8, 3.3, '#71818A'),
    ],
  },
  llaveroCorazon: {
    label: 'Llavero corazón', image: { widthMm: 42, maxHeightMm: 38, x: 0, y: 0 },
    create: () => [
      pathElement([contornoForma('corazon', { ancho: 48, alto: 43 }), reverse(roundHole(2.6, 0, 16))], '#B94E68'),
      textElement('NOMBRE', 0, -4, 4.2, '#FFF0E8'),
    ],
  },
  llaveroInicial: {
    label: 'Llavero con inicial', image: { widthMm: 38, maxHeightMm: 38, x: 0, y: 0 },
    create: () => [
      pathElement([contornoForma('circulo', { ancho: 48, alto: 48 }), reverse(roundHole(2.7, 0, 18))], '#285B55'),
      textElement('A', 0, -2, 20, '#F5E9D4'),
    ],
  },
  medalla: {
    label: 'Medalla o premio', image: { widthMm: 48, maxHeightMm: 50, x: 0, y: 0 },
    create: () => [
      pathElement([contornoForma('circulo', { ancho: 52, alto: 52 }), reverse(roundHole(2.5, 0, 23))], '#D6A13D'),
      shapeElement('estrella', 18, 18, 0, -2, '#FFF0C4', { puntas: 5, interior: 0.42 }),
      textElement('PREMIO', 0, 15, 3.6, '#72501D'),
    ],
  },
});

export const DESIGN_PRODUCT_OPTIONS = Object.freeze(Object.entries(DEFINITIONS).map(([id, definition]) => ({
  id, label: definition.label, image: Object.freeze({ ...definition.image }),
})));

export function createDesignProductPreset(id) {
  const definition = DEFINITIONS[id];
  if (!definition) throw new RangeError(`Producto 2D desconocido: ${id}`);
  return {
    id,
    label: definition.label,
    image: { ...definition.image },
    elements: definition.create(),
  };
}

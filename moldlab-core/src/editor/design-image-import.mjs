/** Convert a raster image into editable, per-colour vector layers for PCP 2D designs. */
import { sugerirPaleta } from './palette-image.mjs?build=2.1.0';
import { vectorizarImagen, regionesDelMapa } from '../vector/raster-vectorizer.mjs?build=2.1.0';

function validateImageData(image) {
  const width = Number(image?.width), height = Number(image?.height);
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1
      || image?.data?.length !== width * height * 4) {
    throw new TypeError('La imagen debe contener píxeles RGBA válidos.');
  }
  return { width, height };
}

/**
 * Quantise and vectorise the image with the same PCP raster engine used by the
 * thermoform image workflow. One editable compound path is created per colour.
 */
export function imageDataToDesignElements(image, {
  colours = 4, widthMm = 36, maxHeightMm = 95, x = 0, y = 0,
} = {}) {
  const { width, height } = validateImageData(image);
  const requestedWidth = Number(widthMm), maximumHeight = Number(maxHeightMm);
  if (!(Number.isFinite(requestedWidth) && requestedWidth >= 5 && requestedWidth <= 250)) {
    throw new RangeError('El ancho de la imagen debe estar entre 5 y 250 mm.');
  }
  if (!(Number.isFinite(maximumHeight) && maximumHeight >= 5 && maximumHeight <= 300)) {
    throw new RangeError('La altura máxima de la imagen debe estar entre 5 y 300 mm.');
  }
  const ratio = width / height;
  const physicalWidth = Math.min(requestedWidth, maximumHeight * ratio);
  const palette = sugerirPaleta(image, Math.max(2, Math.min(8, Math.floor(Number(colours) || 4))));
  if (!palette.length) throw new Error('La imagen no contiene píxeles visibles para convertir.');
  const map = vectorizarImagen(image, palette, { nivel: 'poco', ancho: physicalWidth, factor: 0.7 });
  const regions = regionesDelMapa(map);
  const elements = [];
  for (const region of regions) {
    const rings = (region.poligonos || []).filter((ring) => Array.isArray(ring) && ring.length >= 3)
      .map((ring) => ring.map(([px, py]) => [
        Math.round((px - map.ancho / 2) * 100) / 100,
        Math.round((py - map.alto / 2) * 100) / 100,
      ]));
    if (!rings.length) continue;
    elements.push({ tipo: 'trazo', anillos: rings, x: Number(x) || 0, y: Number(y) || 0, giro: 0, color: region.color });
  }
  if (!elements.length) throw new Error('No se han podido obtener contornos imprimibles de la imagen.');
  return {
    elements,
    palette: palette.slice(),
    widthMm: map.ancho,
    heightMm: map.alto,
    sourceWidth: width,
    sourceHeight: height,
  };
}

/** Decode a local browser File and downsample it before reading pixels. */
export async function decodeDesignImageFile(file, { maxDimension = 180 } = {}) {
  if (!file || !/^image\//i.test(String(file.type || ''))) throw new TypeError('Selecciona un archivo de imagen válido.');
  if (Number(file.size) > 20 * 1024 * 1024) throw new RangeError('La imagen supera el límite de 20 MB.');
  if (typeof globalThis.createImageBitmap !== 'function') throw new Error('Este entorno no permite abrir imágenes locales.');
  const bitmap = await globalThis.createImageBitmap(file);
  try {
    const scale = Math.min(1, Math.max(32, Number(maxDimension) || 180) / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width; canvas.height = height;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) throw new Error('No se pudo preparar el lienzo para leer la imagen.');
    context.clearRect(0, 0, width, height);
    context.drawImage(bitmap, 0, 0, width, height);
    return context.getImageData(0, 0, width, height);
  } finally {
    bitmap.close?.();
  }
}

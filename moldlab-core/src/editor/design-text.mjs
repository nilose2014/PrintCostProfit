/** Core-owned text-to-outline conversion. OpenType.js is a separately licensed parser. */
import opentype from '../../vendor/opentype.module.js?build=2.1.0';
import { cajaDe, quitarRepetidos } from './design-shapes.mjs?build=2.1.0';

export const DESIGN_FONT_CATALOGUE = Object.freeze({
  fredoka: Object.freeze({ nombre: 'DejaVu Sans', archivo: 'assets/fonts/DejaVuSans.ttf' }),
});
export const FUENTES = DESIGN_FONT_CATALOGUE;
export const FUENTE_PREDEFINIDA = 'fredoka';

export function leerFuente(buffer) {
  if (!buffer) throw new TypeError('Se necesita un buffer de fuente.');
  const arrayBuffer = buffer instanceof ArrayBuffer
    ? buffer
    : ArrayBuffer.isView(buffer)
      ? buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength)
      : null;
  if (!arrayBuffer) throw new TypeError('El formato de fuente no es válido.');
  return opentype.parse(arrayBuffer);
}

function capitalHeight(font) {
  const fromTable = Number(font?.tables?.os2?.sCapHeight);
  if (fromTable > 0) return fromTable;
  const glyph = font?.charToGlyph?.('H');
  const box = glyph?.getBoundingBox?.();
  return (box?.y2 - box?.y1) || Number(font?.unitsPerEm || 1000) * 0.7;
}

function flattenCommands(commands, tolerance) {
  const rings = [];
  let active = null, x = 0, y = 0;
  const close = () => {
    if (active && active.length >= 3) {
      const clean = quitarRepetidos(active);
      if (clean.length >= 3) rings.push(clean);
    }
    active = null;
  };
  const tol = Math.max(0.002, Math.min(0.5, Number(tolerance) || 0.02));
  for (const command of commands || []) {
    if (command.type === 'M') { close(); active = [[command.x, command.y]]; x = command.x; y = command.y; }
    else if (command.type === 'L') { active?.push([command.x, command.y]); x = command.x; y = command.y; }
    else if (command.type === 'Q') {
      const deviation = Math.hypot(x - 2 * command.x1 + command.x, y - 2 * command.y1 + command.y);
      const segments = Math.min(4096, Math.max(1, Math.ceil(Math.sqrt(deviation / (4 * tol)))));
      for (let index = 1; index <= segments; index++) {
        const t = index / segments, u = 1 - t;
        active?.push([u * u * x + 2 * u * t * command.x1 + t * t * command.x, u * u * y + 2 * u * t * command.y1 + t * t * command.y]);
      }
      x = command.x; y = command.y;
    } else if (command.type === 'C') {
      const deviation = Math.max(
        Math.hypot(x - 2 * command.x1 + command.x2, y - 2 * command.y1 + command.y2),
        Math.hypot(command.x1 - 2 * command.x2 + command.x, command.y1 - 2 * command.y2 + command.y),
      );
      const segments = Math.min(4096, Math.max(1, Math.ceil(Math.sqrt(3 * deviation / (4 * tol)))));
      for (let index = 1; index <= segments; index++) {
        const t = index / segments, u = 1 - t;
        active?.push([
          u ** 3 * x + 3 * u ** 2 * t * command.x1 + 3 * u * t ** 2 * command.x2 + t ** 3 * command.x,
          u ** 3 * y + 3 * u ** 2 * t * command.y1 + 3 * u * t ** 2 * command.y2 + t ** 3 * command.y,
        ]);
      }
      x = command.x; y = command.y;
    } else if (command.type === 'Z') close();
  }
  close();
  return rings;
}

function validateFont(font) {
  if (!font || !(Number(font.unitsPerEm) > 0) || typeof font.getPath !== 'function') {
    throw new TypeError('La fuente no contiene métricas OpenType válidas.');
  }
}

export function contornosTexto(font, text, { alto = 10, espaciado = 0, ancho = null, tol = 0.02 } = {}) {
  validateFont(font);
  const cleanText = String(text ?? '').replace(/[\r\n\t]+/g, ' ');
  const targetHeight = Number(alto);
  if (!cleanText.trim() || !(targetHeight > 0)) return { anillos: [], ancho: 0, alto: 0 };
  const size = targetHeight * font.unitsPerEm / capitalHeight(font);
  const path = font.getPath(cleanText, 0, 0, size, { kerning: true, letterSpacing: (Number(espaciado) || 0) / size });
  let rings = flattenCommands(path.commands, tol);
  if (!rings.length) return { anillos: [], ancho: 0, alto: 0 };
  let bounds = cajaDe(rings);
  const sourceWidth = bounds.x1 - bounds.x0;
  const scaleX = Number(ancho) > 0 && sourceWidth > 0 ? Number(ancho) / sourceWidth : 1;
  const centerX = (bounds.x0 + bounds.x1) / 2, centerY = (bounds.y0 + bounds.y1) / 2;
  rings = rings.map((ring) => ring.map(([x, y]) => [(x - centerX) * scaleX, y - centerY]));
  bounds = cajaDe(rings);
  return { anillos: rings, ancho: bounds.x1 - bounds.x0, alto: bounds.y1 - bounds.y0 };
}

export function letrasTexto(font, text, { alto = 10, espaciado = 0, tol = 0.02 } = {}) {
  validateFont(font);
  const cleanText = String(text ?? '').replace(/[\r\n\t]+/g, ' ');
  const targetHeight = Number(alto);
  if (!cleanText.trim() || !(targetHeight > 0)) return { letras: [], ancho: 0 };
  const size = targetHeight * font.unitsPerEm / capitalHeight(font);
  const mmPerUnit = size / font.unitsPerEm;
  const glyphs = font.stringToGlyphs(cleanText), result = [];
  let cursor = 0;
  glyphs.forEach((glyph, index) => {
    const advance = (glyph.advanceWidth || 0) * mmPerUnit;
    const path = glyph.getPath(-advance / 2, targetHeight / 2, size);
    result.push({ anillos: flattenCommands(path.commands, tol), center: cursor + advance / 2 });
    cursor += advance;
    if (index < glyphs.length - 1) cursor += (font.getKerningValue(glyph, glyphs[index + 1]) || 0) * mmPerUnit + (Number(espaciado) || 0);
  });
  return {
    letras: result.filter((item) => item.anillos.length).map((item) => ({ anillos: item.anillos, s: item.center - cursor / 2 })),
    ancho: cursor,
  };
}

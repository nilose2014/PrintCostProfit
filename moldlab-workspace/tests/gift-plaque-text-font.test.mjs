import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { leerFuente, contornosTexto } from '../../moldlab-core/src/editor/design-text.mjs?build=2.1.0';

const fontUrl = new URL('../assets/fonts/DejaVuSans.ttf', import.meta.url);

async function loadGiftPlaqueFont() {
  return leerFuente(await readFile(fontUrl));
}

test('gift plaque font generates real vector outlines for Spanish dedication text', async () => {
  const font = await loadGiftPlaqueFont();
  const result = contornosTexto(font, 'Feliz cumpleaños', { alto: 12, tol: 0.04 });
  assert.ok(result.ancho > 50 && result.ancho < 250, 'font metrics must return a physical width in millimetres');
  assert.ok(result.anillos.length >= 10, 'letters must be represented by closed contour rings');
  assert.ok(result.anillos.every((ring) => ring.length >= 3 && ring.every(([x, y]) => Number.isFinite(x) && Number.isFinite(y))));
});

test('gift plaque inscription can be scaled to fit the printable panel width', async () => {
  const font = await loadGiftPlaqueFont();
  const text = 'Gracias por estar siempre';
  const nominal = contornosTexto(font, text, { alto: 12, tol: 0.04 });
  const maximumPanelWidth = 92;
  const fitted = nominal.ancho > maximumPanelWidth
    ? contornosTexto(font, text, { alto: 12 * maximumPanelWidth / nominal.ancho, tol: 0.04 })
    : nominal;
  assert.ok(fitted.ancho <= maximumPanelWidth + 0.001);
  assert.ok(fitted.alto > 0);
  assert.ok(fitted.anillos.length > 0);
});

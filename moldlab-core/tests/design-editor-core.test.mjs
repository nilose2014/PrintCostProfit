import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  FORMAS, contornoForma, colocar, cajaDe, areaAnillo,
} from '../src/editor/design-shapes.mjs?build=2.0.664';
import {
  leerFuente, contornosTexto, letrasTexto, FUENTE_PREDEFINIDA,
} from '../src/editor/design-text.mjs?build=2.0.664';
import {
  contornosDe, disenoASVG, ejemploEtiquetaTecnica, EJEMPLOS_DISENO,
} from '../src/editor/design-svg.mjs?build=2.0.664';
import {
  cloneDesignElements, createDesignShape, createDesignText, duplicateDesignElement,
  removeDesignElement, reorderDesignElement, setDesignElementColour,
  snapshotDesignDocument, restoreDesignSnapshot, normaliseDesignElements,
} from '../src/editor/design-document.mjs?build=2.0.664';

const root = new URL('../../', import.meta.url);
const fontBytes = await readFile(new URL('assets/fonts/DejaVuSans.ttf', root));
const font = leerFuente(fontBytes);

test('Core 2D shape catalogue returns finite closed contours in requested dimensions', () => {
  assert.deepEqual(Object.keys(FORMAS), ['cuadrado', 'circulo', 'ovalo', 'corazon', 'estrella', 'hexagono', 'escudo', 'triangulo', 'pentagono', 'rombo', 'capsula', 'trapecio', 'engranaje', 'flecha', 'octogono', 'paralelogramo', 'cruz', 'dobleFlecha']);
  for (const [id, definition] of Object.entries(FORMAS)) {
    const ring = contornoForma(id, definition);
    assert.ok(ring.length >= 3, `${id} must have a contour`);
    assert.ok(ring.every(([x, y]) => Number.isFinite(x) && Number.isFinite(y)), `${id} must not contain NaN`);
    const bounds = cajaDe([ring]);
    assert.ok(Math.abs((bounds.x1 - bounds.x0) - definition.ancho) < 1e-6, `${id} width mismatch`);
    assert.ok(Math.abs((bounds.y1 - bounds.y0) - definition.alto) < 1e-6, `${id} height mismatch`);
    assert.ok(Math.abs(areaAnillo(ring)) > 1, `${id} must have positive area`);
  }
});

test('Core 2D primitives keep circle proportions, rounding, custom star and arbitrary polygon settings', () => {
  const circle = cajaDe([contornoForma('circulo', { ancho: 44, alto: 28 })]);
  assert.equal(circle.x1 - circle.x0, 28);
  assert.equal(circle.y1 - circle.y0, 28);
  const square = contornoForma('cuadrado', { ancho: 20, alto: 16, radio: 3 });
  assert.ok(square.length > 4, 'rounded rectangle uses arc samples');
  assert.deepEqual(contornoForma('estrella', { ancho: 40, alto: 40, puntas: 7, interior: 0.3 }).length, 14);
  assert.equal(contornoForma('hexagono', { ancho: 40, alto: 20, lados: 9 }).length, 9);
  assert.throws(() => contornoForma('not-a-shape'), /Forma desconocida/);
});

test('Core placement applies screen-clockwise rotation and translation', () => {
  const placed = colocar([[[-1, -1], [1, -1], [1, 1], [-1, 1]]], { x: 10, y: 20, giro: 90 })[0];
  assert.deepEqual(placed[0].map((v) => Math.round(v * 1e6) / 1e6), [11, 19]);
  assert.deepEqual(placed[1].map((v) => Math.round(v * 1e6) / 1e6), [11, 21]);
});

test('Core OpenType text engine generates valid outlines, preserves holes and lays out glyphs', () => {
  assert.equal(FUENTE_PREDEFINIDA, 'fredoka');
  const text = contornosTexto(font, 'PCP ÑO', { alto: 9, espaciado: 0.2 });
  assert.ok(text.anillos.length >= 3, 'letters with counters must preserve internal rings');
  assert.ok(text.anillos.flat().every(([x, y]) => Number.isFinite(x) && Number.isFinite(y)));
  assert.ok(text.ancho > 0 && text.alto > 0);
  const glyphs = letrasTexto(font, 'M3', { alto: 8 });
  assert.equal(glyphs.letras.length, 2);
  assert.ok(glyphs.ancho > 0);
});

test('Core SVG serializer handles shapes, text, transformed contours and escaped fill fallback', () => {
  const elements = [
    createDesignShape('cuadrado', { x: -10, y: 4, color: '#123456' }),
    createDesignText('PCP', { x: 20, y: 0, alto: 8, color: '#abcdef' }),
  ];
  const result = disenoASVG(elements, { [FUENTE_PREDEFINIDA]: font }, { margen: 1, dec: 3 });
  assert.match(result.texto, /<svg xmlns=/);
  assert.match(result.texto, /width="[\d.]+mm"/);
  assert.match(result.texto, /fill="#123456"/);
  assert.match(result.texto, /fill="#abcdef"/);
  assert.equal(result.elementos, 2);
  assert.ok(result.ancho > 0 && result.alto > 0);
  const trazo = disenoASVG([{ tipo: 'trazo', x: 0, y: 0, giro: 0, color: 'url(javascript:alert(1))', anillos: [[[0,0],[2,0],[2,2],[0,2]]] }]);
  assert.match(trazo.texto, /fill="#808080"/);
});

test('PCP design presets remain editable and build without missing font data', () => {
  assert.ok(EJEMPLOS_DISENO.length >= 10, 'the expanded PCP example catalogue must remain available');
  const sampleIds = EJEMPLOS_DISENO.map((item) => item.id);
  assert.equal(new Set(sampleIds).size, sampleIds.length, 'example identifiers must be unique');
  for (const preset of EJEMPLOS_DISENO) {
    const elements = preset.elementos();
    assert.ok(elements.length >= 3, `${preset.id} must contain editable geometry`);
    assert.equal(normaliseDesignElements(elements).length, elements.length, `${preset.id} must be normalisable`);
  }
  const sample = ejemploEtiquetaTecnica();
  assert.equal(sample.length, 7);
  const svg = disenoASVG(sample, { [FUENTE_PREDEFINIDA]: font });
  assert.ok(svg.texto?.includes('SERIE 01') === false, 'Text is converted to outlines, never emitted as SVG text');
  assert.equal(svg.elementos, 7);
  assert.ok(svg.ancho > 90 && svg.alto > 48);
});

test('Core document operations add, duplicate, delete, reorder, recolour and snapshot safely', () => {
  const first = createDesignShape('estrella', { x: 1, y: 2, color: '#112233' });
  const second = createDesignText('PCP', { x: 3, y: 4, color: '#445566' });
  let elements = normaliseDesignElements([first, second]);
  const duplicate = duplicateDesignElement(elements, 0, { offset: 5 });
  assert.equal(duplicate.elements.length, 3);
  assert.equal(duplicate.selectedIndex, 2);
  assert.equal(duplicate.elements[2].x, 6);
  assert.equal(duplicate.elements[2].y, 7);
  const coloured = setDesignElementColour(duplicate.elements, 2, '#abcdef');
  assert.equal(coloured[2].color, '#abcdef');
  const reordered = reorderDesignElement(coloured, 0, 1);
  assert.equal(reordered.selectedIndex, 2);
  assert.equal(reordered.elements[2].forma, 'estrella');
  const removed = removeDesignElement(reordered.elements, 2);
  assert.equal(removed.elements.length, 2);
  const snapshot = snapshotDesignDocument(removed.elements);
  assert.deepEqual(restoreDesignSnapshot(snapshot), removed.elements);
  assert.deepEqual(cloneDesignElements(removed.elements), removed.elements);
  assert.throws(() => normaliseDesignElements([{ tipo: 'forma', forma: 'alien' }]), /Forma no compatible/);
});

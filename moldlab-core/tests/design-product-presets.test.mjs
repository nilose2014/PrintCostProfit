import test from 'node:test';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { createDesignProductPreset, DESIGN_PRODUCT_OPTIONS } from '../src/editor/design-product-presets.mjs';
import { DESIGN_EDITOR_SHELL_PHRASES } from '../src/editor/design-editor-shell.mjs';
import { normaliseDesignElements } from '../src/editor/design-document.mjs';
import { disenoASVG } from '../src/editor/design-svg.mjs';
import { areaAnillo } from '../src/editor/design-shapes.mjs';

const EXPECTED_PRODUCTS = [
  'marcapaginas', 'llaveroRedondo', 'llaveroRectangular', 'placaMascota',
  'imanNevera', 'posavasos', 'etiquetaPlantas', 'etiquetaEquipaje',
  'placaPuerta', 'marcoFoto', 'etiquetaCable', 'fichaInventario',
  'tarjetaVisita', 'tarjetaFelicitacion', 'placaMensaje', 'placaBuzon',
  'placaEscritorio', 'tarjetaRegalo', 'placaIdentificacion',
  'llaveroCorazon', 'llaveroInicial', 'medalla',
];

test('product catalogue exposes the complete PCP printable blank set', () => {
  assert.deepEqual(DESIGN_PRODUCT_OPTIONS.map(({ id }) => id), EXPECTED_PRODUCTS);
  for (const id of EXPECTED_PRODUCTS) {
    const preset = createDesignProductPreset(id);
    assert.ok(preset.elements.length >= 2, `${id} must contain editable elements`);
    assert.ok(preset.image.widthMm > 0 && preset.image.maxHeightMm > 0, `${id} must provide image placement defaults`);
    assert.deepEqual(normaliseDesignElements(preset.elements).map(({ tipo }) => tipo), preset.elements.map(({ tipo }) => tipo));
  }
});

test('all printable product labels are requested by the editor and translated into seven languages', () => {
  const translationSource = readFileSync(new URL('../../js/traducciones.js', import.meta.url), 'utf8');
  const labels = DESIGN_PRODUCT_OPTIONS.map(({ label }) => label);
  assert.equal(labels.length, EXPECTED_PRODUCTS.length, 'every printable product has one visible label');
  for (const label of labels) {
    assert.ok(DESIGN_EDITOR_SHELL_PHRASES.includes(label), `workspace must request translation for visible product label: ${label}`);
    const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const match = translationSource.match(new RegExp(`(['\"])${escaped}\\1\\s*:\\s*\\[([\\s\\S]*?)\\]`));
    assert.ok(match, `traducciones.js must define: ${label}`);
    const values = match[2].match(/'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"/g) || [];
    assert.equal(values.length, 7, `${label} must have translations for all seven non-Spanish languages`);
  }
});

test('bookmark and keychain blanks have real compound through-hole geometry', () => {
  for (const id of ['marcapaginas', 'llaveroRedondo', 'llaveroRectangular', 'placaMascota', 'etiquetaEquipaje', 'placaPuerta', 'marcoFoto', 'etiquetaCable', 'fichaInventario']) {
    const body = createDesignProductPreset(id).elements.find((element) => element.tipo === 'trazo');
    assert.ok(body.anillos.length >= 2, `${id} has an outer contour and a hole contour`);
    const outer = areaAnillo(body.anillos[0]);
    const hole = areaAnillo(body.anillos[1]);
    assert.ok(Math.abs(outer) > Math.abs(hole), `${id} hole is smaller than the outside`);
    assert.notEqual(Math.sign(outer), Math.sign(hole), `${id} hole winding must subtract material`);
  }
});

test('all geometry-only product parts are exportable as printable SVG', () => {
  for (const id of EXPECTED_PRODUCTS) {
    const printable = createDesignProductPreset(id).elements.filter((element) => element.tipo !== 'texto');
    const svg = disenoASVG(printable);
    assert.match(svg.texto, /<svg[\s>]/, `${id} produces SVG`);
    assert.ok(svg.ancho > 0 && svg.alto > 0, `${id} has positive physical dimensions`);
  }
});

const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'moldlab-workspace/index.html'), 'utf8');
const workspace = fs.readFileSync(path.join(root, 'moldlab-workspace/workspace.mjs'), 'utf8');
const modeling = fs.readFileSync(path.join(root, 'moldlab-workspace/modeling-studio.mjs'), 'utf8');
const exporter = fs.readFileSync(path.join(root, 'moldlab-core/src/export/three-scene-export.mjs'), 'utf8');

test('2D editor exposes SVG, STL, 3MF and OBJ/MTL fabrication exports', () => {
  for (const id of ['download-svg-secondary', 'download-stl', 'download-3mf', 'download-obj']) assert.match(html, new RegExp(`id="${id}"`));
  for (const handler of ['exportDesignStl', 'exportDesign3mf', 'exportDesignObj']) assert.match(workspace, new RegExp(`addEventListener\\('click', ${handler}\\)`));
  assert.match(workspace, /new SVGLoader\(\)\.parse\(svgText\)/);
  assert.match(workspace, /new THREE\.ExtrudeGeometry\(shape, \{ depth/);
  assert.match(workspace, /activePieceThicknessMm/);
  assert.match(workspace, /exportThreeScene3mf/);
  assert.match(workspace, /exportThreeSceneObj/);
});

test('3D modeler exposes selected-object and whole-project 3MF exports', () => {
  assert.match(html, /id="modeling-export-selected-3mf"/);
  assert.match(html, /id="modeling-export-all-3mf"/);
  assert.match(modeling, /export3mf\(true\)/);
  assert.match(modeling, /export3mf\(false\)/);
  assert.match(modeling, /exportThreeScene3mf\(root/);
});

test('shared 3MF exporter writes package relationships and distinct coloured meshes', () => {
  assert.match(exporter, /\[Content_Types\]\.xml/);
  assert.match(exporter, /_rels\/\.rels/);
  assert.match(exporter, /3D\/3dmodel\.model/);
  assert.match(exporter, /<basematerials id="1">/);
  assert.match(exporter, /displaycolor=/);
});

test('expanded 2D product catalogue creates editable cards, plaques and keychains', async () => {
  const { DESIGN_PRODUCT_OPTIONS, createDesignProductPreset } = await import('../moldlab-core/src/editor/design-product-presets.mjs');
  const expected = ['tarjetaVisita', 'tarjetaFelicitacion', 'placaMensaje', 'placaBuzon', 'placaEscritorio', 'tarjetaRegalo', 'placaIdentificacion', 'llaveroCorazon', 'llaveroInicial', 'medalla'];
  const ids = new Set(DESIGN_PRODUCT_OPTIONS.map(option => option.id));
  for (const id of expected) {
    assert.ok(ids.has(id), `template ${id} is missing from the product selector`);
    const preset = createDesignProductPreset(id);
    assert.ok(preset.elements.length >= 2, `${id} must contain editable body and text elements`);
    assert.ok(preset.elements.some(element => element.tipo === 'texto'), `${id} must include editable text`);
    assert.ok(preset.image.widthMm > 0 && preset.image.maxHeightMm > 0, `${id} must declare a usable layout size`);
  }
  assert.ok(DESIGN_PRODUCT_OPTIONS.length >= 22, 'the product selector should expose at least 22 templates');
});

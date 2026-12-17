import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = (file) => fs.readFileSync(new URL(file, import.meta.url), 'utf8');
const studio = read('../modeling-studio.mjs');
const html = read('../index.html');
const exporter = read('../../moldlab-core/src/export/three-scene-export.mjs');

test('compound closures enter the scene as independently selectable printable parts', () => {
  const start = studio.indexOf('  addPrintableAssemblyParts(');
  const end = studio.indexOf('\n  showPrintPartsNotice(', start);
  assert.ok(start >= 0 && end > start);
  const method = studio.slice(start, end);
  assert.match(method, /parts\.length !== 2/);
  assert.match(method, /this\.scene\.add\(part\)/);
  assert.match(method, /this\.models\.push\(part\)/);
  assert.match(method, /slideAxis: 'y', slideDirection: 'front-to-back'/);
  assert.match(method, /Caja con tapa deslizante · cuerpo/);
  assert.match(method, /Caja con tapa deslizante · tapa/);
});

test('multi-part STL download creates one named STL per piece plus slicer instructions', () => {
  const start = studio.indexOf('  exportStl(selectedOnly)');
  const end = studio.indexOf('\n  export3mf(', start);
  assert.ok(start >= 0 && end > start);
  const method = studio.slice(start, end);
  assert.match(method, /if \(units\.length > 1\)/);
  assert.match(method, /safePrintPartFilename\(part\.name/);
  assert.match(method, /\.stl`/);
  assert.match(method, /LEER-ANTES-DE-IMPRIMIR\.txt/);
  assert.match(method, /createStoredZip\(files\)/);
  assert.match(method, /createSeparatedPrintRoot\(\[part\]\)/);
  assert.match(method, /descomprime el ZIP e importa las piezas por separado en el laminador/i);
});

test('3MF download preserves separate build items and explains slicer split behavior', () => {
  const start = studio.indexOf('  export3mf(selectedOnly)');
  const end = studio.indexOf('\n  async exportProject(', start);
  assert.ok(start >= 0 && end > start);
  const method = studio.slice(start, end);
  assert.match(method, /const units = this\.printableExportUnits\(objects\)/);
  assert.match(method, /createSeparatedPrintRoot\(units\)/);
  assert.match(method, /inspectThreeSceneMeshes\(root\)/);
  assert.match(method, /printParts: parts\.map\(\(part\) => part\.name\)/);
  assert.match(method, /showPrintPartsNotice\(/);
  assert.match(exporter, /MoldLabPrintMode/);
  assert.match(exporter, /SeparateObjects/);
  assert.match(exporter, /<item objectid=/);
  assert.match(html, /id="modeling-export-parts-notice"[^>]*role="alert"/);
  assert.match(html, /Al seleccionar el cuerpo o la tapa se exporta también su pieza compañera/);
  assert.match(studio, /resolveExportObjects\(selectedOnly\)/);
  assert.match(studio, /moldlabAssemblyId/);
  assert.match(studio, /calculateSeparatedPrintLayout/);
  assert.match(html, /Separar en objetos/);
});

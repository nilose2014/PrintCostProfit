import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = (file) => fs.readFileSync(new URL(file, import.meta.url), 'utf8');
const html = read('../index.html');
const workspace = read('../mold-studio-workspace.mjs');
const translations = read('../../js/traducciones.js');

function finalTranslationEntries(source) {
  const entries = new Map();
  for (const line of source.split('\n')) {
    const match = line.match(/^\s*"((?:\\.|[^"\\])*)"\s*:\s*\[([^\]]*)\]/);
    if (!match) continue;
    entries.set(match[1], [...match[2].matchAll(/"(?:\\.|[^"\\])*"/g)].length);
  }
  return entries;
}

test('Mold Studio exposes the five distinct parametric lid closure mechanisms', () => {
  const options = ['friction', 'snap-fit', 'screws', 'hinged', 'sliding'];
  const selector = html.match(/<select id="mold-studio-closure-style">([\s\S]*?)<\/select>/)?.[1] || '';
  for (const value of options) assert.match(selector, new RegExp(`value="${value}"`), `missing closure ${value}`);
  assert.match(html, /id="mold-studio-closure-screw-diameter"/);
  assert.match(html, /data-mold-closure="screws"/);
  assert.match(workspace, /closureStyle: \$\('mold-studio-closure-style'/);
  assert.match(workspace, /mold-studio-closure-style': 'closureStyle'/);
  assert.match(workspace, /data-mold-closure/);
});

test('all newly visible modelling and closure labels have seven translations', () => {
  const keys = [
    'Escalar con ratón',
    'Arrastra los tiradores X, Y o Z del manipulador para escalar la pieza; usa el centro para escalar uniformemente.',
    'Caja compartimentada', 'Bandeja apilable', 'Caja con tapa deslizante',
    'Cierre de tapa', 'Encaje perimetral', 'Pestañas a presión', 'Tornillos', 'Bisagra integrada', 'Tapa deslizante',
    'Diámetro de tornillo de tapa (mm)',
    'Incluye cuatro alojamientos reforzados en el cuerpo y pasos de tornillo avellanados en la tapa.',
    'La bisagra integra los nudillos en el cuerpo y la tapa; el pasador se imprime por separado. La tapa deslizante queda guiada por dos carriles laterales con holgura de montaje.',
    'Caja de baterías con pestañas', 'Caja compacta atornillada', 'Estuche de herramientas deslizante', 'Joyero con bisagra',
    'Organizador modular con cierre', 'Carcasa electrónica atornillada', 'Pastillero semanal con tapa', 'Bandeja de boquillas con tapa',
  ];
  const entries = finalTranslationEntries(translations);
  for (const key of keys) assert.equal(entries.get(key), 7, `missing seven translations for: ${key}`);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../..');
const html = fs.readFileSync(path.join(root, 'moldlab-workspace/index.html'), 'utf8');
const css = fs.readFileSync(path.join(root, 'moldlab-workspace/workspace.css'), 'utf8');
const translations = fs.readFileSync(path.join(root, 'js/traducciones.js'), 'utf8');

function detailsWithClass(className, source = html) {
  const escaped = className.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const pattern = new RegExp(`<details\\b(?=[^>]*\\bclass="[^"]*\\b${escaped}\\b[^"]*")[^>]*>[\\s\\S]*?<\\/details>`, 'g');
  return [...source.matchAll(pattern)].map(match => match[0]);
}

function assertMenuCard(card, label) {
  assert.match(card, /<summary\b[^>]*class="ml-menu-summary"/, `${label}: keyboard-operable summary missing`);
  assert.match(card, /<span[^>]*class="ml-menu-index"/, `${label}: visual group index missing`);
  assert.match(card, /<span[^>]*class="ml-menu-heading"/, `${label}: heading wrapper missing`);
  assert.match(card, /<small[^>]*class="ml-menu-description"/, `${label}: helper description missing`);
  assert.match(card, /<div[^>]*class="[^"]*\bml-menu-content\b[^"]*"/, `${label}: collapsible body missing`);
}

function hasTranslation(key) {
  const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = translations.match(new RegExp(`(?:'|")${escaped}(?:'|")\\s*:\\s*\\[([\\s\\S]*?)\\]`));
  assert.ok(match, `missing central translation key: ${key}`);
  const values = [...match[1].matchAll(/"(?:\\.|[^"\\])*"/g)];
  assert.equal(values.length, 7, `${key}: expected seven secondary-language translations`);
  for (const value of values) assert.ok(JSON.parse(value[0]).trim(), `${key}: empty translation`);
}

test('3D modelling tools are organised into eight polished, collapsible groups without losing controls', () => {
  const groups = detailsWithClass('ml-menu-modeling');
  assert.equal(groups.length, 8);
  const expected = [
    ['Primitivas', 'modeling-add-box', 'modeling-primitive-x'],
    ['Plantillas paramétricas', 'modeling-template', 'modeling-add-template'],
    ['Matriz 3D', 'modeling-array-x', 'modeling-array-gap-x'],
    ['Importar modelo', 'modeling-import-file'],
    ['Operaciones sólidas', 'modeling-boolean-union'],
    ['Edición de vértices y caras', 'modeling-extrude-faces'],
    ['Espejo y reparación', 'modeling-mirror'],
    ['Extrusión de perfiles y acabados', 'modeling-create-profile']
  ];
  for (let i = 0; i < expected.length; i++) {
    const group = groups[i];
    assertMenuCard(group, `Modelling group ${i + 1}`);
    assert.ok(group.includes(expected[i][0]), `group ${i + 1} title missing`);
    for (const id of expected[i].slice(1)) assert.ok(group.includes(`id="${id}"`), `group ${i + 1} lost control ${id}`);
  }
  assert.match(groups[0], /\bopen(?:="")?/);
  assert.match(groups[1], /\bopen(?:="")?/);
  assert.match(html, /class="ml-menu-panel-header"/);
  assert.match(html, /class="ml-menu-panel-mark"/);
});

test('3D modelling accordion cards keep their full expanded height and scroll inside the left sidebar', () => {
  assert.match(css, /\.modeling-tools-panel\s*\{[^}]*overflow-y\s*:\s*auto/s,
    'left tools column must own its vertical scrolling');
  assert.match(css, /\.modeling-tools-panel>\.ml-menu-accordion\s*\{[^}]*flex\s*:\s*0\s+0\s+auto/s,
    'expanded accordion cards must not shrink and clip their controls');
  assert.match(css, /\.modeling-tools-panel>\.ml-menu-accordion\s*\{[^}]*min-height\s*:\s*max-content/s,
    'accordion height must follow its complete expanded content');
  const groups = detailsWithClass('ml-menu-modeling');
  assert.equal(groups.length, 8);
  for (const [index, group] of groups.entries()) {
    assert.ok(group.includes('class=\"ml-menu-content\"'), `group ${index + 1} must expose its full content body`);
  }
  for (const id of [
    'modeling-template', 'modeling-template-width', 'modeling-template-depth',
    'modeling-template-height', 'modeling-array-x', 'modeling-array-y',
    'modeling-import-file', 'modeling-boolean-union', 'modeling-extrude-faces',
    'modeling-mirror', 'modeling-create-profile'
  ]) {
    assert.ok(html.includes(`id=\"${id}\"`), `expanded sidebar option must remain available: ${id}`);
  }
});

test('scene inspector and Mold Studio fields use the same structured menu language', () => {
  const inspector = detailsWithClass('ml-menu-inspector');
  assert.equal(inspector.length, 2);
  for (const [i, id] of ['modeling-object-list', 'modeling-inspector'].entries()) {
    assertMenuCard(inspector[i], `Inspector group ${i + 1}`);
    assert.ok(inspector[i].includes(`id="${id}"`));
  }

  const project = detailsWithClass('ml-menu-mold-project');
  assert.equal(project.length, 1);
  assertMenuCard(project[0], 'Mold Studio project group');
  assert.ok(project[0].includes('id="mold-studio-name"'));
  assert.ok(project[0].includes('id="mold-studio-profile"'));

  const fields = detailsWithClass('ml-menu-mold-group');
  assert.equal(fields.length, 5);
  for (let i = 0; i < fields.length; i++) assertMenuCard(fields[i], `Mold Studio group ${i + 1}`);
  assert.ok(fields[2].includes('data-mold-kind'), 'conditional mould kind selector must remain on its group wrapper');
  for (const id of ['mold-studio-source-file', 'mold-studio-width', 'mold-studio-wall', 'mold-studio-vent-diameter', 'mold-studio-screw-diameter']) {
    assert.ok(html.includes(`id="${id}"`), `Mold Studio control missing: ${id}`);
  }
  assert.match(html, /class="ml-menu-accordion ml-menu-export"/);
  assert.ok(html.includes('id="mold-studio-export-native-3mf"') || html.includes('class="mold-studio-native-export"'));
});

test('thermoform image workflow, regions and settings are grouped without changing runtime IDs', () => {
  const source = detailsWithClass('ml-menu-thermoform-source');
  assert.equal(source.length, 1);
  assertMenuCard(source[0], 'Thermoform image source');
  for (const id of ['thermoform-file', 'thermoform-source-preview', 'thermoform-analyse']) {
    assert.ok(source[0].includes(`id="${id}"`), `thermoform source control missing: ${id}`);
  }
  const regions = detailsWithClass('ml-menu-thermoform-regions');
  assert.equal(regions.length, 1);
  assert.ok(regions[0].includes('id="thermoform-region-editor"'));
  assert.match(regions[0], /\bhidden(?:="")?/);
  const settings = detailsWithClass('ml-menu-thermoform-group');
  assert.equal(settings.length, 4);
  for (let i = 0; i < settings.length; i++) assertMenuCard(settings[i], `Thermoform settings group ${i + 1}`);
  for (const id of ['thermoform-width', 'thermoform-mesh-margin', 'thermoform-draft', 'thermoform-wall', 'thermoform-bed-width']) {
    assert.ok(html.includes(`id="${id}"`), `thermoform setting missing: ${id}`);
  }
});

test('all new menu titles and helper captions have seven translations and accessible focus styling', () => {
  const phrases = [
    'Formas básicas y dimensiones', 'Piezas listas para personalizar', 'Repetición y distribución',
    'Importación de archivos 3D y SVG', 'Unión, sustracción y división de sólidos', 'Edición directa de malla',
    'Simetría y reparación de geometría', 'Perfiles, extrusión y acabados', 'Objetos, selección y acciones',
    'Medidas y propiedades editables', 'ESCENA', 'Proyecto y plantilla', 'Datos generales y diseños predefinidos',
    'Importa una imagen y prepara el relieve', 'Define la geometría y las medidas de origen',
    'Ajusta tamaño, paredes, base y cierre', 'Configura ventilación y parámetros de matriz',
    'Añade tornillos, bisagras y pasadores', 'Exportar y asignar filamentos', 'Prepara los archivos y perfiles de impresión',
    'Imagen y análisis', 'Carga, revisa y analiza la imagen', 'Edición manual de regiones',
    'Ajusta, divide y fusiona regiones detectadas', 'Dimensiones y materiales',
    'Tamaño de la pieza y material de conformado', 'Desmoldeo y estructura',
    'Inclinación, paredes, base y tolerancias', 'Cama de impresión', 'Ajustes de cama y límites de impresión',
    'Opciones de fabricación', 'Activa solo los elementos que necesites'
  ];
  for (const phrase of phrases) hasTranslation(phrase);
  assert.match(css, /\.ml-menu-accordion>summary:focus-visible\s*\{/);
  assert.match(css, /@media\(max-width:560px\)/);
  assert.match(css, /prefers-reduced-motion|transition:/);
});

test('menu transformation preserves unique DOM IDs and keeps all main workspace routes', () => {
  const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map(match => match[1]);
  const duplicates = ids.filter((id, index) => ids.indexOf(id) !== index);
  assert.deepEqual([...new Set(duplicates)], [], 'duplicate HTML IDs introduced by menu grouping');
  for (const id of ['workspace-modeling', 'workspace-mold-studio', 'workspace-thermoform', 'modeling-back']) {
    assert.ok(html.includes(`id="${id}"`), `workspace route/control missing: ${id}`);
  }
});

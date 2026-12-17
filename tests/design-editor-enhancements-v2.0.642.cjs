const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

const pkg = JSON.parse(read('package.json'));
const core = JSON.parse(read('moldlab-core/package.json'));
const lock = JSON.parse(read('package-lock.json'));
const version = pkg.version;
assert.match(version, /^\d+\.\d+\.\d+$/);
assert.equal(lock.version, version, 'root package-lock version must match package.json');
assert.equal(read('VERSION').trim(), version, 'VERSION must match package.json');
assert.equal(read('BUILD_ID').trim(), version, 'BUILD_ID must match package.json');
assert.equal(core.version, version, 'MoldLab Core version must match the PCP release');
assert.equal(lock.packages?.['moldlab-core']?.version, core.version, 'Core lock entry must match the Core manifest');

const shapes = read('moldlab-core/src/editor/design-shapes.mjs');
for (const shape of ['triangulo', 'pentagono', 'rombo']) {
  assert.match(shapes, new RegExp(`${shape}: Object\\.freeze`), `missing new native shape: ${shape}`);
  assert.match(shapes, new RegExp(`case '${shape}'`), `missing contour generator for ${shape}`);
}

const controller = read('moldlab-core/src/editor/design-editor-controller.mjs');
const canvas = read('moldlab-core/src/editor/design-editor-canvas.mjs');
const shell = read('moldlab-core/src/editor/design-editor-shell.mjs');
for (const contract of [
  'selectedIndices', '_marqueeDrag', '_groupDrag', 'arrangeDesignElements',
  'snapDesignPoint', 'zoomDesignFrameAtPoint', 'rotarSeleccion', '_actualizarCoordenadas',
]) assert.ok(controller.includes(contract), `controller missing editor contract: ${contract}`);
assert.match(controller, /gridStep:\s*this\.gridStep/);
assert.match(canvas, /Number\(gridStep\)\s*\|\|\s*5/);
for (const id of ['tf-d2-grid-step', 'tf-d2-page-width', 'tf-d2-page-height', 'tf-d2-coordenadas']) {
  assert.ok(shell.includes(id), `editor shell missing control: ${id}`);
}
for (const action of ['align-left', 'align-center-x', 'align-right', 'align-top', 'align-center-y', 'align-bottom', 'distribute-x', 'distribute-y', 'center-page', 'center-page-x', 'center-page-y', 'page-left', 'page-right', 'page-top', 'page-bottom']) {
  assert.ok(shell.includes(action), `editor shell missing layout action: ${action}`);
}

const workspace = read('moldlab-workspace/workspace.mjs');
const translations = read('js/traducciones.js');
for (const phrase of [
  'Triángulo', 'Pentágono', 'Rombo', 'Coordenadas: X {x} mm · Y {y} mm',
  'Área de trabajo (mm)', 'Alinear objetos', 'Distribuir ↔', 'Distribuir ↕',
  'Centrar en el área de trabajo', 'Paso de malla',
]) {
  assert.ok(workspace.includes(JSON.stringify(phrase)) || workspace.includes(`'${phrase}'`), `Workspace doesn't request phrase: ${phrase}`);
  const escaped = JSON.stringify(phrase).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = translations.match(new RegExp(`^\\s*${escaped}: \\[([^\\]]+)\\],?$`, 'm'));
  assert.ok(match, `missing translation key: ${phrase}`);
  const values = JSON.parse(`[${match[1]}]`);
  assert.equal(values.length, 7, `translation must provide seven non-Spanish languages: ${phrase}`);
  assert.ok(values.every((value) => typeof value === 'string' && value.trim()), `empty locale translation: ${phrase}`);
}

console.log(`PASS PCP ${version}: 2D editor tools, grid snapping, work-area alignment, multi-selection, coordinates, new shapes and all 8 language entries.`);

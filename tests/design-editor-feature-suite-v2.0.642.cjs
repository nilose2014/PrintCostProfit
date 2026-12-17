'use strict';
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
assert.equal(lock.version, version, 'package-lock root version must match package.json');
assert.equal(lock.packages?.['']?.version, version, 'package-lock root package entry must match package.json');
assert.equal(read('VERSION').trim(), version, 'VERSION must match package.json');
assert.equal(read('BUILD_ID').trim(), version, 'BUILD_ID must match package.json');
assert.equal(core.version, version, 'MoldLab Core version must match the PCP release');
assert.equal(lock.packages?.['moldlab-core']?.version, core.version, 'Core lock entry must match Core manifest');

const shapes = read('moldlab-core/src/editor/design-shapes.mjs');
const shell = read('moldlab-core/src/editor/design-editor-shell.mjs');
const controller = read('moldlab-core/src/editor/design-editor-controller.mjs');
const operations = read('moldlab-core/src/editor/design-operations.mjs');
const products = read('moldlab-core/src/editor/design-product-presets.mjs');
const index = read('moldlab-core/src/index.mjs');
const translations = read('js/traducciones.js');

for (const shape of ['octogono', 'paralelogramo', 'cruz', 'dobleFlecha']) {
  assert.match(shapes, new RegExp(`${shape}: Object\\.freeze`), `parametric 2D shape missing: ${shape}`);
  assert.match(shapes, new RegExp(`case '${shape}'`), `shape contour implementation missing: ${shape}`);
  assert.ok(shell.includes(`${shape}:`), `shape toolbar icon missing: ${shape}`);
}
for (const product of ['placaPuerta', 'marcoFoto', 'etiquetaCable', 'fichaInventario']) {
  assert.ok(products.includes(`${product}:`), `printable preset missing: ${product}`);
  assert.ok(shell.includes(`value: '${product}'`), `product selector missing: ${product}`);
}
for (const method of ['crearMatrizRadial', 'operacionBooleana', 'desfasarSeleccion', 'espejarSeleccion', 'crearMatriz2D', 'simplificarSeleccion']) {
  assert.match(controller, new RegExp(`${method}\\s*\\(`), `2D editor method missing: ${method}`);
}
for (const helper of ['createDesignRadialArrayAngles', 'booleanDesignContours', 'offsetDesignContours', 'mirrorDesignContours', 'simplifyDesignContours']) {
  assert.ok(operations.includes(`function ${helper}`) || operations.includes(`export function ${helper}`));
  assert.ok(index.includes(helper), `${helper} must be exported by MoldLab Core`);
}
assert.ok(shell.includes('d2RadialArray'), 'radial array must be wired to the UI');
assert.ok(shell.includes("byId('tf-d2-offset-join')"), 'offset join selection must reach the controller');
assert.ok(controller.includes("{ join }"), 'offset join mode must reach Manifold');

const keys = [
  'Matriz radial', 'Elementos totales', 'Ángulo total (°)', 'Crear matriz radial',
  'Unión de esquinas', 'Redondeada', 'En inglete', 'Biselada', 'Octógono',
  'Paralelogramo', 'Cruz', 'Doble flecha', 'Placa para puerta', 'Marco para foto',
  'Etiqueta para cables', 'Ficha de inventario',
  'Selecciona al menos un objeto para generar una matriz radial.',
  'Matriz radial creada: {n} copias añadidas.',
];
for (const phrase of keys) {
  const escaped = JSON.stringify(phrase).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = translations.match(new RegExp(`^\\s*${escaped}: \\[([^\\]]+)\\],?$`, 'm'));
  assert.ok(match, `missing translation entry: ${phrase}`);
  const values = JSON.parse(`[${match[1]}]`);
  assert.equal(values.length, 7, `translation needs all 7 additional languages: ${phrase}`);
  assert.ok(values.every((value) => typeof value === 'string' && value.trim()));
}
console.log(`PASS PCP ${version}: 4 new parametric shapes, 4 new printable presets, radial arrays, offset join options, Core exports and ${keys.length} translated strings.`);

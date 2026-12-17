'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

const controller = read('moldlab-core/src/editor/design-editor-controller.mjs');
const operations = read('moldlab-core/src/editor/design-operations.mjs');
const shell = read('moldlab-core/src/editor/design-editor-shell.mjs');
const workspace = read('moldlab-workspace/workspace.mjs');
const i18n = read('js/traducciones.js');

for (const name of ['operacionBooleana', 'desfasarSeleccion', 'espejarSeleccion', 'crearMatriz2D', 'crearMatrizRadial', 'simplificarSeleccion']) {
  assert.match(controller, new RegExp(`${name}\\s*\\(`), `Controller must implement ${name}`);
}
for (const helper of ['booleanDesignContours', 'offsetDesignContours', 'mirrorDesignContours', 'simplifyDesignContours', 'createDesignArrayOffsets', 'createDesignRadialArrayAngles']) {
  assert.ok(controller.includes(helper), `Controller must connect ${helper}`);
  assert.ok(operations.includes(`function ${helper}`) || operations.includes(`const ${helper}`) || operations.includes(`export function ${helper}`));
}
for (const action of ['union', 'subtract', 'intersect']) assert.ok(shell.includes(`d2Boolean: '${action}'`));
for (const action of ['d2Offset', 'd2Mirror', 'd2Array', 'd2Simplify']) assert.ok(shell.includes(action), `2D shell must wire ${action}`);
assert.match(workspace, /Object\.keys\(values\)\.length\) return translateTemplate\(key, values\)/, 'dynamic counts must be translated with their formatted values');

const requiredKeys = [
  'Operaciones vectoriales', 'Unir contornos', 'Restar segundo', 'Intersección',
  'Desfase del contorno (mm)', 'Expandir contorno', 'Contraer contorno', 'Espejo',
  'Matriz 2D', 'Columnas', 'Filas', 'Matriz radial', 'Elementos totales', 'Ángulo total (°)', 'Crear matriz radial', 'Unión de esquinas', 'Redondeada', 'En inglete', 'Biselada', 'Octógono', 'Paralelogramo', 'Cruz', 'Doble flecha', 'Placa para puerta', 'Marco para foto', 'Etiqueta para cables', 'Ficha de inventario', 'Simplificar nodos', 'Tolerancia de simplificación (mm)',
  'Selecciona al menos dos objetos cerrados para la operación.',
  'Operación vectorial completada: {n} contornos generados.',
  'No se pudo completar la operación vectorial.', 'Desfase aplicado a {n} objetos.',
  'Espejo aplicado a {n} objetos.', 'Matriz creada: {n} copias añadidas.', 'Matriz radial creada: {n} copias añadidas.',
  'Contornos simplificados: {before} a {after} nodos.',
];
for (const key of requiredKeys) {
  assert.ok(i18n.includes(JSON.stringify(key)), `Missing Spanish translation key: ${key}`);
}
console.log('PASS 2D vector operations are connected to the editor UI and all new visible/status strings are registered for translation.');

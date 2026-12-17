const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'moldlab-workspace/index.html'), 'utf8');
const workspace = fs.readFileSync(path.join(root, 'moldlab-workspace/thermoform-workspace.mjs'), 'utf8');
const controller = fs.readFileSync(path.join(root, 'moldlab-core/src/hardware/accessory-panel-controller.mjs'), 'utf8');
const css = fs.readFileSync(path.join(root, 'moldlab-workspace/workspace.css'), 'utf8');
const i18n = fs.readFileSync(path.join(root, 'js/traducciones.js'), 'utf8');

assert.ok(!html.includes('<details class="thermoform-field-help">'), 'the separate help accordion must be removed');
const inlineCount = (html.match(/class="thermoform-field-help-inline"/g) || []).length;
assert.ok(inlineCount >= 35, `expected inline descriptions throughout the four steps, got ${inlineCount}`);

const stepIds = [
  'workspace-thermoform',
  'workspace-thermoform-machine',
  'workspace-thermoform-hardware',
  'workspace-thermoform-result',
];
for (const id of stepIds) assert.ok(html.includes(`id="${id}"`), `Missing workflow step ${id}`);

const requiredHtmlPhrases = [
  'Anchura de la franja entre el contorno de la malla y la pared exterior. Aumentarla separa más la figura del borde sin cambiar el tamaño ni la altura de la malla.',
  'Define la altura total del relieve desde la base hasta la parte superior de la malla. Auméntala para un molde más profundo.',
  'Añade una anilla cerrada para colgar o unir la pieza.',
  'Une las dos caras del molde y permite abrirlas y cerrarlas.',
  'Exporta el proyecto completo con las cuatro placas, piezas, matrices, herrajes y perfiles reales del laminador.',
  'Selecciona la dirección en la que se separará el molde de la pieza. Automático compara los seis sentidos y recomienda uno.',
  'Vuelve a construir la pieza con la posición y las medidas actuales de los herrajes.',
  'Centra de nuevo la pieza completa dentro del visor 3D.',
];
for (const phrase of requiredHtmlPhrases) assert.ok(html.includes(phrase), `Missing inline help: ${phrase}`);

const requiredDynamicPhrases = [
  'Activa para incluir esta región en la pieza; desactiva para excluirla del molde y de la impresión.',
  'Marca varias regiones y pulsa Fusionar seleccionadas para tratarlas como una sola.',
  'Cambia el nombre usado para identificar esta zona en el proyecto.',
  'Selecciona el canal o color que se utilizará para imprimir esta región.',
  'Define la altura física de esta región. Si la cambias manualmente, deja de seguir el valor automático.',
  'Selecciona el perfil de material real asignado a este canal en el laminador.',
];
for (const phrase of requiredDynamicPhrases) assert.ok(workspace.includes(phrase), `Missing dynamic field help: ${phrase}`);
assert.ok(controller.includes("this._help(helpKey"), 'dynamic hardware controls must display helper text');
assert.ok(controller.includes("'tf.e.bisagra-medida-ayuda'"), 'hinge pin control must have its helper');

for (const className of ['.thermoform-field-help-inline', '.tf-acc-field .tf-acc-help', '.thermoform-accessory-choice', '.thermoform-inline-action']) {
  assert.ok(css.includes(className), `Missing inline help styling: ${className}`);
}

const tail = i18n.slice(i18n.lastIndexOf('/* PCP 2.0.473 — ayuda en línea'));
const allInlineHelpPhrases = [...html.matchAll(/<small\b(?=[^>]*class="[^"]*thermoform-field-help-inline[^"]*")(?=[^>]*data-ml="([^"]+)")[^>]*>/g)].map((match) => match[1]);
assert.equal(allInlineHelpPhrases.length, inlineCount, 'every inline help block must have a translatable source phrase');
for (const phrase of allInlineHelpPhrases) {
  const marker = `${JSON.stringify(phrase)}:`;
  const keyIndex = i18n.indexOf(marker);
  assert.ok(keyIndex >= 0, `Missing translated inline help: ${phrase}`);
  const arrayStart = i18n.indexOf('[', keyIndex + marker.length - 1);
  const arrayEnd = i18n.indexOf(']', arrayStart);
  assert.ok(arrayStart >= 0 && arrayEnd > arrayStart, `Malformed inline help translation: ${phrase}`);
  const values = JSON.parse(i18n.slice(arrayStart, arrayEnd + 1));
  assert.equal(values.length, 7, `Expected seven language translations for inline help: ${phrase}`);
  assert.ok(values.every((value) => typeof value === 'string' && value.trim()), `Blank inline help translation: ${phrase}`);
}
for (const phrase of [...requiredHtmlPhrases, ...requiredDynamicPhrases, 'Diámetro del pasador de la bisagra. Un pasador más grueso necesita un barril y una zona de apoyo mayores.', 'Vista que se muestra']) {
  const marker = `${JSON.stringify(phrase)}:`;
  const keyIndex = tail.indexOf(marker);
  assert.ok(keyIndex >= 0, `Missing translation entry: ${phrase}`);
  const arrayStart = tail.indexOf('[', keyIndex + marker.length - 1);
  const arrayEnd = tail.indexOf(']', arrayStart);
  assert.ok(arrayStart >= 0 && arrayEnd > arrayStart, `Malformed translation array: ${phrase}`);
  const values = JSON.parse(tail.slice(arrayStart, arrayEnd + 1));
  assert.equal(values.length, 7, `Expected seven language translations: ${phrase}`);
  assert.ok(values.every((value) => typeof value === 'string' && value.trim()), `Blank translation: ${phrase}`);
}

console.log(`PASS PCP 2.0.493 · ${inlineCount} inline help blocks, four steps, dynamic accessory controls and seven-language translations`);

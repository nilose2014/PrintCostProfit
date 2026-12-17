'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..');
const read = p => fs.readFileSync(path.join(root, p), 'utf8');
const facil = read('moldlab-workspace/termoformado/facil/facil.js');
const visor = read('moldlab-core/src/viewer/thermoform-viewer.mjs');
const html = read('moldlab-workspace/index.html');
const map = read('moldlab-workspace/editor/idioma-map.js');
const dict = read('js/traducciones.js');
const packageJson = JSON.parse(read('package.json'));
const page = facil.slice(facil.indexOf('  _paso5() {'));

assert.equal(read('VERSION').trim(), '2.0.361');
assert.equal(read('BUILD_ID').trim(), '2.0.361');
assert.equal(packageJson.version, '2.0.361');
assert.equal(JSON.parse(read('package-lock.json')).version, '2.0.317');

// Final screen: the visible copy is reworded and all actions remain connected to existing functionality.
for (const key of [
  'tf.w.delivery.kicker','tf.w.delivery.title','tf.w.delivery.description','tf.w.delivery.contents',
  'tf.w.delivery.sheet','tf.w.delivery.moulds','tf.w.delivery.fixings','tf.w.delivery.guide',
  'tf.w.delivery.download','tf.w.delivery.save','tf.w.delivery.review','tf.w.delivery.advanced'
]) assert.ok(page.includes(key), `Missing delivery translation key ${key}`);
assert.ok(page.includes("click: () => t.exportar('todo')"), 'Complete package button must call the existing exporter');
assert.ok(page.includes('click: () => t.guardado.guardar()'), 'Save action must keep the existing project save handler');
assert.ok(page.includes('click: () => this.ir(1)'), 'Review action must return to the design flow');
assert.ok(page.includes('click: () => this.cerrar()'), 'Advanced workspace action must open the complete workspace');
assert.ok(html.includes('pcp-assembly-tour') && html.includes('tf.moldlab.cycle.title'), 'Final assembly tour must remain mounted');

// The final tour is a distinct exploded assembly inspection sequence, not a heat/form/cool simulation.
for (const phrase of [
  'Recorrido de inspección propio de PCP MoldLab',
  '01 · Estaciones de piezas','02 · Alineación vertical','03 · Control de holgura',
  '04 · Inspección de la pieza','05 · Presentación final',
  'Primero sube fuera de la huella de la hembra'
]) assert.ok(visor.includes(phrase), `Missing PCP inspection sequence element: ${phrase}`);
assert.ok(visor.includes('const elevarLateral = tramo(k, 0.12, 0.27)'));
assert.ok(visor.includes('const deslizar = tramo(k, 0.27, 0.43)'));
assert.ok(visor.includes('const bajarControl = tramo(k, 0.43, 0.52)'));
assert.ok(visor.includes('const elevarControl = tramo(k, 0.52, 0.62)'));
assert.ok(visor.includes('const volverLateral = tramo(k, 0.62, 0.79)'));
assert.ok(visor.includes('const bajarLateral = tramo(k, 0.79, 0.90)'));
assert.ok(visor.includes('this.macho.rotation.set(0, 0, 0)'), 'Upper mould must not flip during the path');
assert.ok(visor.includes('this._calor(0);') && visor.includes('return;'), 'The assembly path must bypass thermal deformation');
assert.ok(!visor.includes('01 · Alinear soporte') && !visor.includes('02 · Activar calor'), 'Old heat forming phase names remain in the active animation list');

// Spanish fallbacks and seven translations per new label/help string.
const required = [
  'ENTREGA DE FABRICACIÓN','Preparación de fabricación completada',
  'Los elementos del molde están organizados. Comprueba el contenido y descarga el paquete para continuar en tu laminador.',
  'Listo para exportar','Comprobando el conjunto…','Contenido del paquete','4 BLOQUES',
  'Lámina de trabajo','Zonas y asignación de colores','Matrices de trabajo','Conjunto superior e inferior',
  'Fijaciones y guías','Elementos de unión y alineación','Ficha de fabricación','Resumen e indicaciones de proceso',
  'Paquete listo para el laminador','Reúne las piezas y la documentación del proyecto en una sola descarga.',
  'Descargar paquete completo','Prepara y descarga los archivos de fabricación y la documentación.',
  'Guardar trabajo','Conserva el diseño y sus parámetros para retomarlos más adelante.',
  'Volver al diseño','Regresa al primer paso para revisar el dibujo y sus zonas.',
  'Abrir estudio avanzado','Continúa con todas las herramientas y parámetros de MoldLab.',
  'Estudio de montaje PCP',
  'La pieza conserva su orientación mientras cada útil ocupa una estación independiente.',
  '01 · Estaciones de piezas','02 · Alineación vertical','03 · Control de holgura',
  '04 · Inspección de la pieza','05 · Presentación final',
  'Reproducir el estudio de montaje PCP',
  'Ver la pieza en su orientación natural y las matrices separadas durante la alineación y la inspección.'
];
for (const phrase of required) {
  const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp("'" + escaped + "'\\s*:\\s*\\[([^\\]]*)\\]", 'g');
  const matches = [...dict.matchAll(re)];
  assert.ok(matches.length, `No dictionary entry for: ${phrase}`);
  const hasSeven = matches.some(m => (m[1].match(/'(?:\\.|[^'\\])*'/g) || []).length === 7);
  assert.ok(hasSeven, `Entry must include seven translations: ${phrase}`);
  assert.ok(map.includes(phrase), `Spanish fallback missing: ${phrase}`);
}

// New translation block keys must not be duplicated.
const marker = '/* v2.0.152 — etapas del nuevo recorrido geométrico en ocho idiomas. */';
const at = dict.indexOf(marker);
assert.ok(at >= 0, 'Missing v2.0.317 translation block');
const keys = [...dict.slice(at).matchAll(/^\s*'((?:\\.|[^'])*)'\s*:\s*\[/gm)].map(m => m[1]);
assert.equal(new Set(keys).size, keys.length, 'Duplicate translation key in v2.0.317 block');
console.log(`PASS: v2.0.317 final delivery design, reworded actions, upright collision-safe PCP assembly tour and ${required.length} translated strings.`);

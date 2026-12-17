const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const base = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(base, 'moldlab-workspace/index.html'), 'utf8');
const env = fs.readFileSync(path.join(base, 'moldlab-workspace/termoformado/entorno.js'), 'utf8');
const facil = fs.readFileSync(path.join(base, 'moldlab-workspace/termoformado/facil/facil.js'), 'utf8');
const visor = fs.readFileSync(path.join(base, 'moldlab-core/src/viewer/thermoform-viewer.mjs'), 'utf8');
const parent = fs.readFileSync(path.join(base, 'Print_Cost_Profit.html'), 'utf8');
const fallback = fs.readFileSync(path.join(base, 'moldlab-workspace/editor/idioma-map.js'), 'utf8');
const translations = fs.readFileSync(path.join(base, 'js/traducciones.js'), 'utf8');
const must = (condition, message) => assert.ok(condition, message);
const rootStart = html.indexOf('<section id="entorno-termoformado"');
const headerEnd = html.indexOf('</header>', rootStart);
const tabsAt = html.indexOf('<nav class="pcp-mold-workflow-tabs"', rootStart);
const bodyAt = html.indexOf('<div class="tf-cuerpo">', rootStart);
const bodyEnd = html.indexOf('</div>', html.indexOf('<aside class="tf-facil"', bodyAt));
const footerAt = html.indexOf('<footer class="pcp-mold-workflow-footer"', bodyAt);
must(headerEnd > 0 && tabsAt > headerEnd && tabsAt < bodyAt, 'Las pestañas deben ser hermanas de tf-cuerpo, justo después de la barra');
must(footerAt > bodyAt, 'La barra inferior debe estar fuera del área desplazable');
for (const stage of ['design','volume','sheet','reverse','moulds']) must(html.includes(`data-pcp-workflow-stage="${stage}"`), `Falta etapa ${stage}`);
for (const id of ['pcpMoldWorkflowTabs','pcpMoldWorkflowFooter','pcpMoldWorkflowBack','pcpMoldWorkflowNext','pcpMoldWorkflowProgress']) must(html.includes(`id="${id}"`), `Falta ${id}`);
must(env.includes('_etapasNavegacion()') && env.includes('_moverEtapaNavegacion(direccion)'), 'Falta lógica de navegación guiada/completa');
must(env.includes("$('pcpMoldWorkflowBack')?.addEventListener") && env.includes("$('pcpMoldWorkflowNext')?.addEventListener"), 'Faltan listeners de atrás y continuar');
must(facil.includes('this.t._actualizarNavegacion?.()'), 'El modo guiado no sincroniza la navegación');
must(!facil.includes('const acciones = this._pie();'), 'El pie antiguo sigue dentro del scroll');
must(fallback.includes("FALLBACK['tf.moldlab.cycle.title']"), 'Faltan frases de ciclo PCP');
for (const key of ['tf.moldlab.cycle.center','tf.moldlab.cycle.align','tf.moldlab.cycle.fit','tf.moldlab.cycle.release','tf.moldlab.cycle.present']) must(fallback.includes(`FALLBACK['${key}']`), `Falta fallback ${key}`);
for (const phrase of ['01 · Vista desglosada','02 · Alinear componentes','03 · Verificar encaje','04 · Liberar la pieza','05 · Presentar el conjunto']) must(translations.includes(phrase), `Falta traducción central ${phrase}`);
must(visor.includes('Recorrido visual propio de PCP MoldLab') && visor.includes('vista explotada'), 'La animación final debe usar el recorrido de montaje original de PCP MoldLab');
must(visor.includes('this.grupoForma.visible = true') && visor.includes('this.macho.position.copy(posicionMacho)') && visor.includes('machoLateralAlto'), 'Falta la nueva secuencia con elevación previa, alineación y holgura segura');
must(!visor.includes('el macho baja, prensa'), 'La animación anterior de punzón descendente permanece');
must(html.includes('tf-cycle-heading') && html.includes('tf.moldlab.cycle.release'), 'Faltan título y cinco etiquetas del ciclo');
must(html.includes('grid-template-columns:repeat(5,minmax(0,1fr))!important'), 'Las cinco fases de la simulación no tienen espacio suficiente');
must(html.includes('tf.w.nav.back') && translations.includes('Atrás'), 'Falta el texto traducible Atrás');
must(html.includes('aria-label="Áreas del proyecto"') && fallback.includes("FALLBACK['tf.w.nav.aria']"), 'La navegación carece de nombre accesible');
function hasSevenLanguageArray(phrase) {
  const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp("'" + escaped + "'\\s*:\\s*\\[([^\\]]*)\\]", 'g');
  return [...translations.matchAll(re)].some(m => (m[1].match(/'(?:\\.|[^'\\])*'/g) || []).length === 7);
}
for (const phrase of ['Origen del diseño','Relieve y anclajes','Material y lámina','Segunda cara','Matriz y desmoldeo','Recorrido técnico del conjunto','05 · Presentar el conjunto']) {
  must(hasSevenLanguageArray(phrase), `Faltan idiomas en ${phrase}`);
}

must(html.includes('grid-template-columns:repeat(var(--tf-workflow-count,5),minmax(0,1fr))'), 'Las pestañas no se adaptan al número de etapas');
must(env.includes("root.style.setProperty('--tf-workflow-count', String(etapas.length))"), 'No se actualiza el número de pestañas visibles');
must(html.includes('pcp-mold-workflow-footer{position:relative!important') && html.includes('flex:0 0 auto!important'), 'El pie no está fijo en el flujo flex');
must(parent.includes('getBoundingClientRect().top') && parent.includes('requestAnimationFrame(()=>{resizePending=false;sizeThermoform();})'), 'El iframe no usa altura dinámica diferida');
must(rootStart < tabsAt && tabsAt < bodyAt, 'El navegador de etapas no está dentro de la pantalla de termoformado');
console.log('PASS: pestañas dentro de MoldLab, atrás/continuar, contenido desplazable, cinco fases legibles y ciclo PCP propio.');

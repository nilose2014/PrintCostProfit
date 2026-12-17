import * as THREE from 'three';
import { SVGLoader } from 'three/addons/loaders/SVGLoader.js';
import { STLExporter } from 'three/addons/exporters/STLExporter.js';
import { exportThreeScene3mf, exportThreeSceneObj } from '../moldlab-core/src/export/three-scene-export.mjs?build=2.1.0';
import { EditorDiseno2D } from '../moldlab-core/src/editor/design-editor-controller.mjs?build=2.1.0';
import { DESIGN_EDITOR_SHELL_PHRASES } from '../moldlab-core/src/editor/design-editor-shell.mjs?build=2.1.0';
import { buildTranslationIndex, lookupTranslationValues } from './translation-matching.mjs?build=2.1.0';
import { FRASES_GENERADOR } from '../moldlab-core/src/editor/pattern-generator-ui.mjs?build=2.1.0';
import { createThermoformWorkspace, THERMOFORM_WORKSPACE_PHRASES } from './thermoform-workspace.mjs?build=2.1.0';
import { createMoldStudioWorkspace, MOLD_STUDIO_WORKSPACE_PHRASES } from './mold-studio-workspace.mjs?build=2.1.0';
import { FOLDABLE_WORKSPACE_PHRASES } from './foldable-workspace.mjs?build=2.1.0';
import { createModelingStudio, MODELING_STUDIO_PHRASES } from './modeling-studio.mjs?build=2.1.0';

const $ = (id) => document.getElementById(id);
const langIndex = { en: 0, fr: 1, de: 2, it: 3, pl: 4, ar: 5, 'zh-CN': 6 };
const phraseList = [
  'Taller digital de fabricación','MoldLab Core activo','Volver a PCP','ENTORNO PROPIO · MOTOR GEOMÉTRICO MOLDLAB',
  'Espacio de trabajo MoldLab','El nuevo entorno está construido sobre MoldLab Core. Las herramientas se habilitan aquí conforme cada flujo queda migrado y validado.',
  'HERRAMIENTAS','Taller de diseño y fabricación','Motor propio','DISPONIBLE','Diseño 2D',
  'Crea tus llaveros, marcapáginas, tarjetas, placas personalizadas y muchos más productos con plantillas prediseñadas o diseña los tuyos desde cero.','Abrir editor','EN MIGRACIÓN','EN CONSTRUCCIÓN','En construcción',
  'Termoformado','Crea una pieza desde una imagen, configura alturas físicas y genera las matrices con MoldLab Core.',
  'Estudio de moldes','Diseño y fabricación de moldes con MoldLab Core.',
  'Diseños plegables','Estamos rediseñando esta herramienta para mejorar la estabilidad, los cierres y los mecanismos antes de volver a habilitarla.',
  'Todavía no disponible','Las herramientas marcadas como en migración no cargan código del entorno anterior desde este Workspace.',
  'Volver al espacio','Editor de diseño 2D','Geometría y documento gestionados por MoldLab Core',
  'Resultado vectorial','SVG generado por MoldLab Core','Descargar SVG','Volver al editor','VISTA PREVIA',
  'Aquí aparecerá la vista previa del diseño.','GENERADO','Tu SVG está listo','← Volver al espacio','Vista previa del diseño SVG','MoldLab · Espacio de trabajo',
  'El diseño vectorial se ha generado con MoldLab Core. Puedes descargarlo en formatos 2D o convertirlo en una pieza 3D con el grosor configurado.','Exportar para fabricación','Exportar modelo 3D STL','Exportar proyecto 3MF','Exportar modelo OBJ y materiales MTL','No hay geometría vectorial para exportar.','Preparando el modelo 3D desde el diseño 2D…','El diseño 2D se ha convertido en geometría 3D.','No se pudo convertir el diseño 2D en una pieza 3D.','Descarga de OBJ y MTL preparada.','No se pudo preparar la exportación OBJ.',
  'Elementos','Tamaño del diseño','Descargar archivo SVG','MoldLab Core · Motor geométrico propio',
  'Herramientas del diseño','Cuadrado','Círculo','Óvalo','Corazón','Estrella','Hexágono','Escudo','Triángulo','Pentágono','Rombo','Texto',
  'Texto: letras y números (una línea). Escribe en el panel de la derecha','Deshacer','Deshacer (Ctrl+Z)',
  'Rehacer','Rehacer (Ctrl+Y)','Duplicar','Duplicar lo elegido (Ctrl+D)','Borrar','Borrar lo elegido (Supr)',
  'Traer adelante','Traer adelante: queda encima de lo demás','Enviar atrás','Enviar atrás: queda debajo de lo demás',
  'Diseño: clic para elegir, arrastra para mover; agarraderas para estirar y girar','Opciones del diseño',
  'Agrega formas y texto con los botones de la izquierda.','Mismo color = misma altura','Cargar diseño de ejemplo PCP',
  'Elegido','Color','Más opciones','Colores del diseño','Volver sin pasar el diseño','← Volver',
  'Ejemplos de diseño','Etiqueta técnica','Ficha hexagonal','Marcador ovalado','Panel de control','Molde de bombones','Caja con compartimentos','Placa para fotografía','Panel con botones','Molde de monedas','Bandeja de piezas','Cargar ejemplo','Borrar todo','Borra todos los elementos del diseño; se puede deshacer.','¿Seguro que quieres borrar todos los elementos? Puedes deshacerlo con Ctrl+Z.','Se han eliminado todos los elementos.','Altura / grosor de pieza (mm)','Se utilizará como altura inicial del relieve al pasar el diseño a Termoformado; podrás ajustarla después.','El grosor de la pieza debe estar entre 0,4 y 60 mm.','Altura / grosor de pieza',
  'Pasa el diseño al Paso 2 (Pieza final): ahí eliges la altura de cada color','Siguiente →',
  'Lo que dice el texto (una línea)','Otro color','Tu diseño está vacío','No se pudo cargar la fuente de las letras.',
  'El diseño no tiene nada que imprimir.','Alto letras (mm)','Alto de la mayúscula','Entre letras (mm)',
  'Espacio de más entre letras (puede ser negativo)','Ancho (mm)','Vacío = el natural; con un número, el texto se estira a lo ancho',
  'Giro (°)','Alto (mm)','Esquinas (mm)','Radio de las esquinas redondeadas','Puntas','Interior (0–1)',
  'Qué tan gordas son las puntas','Lados','Coordenadas: X {x} mm · Y {y} mm','Tu diseño','Área de trabajo (mm)','Ancho','Alto','Sin selección','Objetos seleccionados: {n}',
  'Mayús+clic selecciona varios objetos. Botón derecho o Espacio + arrastrar desplaza la vista; rueda para acercar.','Alinear objetos','Izquierda','Centro horizontal','Derecha','Arriba','Centro vertical','Abajo','Distribuir ↔','Distribuir ↕','Centrar en el área de trabajo','Malla','Ajustar','Ajustar vista','Vista y malla','Borde izquierdo','Borde derecho','Borde superior','Borde inferior','Centrar X','Centrar Y','Girar 90°','Alejar','Acercar','Paso de malla',
  'Diseño con {n} colores.','El modo sencillo admite hasta {max} colores (ahora hay {n}).',
  'Cuadrado: se agrega al centro; luego se mueve, estira y gira con las agarraderas',
  'Círculo: se agrega al centro; luego se mueve, estira y gira con las agarraderas',
  'Óvalo: se agrega al centro; luego se mueve, estira y gira con las agarraderas',
  'Corazón: se agrega al centro; luego se mueve, estira y gira con las agarraderas',
  'Estrella: se agrega al centro; luego se mueve, estira y gira con las agarraderas',
  'Hexágono: se agrega al centro; luego se mueve, estira y gira con las agarraderas',
  'Escudo: se agrega al centro; luego se mueve, estira y gira con las agarraderas',
  ...THERMOFORM_WORKSPACE_PHRASES,
  ...MOLD_STUDIO_WORKSPACE_PHRASES,
  ...FOLDABLE_WORKSPACE_PHRASES,
  ...MODELING_STUDIO_PHRASES,
  ...FRASES_GENERADOR,
  ...DESIGN_EDITOR_SHELL_PHRASES,
  "Asiento liberado",
  "Giro de bloqueo de los tubos",
  "Apertura del asa",
  "El motor geométrico Manifold todavía no está inicializado. Vuelve a abrir Diseños plegables.",
  "Las probetas de la base solo están disponibles para el modelo Apilado.",
  "El conjunto supera el límite de 500 informes.",
  "Haz clic en el control para acercar la zona del herraje; arrástralo para moverlo.",
  "Restablecer la vista completa de la pieza.",
  "Activa para incluir esta región en la pieza; desactiva para excluirla del molde y de la impresión.",
  "Marca varias regiones y pulsa Fusionar seleccionadas para tratarlas como una sola.",
  "Cambia el nombre usado para identificar esta zona en el proyecto.",
  "Selecciona el canal o color que se utilizará para imprimir esta región.",
  "Define la altura física de esta región. Si la cambias manualmente, deja de seguir el valor automático.",
  "No se recibió el perfil de cama de PCP.",
  "El proyecto requiere {required} canales de filamento, pero {slicer} solo tiene {available} perfiles seleccionados.",
  "Filamento del canal {channel}",
  "Selecciona una máquina",
  "Selecciona un proceso y un perfil de filamento para cada canal.",
  "Incidencia de fabricación no clasificada",
  "Pieza posterior",
  "No se han podido terminar las matrices.",
  "No se recibió el detalle del validador; consulta la consola de diagnóstico.",
  "Trabajo guardado",
  "Plantilla de producto añadida. Edita sus piezas o importa una imagen.",
  "Imagen convertida en {n} capas editables de color.",
  "Selecciona al menos dos objetos cerrados para la operación.",
  "Operación vectorial completada: {n} contornos generados.",
  "No se pudo completar la operación vectorial.",
  "Selecciona al menos un objeto con contorno cerrado.",
  "El desfase debe estar entre 0,001 y 100 mm.",
  "Desfase aplicado a {n} objetos.",
  "No se pudo aplicar el desfase al contorno.",
  "Selecciona al menos un objeto para espejar.",
  "Espejo aplicado a {n} objetos.",
  "No se pudo espejar la selección.",
  "Selecciona al menos un objeto para generar una matriz de copias.",
  "Matriz creada: {n} copias añadidas.",
  "Selecciona al menos un objeto para generar una matriz radial.",
  "Matriz radial creada: {n} copias añadidas.",
  "Selecciona al menos un objeto para simplificar.",
  "Contornos simplificados: {before} a {after} nodos.",
  "No se pudieron simplificar los contornos.",
];
let language = 'es';
let translations = {};
let translationIndex = new Map();
let editor = null;
let thermoformWorkspace = null;
let moldStudioWorkspace = null;
let modelingStudio = null;
let activeSvg = null;
let activeElements = [];
let activePieceThicknessMm = 2.4;
let activeObjectUrl = null;
let activeWorkspaceView = 'home';
const originalText = new WeakMap();
const originalAttributes = new WeakMap();

function normalise(value) { return String(value ?? '').replace(/\s+/g, ' ').trim(); }
function translate(value) {
  const key = normalise(value);
  if (!key || language === 'es') return key;
  if (key.startsWith('Color ')) {
    const base = translations.Color;
    if (Array.isArray(base)) return `${base[langIndex[language]] || base[0]} ${key.slice(6)}`;
  }
  if (key.startsWith('Tu diseño: ')) {
    const base = translations['Tu diseño'];
    if (Array.isArray(base)) return `${base[langIndex[language]] || base[0]}${key.slice('Tu diseño'.length)}`;
  }
  const completeColours = /^Diseño con (\d+) colores\.$/.exec(key);
  if (completeColours) return translateTemplate('Diseño con {n} colores.', { n: completeColours[1] });
  const limitedColours = /^El modo sencillo admite hasta (\d+) colores \(ahora hay (\d+)\)\.$/.exec(key);
  if (limitedColours) return translateTemplate('El modo sencillo admite hasta {max} colores (ahora hay {n}).', { max: limitedColours[1], n: limitedColours[2] });
  const foldableBedWarning = /^El diámetro desplegado estimado \(([\d.,]+) mm\) supera el ancho útil de cama \(([\d.,]+) mm\)\.$/.exec(key);
  if (foldableBedWarning) return translateTemplate('El diámetro desplegado estimado ({diameter} mm) supera el ancho útil de cama ({bed} mm).', { diameter: foldableBedWarning[1], bed: foldableBedWarning[2] });
  const foldableRangeWarning = /^El campo (.+) debe estar entre ([\d.,]+) y ([\d.,]+)(?: ([^.]*)?)?\.$/.exec(key);
  if (foldableRangeWarning) return translateTemplate('El campo {field} debe estar entre {min} y {max}{unit}.', { field: foldableRangeWarning[1], min: foldableRangeWarning[2], max: foldableRangeWarning[3], unit: foldableRangeWarning[4] ? ` ${foldableRangeWarning[4]}` : '' });
  const foldablePartTooLarge = /^(.+): La pieza supera el ancho de cama\.$/.exec(key);
  if (foldablePartTooLarge) return translateTemplate('{part}: La pieza supera el ancho de cama.', { part: translate(foldablePartTooLarge[1]) });
  const foldablePartNeedsPlate = /^(.+): No queda espacio en esta cama; exporta la pieza en una placa aparte\.$/.exec(key);
  if (foldablePartNeedsPlate) return translateTemplate('{part}: No queda espacio en esta cama; exporta la pieza en una placa aparte.', { part: translate(foldablePartNeedsPlate[1]) });
  const values = lookupTranslationValues(translations, translationIndex, key);
  return Array.isArray(values) ? (values[langIndex[language]] || values[0] || key) : key;
}
function translateNode(node) {
  const current = String(node.nodeValue ?? '');
  const previous = originalText.get(node);
  const source = previous && current !== previous.rendered ? current : previous?.source ?? current;
  const rendered = translate(source);
  originalText.set(node, { source, rendered });
  if (node.nodeValue !== rendered) node.nodeValue = rendered;
}
function translateElement(element) {
  for (const attr of ['title', 'aria-label', 'placeholder', 'alt']) {
    const current = element.getAttribute(attr);
    if (current == null) continue;
    let state = originalAttributes.get(element);
    if (!state) { state = {}; originalAttributes.set(element, state); }
    const source = state[attr] && current === state[`${attr}Rendered`] ? state[attr] : current;
    const rendered = translate(source);
    state[attr] = source;
    state[`${attr}Rendered`] = rendered;
    if (current !== rendered) element.setAttribute(attr, rendered);
  }
}
function translateTree(root = document.body) {
  if (!root) return;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const node = walker.currentNode;
    if (node.parentElement?.closest('script,style,textarea,input,pre,code')) continue;
    translateNode(node);
  }
  if (root.nodeType === Node.ELEMENT_NODE) translateElement(root);
  root.querySelectorAll?.('[title],[aria-label],[placeholder]').forEach(translateElement);
}
function applyState(state = {}) {
  if (typeof state.language === 'string') language = state.language;
  if (state.translations && typeof state.translations === 'object') {
    translations = { ...translations, ...state.translations };
    translationIndex = buildTranslationIndex(translations);
  }
  if (state.theme === 'light' || state.theme === 'dark') {
    document.documentElement.dataset.theme = state.theme;
    document.body.dataset.theme = state.theme;
  }
  document.documentElement.lang = language;
  document.title = translate('MoldLab · Espacio de trabajo');
  document.documentElement.dir = language === 'ar' ? 'rtl' : 'ltr';
  translateTree();
  if (editor?.visible) requestAnimationFrame(() => editor.pintar());
}
function sendParent(message) {
  if (window.parent && window.parent !== window) window.parent.postMessage(message, '*');
}
function requestParentState() {
  const markupPhrases = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const node = walker.currentNode;
    if (node.parentElement?.closest('script,style,textarea,input,pre,code')) continue;
    const phrase = normalise(node.nodeValue);
    if (phrase) markupPhrases.push(phrase);
  }
  for (const element of document.querySelectorAll('*')) {
    for (const attr of ['title', 'aria-label', 'placeholder', 'alt', 'data-ml']) {
      const phrase = normalise(element.getAttribute(attr));
      if (phrase) markupPhrases.push(phrase);
    }
  }
  const phrases = [...new Set([...phraseList, ...markupPhrases])];
  sendParent({ type: 'pcp-thermoform-request', phrases });
}
function setStatus(message, kind = 'info') {
  const status = $('design-status');
  if (!status) return;
  status.textContent = translate(message);
  status.dataset.kind = kind;
}
function showView(name) {
  // Diseños plegables está temporalmente desactivado desde la interfaz principal.
  // Mantener su módulo y sus traducciones no debe permitir abrir la vista por una llamada antigua.
  if (name === 'foldable') name = 'home';
  const previousView = activeWorkspaceView;
  document.querySelector('.workspace-main')?.classList.toggle('workspace-main-design', name === 'design');
  $('workspace-home').hidden = name !== 'home';
  $('workspace-design').hidden = name !== 'design';
  $('workspace-result').hidden = name !== 'result';
  $('workspace-thermoform').hidden = name !== 'thermoform';
  $('workspace-thermoform-machine').hidden = name !== 'thermoform-machine';
  $('workspace-thermoform-hardware').hidden = name !== 'thermoform-hardware';
  $('workspace-thermoform-result').hidden = name !== 'thermoform-result';
  $('workspace-mold-studio').hidden = name !== 'mold-studio';
  $('workspace-foldable').hidden = name !== 'foldable';
  $('workspace-modeling').hidden = name !== 'modeling';
  const thermoformStepViews = new Set(['thermoform', 'thermoform-machine', 'thermoform-hardware', 'thermoform-result']);
  const stepIndex = new Map([['thermoform', 0], ['thermoform-machine', 1], ['thermoform-hardware', 2], ['thermoform-result', 3]]);
  if (thermoformStepViews.has(name)) {
    const step = document.getElementById(`workspace-${name}`);
    if (step) {
      const previousIndex = stepIndex.get(previousView);
      const nextIndex = stepIndex.get(name);
      const directionClass = Number.isInteger(previousIndex) && Number.isInteger(nextIndex) && previousIndex !== nextIndex
        ? (nextIndex > previousIndex ? 'thermoform-step-entering-forward' : 'thermoform-step-entering-backward')
        : '';
      step.classList.remove('thermoform-step-entering', 'thermoform-step-entering-forward', 'thermoform-step-entering-backward');
      requestAnimationFrame(() => {
        step.classList.add('thermoform-step-entering');
        if (directionClass) step.classList.add(directionClass);
        const finishAnimation = (event) => {
          if (event.target !== step) return;
          step.classList.remove('thermoform-step-entering', 'thermoform-step-entering-forward', 'thermoform-step-entering-backward');
        };
        step.addEventListener('animationend', finishAnimation, { once: true });
      });
    }
  }
  activeWorkspaceView = name;
  if (name === 'design' && editor?.visible) requestAnimationFrame(() => editor.pintar());
  if (name === 'thermoform-result') requestAnimationFrame(() => document.getElementById('thermoform-viewer')?.dispatchEvent(new Event('resize')));
  if (name === 'thermoform-machine') requestAnimationFrame(() => document.getElementById('thermoform-machine-generate')?.focus({ preventScroll: true }));
  if (name === 'modeling') requestAnimationFrame(() => modelingStudio?.resize());
  if (name === 'home') requestAnimationFrame(() => { moldStudioWorkspace?.refreshSaved('moldlab-home-library-list'); thermoformWorkspace?.refreshSavedWorks('moldlab-home-thermoform-library-list'); });
}
function createNumberSlider(input) {
  const range = document.createElement('input');
  range.type = 'range';
  range.className = 'tf-d2-range';
  range.min = input.dataset.min ?? '0';
  range.max = input.dataset.max ?? '1000';
  range.step = input.dataset.paso ?? '0.5';
  range.value = input.value.replace(',', '.') || '0';
  range.setAttribute('aria-label', input.getAttribute('aria-label') || 'Slider');
  range.addEventListener('input', () => {
    input.value = range.value.replace('.', ',');
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  input.addEventListener('input', () => {
    const value = Number(input.value.replace(',', '.'));
    if (Number.isFinite(value)) range.value = String(Math.max(Number(range.min), Math.min(Number(range.max), value)));
  });
  input.insertAdjacentElement('afterend', range);
}
function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1800);
}
function setResultExportStatus(message, kind = 'info') {
  const node = $('result-export-status');
  if (!node) return;
  node.textContent = translate(message);
  node.dataset.kind = kind;
}
function buildDesignExtrusion(svgText, thicknessMm) {
  if (!svgText) throw new TypeError('No hay geometría vectorial para exportar.');
  const widthMatch = /viewBox=["']\s*[-+\d.]+[ ,]+[-+\d.]+[ ,]+([-+\d.]+)[ ,]+([-+\d.]+)/i.exec(svgText);
  const width = Number(widthMatch?.[1]) || Number(activeSvg?.ancho) || 0;
  const height = Number(widthMatch?.[2]) || Number(activeSvg?.alto) || 0;
  if (!(width > 0) || !(height > 0)) throw new RangeError('El tamaño del SVG no es válido.');
  const depth = Math.max(0.4, Math.min(60, Number(thicknessMm) || 2.4));
  const parsed = new SVGLoader().parse(svgText);
  const root = new THREE.Group();
  root.name = 'Diseño 2D extruido';
  let meshCount = 0;
  for (const [pathIndex, path] of parsed.paths.entries()) {
    const fill = String(path.userData?.style?.fill ?? '').trim().toLowerCase();
    if (fill === 'none' || path.userData?.style?.display === 'none' || path.userData?.style?.visibility === 'hidden') continue;
    const shapes = SVGLoader.createShapes(path);
    if (!shapes.length) continue;
    const material = new THREE.MeshStandardMaterial({
      color: path.color?.isColor ? path.color : new THREE.Color(fill && fill !== 'currentcolor' ? fill : '#808080'),
      metalness: 0.02, roughness: 0.68, side: THREE.DoubleSide,
    });
    for (const [shapeIndex, shape] of shapes.entries()) {
      const geometry = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, steps: 1, curveSegments: 16 });
      geometry.computeVertexNormals();
      const mesh = new THREE.Mesh(geometry, material.clone());
      mesh.name = `Elemento_${pathIndex + 1}_${shapeIndex + 1}`;
      root.add(mesh);
      meshCount += 1;
    }
  }
  if (!meshCount) throw new RangeError('No se encontraron contornos cerrados para extruir.');
  // SVG uses a top-left origin and downward-positive Y. Mirror Y so the
  // fabricated model retains the same orientation when viewed from above.
  root.scale.y = -1;
  root.position.set(-width / 2, height / 2, 0);
  root.updateMatrixWorld(true);
  return root;
}
function designExportRoot() {
  if (!activeSvg?.texto) throw new TypeError('No hay geometría vectorial para exportar.');
  return buildDesignExtrusion(activeSvg.texto, activePieceThicknessMm);
}
function exportDesignStl() {
  try {
    const root = designExportRoot();
    const data = new STLExporter().parse(root, { binary: true });
    downloadBlob(new Blob([data], { type: 'model/stl' }), `moldlab-diseno-${new Date().toISOString().slice(0, 10)}.stl`);
    setResultExportStatus('Exportación STL preparada.', 'success');
  } catch (error) {
    console.error('[MoldLab 2D] STL export failed', error);
    setResultExportStatus(error?.message || 'No se pudo convertir el diseño 2D en una pieza 3D.', 'error');
  }
}
function exportDesign3mf() {
  try {
    const root = designExportRoot();
    const bytes = exportThreeScene3mf(root, { title: 'MoldLab 2D printable design' });
    downloadBlob(new Blob([bytes], { type: 'application/vnd.ms-package.3dmanufacturing-3dmodel+xml' }), `moldlab-diseno-${new Date().toISOString().slice(0, 10)}.3mf`);
    setResultExportStatus('El diseño 2D se ha convertido en geometría 3D.', 'success');
  } catch (error) {
    console.error('[MoldLab 2D] 3MF export failed', error);
    setResultExportStatus(error?.message || 'No se pudo convertir el diseño 2D en una pieza 3D.', 'error');
  }
}
function exportDesignObj() {
  try {
    const root = designExportRoot();
    const base = `moldlab-diseno-${new Date().toISOString().slice(0, 10)}`;
    const exported = exportThreeSceneObj(root, { materialLibrary: `${base}.mtl` });
    downloadBlob(new Blob([exported.obj], { type: 'text/plain;charset=utf-8' }), `${base}.obj`);
    setTimeout(() => downloadBlob(new Blob([exported.mtl], { type: 'text/plain;charset=utf-8' }), `${base}.mtl`), 250);
    setResultExportStatus('Descarga de OBJ y MTL preparada.', 'success');
  } catch (error) {
    console.error('[MoldLab 2D] OBJ export failed', error);
    setResultExportStatus(error?.message || 'No se pudo preparar la exportación OBJ.', 'error');
  }
}
function downloadSvg() {
  if (!activeSvg?.texto) {
    setStatus('No hay ningún diseño preparado para exportar.', 'error');
    return;
  }
  const blob = new Blob([activeSvg.texto], { type: 'image/svg+xml;charset=utf-8' });
  downloadBlob(blob, `moldlab-diseno-${new Date().toISOString().slice(0, 10)}.svg`);
}
function showResult(svg, elements, thicknessMm = 2.4) {
  activeSvg = svg;
  activeElements = elements;
  activePieceThicknessMm = Math.min(60, Math.max(0.4, Number(thicknessMm) || 2.4));
  if (activeObjectUrl) URL.revokeObjectURL(activeObjectUrl);
  activeObjectUrl = URL.createObjectURL(new Blob([svg.texto], { type: 'image/svg+xml;charset=utf-8' }));
  const preview = $('result-preview');
  preview.replaceChildren();
  const image = new Image();
  image.alt = translate('Vista previa del diseño SVG');
  image.src = activeObjectUrl;
  preview.append(image);
  $('result-size').textContent = `${svg.ancho.toFixed(2)} × ${svg.alto.toFixed(2)} mm`;
  $('result-elements').textContent = String(svg.elementos);
  $('result-dimensions').textContent = `${svg.ancho.toFixed(2)} × ${svg.alto.toFixed(2)} mm`;
  $('result-thickness').textContent = `${activePieceThicknessMm.toFixed(1)} mm`;
  showView('result');
}
function translateTemplate(templateKey, values = {}) {
  const variants = translations[templateKey];
  const template = Array.isArray(variants) ? (variants[langIndex[language]] || variants[0]) : templateKey;
  return String(template).replace(/\{(\w+)\}/g, (_, key) => String(values[key] ?? ''));
}
function startDesign() {
  showView('design');
  if (!editor) {
    const host = {
      facil: { activo: false },
      fuente: null,
      avisar: (message, kind) => setStatus(message, kind),
      _marcarPasos: () => {},
      alSalirDelDiseno: () => { setStatus(''); showView('home'); },
      cargarDiseno: async (svg, elements, _targetView, thicknessMm = 2.4) => {
        if (!svg?.texto || !Array.isArray(elements) || !elements.length) return false;
        showResult(svg, elements, thicknessMm);
        setStatus('Exportación SVG preparada.', 'success');
        return true;
      }
    };
    editor = new EditorDiseno2D(host, {
      ponerDeslizador: createNumberSlider,
      translate: (key, values = {}) => {
        if (key === 'tf.d2.colours.limit') return `El modo sencillo admite hasta ${values.max} colores (ahora hay ${values.n}).`;
        if (key === 'tf.d2.colours.complete') return `Diseño con ${values.n} colores.`;
        if (values && Object.keys(values).length) return translateTemplate(key, values);
        return translate(key);
      }
    });
  }
  editor.abrir();
  requestAnimationFrame(() => editor?.pintar());
}

$('go-pcp').addEventListener('click', () => sendParent({ type: 'pcp-moldlab-go-home' }));
$('open-design').addEventListener('click', startDesign);
modelingStudio = createModelingStudio({ translate, showView, onBack: () => showView('home') });
$('open-modeling').addEventListener('click', () => modelingStudio?.open());
$('open-thermoform').addEventListener('click', () => thermoformWorkspace?.open());
moldStudioWorkspace = createMoldStudioWorkspace({ translate, showView, onBack: () => showView('home'), onCreateMouldFromImage: (file) => thermoformWorkspace?.openFromImageFile(file) });
requestAnimationFrame(() => { moldStudioWorkspace?.refreshSaved('moldlab-home-library-list'); thermoformWorkspace?.refreshSavedWorks('moldlab-home-thermoform-library-list'); });
$('open-mold-studio').addEventListener('click', () => moldStudioWorkspace?.open());
$('moldlab-home-library-refresh').addEventListener('click', () => { moldStudioWorkspace?.refreshSaved('moldlab-home-library-list'); thermoformWorkspace?.refreshSavedWorks('moldlab-home-thermoform-library-list'); });
thermoformWorkspace = createThermoformWorkspace({ translate, showView, onBack: () => showView('home') });
$('use-svg-thermoform').addEventListener('click', () => {
  if (!activeSvg?.texto) return;
  thermoformWorkspace?.openFromSvg(activeSvg, { width: activeSvg.ancho, height: activeSvg.alto, thicknessMm: activePieceThicknessMm });
});
$('design-back').addEventListener('click', () => { editor?.ocultar(); showView('home'); });
$('result-back-home').addEventListener('click', () => showView('home'));
$('edit-again').addEventListener('click', () => {
  showView('design');
  editor?.abrir(activeElements);
  requestAnimationFrame(() => editor?.pintar());
});
$('download-svg').addEventListener('click', downloadSvg);
$('download-svg-secondary').addEventListener('click', downloadSvg);
$('download-stl')?.addEventListener('click', exportDesignStl);
$('download-3mf')?.addEventListener('click', exportDesign3mf);
$('download-obj')?.addEventListener('click', exportDesignObj);
$('workspace-build').textContent = 'PCP 2.0.690';
window.addEventListener('message', (event) => {
  if (event.source !== window.parent) return;
  const data = event.data || {};
  if (data.type === 'pcp-thermoform-state') applyState(data);
});
const observer = new MutationObserver((mutations) => {
  for (const mutation of mutations) {
    if (mutation.type === 'characterData') translateNode(mutation.target);
    else for (const node of mutation.addedNodes) if (node.nodeType === Node.ELEMENT_NODE || node.nodeType === Node.TEXT_NODE) translateTree(node);
  }
});
observer.observe(document.body, { childList: true, subtree: true, characterData: true });
requestParentState();
setTimeout(requestParentState, 300);

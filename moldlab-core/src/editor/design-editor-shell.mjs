/**
 * MoldLab 2D editor presentation layer.
 *
 * This module deliberately owns only DOM construction and event routing.  The
 * geometry, document state and editing operations stay in DesignEditorController.
 * All visible controls are assembled with DOM APIs (never HTML interpolation),
 * so catalogue labels are treated as text and cannot become executable markup.
 */
const ELEMENTS = Object.freeze({
  cuadrado: ['rect', { x: 4, y: 5, width: 16, height: 14, rx: 3 }],
  circulo: ['circle', { cx: 12, cy: 12, r: 8 }],
  ovalo: ['ellipse', { cx: 12, cy: 12, rx: 9, ry: 6 }],
  corazon: ['path', { d: 'M12 20s-7-4.4-7-10a4 4 0 017-2.6A4 4 0 0119 10c0 5.6-7 10-7 10z' }],
  estrella: ['path', { d: 'M12 3l2.6 5.6 6 .6-4.5 4 1.3 6-5.4-3.1-5.4 3.1 1.3-6-4.5-4 6-.6z' }],
  hexagono: ['path', { d: 'M7.5 4h9l4.5 8-4.5 8h-9L3 12z' }],
  escudo: ['path', { d: 'M5 4h14v6c0 5-3.5 8.5-7 10-3.5-1.5-7-5-7-10z' }],
  triangulo: ['path', { d: 'M12 3 22 21H2z' }],
  pentagono: ['path', { d: 'm12 2 10 8-4 12H6L2 10z' }],
  rombo: ['path', { d: 'M12 2 22 12 12 22 2 12z' }],
  capsula: ['rect', { x: 2, y: 5, width: 20, height: 14, rx: 7 }],
  trapecio: ['path', { d: 'M6 4h12l4 16H2z' }],
  engranaje: ['path', { d: 'M10 2h4l1 3 3 1 3-1 2 4-2 2v3l2 2-2 4-3-1-3 1-1 3h-4l-1-3-3-1-3 1-2-4 2-2v-3L1 9l2-4 3 1 3-1zM12 8a4 4 0 100 8 4 4 0 000-8z' }],
  flecha: ['path', { d: 'M2 8h12V3l8 9-8 9v-5H2z' }],
  octogono: ['path', { d: 'M8 3h8l5 5v8l-5 5H8l-5-5V8z' }],
  paralelogramo: ['path', { d: 'M7 4h15l-5 16H2z' }],
  cruz: ['path', { d: 'M9 2h6v7h7v6h-7v7H9v-7H2V9h7z' }],
  dobleFlecha: ['path', { d: 'M2 12 8 5v4h8V5l6 7-6 7v-4H8v4z' }],
});

export const DESIGN_EDITOR_SHELL_PHRASES = Object.freeze([
  'Herramientas del diseño',
  'Formas básicas',
  'Polígonos',
  'Símbolos y decoración',
  'Otras formas',
  'Texto y edición',
  'Texto',
  'Deshacer (Ctrl+Z)',
  'Rehacer (Ctrl+Y)',
  'Duplicar lo elegido (Ctrl+D)',
  'Borrar lo elegido (Supr)',
  'Traer adelante',
  'Enviar atrás',
  'Borrar todo',
  'Borra todos los elementos del diseño; se puede deshacer.',
  'Diseño: clic para elegir, arrastra para mover; Mayús+clic selecciona varios; botón derecho o Espacio desplaza la vista',
  'Alejar',
  'Acercar',
  'Ajustar vista',
  'Malla',
  'Ajustar',
  'Paso de malla',
  'Vista y malla',
  'Agrega formas y texto con los botones de la izquierda.',
  'Mismo color = misma altura',
  'en el Paso 2.',
  'Opciones del diseño',
  'Diseño 2D',
  'Ejemplos de diseño',
  'Etiqueta técnica',
  'Ficha hexagonal',
  'Marcador ovalado',
  'Panel de control',
  'Molde de bombones',
  'Caja con compartimentos',
  'Placa para fotografía',
  'Panel con botones',
  'Molde de monedas',
  'Bandeja de piezas',
  'Cargar ejemplo',
  'Crear producto imprimible',
  'Marcapáginas',
  'Llavero redondo',
  'Llavero rectangular',
  'Placa para mascota',
  'Imán de nevera',
  'Posavasos',
  'Etiqueta para plantas',
  'Etiqueta de equipaje',
  'Placa para puerta',
  'Marco para foto',
  'Etiqueta para cables',
  'Ficha de inventario',
  'Tarjeta de visita',
  'Tarjeta de felicitación',
  'Placa para escribir un mensaje',
  'Placa para buzón',
  'Placa de escritorio',
  'Tarjeta regalo',
  'Placa de identificación',
  'Llavero corazón',
  'Llavero con inicial',
  'Medalla o premio',
  'Añadir plantilla',
  'La plantilla se añade al diseño; puedes mover, recolorear y modificar cada pieza.',
  'Añadir imagen',
  'Colores de la imagen',
  '2 colores',
  '3 colores',
  '4 colores',
  '5 colores',
  '6 colores',
  '8 colores',
  'Ancho de imagen (mm)',
  'Elegir imagen del equipo',
  'La imagen se convierte en capas vectoriales por color. Cada capa se puede seleccionar y editar; no se pega una foto plana.',
  'Área de trabajo (mm)',
  'Ancho',
  'Alto',
  'Altura / grosor de pieza (mm)',
  'Se utilizará como altura inicial del relieve al pasar el diseño a Termoformado; podrás ajustarla después.',
  'Sin selección',
  'Mayús+clic selecciona varios objetos. Botón derecho o Espacio + arrastrar desplaza la vista; rueda para acercar.',
  'Alinear objetos',
  'Izquierda',
  'Centro horizontal',
  'Derecha',
  'Arriba',
  'Centro vertical',
  'Abajo',
  'Distribuir ↔',
  'Distribuir ↕',
  'Girar 90°',
  'Borde izquierdo',
  'Borde derecho',
  'Borde superior',
  'Borde inferior',
  'Centrar X',
  'Centrar Y',
  'Centrar en el área de trabajo',
  'Operaciones vectoriales',
  'Selecciona dos o más objetos para combinar sus contornos sin rasterizar.',
  'Unir contornos',
  'Restar segundo',
  'Intersección',
  'Desfase del contorno (mm)',
  'Unión de esquinas',
  'Redondeada',
  'En inglete',
  'Biselada',
  'Expandir contorno',
  'Contraer contorno',
  'Espejo',
  'Espejo horizontal',
  'Espejo vertical',
  'Matriz 2D',
  'Columnas',
  'Filas',
  'Separación X (mm)',
  'Separación Y (mm)',
  'Crear matriz de copias',
  'Matriz radial',
  'Elementos totales',
  'Ángulo total (°)',
  'Crear matriz radial',
  'Tolerancia de simplificación (mm)',
  'Simplificar nodos',
  'Elegido',
  'Lo que dice el texto (una línea)',
  'Color',
  'Más opciones',
  'Colores del diseño',
  'Volver sin pasar el diseño',
  '← Volver',
  'Pasa el diseño al Paso 2 (Pieza final): ahí eliges la altura de cada color',
  'Siguiente →',
  'Alto letras (mm)',
  'Entre letras (mm)',
  'Giro (°)',
  'Alto de la mayúscula',
  'Espacio de más entre letras (puede ser negativo)',
  'Vacío = el natural; con un número, el texto se estira a lo ancho',
  'Giro en grados',
  'Esquinas (mm)',
  'Radio de las esquinas redondeadas',
  'Puntas',
  'Interior (0–1)',
  'Qué tan gordas son las puntas',
  'Lados',
  'Dientes',
  'Altura de diente (0–1)',
  'Ancho superior (0–1)',
]);

const EDITOR_CSS = `
#tf-diseno2d{grid-column:1/-1;display:grid;grid-template-columns:144px minmax(0,1fr) minmax(250px,280px);grid-template-rows:minmax(0,1fr);height:100%;min-height:0;min-width:0;overflow:hidden}
#tf-diseno2d[hidden]{display:none}
#entorno-termoformado[data-tf-diseno] #tf-2d,#entorno-termoformado[data-tf-diseno] #tf-vista,#entorno-termoformado[data-tf-diseno] #tf-panel,#entorno-termoformado[data-tf-diseno] #tf-facil{display:none!important}
.tf-d2-herr{box-sizing:border-box;min-height:0;min-width:0;padding:8px 7px;display:flex;flex-direction:column;gap:6px;background:var(--superficie);border-right:1px solid var(--borde);overflow-y:auto;overflow-x:hidden;overscroll-behavior:contain}
.tf-d2-toolgroup{flex:none;min-width:0;margin:0;padding:4px;border:1px solid var(--borde);border-radius:8px;background:color-mix(in srgb,var(--superficie) 94%,var(--vista))}
.tf-d2-toolgroup>summary{display:flex;align-items:center;justify-content:space-between;gap:4px;min-height:23px;padding:2px 3px;list-style:none;cursor:pointer;user-select:none;font-size:9px;font-weight:800;letter-spacing:.045em;text-transform:uppercase;color:var(--tinta-suave)}
.tf-d2-toolgroup>summary::-webkit-details-marker{display:none}
.tf-d2-toolgroup>summary::after{content:'＋';font-size:11px;opacity:.75}
.tf-d2-toolgroup[open]>summary::after{content:'−'}
.tf-d2-toolgrid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:4px;padding-top:4px}
.tf-d2-herr .tf-2d-herr{box-sizing:border-box;width:100%;height:34px;min-height:34px;padding:3px;display:grid;place-items:center;border:1px solid var(--borde);border-radius:6px;background:var(--fondo,#fff);color:var(--tinta);cursor:pointer}
.tf-d2-herr .tf-2d-herr svg{width:20px;height:20px;max-width:100%;max-height:100%}
.tf-d2-herr .tf-2d-herr:disabled{opacity:.35;cursor:default}
.tf-d2-herr .tf-d2-texto{grid-column:1/-1;height:30px;min-height:30px;font-size:12px;font-weight:700}.tf-d2-herr .tf-d2-clear-all{grid-column:1/-1;height:28px;min-height:28px;font-size:10px;font-weight:700;color:#9b2c2c}.tf-d2-herr .tf-d2-clear-all:disabled{opacity:.35}
.tf-d2-herr .tf-d2-sep{display:none}
.tf-d2-zona{position:relative;min-width:0;min-height:0;height:100%;background:var(--vista);overflow:hidden;cursor:default}
.tf-d2-zona.is-panning canvas{cursor:grabbing!important}
.tf-d2-vista{position:absolute;z-index:3;top:8px;left:8px;display:flex;align-items:center;gap:5px;flex-wrap:wrap;max-width:calc(100% - 16px);padding:5px 7px;border:1px solid var(--borde);border-radius:9px;background:color-mix(in srgb,var(--superficie) 94%,transparent);box-shadow:0 2px 8px #00000012}
.tf-d2-vista button,.tf-d2-vista select{font:inherit;font-size:11px;padding:4px 6px;border:1px solid var(--borde);border-radius:6px;background:var(--fondo,#fff);color:var(--tinta);cursor:pointer}
.tf-d2-vista label{display:flex;align-items:center;gap:4px;font-size:10px;white-space:nowrap}
.tf-d2-panel{box-sizing:border-box;min-width:0;min-height:0;height:100%;border-left:1px solid var(--borde);background:var(--superficie);overflow-y:auto;overflow-x:hidden;overscroll-behavior:contain;padding:10px 12px 12px;display:flex;flex-direction:column;gap:8px}
.tf-d2-panel h3{margin:0;font-size:14px}.tf-d2-panel .tf-d2-seccion{display:flex;flex-direction:column;gap:6px;border-top:1px solid var(--borde);padding-top:7px;min-width:0}
.tf-d2-panel .tf-d2-seccion>summary{display:flex;align-items:center;justify-content:space-between;gap:8px;min-height:24px;list-style:none;cursor:pointer;user-select:none;font-size:10px;font-weight:800;letter-spacing:.055em;text-transform:uppercase;color:var(--tinta-suave)}
.tf-d2-panel .tf-d2-seccion>summary::-webkit-details-marker{display:none}
.tf-d2-panel .tf-d2-seccion>summary::after{content:'＋';font-size:11px}
.tf-d2-panel .tf-d2-seccion[open]>summary::after{content:'−'}
.tf-d2-panel .tf-d2-subgrid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:5px}
.tf-d2-panel .tf-d2-subgrid button{min-width:0;font:inherit;font-size:11px;padding:5px 4px;border:1px solid var(--borde);border-radius:6px;background:var(--fondo,#fff);color:var(--tinta);cursor:pointer}
.tf-d2-panel .tf-d2-subgrid button:disabled{opacity:.35;cursor:default}
.tf-d2-panel .tf-d2-dimensiones{display:grid;grid-template-columns:1fr 1fr;gap:6px}.tf-d2-panel .tf-d2-dimensiones .tf-d2-grosor{grid-column:1/-1}
.tf-d2-panel .tf-d2-dimensiones label{display:flex;flex-direction:column;gap:3px;font-size:10px}
.tf-d2-panel .tf-d2-dimensiones input{width:100%;box-sizing:border-box;font:inherit;padding:5px;border:1px solid var(--borde);border-radius:6px;background:var(--fondo,#fff);color:var(--tinta)}
.tf-d2-example-label{display:flex;flex-direction:column;gap:4px;margin:6px 0;font-size:10px;color:var(--tinta-suave)}.tf-d2-example-label select{width:100%;min-width:0;box-sizing:border-box;font:inherit;font-size:11px;padding:6px;border:1px solid var(--borde);border-radius:6px;background:var(--fondo,#fff);color:var(--tinta)}.tf-d2-product-tools{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:5px;align-items:end}.tf-d2-product-tools select,.tf-d2-product-tools input{min-width:0;width:100%;box-sizing:border-box;font:inherit;font-size:11px;padding:6px;border:1px solid var(--borde);border-radius:6px;background:var(--fondo,#fff);color:var(--tinta)}.tf-d2-image-options{display:grid;grid-template-columns:1fr 1fr;gap:6px}.tf-d2-image-options label{display:flex;flex-direction:column;gap:4px;font-size:10px;color:var(--tinta-suave,#6b7280)}.tf-d2-image-help{font-size:10px;line-height:1.35;color:var(--tinta-suave,#6b7280);margin:0}.tf-d2-import-image{display:flex;flex-direction:column;gap:6px}.tf-d2-import-image input[type=file]{display:none}
.tf-d2-ayuda{font-size:10px;line-height:1.35;color:var(--tinta-suave,#6b7280);margin:0}.tf-d2-op-field{display:flex;align-items:center;justify-content:space-between;gap:6px;font-size:10px}.tf-d2-op-field input,.tf-d2-op-field select,.tf-d2-op-array input{width:76px;min-width:0;box-sizing:border-box;font:inherit;padding:5px;border:1px solid var(--borde);border-radius:6px;background:var(--fondo,#fff);color:var(--tinta)}.tf-d2-op-array{display:grid;grid-template-columns:1fr 1fr;gap:5px}.tf-d2-op-array label{display:flex;align-items:center;justify-content:space-between;gap:4px;font-size:10px}
.tf-d2-selection-count{font-size:11px;color:var(--tinta-suave)}
.tf-d2-zona canvas{position:absolute;inset:0;width:100%;height:100%;touch-action:none;display:block}
.tf-d2-medida{position:absolute;left:10px;bottom:10px;padding:3px 8px;border-radius:7px;background:var(--superficie);border:1px solid var(--borde);font-size:11px;color:var(--tinta);pointer-events:none}.tf-d2-coordenadas{left:auto;right:10px;font-variant-numeric:tabular-nums}
.tf-d2-panel input[type=text]{width:100%;box-sizing:border-box;font:inherit;font-size:14px;padding:6px 8px;border:1px solid var(--borde);border-radius:7px;background:var(--fondo,#fff);color:var(--tinta)}
.tf-d2-nums{display:grid;grid-template-columns:1fr;gap:2px;align-items:center;font-size:12px;margin-top:6px}.tf-d2-nums input:not(.tf-bolita){width:100%;box-sizing:border-box;font:inherit;padding:4px 6px;border:1px solid var(--borde);border-radius:6px;background:var(--fondo,#fff);color:var(--tinta)}
.tf-d2-colores{display:flex;flex-direction:column;gap:4px;font-size:11px}.tf-d2-colores span{display:flex;align-items:center;gap:7px}.tf-d2-colores i{width:13px;height:13px;border-radius:4px;border:1px solid var(--borde);display:inline-block}
.tf-d2-paleta{display:flex;flex-wrap:wrap;gap:5px;align-items:center}.tf-d2-paleta button{width:25px;height:25px;border-radius:50%;border:1px solid var(--borde);cursor:pointer;padding:0}.tf-d2-paleta button[aria-pressed=true]{outline:2px solid var(--acento,#e08a1e);outline-offset:2px}.tf-d2-paleta input[type=color]{width:28px;height:27px;border:0;padding:0;background:none;cursor:pointer}
.tf-d2-aviso{font-size:11px;color:#b45309;margin:0}.tf-d2-pie{margin-top:auto;display:flex;gap:6px;justify-content:space-between;padding-top:7px}.tf-d2-pie .btn{font-size:11px;padding:6px 8px}
.tf-d2-vacio{font-size:11px;color:var(--tinta-suave);margin:0}
@media(max-width:1080px){#tf-diseno2d{grid-template-columns:126px minmax(0,1fr) minmax(220px,245px)}.tf-d2-herr{padding:6px 5px}.tf-d2-toolgrid{gap:3px}.tf-d2-herr .tf-2d-herr{height:31px;min-height:31px}}
@media(max-width:760px){#tf-diseno2d{grid-template-columns:112px minmax(0,1fr);grid-template-rows:minmax(180px,1fr) minmax(180px,40vh)}.tf-d2-herr{grid-column:1;grid-row:1}.tf-d2-zona{grid-column:2;grid-row:1}.tf-d2-panel{grid-column:1/-1;grid-row:2;border-left:0;border-top:1px solid var(--borde);height:auto;max-height:40vh}.tf-d2-vista{top:5px;left:5px;gap:3px}.tf-d2-vista button,.tf-d2-vista select{font-size:10px;padding:3px 5px}}
@media(max-height:680px){.tf-d2-herr{padding:4px;gap:4px}.tf-d2-toolgroup{padding:3px}.tf-d2-toolgroup>summary{min-height:20px;font-size:8px}.tf-d2-toolgrid{gap:3px;padding-top:3px}.tf-d2-herr .tf-2d-herr{height:28px;min-height:28px}.tf-d2-herr .tf-2d-herr svg{width:17px;height:17px}.tf-d2-panel{padding:7px 9px;gap:6px}.tf-d2-panel .tf-d2-seccion{padding-top:5px;gap:4px}.tf-d2-vista{top:5px;left:5px}}
`;

function el(tag, attrs = {}, children = []) {
  const item = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value === undefined || value === null || value === false) continue;
    if (key === 'class') item.className = value;
    else if (key === 'text') item.textContent = String(value);
    else if (key === 'dataset') Object.assign(item.dataset, value);
    else if (key.startsWith('aria-') || key.startsWith('data-')) item.setAttribute(key, value === true ? '' : String(value));
    else if (key in item) item[key] = value;
    else item.setAttribute(key, String(value));
  }
  const list = Array.isArray(children) ? children : [children];
  for (const child of list) if (child != null) item.append(child);
  return item;
}

function iconFor(shape) {
  const descriptor = ELEMENTS[shape] || ELEMENTS.cuadrado;
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  for (const [key, value] of Object.entries({ viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.8', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' })) svg.setAttribute(key, value);
  const [tag, attrs] = descriptor;
  const graphic = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [key, value] of Object.entries(attrs)) graphic.setAttribute(key, String(value));
  svg.append(graphic);
  return svg;
}

function button(label, attrs = {}, icon = null) {
  const control = el('button', { type: 'button', class: 'tf-2d-herr', ...attrs, 'aria-label': label, title: label });
  if (icon) control.append(icon);
  else control.textContent = label;
  return control;
}

export function buildDesignEditorShell(root, shapeCatalogue) {
  if (!root) throw new Error('No existe el contenedor del editor de diseño 2D.');
  if (!document.getElementById('tf-d2-estilo')) {
    const style = el('style', { id: 'tf-d2-estilo', text: EDITOR_CSS });
    document.head.append(style);
  }

  const toolbar = el('nav', { class: 'tf-d2-herr', 'aria-label': 'Herramientas del diseño' });
  const shapeEntries = Object.entries(shapeCatalogue || {}).map(([shapeId, shape]) => [shapeId, shape, String(shape?.nombre || shapeId)]);
  const groups = [
    { title: 'Formas básicas', open: true, ids: ['cuadrado', 'circulo', 'ovalo', 'capsula', 'trapecio'] },
    { title: 'Polígonos', open: false, ids: ['triangulo', 'pentagono', 'hexagono', 'octogono', 'rombo', 'paralelogramo'] },
    { title: 'Símbolos y decoración', open: false, ids: ['corazon', 'estrella', 'escudo', 'engranaje', 'flecha', 'cruz', 'dobleFlecha'] },
  ];
  const groupedIds = new Set(groups.flatMap((group) => group.ids));
  const appendToolGroup = (title, items, open = false, extraClass = '') => {
    if (!items.length) return null;
    const details = el('details', { class: `tf-d2-toolgroup ${extraClass}`.trim(), open });
    details.append(el('summary', { text: title }));
    const grid = el('div', { class: 'tf-d2-toolgrid' });
    for (const item of items) grid.append(item);
    details.append(grid);
    toolbar.append(details);
    return details;
  };
  for (const group of groups) {
    const items = shapeEntries.filter(([shapeId]) => group.ids.includes(shapeId))
      .map(([shapeId, , label]) => button(label, { dataset: { d2Forma: shapeId } }, iconFor(shapeId)));
    appendToolGroup(group.title, items, group.open, 'tf-d2-shape-group');
  }
  const extraShapes = shapeEntries.filter(([shapeId]) => !groupedIds.has(shapeId))
    .map(([shapeId, , label]) => button(label, { dataset: { d2Forma: shapeId } }, iconFor(shapeId)));
  appendToolGroup('Otras formas', extraShapes, false, 'tf-d2-shape-group');

  const editItems = [button('Texto', { class: 'tf-2d-herr tf-d2-texto', dataset: { d2Texto: '' } })];
  const actions = [
    ['deshacer', 'Deshacer (Ctrl+Z)', 'M9 14L4 9l5-5M4 9h10a6 6 0 010 12h-3'],
    ['rehacer', 'Rehacer (Ctrl+Y)', 'M15 14l5-5-5-5M20 9H10a6 6 0 000 12h3'],
    ['duplicar', 'Duplicar lo elegido (Ctrl+D)', 'M8 8h12v12H8zM16 8V5a1 1 0 00-1-1H5a1 1 0 00-1 1v10a1 1 0 001 1h3'],
    ['borrar', 'Borrar lo elegido (Supr)', 'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3'],
    ['adelante', 'Traer adelante', 'M9 9h11v11H9zM15 9V5a1 1 0 00-1-1H5a1 1 0 00-1 1v9a1 1 0 001 1h4'],
    ['atras', 'Enviar atrás', 'M4 4h11v11H4zM15 9h4a1 1 0 011 1v9a1 1 0 01-1 1h-9a1 1 0 01-1-1v-4'],
  ];
  for (const [action, label, path] of actions) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('fill', 'none'); svg.setAttribute('stroke', 'currentColor'); svg.setAttribute('stroke-width', '1.8');
    const p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); p.setAttribute('d', path); svg.append(p);
    editItems.push(button(label, { dataset: { d2: action } }, svg));
  }
  editItems.push(button('Borrar todo', { class: 'tf-2d-herr tf-d2-clear-all', dataset: { d2ClearAll: '' }, title: 'Borra todos los elementos del diseño; se puede deshacer.' }));
  appendToolGroup('Texto y edición', editItems, true, 'tf-d2-edit-group');
  const canvas = el('canvas', { id: 'tf-d2-lienzo', 'aria-label': 'Diseño: clic para elegir, arrastra para mover; Mayús+clic selecciona varios; botón derecho o Espacio desplaza la vista' });
  const zoomOut = el('button', { id: 'tf-d2-zoom-out', text: '−', title: 'Alejar', 'aria-label': 'Alejar' });
  const zoomIn = el('button', { id: 'tf-d2-zoom-in', text: '+', title: 'Acercar', 'aria-label': 'Acercar' });
  const fitView = el('button', { id: 'tf-d2-fit', text: 'Ajustar vista' });
  const gridToggle = el('label', {}, [el('input', { type: 'checkbox', id: 'tf-d2-grid', checked: true }), el('span', { text: 'Malla' })]);
  const snapToggle = el('label', {}, [el('input', { type: 'checkbox', id: 'tf-d2-snap', checked: false }), el('span', { text: 'Ajustar' })]);
  const gridStep = el('select', { id: 'tf-d2-grid-step', 'aria-label': 'Paso de malla', title: 'Paso de malla' }, [
    el('option', { value: '1', text: '1 mm' }), el('option', { value: '2', text: '2 mm' }),
    el('option', { value: '5', text: '5 mm', selected: true }), el('option', { value: '10', text: '10 mm' }),
  ]);
  const viewControls = el('div', { class: 'tf-d2-vista', 'aria-label': 'Vista y malla' }, [zoomOut, zoomIn, fitView, gridToggle, snapToggle, gridStep]);
  const zone = el('div', { class: 'tf-d2-zona', id: 'tf-d2-zona' }, [canvas, viewControls, el('span', { class: 'tf-d2-medida', id: 'tf-d2-medida' }), el('span', { class: 'tf-d2-medida tf-d2-coordenadas', id: 'tf-d2-coordenadas', text: 'X: 0,00 mm · Y: 0,00 mm' })]);
  const empty = el('p', { class: 'tf-d2-vacio', id: 'tf-d2-vacio' });
  empty.append('Agrega formas y texto con los botones de la izquierda. ', el('b', { text: 'Mismo color = misma altura' }), ' en el Paso 2.');
  const panel = el('aside', { class: 'tf-d2-panel', 'aria-label': 'Opciones del diseño' });
  panel.append(
    el('h3', { text: 'Diseño 2D' }), empty,
    el('label', { class: 'tf-d2-example-label' }, [el('span', { text: 'Ejemplos de diseño' }), el('select', { id: 'tf-d2-example' }, [
      el('option', { value: 'etiqueta-tecnica', text: 'Etiqueta técnica' }),
      el('option', { value: 'ficha-hexagonal', text: 'Ficha hexagonal' }),
      el('option', { value: 'marcador-ovalado', text: 'Marcador ovalado' }),
      el('option', { value: 'panel-control', text: 'Panel de control' }),
      el('option', { value: 'molde-bombones', text: 'Molde de bombones' }),
      el('option', { value: 'caja-compartimentos', text: 'Caja con compartimentos' }),
      el('option', { value: 'placa-fotografia', text: 'Placa para fotografía' }),
      el('option', { value: 'panel-botones', text: 'Panel con botones' }),
      el('option', { value: 'molde-monedas', text: 'Molde de monedas' }),
      el('option', { value: 'bandeja-piezas', text: 'Bandeja de piezas' }),
    ])]),
    el('button', { type: 'button', class: 'btn contorno', id: 'tf-d2-ejemplo', dataset: { t: 'tf.d2.load-sample' }, 'data-t-titulo': 'tf.d2.load-sample-help', text: 'Cargar ejemplo' }),
    el('details', { class: 'tf-d2-seccion', open: true }, [
      el('summary', { class: 'tf-d2-tit', text: 'Crear producto imprimible' }),
      el('div', { class: 'tf-d2-product-tools' }, [
        el('select', { id: 'tf-d2-product' }, [
          el('option', { value: 'marcapaginas', text: 'Marcapáginas' }),
          el('option', { value: 'llaveroRedondo', text: 'Llavero redondo' }),
          el('option', { value: 'llaveroRectangular', text: 'Llavero rectangular' }),
          el('option', { value: 'placaMascota', text: 'Placa para mascota' }),
          el('option', { value: 'imanNevera', text: 'Imán de nevera' }),
          el('option', { value: 'posavasos', text: 'Posavasos' }),
          el('option', { value: 'etiquetaPlantas', text: 'Etiqueta para plantas' }),
          el('option', { value: 'etiquetaEquipaje', text: 'Etiqueta de equipaje' }),
          el('option', { value: 'placaPuerta', text: 'Placa para puerta' }),
          el('option', { value: 'marcoFoto', text: 'Marco para foto' }),
          el('option', { value: 'etiquetaCable', text: 'Etiqueta para cables' }),
          el('option', { value: 'fichaInventario', text: 'Ficha de inventario' }),
          el('option', { value: 'tarjetaVisita', text: 'Tarjeta de visita' }),
          el('option', { value: 'tarjetaFelicitacion', text: 'Tarjeta de felicitación' }),
          el('option', { value: 'placaMensaje', text: 'Placa para escribir un mensaje' }),
          el('option', { value: 'placaBuzon', text: 'Placa para buzón' }),
          el('option', { value: 'placaEscritorio', text: 'Placa de escritorio' }),
          el('option', { value: 'tarjetaRegalo', text: 'Tarjeta regalo' }),
          el('option', { value: 'placaIdentificacion', text: 'Placa de identificación' }),
          el('option', { value: 'llaveroCorazon', text: 'Llavero corazón' }),
          el('option', { value: 'llaveroInicial', text: 'Llavero con inicial' }),
          el('option', { value: 'medalla', text: 'Medalla o premio' }),
        ]),
        el('button', { type: 'button', class: 'btn contorno', dataset: { d2ProductAdd: '' }, text: 'Añadir plantilla' }),
      ]),
      el('p', { class: 'tf-d2-ayuda', text: 'La plantilla se añade al diseño; puedes mover, recolorear y modificar cada pieza.' }),
    ]),
    el('details', { class: 'tf-d2-seccion tf-d2-import-image' }, [
      el('summary', { class: 'tf-d2-tit', text: 'Añadir imagen' }),
      el('input', { type: 'file', id: 'tf-d2-image-file', accept: 'image/png,image/jpeg,image/webp,image/bmp,image/gif' }),
      el('div', { class: 'tf-d2-image-options' }, [
        el('label', {}, [el('span', { text: 'Colores de la imagen' }), el('select', { id: 'tf-d2-image-colours' }, [
          el('option', { value: '2', text: '2 colores' }), el('option', { value: '3', text: '3 colores' }),
          el('option', { value: '4', text: '4 colores', selected: true }), el('option', { value: '5', text: '5 colores' }),
          el('option', { value: '6', text: '6 colores' }), el('option', { value: '8', text: '8 colores' }),
        ])]),
        el('label', {}, [el('span', { text: 'Ancho de imagen (mm)' }), el('input', { type: 'number', id: 'tf-d2-image-width', min: 5, max: 250, step: 1, value: 36 })]),
      ]),
      el('button', { type: 'button', class: 'btn contorno', dataset: { d2ImportImage: '' }, text: 'Elegir imagen del equipo' }),
      el('p', { class: 'tf-d2-image-help', text: 'La imagen se convierte en capas vectoriales por color. Cada capa se puede seleccionar y editar; no se pega una foto plana.' }),
    ]),
    el('details', { class: 'tf-d2-seccion', open: true }, [
      el('summary', { class: 'tf-d2-tit', text: 'Área de trabajo (mm)' }),
      el('div', { class: 'tf-d2-dimensiones' }, [
        el('label', {}, [el('span', { text: 'Ancho' }), el('input', { type: 'number', id: 'tf-d2-page-width', min: 50, max: 1000, step: 10, value: 220 })]),
        el('label', {}, [el('span', { text: 'Alto' }), el('input', { type: 'number', id: 'tf-d2-page-height', min: 50, max: 1000, step: 10, value: 220 })]),
        el('label', { class: 'tf-d2-grosor' }, [el('span', { text: 'Altura / grosor de pieza (mm)' }), el('input', { type: 'number', id: 'tf-d2-piece-thickness', min: 0.4, max: 60, step: 0.1, value: 2.4 })]),
      ]),
      el('p', { class: 'tf-d2-ayuda', text: 'Se utilizará como altura inicial del relieve al pasar el diseño a Termoformado; podrás ajustarla después.' }),
      el('div', { class: 'tf-d2-selection-count', id: 'tf-d2-selection-count', text: 'Sin selección' }),
      el('p', { class: 'tf-d2-ayuda', text: 'Mayús+clic selecciona varios objetos. Botón derecho o Espacio + arrastrar desplaza la vista; rueda para acercar.' }),
    ]),
    el('details', { class: 'tf-d2-seccion' }, [
      el('summary', { class: 'tf-d2-tit', text: 'Alinear objetos' }),
      el('div', { class: 'tf-d2-subgrid' }, [
        el('button', { type: 'button', dataset: { d2Arrange: 'align-left' }, text: 'Izquierda' }),
        el('button', { type: 'button', dataset: { d2Arrange: 'align-center-x' }, text: 'Centro horizontal' }),
        el('button', { type: 'button', dataset: { d2Arrange: 'align-right' }, text: 'Derecha' }),
        el('button', { type: 'button', dataset: { d2Arrange: 'align-top' }, text: 'Arriba' }),
        el('button', { type: 'button', dataset: { d2Arrange: 'align-center-y' }, text: 'Centro vertical' }),
        el('button', { type: 'button', dataset: { d2Arrange: 'align-bottom' }, text: 'Abajo' }),
      ]),
      el('div', { class: 'tf-d2-subgrid' }, [
        el('button', { type: 'button', dataset: { d2Arrange: 'distribute-x' }, text: 'Distribuir ↔' }),
        el('button', { type: 'button', dataset: { d2Arrange: 'distribute-y' }, text: 'Distribuir ↕' }),
        el('button', { type: 'button', dataset: { d2Command: 'rotate-90' }, text: 'Girar 90°' }),
      ]),
      el('div', { class: 'tf-d2-subgrid' }, [
        el('button', { type: 'button', dataset: { d2Arrange: 'page-left' }, text: 'Borde izquierdo' }),
        el('button', { type: 'button', dataset: { d2Arrange: 'page-right' }, text: 'Borde derecho' }),
        el('button', { type: 'button', dataset: { d2Arrange: 'page-top' }, text: 'Borde superior' }),
        el('button', { type: 'button', dataset: { d2Arrange: 'page-bottom' }, text: 'Borde inferior' }),
      ]),
      el('div', { class: 'tf-d2-subgrid' }, [
        el('button', { type: 'button', dataset: { d2Arrange: 'center-page-x' }, text: 'Centrar X' }),
        el('button', { type: 'button', dataset: { d2Arrange: 'center-page-y' }, text: 'Centrar Y' }),
      ]),
      el('button', { type: 'button', class: 'btn contorno', dataset: { d2Arrange: 'center-page' }, text: 'Centrar en el área de trabajo' }),
    ]),
    el('details', { class: 'tf-d2-seccion' }, [
      el('summary', { class: 'tf-d2-tit', text: 'Operaciones vectoriales' }),
      el('p', { class: 'tf-d2-ayuda', text: 'Selecciona dos o más objetos para combinar sus contornos sin rasterizar.' }),
      el('div', { class: 'tf-d2-subgrid tf-d2-op-grid' }, [
        el('button', { type: 'button', dataset: { d2Boolean: 'union' }, text: 'Unir contornos' }),
        el('button', { type: 'button', dataset: { d2Boolean: 'subtract' }, text: 'Restar segundo' }),
        el('button', { type: 'button', dataset: { d2Boolean: 'intersect' }, text: 'Intersección' }),
      ]),
      el('label', { class: 'tf-d2-op-field' }, [el('span', { text: 'Desfase del contorno (mm)' }), el('input', { id: 'tf-d2-offset', type: 'number', min: '-100', max: '100', step: '0.1', value: '1' })]),
      el('label', { class: 'tf-d2-op-field' }, [el('span', { text: 'Unión de esquinas' }), el('select', { id: 'tf-d2-offset-join' }, [
        el('option', { value: 'Round', text: 'Redondeada', selected: true }),
        el('option', { value: 'Miter', text: 'En inglete' }),
        el('option', { value: 'Square', text: 'Biselada' }),
      ])]),
      el('div', { class: 'tf-d2-subgrid' }, [
        el('button', { type: 'button', dataset: { d2Offset: '1' }, text: 'Expandir contorno' }),
        el('button', { type: 'button', dataset: { d2Offset: '-1' }, text: 'Contraer contorno' }),
      ]),
      el('div', { class: 'tf-d2-tit', text: 'Espejo' }),
      el('div', { class: 'tf-d2-subgrid' }, [
        el('button', { type: 'button', dataset: { d2Mirror: 'x' }, text: 'Espejo horizontal' }),
        el('button', { type: 'button', dataset: { d2Mirror: 'y' }, text: 'Espejo vertical' }),
      ]),
    ]),
    el('details', { class: 'tf-d2-seccion' }, [
      el('summary', { class: 'tf-d2-tit', text: 'Matriz 2D' }),
      el('div', { class: 'tf-d2-op-array' }, [
        el('label', {}, [el('span', { text: 'Columnas' }), el('input', { id: 'tf-d2-array-cols', type: 'number', min: '1', max: '100', value: '2' })]),
        el('label', {}, [el('span', { text: 'Filas' }), el('input', { id: 'tf-d2-array-rows', type: 'number', min: '1', max: '100', value: '2' })]),
        el('label', {}, [el('span', { text: 'Separación X (mm)' }), el('input', { id: 'tf-d2-array-gap-x', type: 'number', step: '0.5', value: '40' })]),
        el('label', {}, [el('span', { text: 'Separación Y (mm)' }), el('input', { id: 'tf-d2-array-gap-y', type: 'number', step: '0.5', value: '40' })]),
      ]),
      el('button', { type: 'button', class: 'btn contorno', dataset: { d2Array: '' }, text: 'Crear matriz de copias' }),
      el('div', { class: 'tf-d2-tit', text: 'Matriz radial' }),
      el('div', { class: 'tf-d2-op-array' }, [
        el('label', {}, [el('span', { text: 'Elementos totales' }), el('input', { id: 'tf-d2-radial-count', type: 'number', min: '2', max: '128', value: '8' })]),
        el('label', {}, [el('span', { text: 'Ángulo total (°)' }), el('input', { id: 'tf-d2-radial-sweep', type: 'number', min: '-360', max: '360', step: '1', value: '360' })]),
      ]),
      el('button', { type: 'button', class: 'btn contorno', dataset: { d2RadialArray: '' }, text: 'Crear matriz radial' }),
      el('label', { class: 'tf-d2-op-field' }, [el('span', { text: 'Tolerancia de simplificación (mm)' }), el('input', { id: 'tf-d2-simplify', type: 'number', min: '0.01', max: '10', step: '0.01', value: '0.05' })]),
      el('button', { type: 'button', class: 'btn contorno', dataset: { d2Simplify: '' }, text: 'Simplificar nodos' }),
    ]),
    el('div', { id: 'tf-d2-elegido', hidden: true }, [
      el('div', { class: 'tf-d2-tit', text: 'Elegido' }),
      el('input', { type: 'text', id: 'tf-d2-texto', maxLength: 40, 'aria-label': 'Texto', title: 'Lo que dice el texto (una línea)', hidden: true }),
      el('div', { class: 'tf-d2-tit', text: 'Color' }), el('div', { class: 'tf-d2-paleta', id: 'tf-d2-paleta' }),
      el('details', { id: 'tf-d2-mas' }, [el('summary', { text: 'Más opciones' }), el('div', { class: 'tf-d2-nums', id: 'tf-d2-nums' })]),
    ]),
    el('div', { class: 'tf-d2-tit', text: 'Colores del diseño' }), el('div', { class: 'tf-d2-colores', id: 'tf-d2-colores' }),
    el('p', { class: 'tf-d2-aviso', id: 'tf-d2-aviso', hidden: true }),
    el('div', { class: 'tf-d2-pie' }, [
      el('button', { type: 'button', class: 'btn contorno', id: 'tf-d2-salir', title: 'Volver sin pasar el diseño', text: '← Volver' }),
      el('button', { type: 'button', class: 'btn primario', id: 'tf-d2-siguiente', title: 'Pasa el diseño al Paso 2 (Pieza final): ahí eliges la altura de cada color', text: 'Siguiente →' }),
    ]),
  );
  root.replaceChildren(toolbar, zone, panel);
  return { canvas, zone, context: canvas.getContext('2d') };
}

export function bindDesignEditorEvents(editor, root, canvas, zone) {
  const controller = new AbortController();
  const listener = { signal: controller.signal };
  const byId = (id) => root.querySelector(`#${id}`) || document.getElementById(id);

  root.querySelectorAll('[data-d2-forma]').forEach((control) => {
    control.addEventListener('click', () => editor.agregarForma(control.dataset.d2Forma), listener);
  });
  root.querySelector('[data-d2-texto]')?.addEventListener('click', () => editor.agregarTexto(), listener);
  byId('tf-d2-product')?.addEventListener('change', (event) => {
    const preset = event.target.value;
    const imageWidth = root.querySelector('#tf-d2-image-width');
    const defaults = { marcapaginas: 32, llaveroRedondo: 25, llaveroRectangular: 27, placaMascota: 28, imanNevera: 42, posavasos: 55, etiquetaPlantas: 18, etiquetaEquipaje: 34, placaPuerta: 55, marcoFoto: 38, etiquetaCable: 18, fichaInventario: 34, tarjetaVisita: 90, tarjetaFelicitacion: 100, placaMensaje: 120, placaBuzon: 140, placaEscritorio: 130, tarjetaRegalo: 95, placaIdentificacion: 90, llaveroCorazon: 42, llaveroInicial: 38, medalla: 48 };
    if (imageWidth && defaults[preset]) imageWidth.value = String(defaults[preset]);
  }, listener);
  root.querySelector('[data-d2-product-add]')?.addEventListener('click', () => {
    const product = byId('tf-d2-product')?.value;
    if (product) editor.insertarProducto(product);
  }, listener);
  const imageInput = byId('tf-d2-image-file');
  root.querySelector('[data-d2-import-image]')?.addEventListener('click', () => imageInput?.click(), listener);
  imageInput?.addEventListener('change', async () => {
    const file = imageInput.files?.[0];
    if (!file) return;
    try {
      await editor.importarImagenArchivo(file, {
        colours: Number(byId('tf-d2-image-colours')?.value) || 4,
        widthMm: Number(byId('tf-d2-image-width')?.value) || 36,
      });
    } catch (error) {
      console.error('[PCP Diseño 2D] No se pudo importar la imagen:', error);
      editor.t.avisar?.(editor.translate(error?.message || 'No se pudo importar la imagen.'), 'error');
    } finally { imageInput.value = ''; }
  }, listener);

  const commands = new Map([
    ['deshacer', () => editor.deshacer()], ['rehacer', () => editor.rehacer()],
    ['duplicar', () => editor.duplicar()], ['borrar', () => editor.borrar()],
    ['adelante', () => editor.mover(1)], ['atras', () => editor.mover(-1)],
  ]);
  root.querySelectorAll('[data-d2]').forEach((control) => {
    control.addEventListener('click', () => commands.get(control.dataset.d2)?.(), listener);
  });
  root.querySelectorAll('[data-d2-arrange]').forEach((control) => {
    control.addEventListener('click', () => editor.alinear(control.dataset.d2Arrange), listener);
  });
  root.querySelectorAll('[data-d2-command]').forEach((control) => {
    control.addEventListener('click', () => { if (control.dataset.d2Command === 'rotate-90') editor.rotarSeleccion(90); }, listener);
  });
  root.querySelectorAll('[data-d2-boolean]').forEach((control) => {
    control.addEventListener('click', () => { void editor.operacionBooleana(control.dataset.d2Boolean); }, listener);
  });
  root.querySelectorAll('[data-d2-offset]').forEach((control) => {
    control.addEventListener('click', () => {
      const amount = Math.abs(Number(byId('tf-d2-offset')?.value) || 1) * Number(control.dataset.d2Offset || 1);
      void editor.desfasarSeleccion(amount, byId('tf-d2-offset-join')?.value || 'Round');
    }, listener);
  });
  root.querySelectorAll('[data-d2-mirror]').forEach((control) => {
    control.addEventListener('click', () => editor.espejarSeleccion(control.dataset.d2Mirror), listener);
  });
  root.querySelector('[data-d2-array]')?.addEventListener('click', () => editor.crearMatriz2D({
    columns: Number(byId('tf-d2-array-cols')?.value) || 1,
    rows: Number(byId('tf-d2-array-rows')?.value) || 1,
    spacingX: Number(byId('tf-d2-array-gap-x')?.value) || 0,
    spacingY: Number(byId('tf-d2-array-gap-y')?.value) || 0,
  }), listener);
  root.querySelector('[data-d2-radial-array]')?.addEventListener('click', () => editor.crearMatrizRadial({
    count: Number(byId('tf-d2-radial-count')?.value) || 8,
    sweep: Number(byId('tf-d2-radial-sweep')?.value) || 360,
  }), listener);
  root.querySelector('[data-d2-simplify]')?.addEventListener('click', () => editor.simplificarSeleccion(Number(byId('tf-d2-simplify')?.value) || 0.05), listener);
  byId('tf-d2-zoom-in')?.addEventListener('click', () => editor.zoom(1.25), listener);
  byId('tf-d2-zoom-out')?.addEventListener('click', () => editor.zoom(0.8), listener);
  byId('tf-d2-fit')?.addEventListener('click', () => editor.ajustarVista(), listener);
  byId('tf-d2-grid')?.addEventListener('change', (event) => editor.setGridVisible(event.target.checked), listener);
  byId('tf-d2-snap')?.addEventListener('change', (event) => { editor.snapEnabled = event.target.checked; }, listener);
  byId('tf-d2-grid-step')?.addEventListener('change', (event) => { editor.gridStep = Number(event.target.value) || 5; editor.pintar(); }, listener);
  for (const [id, key] of [['tf-d2-page-width', 'width'], ['tf-d2-page-height', 'height']]) {
    byId(id)?.addEventListener('change', (event) => editor.setPageDimension(key, event.target.value), listener);
  }
  byId('tf-d2-ejemplo')?.addEventListener('click', () => editor.cargarEjemplo(byId('tf-d2-example')?.value || 'etiqueta-tecnica'), listener);
  root.querySelector('[data-d2-clear-all]')?.addEventListener('click', () => editor.borrarTodo(), listener);
  byId('tf-d2-piece-thickness')?.addEventListener('change', (event) => editor.setPieceThickness(event.target.value), listener);
  byId('tf-d2-siguiente')?.addEventListener('click', () => editor.siguiente(), listener);
  byId('tf-d2-salir')?.addEventListener('click', () => editor.salir(), listener);

  const textInput = byId('tf-d2-texto');
  textInput?.addEventListener('focus', () => editor._foto(), listener);
  textInput?.addEventListener('input', () => {
    const current = editor.elegido();
    if (current?.tipo === 'texto') { current.texto = textInput.value; editor.pintar(); }
  }, listener);
  textInput?.addEventListener('change', () => editor._guardar(), listener);
  canvas.addEventListener('pointerdown', (event) => editor._abajo(event), listener);
  canvas.addEventListener('pointermove', (event) => editor._mover(event), listener);
  canvas.addEventListener('pointerup', (event) => editor._arriba(event), listener);
  canvas.addEventListener('pointercancel', (event) => editor._arriba(event), listener);
  canvas.addEventListener('wheel', (event) => { event.preventDefault(); editor._rueda(event); }, { passive: false, signal: controller.signal });
  canvas.addEventListener('contextmenu', (event) => event.preventDefault(), listener);
  canvas.addEventListener('dblclick', () => {
    if (editor.elegido()?.tipo === 'texto') { textInput?.focus(); textInput?.select(); }
  }, listener);
  document.addEventListener('keydown', (event) => editor._tecla(event), listener);
  document.addEventListener('keyup', (event) => editor._teclaSoltar(event), listener);

  const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(() => {
    if (editor.visible) editor.pintar();
  }) : null;
  observer?.observe(zone);
  return () => { observer?.disconnect(); controller.abort(); };
}

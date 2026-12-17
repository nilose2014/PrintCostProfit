// PCP / MoldLab Core — interfaz propia del constructor paramétrico.
// Mantiene los contratos de la biblioteca de diseños: abrir(), usar(), descargar() y miniaturas.
import { generar, elementosDeGenerador, nuevoGenerador, alAzar, COLORES_GEN, GROSOR_MIN } from './pattern-generator.mjs?build=2.1.0';
import { disenoASVG } from './design-svg.mjs?build=2.1.0';
import { leerFuente } from './design-text.mjs?build=2.1.0';

const GENERATOR_TEXT = Object.freeze({
  "titulo": "Generador de patrones",
  "vista": "Vista previa del patrón",
  "numero": "Semilla",
  "numero-ayuda": "Introduce un número para repetir exactamente el mismo patrón.",
  "azar": "Aleatorio",
  "azar-ayuda": "Genera una nueva combinación de parámetros.",
  "cancelar": "Cancelar",
  "descargar": "Descargar SVG",
  "descargar-ayuda": "Guarda el patrón como un archivo SVG.",
  "usar": "Usar diseño",
  "usar-ayuda": "Añade este patrón al editor de diseño.",
  "armando": "Preparando diseño…",
  "nombre-mover": "Arrastra el texto en la vista previa para colocarlo.",
  "nombre-lugar": "Centrar texto",
  "nombre-lugar-ayuda": "Devuelve el texto a la posición central.",
  "nombre-ph": "Escribe un nombre o texto",
  "patron-personalizado": "Patrón personalizado",
  "nota-colores": "Cada color se convierte en una capa independiente del diseño.",
  "error": "No se pudo generar la vista previa: {error}",
  "p.figura": "Figura",
  "p.fondo": "Fondo",
  "p.colores": "Colores",
  "p.forma": "Forma",
  "p.nombre": "Texto",
  "k.gen": "Tipo de patrón",
  "k.estilo": "Estilo del copo",
  "k.festilo": "Estilo de las franjas",
  "k.ramas": "Brazos o divisiones",
  "k.ramitas": "Ramificaciones",
  "k.largo": "Longitud",
  "k.ang": "Ángulo de ramificación",
  "k.anillos": "Anillos",
  "k.fcant": "Cantidad de franjas",
  "k.famp": "Amplitud",
  "k.fpicos": "Picos",
  "k.gros": "Grosor",
  "k.red": "Redondeo",
  "k.centro": "Centro",
  "k.punta": "Extremo",
  "k.dos": "Usar dos colores de figura",
  "k.giro": "Rotación",
  "k.escala": "Escala",
  "k.tocar": "Conectar con el borde",
  "k.fondo": "Patrón de fondo",
  "k.fesc": "Escala del fondo",
  "k.fgros": "Grosor del fondo",
  "k.nombre": "Texto",
  "k.npos": "Posición del texto",
  "k.ntam": "Tamaño del texto",
  "k.nfondo": "Fondo del texto",
  "k.ncinta": "Margen de la cinta",
  "k.tam": "Tamaño de la pieza",
  "k.forma": "Forma exterior",
  "k.pauto": "Usar número de brazos",
  "k.puntasE": "Puntas de la estrella",
  "k.interior": "Proporción interior",
  "k.redE": "Redondeo de puntas",
  "k.modo": "Tipo de pieza",
  "k.aro": "Grosor del aro",
  "k.borde-propio": "Usar borde personalizado",
  "o.gen.copo": "Copo de nieve",
  "o.gen.mandala": "Mandala",
  "o.gen.franjas": "Franjas",
  "o.gen.ninguna": "Sin patrón",
  "o.estilo.clasico": "Clásico",
  "o.estilo.helecho": "Helecho",
  "o.estilo.placa": "Placa",
  "o.estilo.estrella": "Estrella",
  "o.festilo.mezcla": "Combinado",
  "o.festilo.ondas": "Ondas",
  "o.festilo.zigzag": "Zigzag",
  "o.festilo.puntos": "Puntos",
  "o.festilo.rayas": "Rayas",
  "o.festilo.diagonal": "Diagonal",
  "o.festilo.nieve": "Nieve",
  "o.centro.hex": "Hexágono",
  "o.centro.circulo": "Círculo",
  "o.centro.estrella": "Estrella",
  "o.centro.anillo": "Anillo",
  "o.centro.no": "Sin centro",
  "o.punta.redonda": "Redondeada",
  "o.punta.rombo": "Rombo",
  "o.punta.placa": "Placa",
  "o.punta.flecha": "Flecha",
  "o.fondo.no": "Sin fondo",
  "o.fondo.giroide": "Giroide",
  "o.fondo.voronoi": "Voronoi",
  "o.fondo.espiro": "Espiral",
  "o.fondo.panal": "Panal",
  "o.npos.centro": "Centro",
  "o.npos.abajo": "Abajo",
  "o.npos.arriba": "Arriba",
  "o.nfondo.no": "Sin fondo",
  "o.nfondo.cinta": "Cinta",
  "o.nfondo.borde": "Borde",
  "o.forma.circulo": "Círculo",
  "o.forma.gota": "Gota",
  "o.forma.estrella": "Estrella",
  "o.modo.relieve": "Relieve",
  "o.modo.calado": "Calado",
  "o.modo.aro": "Aro",
  "color.fondo": "Color de fondo",
  "color.figura": "Color de figura",
  "color.figura2": "Segundo color de figura",
  "color.patron": "Color del patrón",
  "color.nombre": "Color del texto",
  "color.borde": "Color del borde",
  "a.gen": "Elige la geometría principal del patrón.",
  "a.ramas": "Número de brazos o divisiones principales.",
  "a.ramitas": "Cantidad de ramificaciones secundarias por brazo.",
  "a.ang": "Ángulo de salida de las ramificaciones.",
  "a.gros": "Ancho físico de las líneas de la figura.",
  "a.red": "Redondeo de los extremos del copo.",
  "a.dos": "Separa la figura en dos capas de color.",
  "a.escala": "Escala de los elementos decorativos.",
  "a.tocar": "Conecta las líneas del patrón con el contorno exterior.",
  "a.fondo": "Elige una textura para el fondo.",
  "a.fesc": "Separación entre repeticiones del fondo.",
  "a.tam": "Tamaño total de la pieza, en milímetros.",
  "a.forma": "Selecciona la silueta exterior de la pieza.",
  "a.pauto": "Usa el número de brazos como número de puntas.",
  "a.modo": "Relieve añade material, calado crea huecos y aro deja un marco.",
  "a.aro": "Ancho de la franja del aro.",
  "a.nombre": "Texto opcional integrado en la pieza.",
  "a.npos": "Posición inicial del texto.",
  "a.ntam": "Altura física de las letras.",
  "a.nfondo": "Añade una cinta o un borde de soporte al texto.",
  "a.ncinta": "Margen entre el texto y su soporte.",
  "a.borde-propio": "Activa un color independiente para el borde.",
  "aviso.grosor": "El grosor de la figura se ha ajustado al mínimo imprimible (1,5 mm).",
  "aviso.grosor-fondo": "El grosor del fondo se ha ajustado al mínimo imprimible (1,5 mm).",
  "aviso.nombre-sale": "Parte del texto queda fuera de la pieza.",
  "aviso.nombre-chico": "El texto puede resultar demasiado pequeño para imprimirse con claridad.",
  "aviso.nombre-fuente": "No se pudo cargar la fuente; se ha omitido el texto."
});
export const FRASES_GENERADOR = Object.freeze([...new Set(Object.values(GENERATOR_TEXT))]);

const whenType = (...types) => (settings) => types.includes(settings.gen);
const showIf = (predicate) => ({ si: predicate });

// La definición de controles está separada de su representación HTML.
const selectField = (key, values, when = null) => ({ k: key, s: values, ...(when ? { si: when } : {}) });
const rangeField = (key, range, when = null) => ({ k: key, n: range, ...(when ? { si: when } : {}) });
const toggleField = (key, when = null) => ({ k: key, c: true, ...(when ? { si: when } : {}) });
const textField = (key, limit, when = null) => ({ k: key, t: limit, ...(when ? { si: when } : {}) });
const isOneOf = (...values) => (settings) => values.includes(settings.gen);
const hasPattern = (settings) => settings.gen !== 'ninguna';
const hasBackdrop = (settings) => settings.fondo !== 'no';
const isStar = (settings) => settings.forma === 'estrella';

// Schema declarativo PCP: el renderer solo recibe tipos de control, límites y reglas de visibilidad.
// Mantener esta tabla independiente del motor geométrico evita que la UI decida cómo se construyen las mallas.
export const CONTROLES = Object.freeze({
  figura: [
    selectField('gen', ['copo', 'mandala', 'franjas', 'ninguna']),
    selectField('estilo', ['clasico', 'helecho', 'placa', 'estrella'], isOneOf('copo')),
    selectField('festilo', ['mezcla', 'ondas', 'zigzag', 'puntos', 'rayas', 'diagonal', 'nieve'], isOneOf('franjas')),
    rangeField('ramas', [4, 16, 1, true], isOneOf('copo', 'mandala')),
    rangeField('ramitas', [0, 6, 1, true], isOneOf('copo')),
    rangeField('largo', [10, 60, 1, true, 'mm'], isOneOf('copo')),
    rangeField('ang', [30, 75, 1, true, '°'], isOneOf('copo')),
    rangeField('anillos', [2, 6, 1, true], isOneOf('mandala')),
    rangeField('fcant', [1, 7, 1, true], isOneOf('franjas')),
    rangeField('famp', [0, 14, 0.5, false, 'mm'], isOneOf('franjas')),
    rangeField('fpicos', [2, 14, 1, true], isOneOf('franjas')),
    rangeField('gros', [GROSOR_MIN, 6, 0.1, false, 'mm'], hasPattern),
    rangeField('red', [0, 4, 0.1, false, 'mm'], isOneOf('copo')),
    selectField('centro', ['hex', 'circulo', 'estrella', 'anillo', 'no'], isOneOf('copo')),
    selectField('punta', ['redonda', 'rombo', 'placa', 'flecha'], isOneOf('copo')),
    toggleField('dos', hasPattern),
    rangeField('giro', [0, 60, 1, true, '°'], hasPattern),
    rangeField('escala', [20, 100, 1, true, '%'], isOneOf('copo', 'mandala')),
    toggleField('tocar', isOneOf('copo', 'mandala')),
  ],
  fondo: [
    selectField('fondo', ['no', 'giroide', 'voronoi', 'espiro', 'panal']),
    rangeField('fesc', [5, 30, 0.5, false, 'mm'], hasBackdrop),
    rangeField('fgros', [GROSOR_MIN, 4, 0.1, false, 'mm'], hasBackdrop),
  ],
  nombre: [
    textField('nombre', 20),
    selectField('npos', ['centro', 'abajo', 'arriba']),
    rangeField('ntam', [5, 20, 0.5, false, 'mm']),
    selectField('nfondo', ['no', 'cinta', 'borde']),
    rangeField('ncinta', [0, 8, 0.5, false, 'mm'], (settings) => settings.nfondo !== 'no'),
  ],
  forma: [
    rangeField('tam', [40, 150, 1, true, 'mm']),
    selectField('forma', ['circulo', 'gota', 'estrella']),
    toggleField('pauto', isStar),
    rangeField('puntasE', [3, 12, 1, true], (settings) => isStar(settings) && !settings.pauto),
    rangeField('interior', [25, 85, 1, true, '%'], isStar),
    rangeField('redE', [0, 12, 0.5, false, 'mm'], isStar),
    selectField('modo', ['relieve', 'calado', 'aro']),
    rangeField('aro', [0, 8, 0.1, false, 'mm']),
  ],
});

const TABS = ['figura', 'fondo', 'colores', 'forma', 'nombre'];
const HELP = new Set([['gen', 'ramas', 'ramitas', 'ang', 'gros', 'red'], ['dos', 'escala', 'tocar', 'fondo', 'fesc'], ['tam', 'forma', 'pauto', 'modo', 'aro'], ['nombre', 'npos', 'ntam', 'nfondo', 'ncinta']].flat());
const COLOUR_CONTROLS = [
  { key: 'fondo' }, { key: 'figura' },
  { key: 'figura2', visible: (g) => g.dos && g.gen !== 'ninguna' },
  { key: 'patron', visible: (g) => g.fondo !== 'no' },
  { key: 'nombre', visible: (g) => Boolean(String(g.nombre || '').trim()) },
];
const hasName = (g) => Boolean(String(g.nombre || '').trim());
const numberFrom = (value) => Number.parseFloat(String(value).replace(',', '.'));
const localNumber = (value) => String(value).replace('.', ',');

function node(tag, attributes = {}, children = []) {
  const element = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) {
    if (value === undefined || value === null || value === false) continue;
    if (name === 'className') element.className = value;
    else if (name === 'textContent') element.textContent = value;
    else if (name.startsWith('on:')) element.addEventListener(name.slice(3), value);
    else if (name in element && !name.startsWith('aria-') && !name.startsWith('data-')) element[name] = value;
    else element.setAttribute(name, value === true ? '' : String(value));
  }
  element.append(...(Array.isArray(children) ? children : [children]).filter((child) => child != null));
  return element;
}

let fontData = null;
let fontTask = null;
export function fuenteGen() {
  if (fontData) return Promise.resolve(fontData);
  if (!fontTask) {
    fontTask = fetch(new URL('../../../assets/fonts/DejaVuSans.ttf', import.meta.url))
      .then((response) => {
        if (!response.ok) throw new Error(`No se pudo cargar la fuente local (${response.status}).`);
        return response.arrayBuffer();
      })
      .then((bytes) => (fontData = leerFuente(bytes)))
      .catch((error) => { console.error('[PCP_MOLDLAB_FONT]', error); fontTask = null; return null; });
  }
  return fontTask;
}

export function pintarCapas(canvas, result, colours, background = null) {
  const context = canvas.getContext('2d');
  const width = canvas.width, height = canvas.height;
  context.setTransform(1, 0, 0, 1, 0, 0);
  context.clearRect(0, 0, width, height);
  if (background) { context.fillStyle = background; context.fillRect(0, 0, width, height); }
  if (!result?.capas?.length || !result.caja) { canvas._escala = 0; return; }
  const bounds = result.caja, spanX = Math.max(1, bounds.x1 - bounds.x0), spanY = Math.max(1, bounds.y1 - bounds.y0);
  const scale = (0.92 * Math.min(width, height)) / Math.max(spanX, spanY);
  context.setTransform(scale, 0, 0, scale, width / 2 - scale * (bounds.x0 + bounds.x1) / 2, height / 2 - scale * (bounds.y0 + bounds.y1) / 2);
  canvas._escala = scale;
  for (const item of elementosDeGenerador(result, colours)) {
    const path = new Path2D();
    for (const ring of item.anillos) {
      if (!ring?.length) continue;
      path.moveTo(ring[0][0], ring[0][1]);
      for (let index = 1; index < ring.length; index++) path.lineTo(ring[index][0], ring[index][1]);
      path.closePath();
    }
    context.fillStyle = item.color || '#ffffff';
    context.fill(path, 'nonzero');
  }
}

export function svgDeGenerador(settings, colours) {
  const result = generar(settings, { fuente: fontData });
  const elements = elementosDeGenerador(result, colours);
  return { s: disenoASVG(elements, {}, { margen: 0 }), elementos: elements, res: result };
}

const WINDOW_SIZE = 70;

// Deja que el navegador pinte el estado ocupado antes de generar la geometría.
// En pruebas sin DOM, el temporizador de cero milisegundos mantiene el flujo asíncrono.
function cederAlPintado() {
  return new Promise((resolve) => {
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => resolve());
      return;
    }
    setTimeout(resolve, 0);
  });
}

function descargarSvgLocal(contenido, nombreArchivo) {
  if (typeof document === 'undefined' || typeof URL?.createObjectURL !== 'function') return false;
  const recurso = new Blob([contenido], { type: 'image/svg+xml;charset=utf-8' });
  const direccion = URL.createObjectURL(recurso);
  const enlace = document.createElement('a');
  enlace.href = direccion;
  enlace.download = nombreArchivo;
  enlace.hidden = true;
  document.body.appendChild(enlace);
  try {
    enlace.click();
  } finally {
    enlace.remove();
    setTimeout(() => URL.revokeObjectURL(direccion), 2000);
  }
  return true;
}

export class VentanaGenerador {
  constructor(environment, { ponerDeslizador = () => {}, translate = (key) => key } = {}) {
    this.environment = environment;
    this.putSlider = ponerDeslizador;
    this.translate = translate;
    this.dialog = null;
    this.previewTimer = null;
    this.tab = 'figura';
  }

  abrir(data = {}, { reabrir = false } = {}) {
    this.cerrar();
    ponerEstilo();
    this.gen = nuevoGenerador({ tam: WINDOW_SIZE, ...(data.gen || {}) });
    this.colores = { ...COLORES_GEN, ...(data.colores || {}) };
    this.reabrir = reabrir;
    const dialog = this.dialog = node('dialog', { className: 'tf-gen', 'aria-label': this.tr('titulo') });
    this.canvas = node('canvas', { className: 'tf-gen-lienzo', width: 720, height: 720, 'aria-label': this.tr('vista') });
    this.seedInput = node('input', { type: 'number', min: 1, max: 99999, step: 1, className: 'tf-gen-semilla', 'aria-label': this.tr('numero'), title: this.tr('numero-ayuda') });
    this.seedInput.addEventListener('change', () => {
      const seed = Math.round(numberFrom(this.seedInput.value));
      if (Number.isFinite(seed) && seed >= 1) { this.gen.semilla = seed; this.schedulePreview(0); }
      this.seedInput.value = String(this.gen.semilla);
    });
    this.status = node('p', { className: 'tf-gen-aviso', role: 'status', 'aria-live': 'polite' });
    this.tabBar = node('div', { className: 'tf-gen-tabs', role: 'tablist' });
    this.controlPanel = node('div', { className: 'tf-gen-panel', role: 'tabpanel' });
    const title = node('h2', { textContent: `✨ ${this.tr('titulo')}` });
    const close = node('button', { className: 'tf-gen-x', type: 'button', textContent: '×', title: this.tr('cancelar'), 'aria-label': this.tr('cancelar'), 'on:click': () => this.cerrar() });
    const left = node('section', { className: 'tf-gen-izq' }, [this.tabBar, this.controlPanel]);
    const seedLabel = node('label', { className: 'tf-gen-num', title: this.tr('numero-ayuda') }, [node('span', { textContent: this.tr('numero') }), this.seedInput]);
    const randomButton = node('button', { className: 'btn contorno tf-gen-dado', type: 'button', id: 'tf-gen-dado', textContent: `🎲 ${this.tr('azar')}`, title: this.tr('azar-ayuda'), 'on:click': () => this.randomise() });
    const right = node('section', { className: 'tf-gen-der' }, [this.canvas, node('div', { className: 'tf-gen-fila' }, [seedLabel, randomButton]), this.status]);
    const header = node('header', { className: 'tf-gen-cab' }, [title, close]);
    const body = node('div', { className: 'tf-gen-cuerpo' }, [left, right]);
    const footer = node('footer', { className: 'tf-gen-pie' }, [
      node('button', { className: 'btn contorno', type: 'button', id: 'tf-gen-cancelar', textContent: this.tr('cancelar'), 'on:click': () => this.cerrar() }),
      node('button', { className: 'btn contorno', type: 'button', id: 'tf-gen-descargar', textContent: this.tr('descargar'), title: this.tr('descargar-ayuda'), 'on:click': () => this.descargar() }),
      node('button', { className: 'btn primario', type: 'button', id: 'tf-gen-usar', textContent: this.tr('usar'), title: this.tr('usar-ayuda'), 'on:click': () => this.usar() }),
    ]);
    dialog.append(header, body, footer);
    this.attachNameDragging();
    dialog.addEventListener('close', () => { if (this.dialog === dialog) this.cerrar(); });
    document.body.append(dialog);
    dialog.showModal();
    this.renderControls();
    this.schedulePreview(0);
    if (!fontData) fuenteGen().then(() => { if (this.dialog) this.schedulePreview(0); });
    return this;
  }

  tr(key, params = {}) {
    const phrase = GENERATOR_TEXT[key] || key;
    const translated = this.translate(phrase, params);
    return String(translated).replace(/\{(\w+)\}/g, (_, name) => String(params[name] ?? ''));
  }

  cerrar() {
    clearTimeout(this.previewTimer);
    this.previewTimer = null;
    const dialog = this.dialog;
    this.dialog = null;
    if (dialog) { if (dialog.open) dialog.close(); dialog.remove(); }
  }

  randomise() {
    this.gen = alAzar(this.gen);
    this.renderControls();
    this.schedulePreview(0);
  }

  renderControls() {
    if (!this.dialog) return;
    this.seedInput.value = String(this.gen.semilla);
    this.tabBar.replaceChildren(...TABS.map((tab) => node('button', {
      className: 'tf-gen-tab', type: 'button', role: 'tab', 'data-pestana': tab,
      'aria-selected': String(tab === this.tab), textContent: this.tr(`p.${tab}`),
      'on:click': () => { this.tab = tab; this.renderControls(); },
    })));
    const controls = this.tab === 'colores' ? this.colourControls() : this.parameterControls();
    this.controlPanel.replaceChildren(...controls);
  }

  colourControls() {
    const rows = COLOUR_CONTROLS.filter((entry) => !entry.visible || entry.visible(this.gen))
      .map((entry) => this.colourInput(entry.key, this.colores[entry.key]));
    const customBorder = Boolean(this.colores.borde);
    const checkbox = node('input', { type: 'checkbox', 'data-gen': 'borde-propio' });
    checkbox.checked = customBorder;
    checkbox.addEventListener('change', () => {
      this.colores.borde = checkbox.checked ? (this.colores.fondo === '#ffffff' ? '#c62828' : '#ffffff') : null;
      this.renderControls(); this.schedulePreview(0);
    });
    rows.push(node('label', { className: 'tf-gen-c', title: this.tr('a.borde-propio') }, [checkbox, node('span', { textContent: this.tr('k.borde-propio') })]));
    if (customBorder) rows.push(this.colourInput('borde', this.colores.borde));
    rows.push(node('p', { className: 'tf-gen-nota', textContent: this.tr('nota-colores') }));
    return rows;
  }

  parameterControls() {
    const rows = [];
    const definitions = CONTROLES[this.tab] || [];
    for (const definition of definitions) if (!definition.si || definition.si(this.gen)) rows.push(this.createControl(definition));
    if (this.tab === 'nombre') {
      rows.push(node('p', { className: 'tf-gen-nota', textContent: this.tr('nombre-mover') }));
      rows.push(node('button', { className: 'btn contorno', type: 'button', id: 'tf-gen-nombre-lugar', textContent: this.tr('nombre-lugar'), title: this.tr('nombre-lugar-ayuda'), 'on:click': () => { this.gen.nx = 0; this.gen.ny = 0; this.schedulePreview(0); } }));
    }
    return rows;
  }

  createControl(definition) {
    const key = definition.k, label = this.tr(`k.${key}`), title = HELP.has(key) ? this.tr(`a.${key}`) : null;
    if (definition.s) {
      const select = node('select', { 'data-gen': key });
      for (const value of definition.s) {
        const option = node('option', { value, textContent: this.tr(`o.${key}.${value}`) });
        option.selected = this.gen[key] === value;
        select.append(option);
      }
      select.addEventListener('change', () => { this.gen[key] = select.value; this.renderControls(); this.schedulePreview(0); });
      return node('label', { className: 'tf-gen-s', title }, [node('span', { textContent: label }), select]);
    }
    if (definition.t) {
      const input = node('input', { type: 'text', 'data-gen': key, maxlength: definition.t, placeholder: this.tr('nombre-ph') });
      input.value = this.gen[key] || '';
      input.addEventListener('input', () => { this.gen[key] = input.value; this.schedulePreview(); });
      return node('label', { className: 'tf-gen-s tf-gen-t', title }, [node('span', { textContent: label }), input]);
    }
    if (definition.c) {
      const input = node('input', { type: 'checkbox', 'data-gen': key });
      input.checked = Boolean(this.gen[key]);
      input.addEventListener('change', () => { this.gen[key] = input.checked; this.renderControls(); this.schedulePreview(0); });
      return node('label', { className: 'tf-gen-c', title }, [input, node('span', { textContent: label })]);
    }
    const [min, max, step, integer, unit] = definition.n;
    const input = node('input', { type: 'text', inputmode: 'decimal', 'data-gen': key, 'data-min': min, 'data-max': max });
    input.value = localNumber(this.gen[key]);
    const commit = () => {
      const parsed = numberFrom(input.value);
      if (!Number.isFinite(parsed)) return;
      const safe = Math.max(min, Math.min(max, integer ? Math.round(parsed) : parsed));
      this.gen[key] = safe;
      this.schedulePreview();
    };
    input.addEventListener('input', commit);
    input.addEventListener('change', () => { commit(); input.value = localNumber(this.gen[key]); });
    this.putSlider(input, { min, max, paso: step, entero: integer });
    return node('label', { className: 'tf-num tf-gen-n', title }, [node('span', { textContent: label }), input, unit ? node('small', { textContent: unit }) : null]);
  }

  colourInput(key, value) {
    const input = node('input', { type: 'color', 'data-gen-color': key, value: value || '#ffffff' });
    input.addEventListener('input', () => { this.colores[key] = input.value; this.schedulePreview(0); });
    return node('label', { className: 'tf-gen-s' }, [node('span', { textContent: this.tr(`color.${key}`) }), input]);
  }

  schedulePreview(delay = 120) {
    clearTimeout(this.previewTimer);
    this.previewTimer = setTimeout(() => this.drawPreview(), delay);
  }

  drawPreview() {
    if (!this.dialog) return;
    try {
      const result = generar(this.gen, { paso: 0.4, fuente: fontData });
      this.result = result;
      const surface = getComputedStyle(this.dialog).getPropertyValue('--superficie').trim() || '#20242c';
      pintarCapas(this.canvas, result, this.colores, surface);
      this.status.textContent = (result.avisos || []).map((warning) => this.tr(`aviso.${warning}`)).join(' ');
      this.dialog.dataset.listo = String(this.gen.semilla);
    } catch (error) {
      this.status.textContent = this.tr('error', { error: error?.message || '' });
    }
  }

  attachNameDragging() {
    const canvas = this.canvas;
    let drag = null;
    canvas.addEventListener('pointerdown', (event) => {
      if (!hasName(this.gen) || !canvas._escala || !canvas.clientWidth) return;
      drag = { startX: event.clientX, startY: event.clientY, x: finiteNumber(this.gen.nx), y: finiteNumber(this.gen.ny), factor: canvas.width / canvas.clientWidth / canvas._escala };
      canvas.setPointerCapture(event.pointerId);
    });
    canvas.addEventListener('pointermove', (event) => {
      if (!drag) return;
      this.gen.nx = Math.round((drag.x + (event.clientX - drag.startX) * drag.factor) * 10) / 10;
      this.gen.ny = Math.round((drag.y + (event.clientY - drag.startY) * drag.factor) * 10) / 10;
      this.schedulePreview(40);
    });
    const release = () => { if (drag) { drag = null; this.schedulePreview(0); } };
    canvas.addEventListener('pointerup', release);
    canvas.addEventListener('pointercancel', release);
  }

  _nombre() { return `${this.tr('patron-personalizado')} #${this.gen.semilla}`; }

  descargar() {
    const exportResult = svgDeGenerador(this.gen, this.colores);
    const svgMarkup = exportResult?.s?.texto;
    if (typeof svgMarkup !== 'string' || svgMarkup.trim() === '') return false;
    return descargarSvgLocal(svgMarkup, `patron-pcp-${this.gen.semilla}.svg`);
  }

  async usar() {
    const submitControl = this.dialog?.querySelector('#tf-gen-usar');
    if (submitControl) {
      submitControl.disabled = true;
      submitControl.setAttribute('aria-busy', 'true');
      submitControl.textContent = this.tr('armando');
    }

    try {
      await cederAlPintado();

      const settings = { ...this.gen };
      const colours = { ...this.colores };
      if (hasName(settings)) await fuenteGen();

      const output = svgDeGenerador(settings, colours);
      const svgText = output?.s?.texto;
      if (typeof svgText !== 'string' || svgText.trim().length === 0) return;

      const designRecord = [{
        tipo: 'generador',
        gen: settings,
        colores: colours,
      }];
      const resumeEditor = Boolean(this.reabrir);
      const designName = this._nombre();

      this.cerrar();
      await this.environment.cargarDiseno(
        output.s,
        output.elementos,
        'prensada',
        { diseno: designRecord, nombre: designName, seguir: resumeEditor },
      );
    } finally {
      if (submitControl?.isConnected) {
        submitControl.disabled = false;
        submitControl.removeAttribute('aria-busy');
        submitControl.textContent = this.tr('usar');
      }
    }
  }
}

function finiteNumber(value) { const result = Number(value); return Number.isFinite(result) ? result : 0; }

const thumbnailCache = new Map();
export function miniaturaGenerador(id, gen, colores) {
  if (thumbnailCache.has(id)) return thumbnailCache.get(id);
  const result = generar(nuevoGenerador(gen), { paso: 0.6, fuente: fontData });
  const svg = disenoASVG(elementosDeGenerador(result, { ...COLORES_GEN, ...colores }), {}, { margen: 1, dec: 1 });
  const data = svg.texto ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg.texto)}` : '';
  thumbnailCache.set(id, data);
  return data;
}

let stylesheetReady = false;
export function ponerEstilo() {
  if (stylesheetReady) return;
  stylesheetReady = true;
  const style = node('style');
  style.textContent = `
    .tf-gen{width:min(980px,calc(100vw - 28px));max-height:calc(100dvh - 28px);padding:0;border:1px solid var(--borde);border-radius:18px;background:var(--fondo);color:var(--tinta);box-shadow:0 24px 80px rgba(0,0,0,.32);overflow:auto}
    .tf-gen::backdrop{background:rgba(12,18,28,.62);backdrop-filter:blur(3px)}
    .tf-gen-cab{display:flex;align-items:center;gap:16px;justify-content:space-between;padding:15px 20px;background:var(--superficie);border-bottom:1px solid var(--borde)}
    .tf-gen-cab h2{margin:0;font-size:19px;font-weight:750;letter-spacing:-.02em}
    .tf-gen-x{width:36px;height:36px;border:1px solid var(--borde);border-radius:10px;background:transparent;color:var(--tinta-2);font-size:23px;cursor:pointer}
    .tf-gen-cuerpo{display:grid;grid-template-columns:minmax(280px,.9fr) minmax(320px,1.1fr);gap:22px;padding:20px}
    @media(max-width:720px){.tf-gen-cuerpo{grid-template-columns:minmax(0,1fr);gap:16px;padding:14px}.tf-gen-der{order:-1}}
    .tf-gen-tabs{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:5px;margin-bottom:16px}
    .tf-gen-tab{min-width:0;padding:8px 5px;border:1px solid var(--borde);border-radius:9px;background:var(--superficie);color:var(--tinta);font:inherit;font-size:12px;cursor:pointer}
    .tf-gen-tab[aria-selected=true]{background:var(--acento);color:#fff;border-color:var(--acento);font-weight:700}
    .tf-gen-panel{display:flex;flex-direction:column;gap:11px}
    .tf-gen-panel .tf-num{display:grid;grid-template-columns:minmax(0,1fr) minmax(90px,130px);align-items:center;gap:12px;font-size:13px}
    .tf-gen-s{display:grid;grid-template-columns:minmax(0,1fr) minmax(100px,150px);align-items:center;gap:12px;font-size:13px}
    .tf-gen-s select{width:100%;height:34px;padding:0 8px;border:1px solid var(--borde);border-radius:8px;background:var(--superficie);color:var(--tinta);font:inherit;font-size:13px}
    .tf-gen-s input[type=color]{justify-self:end;width:54px;height:32px;padding:2px;border:1px solid var(--borde);border-radius:8px;background:var(--superficie)}
    .tf-gen-c{display:flex;align-items:center;gap:9px;font-size:13px}.tf-gen-c input{accent-color:var(--acento)}
    .tf-gen-nota{margin:4px 0 0;padding:9px 11px;border-radius:8px;background:var(--superficie);font-size:12px;color:var(--tinta-2)}
    .tf-gen-der{display:flex;flex-direction:column;gap:12px;min-width:0}
    .tf-gen-lienzo{display:block;width:100%;aspect-ratio:1;border:1px solid var(--borde);border-radius:14px;background:var(--superficie);touch-action:none}
    .tf-gen-t input{min-width:0;width:100%;height:34px;padding:0 9px;border:1px solid var(--borde);border-radius:8px;background:var(--superficie);color:var(--tinta);font:inherit}
    .tf-gen-fila{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}
    .tf-gen-num{display:flex;align-items:center;gap:8px;font-size:13px}
    .tf-gen-semilla{width:92px;height:34px;padding:0 8px;border:1px solid var(--borde);border-radius:8px;background:var(--superficie);color:var(--tinta);font-family:var(--mono)}
    .tf-gen-aviso{min-height:1.2em;margin:0;font-size:12px;color:var(--peligro)}
    .tf-gen-pie{display:flex;justify-content:flex-end;flex-wrap:wrap;gap:9px;padding:15px 20px;background:var(--superficie);border-top:1px solid var(--borde)}
  `;
  document.head.append(style);
}

// Controlador de la sesión de diseño 2D de PCP. La sesión es la única fuente
// de verdad del documento y del historial; geometría, gestos y renderizado viven
// en módulos Core especializados y se comunican mediante contratos tipados.

import { FORMAS, cajaDe } from './design-shapes.mjs?build=2.1.0';
import { leerFuente, contornosTexto, FUENTE_PREDEFINIDA } from './design-text.mjs?build=2.1.0';
import { contornosDe, disenoASVG, ejemploEtiquetaTecnica, EJEMPLOS_DISENO } from './design-svg.mjs?build=2.1.0';
import { cloneDesignElements } from './design-document.mjs?build=2.1.0';
import { DesignEditorSession } from './design-editor-session.mjs?build=2.1.0';
import { createDesignViewport, clientPointToDesignCanvas, worldToScreen, screenToWorld, frameContainsBounds, designHandles, hitTestDesignElements, pointInDesignRings, resizeDesignElement } from './design-editor-geometry.mjs?build=2.1.0';
import { beginDesignGesture, updateDesignGesture, finishDesignGesture, designKeyboardAction } from './design-editor-gestures.mjs?build=2.1.0';
import { renderDesignCanvas } from './design-editor-canvas.mjs?build=2.1.0';
import { renderDesignPanel, renderDesignNumericFields } from './design-editor-panel.mjs?build=2.1.0';
import { PALETA_DISENO2D, MAX_PRINCIPIANTE_DISENO2D } from './design-editor-shared.mjs?build=2.1.0';
import { buildDesignEditorShell, bindDesignEditorEvents } from './design-editor-shell.mjs?build=2.1.0';
import { loadDesignFontResource } from './font-resource-loader.mjs?build=2.1.0';
import { publishDesignEditorMutation } from './design-editor-refresh.mjs?build=2.1.0';
import { arrangeDesignElements, snapDesignPoint, zoomDesignFrameAtPoint } from './design-editor-arrange.mjs?build=2.1.0';
import { createDesignProductPreset } from './design-product-presets.mjs?build=2.1.0';
import { decodeDesignImageFile, imageDataToDesignElements } from './design-image-import.mjs?build=2.1.0';
import { booleanDesignContours, offsetDesignContours, mirrorDesignContours, simplifyDesignContours, createDesignArrayOffsets, createDesignRadialArrayAngles } from './design-operations.mjs?build=2.1.0';
import { loadManifoldRuntime } from '../geometry/manifold-runtime.mjs?build=2.1.0';

const $ = (id) => document.getElementById(id);

function setDesignEditorSurface(panel, host, visible) {
  if (panel) panel.hidden = !visible;
  if (!host) return;
  if (visible) {
    host.dataset.tfDiseno = '';
    host.classList.add('tf-editor-diseno-activo');
  } else {
    host.removeAttribute('data-tf-diseno');
    host.classList.remove('tf-editor-diseno-activo');
  }
}
export const PALETA = PALETA_DISENO2D;
export const MAX_PRINCIPIANTE = MAX_PRINCIPIANTE_DISENO2D;
const RADIO_AGARRE = 7;
const GIRO_SEP = 26;
const r2 = (x) => Math.round(x * 100) / 100;
// The gesture engine receives a detached item, never a live reference from the document.
const cloneDesignElementForGesture = (e) => cloneDesignElements([e])[0];

export class EditorDiseno2D {
  constructor(t, { ponerDeslizador = () => {}, translate = (key) => key } = {}) {
    this.t = t;
    this.ponerDeslizador = ponerDeslizador;
    this.translate = translate;                 // EntornoTermo
    this.session = new DesignEditorSession({ historyLimit: 100 });
    this.maxColoresPrincipiante = MAX_PRINCIPIANTE;
    this.fuentes = {};
    this._cache = new WeakMap(); // geometría derivada, ligada a la identidad del elemento
    this._listaFuente = this._cargarFuente();
    this._selectedIndices = new Set();
    this.pageWidth = 220; this.pageHeight = 220;
    this.pieceThicknessMm = 2.4;
    this.showGrid = true; this.snapEnabled = false; this.gridStep = 5;
    this._panDrag = null; this._groupDrag = null; this._marqueeDrag = null; this._spacePressed = false;
    this.visible = false;
    this._armar();
  }

  get elementos() { return this.session.elements; }
  set elementos(value) { this.session.elements = value; }
  get sel() { return this.session.selectedIndex; }
  set sel(value) {
    this.session.selectedIndex = value;
    this._selectedIndices = value == null ? new Set() : new Set([value]);
  }
  get selectedIndices() {
    return [...this._selectedIndices].filter((index) => Number.isInteger(index) && index >= 0 && index < this.elementos.length).sort((a, b) => a - b);
  }
  _setSelection(indices, active = null) {
    const valid = [...new Set(indices)].filter((index) => Number.isInteger(index) && index >= 0 && index < this.elementos.length);
    this._selectedIndices = new Set(valid);
    const nextActive = valid.includes(active) ? active : (valid.at(-1) ?? null);
    this.session.selectedIndex = nextActive;
  }
  _reconcileSelection() {
    this._setSelection(this.selectedIndices, this.session.selectedIndex);
  }
  get historial() { return this.session.past; }
  set historial(value) { this.session.past = value; }
  get futuro() { return this.session.future; }
  set futuro(value) { this.session.future = value; }

  async _cargarFuente() {
    return loadDesignFontResource({
      fetchResource: (url) => globalThis.fetch(url),
      url: new URL('../../../assets/fonts/DejaVuSans.ttf', import.meta.url),
      target: this.fuentes,
      key: FUENTE_PREDEFINIDA,
      decode: leerFuente,
      invalidateCache: () => { this._cache = new WeakMap(); },
      isVisible: () => this.visible,
      repaint: () => this.pintar(),
      notify: (message, severity) => this.t.avisar?.(message, severity),
      logError: (error) => console.error(error),
    });
  }

  // ---------- pantalla ----------
  _armar() {
    const root = $('tf-diseno2d');
    const shell = buildDesignEditorShell(root, FORMAS);
    this.lienzo = shell.canvas;
    this.ctx = shell.context;
    this._disposeEvents = bindDesignEditorEvents(this, root, shell.canvas, shell.zone);
  }
  destruir() {
    this._disposeEvents?.();
    this._disposeEvents = null;
    this._cache = new WeakMap();
  }

  abrir(elementos = null) {
    if (elementos) {
      this.session.load(elementos);
      this._encuadre = null;
    }
    this.visible = true;
    setDesignEditorSurface($('tf-diseno2d'), $('entorno-termoformado'), true);
    this.cambiado = false;
    this._pintarPanel();
    this.pintar();
  }
  ocultar() {
    if (this.visible !== true) return false;

    this.visible = false;
    setDesignEditorSurface($('tf-diseno2d'), $('entorno-termoformado'), false);
    this.t._marcarPasos?.();
    return true;
  }

  // «← Volver»: sin diseño pasado, a la pantalla de antes (elegir cómo empezar); con uno, a la Pieza final que ya está
  salir() {
    this.ocultar();
    const onExit = this.t?.alSalirDelDiseno;
    if (typeof onExit === 'function') onExit.call(this.t);
  }

  // ---------- elementos ----------
  elegido() {
    const index = this.sel;
    if (!Number.isInteger(index) || index < 0) return null;
    return this.elementos[index] ?? null;
  }
  _colorNuevo() {
    const elements = this.elementos;
    const available = PALETA.find((candidate) => (
      !elements.some((element) => String(element.color).toLowerCase() === candidate.toLowerCase())
    ));
    return available ?? PALETA[elements.length % PALETA.length];
  }
  _centro() { const view = this._vista(); return view ? [r2(view.cx), r2(view.cy)] : [0, 0]; }
  agregarForma(forma) {
    if (!FORMAS[forma]) return;
    const [x, y] = this._centro();
    this.session.addShape(forma, { x, y }, this._colorNuevo());
    this._setSelection([this.session.selectedIndex], this.session.selectedIndex);
    this._cambio();
  }

  agregarTexto(texto = 'Texto') {
    const [x, y] = this._centro();
    this.session.addText(texto, { x, y }, this._colorNuevo());
    this._setSelection([this.session.selectedIndex], this.session.selectedIndex);
    this._cambio();
    const input = $('tf-d2-texto');
    input?.focus();
    input?.select();
  }

  rotarSeleccion(degrees = 90) {
    const indices = this.selectedIndices;
    if (!indices.length) return false;
    const boxes = indices.map((index) => cajaDe(this._datos(this.elementos[index]).anillos));
    const x0 = Math.min(...boxes.map((box) => box.x0)), x1 = Math.max(...boxes.map((box) => box.x1));
    const y0 = Math.min(...boxes.map((box) => box.y0)), y1 = Math.max(...boxes.map((box) => box.y1));
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    const angle = (Number(degrees) || 0) * Math.PI / 180;
    const cosine = Math.cos(angle), sine = Math.sin(angle);
    this.session.record();
    for (const index of indices) {
      const element = this.elementos[index];
      const dx = element.x - cx, dy = element.y - cy;
      element.x = r2(cx + dx * cosine - dy * sine);
      element.y = r2(cy + dx * sine + dy * cosine);
      element.giro = r2((((Number(element.giro) || 0) + degrees) % 360 + 360) % 360);
    }
    this.session.revision++;
    this.cambiado = true; this._reencuadrar(); this._cambio();
    return true;
  }

  duplicar() {
    const indices = this.selectedIndices;
    if (!indices.length) return;
    if (indices.length === 1) {
      if (this.session.duplicate(5)) this._setSelection([this.session.selectedIndex], this.session.selectedIndex);
    } else {
      this.session.record();
      const copies = cloneDesignElements(indices.map((index) => this.elementos[index]));
      const start = this.elementos.length;
      copies.forEach((element) => { element.x = r2(element.x + 5); element.y = r2(element.y + 5); });
      this.elementos.push(...copies);
      this.session.selectedIndex = start + copies.length - 1;
      this._setSelection(copies.map((_, index) => start + index), this.session.selectedIndex);
      this.session.revision++;
    }
    this._cambio();
  }
  borrar() {
    const indices = this.selectedIndices;
    if (!indices.length) return;
    if (indices.length === 1) this.session.remove();
    else {
      this.session.record();
      const remove = new Set(indices);
      this.elementos = this.elementos.filter((_, index) => !remove.has(index));
      this.session.selectedIndex = null;
      this.session.revision++;
    }
    this._setSelection([], null);
    this._cambio();
  }

  borrarTodo({ confirmar = true } = {}) {
    if (!this.elementos.length) return false;
    if (confirmar && typeof globalThis.confirm === 'function' && !globalThis.confirm(this.translate('¿Seguro que quieres borrar todos los elementos? Puedes deshacerlo con Ctrl+Z.'))) return false;
    if (!this.session.clear()) return false;
    this._setSelection([], null);
    this._cache = new WeakMap();
    this._imagePlacement = null;
    this._encuadre = null;
    this._cambio();
    this.t.avisar?.(this.translate('Se han eliminado todos los elementos.'), 'success');
    return true;
  }

  alinear(mode) {
    const indices = this.selectedIndices;
    if (!indices.length) return false;
    const boundsFor = (element) => cajaDe(this._datos(element).anillos);
    const snapshot = this.session.snapshot();
    const changed = arrangeDesignElements(this.elementos, indices, boundsFor, mode, {
      width: this.pageWidth, height: this.pageHeight,
    });
    if (!changed) return false;
    this.session.finishGesture(snapshot, true);
    this._reencuadrar();
    this._cambio();
    return true;
  }

  setPageDimension(axis, rawValue) {
    const value = Number(rawValue);
    if (!Number.isFinite(value) || value < 50 || value > 1000) {
      const input = $(axis === 'width' ? 'tf-d2-page-width' : 'tf-d2-page-height');
      if (input) input.value = String(axis === 'width' ? this.pageWidth : this.pageHeight);
      return false;
    }
    if (axis === 'width') this.pageWidth = Math.round(value * 10) / 10;
    else if (axis === 'height') this.pageHeight = Math.round(value * 10) / 10;
    else return false;
    this._encuadre = null;
    this.pintar();
    return true;
  }

  setPieceThickness(rawValue) {
    const value = Number(rawValue);
    const input = $('tf-d2-piece-thickness');
    if (!Number.isFinite(value) || value < 0.4 || value > 60) {
      if (input) input.value = String(this.pieceThicknessMm);
      this.t.avisar?.(this.translate('El grosor de la pieza debe estar entre 0,4 y 60 mm.'), 'warning');
      return false;
    }
    this.pieceThicknessMm = Math.round(value * 10) / 10;
    if (input && document.activeElement !== input) input.value = String(this.pieceThicknessMm);
    return true;
  }
  setGridVisible(value) { this.showGrid = Boolean(value); this.pintar(); }
  ajustarVista() { this._encuadre = null; this.pintar(); }
  zoom(factor) {
    const view = this._vista();
    if (!view) return;
    const point = [view.w / 2, view.h / 2];
    this._encuadre = zoomDesignFrameAtPoint(view, this._encuadre || view.frame, point, factor);
    this.pintar();
  }
  _rueda(event) {
    const view = this._vista();
    if (!view) return;
    const point = this._punto(event);
    const factor = Math.exp(-Number(event.deltaY || 0) * 0.0015);
    this._encuadre = zoomDesignFrameAtPoint(view, this._encuadre || view.frame, point, factor);
    this.pintar();
  }
  _teclaSoltar(event) { if (event.code === 'Space' || event.key === ' ') this._spacePressed = false; }

  // Positive direction raises the selected layer; negative direction lowers it.
  mover(direction) { if (this.session.reorder(direction)) this._cambio(); }
  ponerColor(colour) { if (this.session.setColour(colour)) this._cambio(); }

  cargarEjemplo(id = 'etiqueta-tecnica') {
    const example = EJEMPLOS_DISENO.find((item) => item.id === id) || EJEMPLOS_DISENO[0];
    const sample = example?.elementos?.() || ejemploEtiquetaTecnica();
    this.session.replace(sample, sample.length - 1);
    this._setSelection([sample.length - 1], sample.length - 1);
    this._encuadre = null;
    this._imagePlacement = null;
    this._cambio();
    return { id: example.id, count: sample.length };
  }

  insertarProducto(id) {
    const preset = createDesignProductPreset(id);
    const [centerX, centerY] = this._centro();
    const elements = preset.elements.map((element) => ({
      ...element,
      x: r2((Number(element.x) || 0) + centerX),
      y: r2((Number(element.y) || 0) + centerY),
      anillos: element.anillos?.map((ring) => ring.map(([x, y]) => [x, y])),
    }));
    this.session.record();
    const start = this.elementos.length;
    this.elementos.push(...elements);
    this.session.revision++;
    this._setSelection(elements.map((_, index) => start + index), start + elements.length - 1);
    this._imagePlacement = { ...preset.image };
    this._cache = new WeakMap();
    this._reencuadrar();
    this._cambio();
    this.t.avisar?.(this.translate('Plantilla de producto añadida. Edita sus piezas o importa una imagen.'), 'success');
    return { count: elements.length, image: { ...preset.image } };
  }

  async importarImagenArchivo(file, { colours = 4, widthMm = null } = {}) {
    const image = await decodeDesignImageFile(file, { maxDimension: 180 });
    const placement = this._imagePlacement || { widthMm: 36, maxHeightMm: 95, x: 0, y: 0 };
    const [centerX, centerY] = this._centro();
    const result = imageDataToDesignElements(image, {
      colours,
      widthMm: Number(widthMm) > 0 ? Number(widthMm) : placement.widthMm,
      maxHeightMm: placement.maxHeightMm,
      x: centerX + (Number(placement.x) || 0),
      y: centerY + (Number(placement.y) || 0),
    });
    this.session.record();
    const start = this.elementos.length;
    this.elementos.push(...result.elements);
    this.session.revision++;
    this._setSelection(result.elements.map((_, index) => start + index), start + result.elements.length - 1);
    this._cache = new WeakMap();
    this._reencuadrar();
    this._cambio();
    this.t.avisar?.(this.translate('Imagen convertida en {n} capas editables de color.', { n: result.elements.length }), 'success');
    return result;
  }

  _crearTrazoDesdeContornos(contours, source) {
    return {
      tipo: 'trazo', x: 0, y: 0, giro: 0,
      color: String(source?.color || this._colorNuevo()),
      anillos: contours.map((ring) => ring.map(([x, y]) => [r2(x), r2(y)])),
    };
  }
  _contornosSeleccionados(indices = this.selectedIndices) {
    return indices.map((index) => {
      const element = this.elementos[index];
      const contours = element ? this._datos(element).anillos : [];
      if (!contours?.length) throw new RangeError('El objeto no contiene un contorno cerrado válido.');
      return { index, element, contours };
    });
  }
  _reemplazarSeleccionConTrazos(replacements) {
    const indices = [...replacements.keys()].sort((a, b) => a - b);
    if (!indices.length) return false;
    this.session.record();
    for (const [index, element] of replacements) this.elementos[index] = element;
    this.session.revision++;
    this._cache = new WeakMap();
    this._setSelection(indices, indices.at(-1));
    this._reencuadrar();
    this._cambio();
    return true;
  }

  async operacionBooleana(operation = 'union') {
    const indices = this.selectedIndices;
    if (indices.length < 2) {
      this.t.avisar?.(this.translate('Selecciona al menos dos objetos cerrados para la operación.'), 'warning');
      return false;
    }
    try {
      await this._listaFuente;
      const selected = this._contornosSeleccionados(indices);
      const runtime = await loadManifoldRuntime();
      const result = booleanDesignContours(runtime, selected.map((item) => item.contours), operation);
      const selectedSet = new Set(indices);
      const firstIndex = indices[0];
      const output = [];
      let resultIndex = -1;
      for (let index = 0; index < this.elementos.length; index += 1) {
        if (index === firstIndex) {
          resultIndex = output.length;
          output.push(this._crearTrazoDesdeContornos(result.contours, selected[0].element));
        }
        if (!selectedSet.has(index)) output.push(this.elementos[index]);
      }
      this.session.record();
      this.elementos = output;
      this.session.revision++;
      this._cache = new WeakMap();
      this._setSelection([resultIndex], resultIndex);
      this._reencuadrar();
      this._cambio();
      this.t.avisar?.(this.translate('Operación vectorial completada: {n} contornos generados.', { n: result.contourCount }), 'success');
      return result;
    } catch (error) {
      console.error('[PCP Diseño 2D] Operación booleana fallida:', error);
      this.t.avisar?.(this.translate('No se pudo completar la operación vectorial.'), 'error');
      return false;
    }
  }

  async desfasarSeleccion(distance, join = 'Round') {
    const indices = this.selectedIndices;
    const amount = Number(distance);
    if (!indices.length) {
      this.t.avisar?.(this.translate('Selecciona al menos un objeto con contorno cerrado.'), 'warning');
      return false;
    }
    if (!Number.isFinite(amount) || Math.abs(amount) < 0.001 || Math.abs(amount) > 100) {
      this.t.avisar?.(this.translate('El desfase debe estar entre 0,001 y 100 mm.'), 'warning');
      return false;
    }
    try {
      await this._listaFuente;
      const selected = this._contornosSeleccionados(indices);
      const runtime = await loadManifoldRuntime();
      const replacements = new Map();
      for (const item of selected) {
        const result = offsetDesignContours(runtime, item.contours, amount, { join });
        replacements.set(item.index, this._crearTrazoDesdeContornos(result.contours, item.element));
      }
      this._reemplazarSeleccionConTrazos(replacements);
      this.t.avisar?.(this.translate('Desfase aplicado a {n} objetos.', { n: replacements.size }), 'success');
      return true;
    } catch (error) {
      console.error('[PCP Diseño 2D] Desfase de contorno fallido:', error);
      this.t.avisar?.(this.translate('No se pudo aplicar el desfase al contorno.'), 'error');
      return false;
    }
  }

  async espejarSeleccion(axis = 'x') {
    const indices = this.selectedIndices;
    if (!indices.length) {
      this.t.avisar?.(this.translate('Selecciona al menos un objeto para espejar.'), 'warning');
      return false;
    }
    try {
      await this._listaFuente;
      const selected = this._contornosSeleccionados(indices);
      const allRings = selected.flatMap((item) => item.contours);
      const bounds = cajaDe(allRings);
      const origin = axis === 'x' ? (bounds.x0 + bounds.x1) / 2 : (bounds.y0 + bounds.y1) / 2;
      const replacements = new Map(selected.map((item) => [
        item.index,
        this._crearTrazoDesdeContornos(mirrorDesignContours(item.contours, axis, origin), item.element),
      ]));
      this._reemplazarSeleccionConTrazos(replacements);
      this.t.avisar?.(this.translate('Espejo aplicado a {n} objetos.' , { n: replacements.size }), 'success');
      return true;
    } catch (error) {
      console.error('[PCP Diseño 2D] Espejo fallido:', error);
      this.t.avisar?.(this.translate('No se pudo espejar la selección.'), 'error');
      return false;
    }
  }

  crearMatriz2D(options = {}) {
    const indices = this.selectedIndices;
    if (!indices.length) {
      this.t.avisar?.(this.translate('Selecciona al menos un objeto para generar una matriz de copias.'), 'warning');
      return false;
    }
    try {
      const offsets = createDesignArrayOffsets(options);
      const total = offsets.length * indices.length;
      if (total < 1) {
        this.t.avisar?.(this.translate('No se han indicado copias adicionales.'), 'warning');
        return false;
      }
      if (total + this.elementos.length > 500) throw new RangeError('La matriz no puede superar 500 piezas.');
      const source = cloneDesignElements(indices.map((index) => this.elementos[index]));
      this.session.record();
      const start = this.elementos.length;
      for (const offset of offsets) {
        for (const original of source) {
          const copy = cloneDesignElements([original])[0];
          copy.x = r2((Number(copy.x) || 0) + offset.x);
          copy.y = r2((Number(copy.y) || 0) + offset.y);
          this.elementos.push(copy);
        }
      }
      const created = Array.from({ length: total }, (_, offset) => start + offset);
      this.session.revision++;
      this._setSelection(created, created.at(-1));
      this._reencuadrar();
      this._cambio();
      this.t.avisar?.(this.translate('Matriz creada: {n} copias añadidas.', { n: total }), 'success');
      return { count: total, indices: created };
    } catch (error) {
      console.error('[PCP Diseño 2D] Matriz 2D fallida:', error);
      this.t.avisar?.(this.translate(error instanceof RangeError && error.message.includes('500') ? 'La matriz no puede superar 500 piezas.' : 'No se pudo crear la matriz de copias.'), 'error');
      return false;
    }
  }

  crearMatrizRadial(options = {}) {
    const indices = this.selectedIndices;
    if (!indices.length) {
      this.t.avisar?.(this.translate('Selecciona al menos un objeto para generar una matriz radial.'), 'warning');
      return false;
    }
    try {
      const placements = createDesignRadialArrayAngles(options);
      const originals = cloneDesignElements(indices.map((index) => this.elementos[index]));
      const selected = this._contornosSeleccionados(indices);
      const bounds = cajaDe(selected.flatMap((item) => item.contours));
      const centreX = (bounds.x0 + bounds.x1) / 2;
      const centreY = (bounds.y0 + bounds.y1) / 2;
      const total = placements.length * originals.length;
      if (total + this.elementos.length > 500) throw new RangeError('La matriz no puede superar 500 piezas.');
      this.session.record();
      const start = this.elementos.length;
      for (const placement of placements) {
        const radians = placement.angle * Math.PI / 180;
        const cosine = Math.cos(radians), sine = Math.sin(radians);
        for (let itemIndex = 0; itemIndex < originals.length; itemIndex += 1) {
          const original = originals[itemIndex];
          if (original.tipo === 'trazo') {
            const contours = selected[itemIndex].contours.map((ring) => ring.map(([x, y]) => {
              const dx = x - centreX, dy = y - centreY;
              return [r2(centreX + dx * cosine - dy * sine), r2(centreY + dx * sine + dy * cosine)];
            }));
            this.elementos.push(this._crearTrazoDesdeContornos(contours, original));
          } else {
            const copy = cloneDesignElements([original])[0];
            const dx = (Number(copy.x) || 0) - centreX;
            const dy = (Number(copy.y) || 0) - centreY;
            copy.x = r2(centreX + dx * cosine - dy * sine);
            copy.y = r2(centreY + dx * sine + dy * cosine);
            copy.giro = r2(((Number(copy.giro) || 0) + placement.angle) % 360);
            this.elementos.push(copy);
          }
        }
      }
      const created = Array.from({ length: total }, (_, offset) => start + offset);
      this.session.revision++;
      this._cache = new WeakMap();
      this._setSelection(created, created.at(-1));
      this._reencuadrar();
      this._cambio();
      this.t.avisar?.(this.translate('Matriz radial creada: {n} copias añadidas.', { n: total }), 'success');
      return { count: total, indices: created, centre: [centreX, centreY] };
    } catch (error) {
      console.error('[PCP Diseño 2D] Matriz radial fallida:', error);
      this.t.avisar?.(this.translate(error instanceof RangeError && error.message.includes('500') ? 'La matriz no puede superar 500 piezas.' : 'No se pudo crear la matriz radial.'), 'error');
      return false;
    }
  }

  async simplificarSeleccion(tolerance = 0.05) {
    const indices = this.selectedIndices;
    if (!indices.length) {
      this.t.avisar?.(this.translate('Selecciona al menos un objeto para simplificar.'), 'warning');
      return false;
    }
    try {
      await this._listaFuente;
      const selected = this._contornosSeleccionados(indices);
      const replacements = new Map(selected.map((item) => [
        item.index,
        this._crearTrazoDesdeContornos(simplifyDesignContours(item.contours, tolerance), item.element),
      ]));
      const before = selected.reduce((sum, item) => sum + item.contours.reduce((count, ring) => count + ring.length, 0), 0);
      const after = [...replacements.values()].reduce((sum, item) => sum + item.anillos.reduce((count, ring) => count + ring.length, 0), 0);
      this._reemplazarSeleccionConTrazos(replacements);
      this.t.avisar?.(this.translate('Contornos simplificados: {before} a {after} nodos.', { before, after }), 'success');
      return { before, after };
    } catch (error) {
      console.error('[PCP Diseño 2D] Simplificación fallida:', error);
      this.t.avisar?.(this.translate('No se pudieron simplificar los contornos.'), 'error');
      return false;
    }
  }

  // ---------- document history ----------
  _foto() { this.session.record(); }
  _guardar() { this._cambio(); }
  deshacer() { if (this.session.undo()) this._cambio(); }
  rehacer() { if (this.session.redo()) this._cambio(); }
  _cambio() { this._reconcileSelection(); publishDesignEditorMutation(this); }

  // ---------- contornos (con caché) ----------
  _datos(element) {
    const fontKey = element.fuente || FUENTE_PREDEFINIDA;
    const font = this.fuentes[fontKey] || null;
    const fingerprint = JSON.stringify([
      element.tipo, element.forma, element.texto, fontKey,
      element.ancho, element.alto, element.radio, element.puntas,
      element.interior, element.lados, element.espaciado,
      element.x, element.y, element.giro,
    ]);
    const cached = this._cache.get(element);
    if (cached?.fingerprint === fingerprint && cached.font === font) return cached;

    let rings;
    let localBounds;
    try {
      rings = contornosDe(element, this.fuentes);
      if (element.tipo === 'texto') {
        const metrics = contornosTexto(font, element.texto, element);
        localBounds = { w: metrics.ancho, h: metrics.alto };
      } else if (element.tipo === 'trazo') {
        const bounds = cajaDe(rings);
        localBounds = { w: Math.max(0.1, bounds.x1 - bounds.x0), h: Math.max(0.1, bounds.y1 - bounds.y0) };
      } else {
        const circular = element.forma === 'circulo';
        const diameter = Math.min(element.ancho, element.alto);
        localBounds = circular
          ? { w: diameter, h: diameter }
          : { w: element.ancho, h: element.alto };
      }
    } catch {
      rings = [];
      localBounds = { w: 0, h: 0 };
    }

    const result = { fingerprint, font, anillos: rings, local: localBounds, camino: null };
    this._cache.set(element, result);
    return result;
  }

  cajaTotal() {
    const rings = [];
    for (const element of this.elementos) {
      const geometry = this._datos(element);
      if (!Array.isArray(geometry.anillos)) continue;
      for (const ring of geometry.anillos) rings.push(ring);
    }
    if (rings.length === 0) return null;

    const bounds = cajaDe(rings);
    return {
      ...bounds,
      ancho: bounds.x1 - bounds.x0,
      alto: bounds.y1 - bounds.y0,
    };
  }

  // ---------- vista: mm ↔ px ----------
  _vista() {
    const canvas = this.lienzo;
    if (!canvas) return null;

    const width = Number(canvas.clientWidth) || 0;
    const height = Number(canvas.clientHeight) || 0;
    if (width <= 0 || height <= 0) return null;

    const designBounds = this.cajaTotal();
    const pageBounds = { x0: -this.pageWidth / 2, y0: -this.pageHeight / 2, x1: this.pageWidth / 2, y1: this.pageHeight / 2 };
    const bounds = designBounds ? {
      x0: Math.min(pageBounds.x0, designBounds.x0), y0: Math.min(pageBounds.y0, designBounds.y0),
      x1: Math.max(pageBounds.x1, designBounds.x1), y1: Math.max(pageBounds.y1, designBounds.y1),
    } : pageBounds;
    const view = createDesignViewport(width, height, bounds, this._encuadre);
    if (!view) return null;

    if (this._encuadre == null) {
      this._encuadre = {
        cx: view.cx,
        cy: view.cy,
        mw: view.frame.mw,
        mh: view.frame.mh,
      };
    }
    return view;
  }
  _aPx(view, point) { return worldToScreen(view, point); }
  _aMm(view, x, y) { return screenToWorld(view, x, y); }
  // vuelve a encuadrar cuando lo dibujado se sale de la mesa (no mientras se arrastra)
  _reencuadrar() {
    const designBounds = this.cajaTotal();
    const bounds = designBounds ? {
      x0: Math.min(-this.pageWidth / 2, designBounds.x0), y0: Math.min(-this.pageHeight / 2, designBounds.y0),
      x1: Math.max(this.pageWidth / 2, designBounds.x1), y1: Math.max(this.pageHeight / 2, designBounds.y1),
    } : { x0: -this.pageWidth / 2, y0: -this.pageHeight / 2, x1: this.pageWidth / 2, y1: this.pageHeight / 2 };
    if (this._encuadre && !frameContainsBounds(this._encuadre, bounds)) this._encuadre = null;
  }

  // ---------- dibujo ----------
  pintar() {
    const view = this._vista();
    if (!view) return;
    renderDesignCanvas({
      canvas: this.lienzo,
      context: this.ctx,
      view,
      elements: this.elementos,
      selectedElement: this.elegido(),
      dataFor: (element) => this._datos(element),
      handlesFor: (element) => this._agarraderas(view, element),
      measureNode: $('tf-d2-medida'),
      actionButtons: [],
      devicePixelRatio: window.devicePixelRatio || 1,
      pageWidth: this.pageWidth, pageHeight: this.pageHeight, showGrid: this.showGrid, gridStep: this.gridStep,
      selectedIndices: this.selectedIndices,
      selectionMarquee: this._marqueeDrag?.moved ? this._marqueeDrag : null,
    });
    this._botones();
  }

  // agarraderas del elegido, en px: 4 esquinas (estirar parejo), 4 lados (estirar libre) y girar (arriba)
  _agarraderas(view, element) {
    return designHandles(view, element, this._datos(element).local, GIRO_SEP);
  }

  // ---------- ratón y dedo ----------
  _punto(ev) { return clientPointToDesignCanvas(ev, this.lienzo); }
  _tocado(view, px, py) {
    const [x, y] = this._aMm(view, px, py);
    return hitTestDesignElements(this.elementos, x, y, {
      ringsFor: (element) => this._datos(element).anillos,
      boundsFor: (element) => cajaDe(this._datos(element).anillos),
    });
  }
  _abajo(event) {
    const view = this._vista();
    if (!view) return;
    const screenPoint = this._punto(event);
    if (event.button === 2 || event.button === 1 || (event.button === 0 && this._spacePressed)) {
      event.preventDefault?.();
      this._panDrag = { x: screenPoint[0], y: screenPoint[1], pointerId: event.pointerId };
      this.lienzo.setPointerCapture?.(event.pointerId);
      $('tf-d2-zona')?.classList.add('is-panning');
      return;
    }
    if (event.button != null && event.button !== 0) return;

    const hit = this._tocado(view, screenPoint[0], screenPoint[1]);
    const activeForGrip = this.elegido();
    const gripSet = activeForGrip ? this._agarraderas(view, activeForGrip) : null;
    const gripPoints = gripSet?.points || (gripSet?.lista || []).map((item) => ({
      type: item.type || ({ esquina: 'corner', lado: 'side', giro: 'rotate' }[item.tipo] || item.tipo),
      point: item.point || item.p,
    }));
    const onActiveGrip = gripPoints.some((item) => item.point && Math.hypot(item.point[0] - screenPoint[0], item.point[1] - screenPoint[1]) <= RADIO_AGARRE + 3);
    if (event.shiftKey && hit != null) {
      const next = new Set(this.selectedIndices);
      if (next.has(hit)) next.delete(hit); else next.add(hit);
      this._setSelection([...next], next.has(hit) ? hit : [...next].at(-1) ?? null);
      this._pintarPanel(); this.pintar();
      return;
    }
    if (hit == null && !onActiveGrip) {
      this._marqueeDrag = { start: screenPoint, current: screenPoint, pointerId: event.pointerId, moved: false, additive: Boolean(event.shiftKey) };
      this.lienzo.setPointerCapture?.(event.pointerId);
      return;
    }

    if (hit != null && this.selectedIndices.length > 1 && this._selectedIndices.has(hit)) {
      const world = this._aMm(view, screenPoint[0], screenPoint[1]);
      this._groupDrag = {
        startDocument: this.session.snapshot(), startWorld: world,
        records: this.selectedIndices.map((index) => ({ index, x: this.elementos[index].x, y: this.elementos[index].y })),
        changed: false, pointerId: event.pointerId,
      };
      this.lienzo.setPointerCapture?.(event.pointerId);
      return;
    }

    const result = beginDesignGesture({
      elements: this.elementos,
      selectedIndex: this.sel,
      screenPoint,
      view,
      handlesFor: (element) => {
        const handles = this._agarraderas(view, element);
        if (handles.points) return handles;
        return { points: (handles.lista || []).map((item) => ({ ...item, type: ({ esquina: 'corner', lado: 'side', giro: 'rotate' }[item.tipo] || item.tipo), point: item.point || item.p })) };
      },
      getLocalBox: (element) => {
        const local = this._datos(element).local;
        return { w: local.w ?? local.x, h: local.h ?? local.y };
      },
      getRings: (element) => this._datos(element).anillos,
      getBounds: (element) => cajaDe(this._datos(element).anillos),
      cloneAtIndex: (index) => cloneDesignElementForGesture(this.elementos[index]),
      hitRadius: RADIO_AGARRE + 3,
    });
    this.sel = result.selectedIndex;
    this._pintarPanel();
    this.pintar();
    if (!result.gesture) return;
    this._arr = result.gesture;
    this._arr.tipo = this._arr.kind;
    this._arr.e0 = this._arr.original;
    this._arr.foto = this._arr.startDocument;
    this._arr.movido = false;
    this._arr.local = this._arr.localBox;
    this._arr.a = this._arr.anchor;
    this._arr.mm = this._arr.startWorld;
    this.lienzo.setPointerCapture(event.pointerId);
  }
  _actualizarCoordenadas(view, screenPoint) {
    const node = $('tf-d2-coordenadas');
    if (!node || !view || !screenPoint) return;
    const [x, y] = this._aMm(view, screenPoint[0], screenPoint[1]);
    const format = (value) => (Math.round(value * 100) / 100).toFixed(2).replace('.', ',');
    node.textContent = this.translate('Coordenadas: X {x} mm · Y {y} mm', { x: format(x), y: format(y) });
  }

  _mover(event) {
    const view = this._vista();
    if (!view) return;
    const screenPoint = this._punto(event);
    this._actualizarCoordenadas(view, screenPoint);
    if (this._panDrag) {
      if (this._panDrag.pointerId != null && event.pointerId !== this._panDrag.pointerId) return;
      const dx = screenPoint[0] - this._panDrag.x, dy = screenPoint[1] - this._panDrag.y;
      const frame = this._encuadre || view.frame;
      this._encuadre = { ...frame, cx: frame.cx - dx / view.k, cy: frame.cy - dy / view.k };
      this._panDrag.x = screenPoint[0]; this._panDrag.y = screenPoint[1];
      this.pintar();
      return;
    }
    if (this._marqueeDrag) {
      if (this._marqueeDrag.pointerId != null && event.pointerId !== this._marqueeDrag.pointerId) return;
      this._marqueeDrag.current = screenPoint;
      this._marqueeDrag.moved = Math.hypot(screenPoint[0] - this._marqueeDrag.start[0], screenPoint[1] - this._marqueeDrag.start[1]) >= 4;
      this.pintar();
      return;
    }
    if (this._groupDrag) {
      if (this._groupDrag.pointerId != null && event.pointerId !== this._groupDrag.pointerId) return;
      const world = this._aMm(view, screenPoint[0], screenPoint[1]);
      let dx = world[0] - this._groupDrag.startWorld[0], dy = world[1] - this._groupDrag.startWorld[1];
      if (this.snapEnabled) [dx, dy] = snapDesignPoint([dx, dy], this.gridStep);
      for (const record of this._groupDrag.records) {
        const element = this.elementos[record.index];
        if (!element) continue;
        element.x = r2(record.x + dx); element.y = r2(record.y + dy);
      }
      this._groupDrag.changed = Math.abs(dx) + Math.abs(dy) > 0;
      if (this._groupDrag.changed) this.pintar();
      return;
    }
    if (!this._arr) {
      const selected = this.elegido();
      const handles = selected ? this._agarraderas(view, selected).points : [];
      const grip = handles.find((item) => Math.hypot(item.point[0] - screenPoint[0], item.point[1] - screenPoint[1]) <= RADIO_AGARRE + 3);
      this.lienzo.style.cursor = grip
        ? (grip.type === 'rotate' ? 'grab' : 'nwse-resize')
        : this._tocado(view, screenPoint[0], screenPoint[1]) != null ? 'move' : 'default';
      return;
    }
    let updatePoint = screenPoint;
    if (this.snapEnabled && this._arr.kind === 'move') {
      const world = this._aMm(view, screenPoint[0], screenPoint[1]);
      const dx = Math.round((world[0] - this._arr.startWorld[0]) / this.gridStep) * this.gridStep;
      const dy = Math.round((world[1] - this._arr.startWorld[1]) / this.gridStep) * this.gridStep;
      updatePoint = this._aPx(view, [this._arr.startWorld[0] + dx, this._arr.startWorld[1] + dy]);
    }
    const moved = updateDesignGesture({ elements: this.elementos, gesture: this._arr, screenPoint: updatePoint, view, altKey: event.altKey });
    this._arr.movido = this._arr.changed;
    if (!moved) return;
    const activeElement = this.elementos[this._arr.elementIndex];
    if (activeElement) this._cache.delete(activeElement);
    this.pintar(); this._pintarNumeros();
  }
  _arriba(event) {
    try { this.lienzo.releasePointerCapture(event.pointerId); } catch { /* pointer capture may already have been released */ }
    if (this._panDrag) {
      this._panDrag = null;
      $('tf-d2-zona')?.classList.remove('is-panning');
      return;
    }
    if (this._marqueeDrag) {
      const drag = this._marqueeDrag; this._marqueeDrag = null;
      if (drag.moved) {
        const a = this._aMm(this._vista(), drag.start[0], drag.start[1]);
        const b = this._aMm(this._vista(), drag.current[0], drag.current[1]);
        const region = { x0: Math.min(a[0], b[0]), x1: Math.max(a[0], b[0]), y0: Math.min(a[1], b[1]), y1: Math.max(a[1], b[1]) };
        const selected = drag.additive ? new Set(this.selectedIndices) : new Set();
        this.elementos.forEach((element, index) => {
          const box = cajaDe(this._datos(element).anillos);
          if (box && box.x1 >= region.x0 && box.x0 <= region.x1 && box.y1 >= region.y0 && box.y0 <= region.y1) selected.add(index);
        });
        this._setSelection([...selected], [...selected].at(-1) ?? null);
      } else if (!drag.additive) this._setSelection([], null);
      this._pintarPanel(); this.pintar();
      return;
    }
    if (this._groupDrag) {
      const drag = this._groupDrag; this._groupDrag = null;
      if (drag.changed) {
        this.session.finishGesture(drag.startDocument, true);
        this._reencuadrar(); this._cambio();
      }
      return;
    }
    const gesture = this._arr;
    this._arr = null;
    const snapshot = finishDesignGesture(gesture);
    if (!snapshot) return;
    this.session.finishGesture(snapshot, true);
    this.cambiado = true;
    this._reencuadrar(); this._pintarPanel(); this.pintar();
  }

  _tecla(event) {
    if (!this.visible) return;
    if ((event.code === 'Space' || event.key === ' ') && ['BODY', 'CANVAS'].includes(String(event.target?.tagName || '').toUpperCase())) { this._spacePressed = true; event.preventDefault?.(); return; }
    const action = designKeyboardAction(event);
    if (!action) return;
    if (action.preventDefault) event.preventDefault();
    if (action.type === 'undo') this.deshacer();
    else if (action.type === 'redo') this.rehacer();
    else if (action.type === 'duplicate') this.duplicar();
    else if (action.type === 'delete') { if (this.selectedIndices.length) this.borrar(); }
    else if (action.type === 'deselect') { this._setSelection([], null); this._pintarPanel(); this.pintar(); }
    else if (action.type === 'nudge') {
      const indices = this.selectedIndices;
      if (!indices.length) return;
      if (!action.repeated) { this._foto(); this.session.revision++; }
      for (const index of indices) {
        const element = this.elementos[index];
        element.x = r2(element.x + action.vector[0] * action.distance);
        element.y = r2(element.y + action.vector[1] * action.distance);
      }
      this.cambiado = true;
      this.pintar();
      this._pintarNumeros();
    }
  }

  // ---------- panel ----------
  _pintarPanel() { this._reconcileSelection(); renderDesignPanel(this); }
  _botones() {
    const root = $('tf-diseno2d');
    if (!root) return;

    const count = this.selectedIndices.length;
    const hasSelection = count > 0;
    const commands = {
      duplicar: hasSelection, borrar: hasSelection,
      adelante: count === 1, atras: count === 1,
      deshacer: this.historial.length > 0, rehacer: this.futuro.length > 0,
    };
    for (const [command, enabled] of Object.entries(commands)) {
      const control = root.querySelector(`[data-d2="${command}"]`);
      if (control) control.disabled = !enabled;
    }
    root.querySelectorAll('[data-d2-arrange]').forEach((control) => {
      const mode = control.dataset.d2Arrange;
      control.disabled = mode.startsWith('page-') || mode.startsWith('center-page') ? !hasSelection
        : mode.startsWith('distribute-') ? count < 3 : count < 2;
    });
    root.querySelectorAll('[data-d2-command="rotate-90"]').forEach((control) => { control.disabled = !hasSelection; });
    const countNode = $('tf-d2-selection-count');
    if (countNode) countNode.textContent = count === 0 ? this.translate('Sin selección') : this.translate('Objetos seleccionados: {n}', { n: count });
    const widthInput = $('tf-d2-page-width'), heightInput = $('tf-d2-page-height'), thicknessInput = $('tf-d2-piece-thickness');
    if (widthInput && document.activeElement !== widthInput) widthInput.value = String(this.pageWidth);
    if (heightInput && document.activeElement !== heightInput) heightInput.value = String(this.pageHeight);
    if (thicknessInput && document.activeElement !== thicknessInput) thicknessInput.value = String(this.pieceThicknessMm);
    const clearAll = root.querySelector('[data-d2-clear-all]');
    if (clearAll) clearAll.disabled = this.elementos.length === 0;
  }
  // números en «Más opciones» (en segundo plano: lo normal es usar las agarraderas)
  _pintarNumeros(rehacer = false) { renderDesignNumericFields(this, rehacer); }

  // ---------- entregar el diseño a PCP ----------
  svg() {
    const currentElements = this.elementos;
    return disenoASVG(currentElements, this.fuentes, { margen: 0 });
  }

  async siguiente(targetView = 'prensada') {
    await Promise.resolve(this._listaFuente);
    const elements = this.elementos;
    if (!elements?.length) return false;

    const documentData = this.svg();
    if (!documentData?.texto?.trim()) {
      this.t.avisar?.('El diseño no tiene nada que imprimir.', 'error');
      return false;
    }

    this.ocultar();
    try {
      const accepted = await this.t.cargarDiseno(documentData, cloneDesignElements(elements), targetView, this.pieceThicknessMm);
      if (!accepted) {
        this.abrir();
        return false;
      }
      this.cambiado = false;
      this.fuente = this.t.fuente;
      this.t._marcarPasos?.();
      return true;
    } catch (error) {
      this.abrir();
      throw error;
    }
  }

}

// ---------- ayudas (puras) ----------

// ¿El punto (x, y) cae dentro de los anillos? (regla «nonzero», como se rellenan)
export const dentro = pointInDesignRings;

// Estirar desde una agarradera: el lado (o la esquina) de enfrente queda quieto. `local` = caja propia de antes (sin girar).
// parejo: esquinas (y el círculo) mantienen la proporción; los lados estiran solo a lo ancho o solo a lo alto.
export const estirar = resizeDesignElement;

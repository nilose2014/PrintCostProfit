// MoldLab Core-owned image/SVG colour palette editor. PCP services are injected at construction.
import { contarColores, estadoNuevo, etiquetasDe, zonaEn, quitarFondoDeAfuera, sugerirFondo, sugerirFondoSVG, aplicarBorde, resumen, cajaPieza, colorPromedio, masOscuro } from './palette-raster.mjs?build=2.1.0';
import { sugerirPaleta } from './palette-image.mjs?build=2.1.0';
import { etiquetarImagen, AFUERA, ALISADO, areaAnillo } from '../vector/raster-vectorizer.mjs?build=2.1.0';
import { sugerirGrupos, nombreColor, familiasDeColores } from '../vector/color-regions.mjs?build=2.1.0';
import { createPaletteListUI } from './palette-list-ui.mjs?build=2.1.0';
import { enTramos, deTramos, enRangos, deRangos } from '../workflow/thermoform-project-serialization.mjs';
import { createPaletteEntries, resolvePaletteIndex, visiblePaletteEntries, recolorPaletteEntry, mergePaletteEntries, setPaletteEntryDisabled } from './palette-state.mjs?build=2.1.0';
import { recordPaletteHistory, takePaletteUndo, takePaletteRedo, paletteHistoryState } from './palette-history.mjs?build=2.1.0';
import { capturePaletteFrame, applyPaletteFrame } from './palette-history-frame.mjs?build=2.1.0';
import { encodeRasterPaletteProject } from './palette-project-snapshot.mjs?build=2.1.0';
import { removeBackgroundPixels, restoreBackgroundPixels } from './palette-background.mjs?build=2.1.0';
import { renderPalettePanel, renderPaletteBackground, renderPaletteBorder, renderPaletteSmoothing, renderPaletteQuantity, renderPaletteGroups, renderPaletteList, openPaletteColorMenu, renderPaletteStep3 } from './palette-renderer.mjs?build=2.1.0';
import { installPaletteEvents } from './palette-events.mjs?build=2.1.0';
import { readPaletteBase } from './palette-base-cache.mjs?build=2.1.0';
import { requestSvgAnalysis } from './svg-analysis-request.mjs?build=2.1.0';
import { filamentColourSequence, collectPaletteFamilyCandidates, restorePaletteGroupSources } from './palette-operations.mjs?build=2.1.0';

// Translator keys remain defined by PCP; Core only receives the translator callback.
// «1 color» / «N colores», «1 zona» / «N zonas» en el idioma de la app
const nColores = (n, tr) => (n === 1 ? tr('tf.c.1-color') : tr('tf.c.n-colores', { n }));
const nZonas = (n, tr) => (n === 1 ? tr('tf.c.1-zona') : tr('tf.c.n-zonas', { n }));

const etiquetaColor = (hex, tr) => tr(nombreColor(hex));

const PALETTE_VIEW_TITLE_KEYS = new Map([
  ['separado', 'tf.p.viendo-los-colores-separados'],
  ['original', 'tf.c.viendo-original'],
  ['comparar', 'tf.c.comparando'],
]);

function $(id) { return document.getElementById(id); }
const PALETTE_LIMITS = Object.freeze({
  printerChannels: 4, fewColourCutoff: 8, cachedLabelSets: 4,
  workingSide: 900, previewSide: 360,
  manyColourSteps: Object.freeze([2, 3, 4, 5, 6, 8]),
});
const {
  printerChannels: MAX_IMPRESORA, fewColourCutoff: MAX_POCOS,
  cachedLabelSets: MAX_BASES, workingSide: LADO_TRABAJO,
  previewSide: LADO_IMAGEN, manyColourSteps: CHIPS_MUCHOS,
} = PALETTE_LIMITS;
const ALISADO_PREDEFINIDO = ALISADO.medio;
function rgbDe(hex) {
  const value = String(hex || '').replace(/^#/, '').padEnd(6, '0');
  const channels = [value.slice(0, 2), value.slice(2, 4), value.slice(4, 6)];
  return channels.map((component) => Number.parseInt(component, 16));
}
const pct = (value) => {
  if (value <= 0) return '0';
  if (value < 1) return '<1';
  const rounded = Math.round(value);
  return value >= 10 ? rounded : String(rounded);
};

function crearEstadoInicialPaleta() {
  return {
    fuente: null,
    colores: [],
    historial: [],
    futuro: [],
    herramienta: 'zona',
    ver: 'separado',
    corte: 0.5,
    zoom: 1,
    sel: null,
    resaltado: null,
    version: 0,
    grupos: [],
    _gid: 0,
    nivel: ALISADO_PREDEFINIDO,
    alisadoPredeterminado: ALISADO_PREDEFINIDO,
    cuadros: true,
    _versionMapa: 0,
    motorVector: null,
  };
}

export class ColoresTermo {
  // opciones: { calc, avisar, ocupado(texto|null), anchoPieza() → mm (lado mayor de la pieza), estirar() → factor del alto respecto del ancho (1 = sin estirar), tamano() → { ancho, estirar } y ponerTamano({ ancho, estirar }) para deshacer, alCambiar(), alPedir3D() }
  constructor(op) {
    Object.assign(this, op);
    this.t = typeof op.translate === 'function' ? op.translate : ((key) => key);
    this.shouldSkipHistory = typeof op.shouldSkipHistory === 'function' ? op.shouldSkipHistory : (() => false);
    this.paletteListUI = createPaletteListUI(this.t);
    this.renglon = this.paletteListUI.renglon;
    Object.assign(this, crearEstadoInicialPaleta());
    this._menuColorEl = $('tf-2d-menu-color');
    this._menuColorHost = null;
    this._eventos();
  }

  // ---------- carga ----------
  async cargarImagen(archivo, nombre) {
    const lectura = await this._leerImagen(archivo, nombre);
    if (lectura == null) return false;

    this._nuevo(lectura.fuente);
    this._aplicarLecturaInicial(lectura.cuenta);
    this._todo();
    return true;
  }

  _aplicarLecturaInicial(cuenta) {
    const paletaDetectada = Array.isArray(cuenta?.paleta) ? cuenta.paleta : [];
    if (cuenta?.pocos && paletaDetectada.length > 0) {
      this._separarImagen(paletaDetectada.length, paletaDetectada);
      const resumen = nColores(paletaDetectada.length, this.t);
      this.avisar(this.t('tf.c.imagen-tiene', { colores: resumen }), 'info');
      return;
    }
    this.avisar(this.t('tf.c.muchos-colores'), 'info');
  }

  // lee la imagen (chica para contar colores, de trabajo para etiquetar y grande para mirar); no cambia nada todavía
  async _leerImagen(file, filename) {
    let bitmap;
    try {
      bitmap = await createImageBitmap(file);
    } catch {
      this.avisar(this.t('tf.c.no-abre-imagen'), 'error');
      return null;
    }

    const longestSide = Math.max(bitmap.width, bitmap.height);
    const render = (limit, smoothing = false) => {
      const scale = Math.min(1, limit / longestSide);
      const width = Math.max(8, Math.round(bitmap.width * scale));
      const height = Math.max(8, Math.round(bitmap.height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext('2d', { willReadFrequently: true });
      context.imageSmoothingEnabled = smoothing;
      if (smoothing) context.imageSmoothingQuality = 'high';
      context.drawImage(bitmap, 0, 0, width, height);
      return { canvas, width, height, imageData: context.getImageData(0, 0, width, height) };
    };

    try {
      const thumbnail = render(LADO_IMAGEN);
      const workingScale = Math.min(6, LADO_TRABAJO / longestSide);
      const workingWidth = Math.max(8, Math.round(bitmap.width * workingScale));
      const workingHeight = Math.max(8, Math.round(bitmap.height * workingScale));
      const workingCanvas = document.createElement('canvas');
      workingCanvas.width = workingWidth;
      workingCanvas.height = workingHeight;
      const workingContext = workingCanvas.getContext('2d', { willReadFrequently: true });
      workingContext.imageSmoothingEnabled = true;
      workingContext.imageSmoothingQuality = 'high';
      workingContext.drawImage(bitmap, 0, 0, workingWidth, workingHeight);
      const workingPixels = workingContext.getImageData(0, 0, workingWidth, workingHeight);

      const displayScale = Math.min(1, 1400 / longestSide);
      const displayCanvas = document.createElement('canvas');
      displayCanvas.width = Math.max(1, Math.round(bitmap.width * displayScale));
      displayCanvas.height = Math.max(1, Math.round(bitmap.height * displayScale));
      displayCanvas.getContext('2d').drawImage(bitmap, 0, 0, displayCanvas.width, displayCanvas.height);

      const colourCount = contarColores(thumbnail.imageData, { maximo: MAX_POCOS });
      return {
        cuenta: colourCount,
        fuente: {
          tipo: 'imagen',
          nombre: filename,
          img: workingPixels,
          w: workingWidth,
          h: workingHeight,
          factor: Math.max(1, workingScale),
          imgChica: thumbnail.imageData,
          original: displayCanvas,
          miniatura: thumbnail.canvas.toDataURL('image/png'),
          pocos: colourCount.pocos,
          paletaDetectada: colourCount.paleta,
        },
      };
    } finally {
      bitmap.close?.();
    }
  }

  async cargarSVG(svgText, displayName, options = {}) {
    const settings = options || {};
    const result = await this._leerSVG({ texto: svgText, nombre: displayName, ejemplo: Boolean(settings.ejemplo) });
    if (!result) return false;

    this._nuevo({
      ...result.fuente,
      deEditor: Boolean(settings.deEditor),
      diseno: settings.diseno ?? null,
    });
    (result.avisos || []).forEach((message) => this.avisar(message, 'info'));

    const regionCount = result.fuente.originales.length;
    if (this.fuente.pocos) {
      await this._separarSVG(regionCount);
    } else {
      this.avisar(this.t('tf.c.svg-trae', { n: regionCount }), 'info');
      this._todo();
    }
    return true;
  }

  // lee el SVG en el trabajador (sus zonas de color); no cambia nada todavía
  async _leerSVG({ texto, nombre, ejemplo = false } = {}) {
    this._rSVG = 1;
    const payload = await requestSvgAnalysis({
      calculate: (...args) => this.calc.calcular(...args),
      text: texto,
      strictNative: this.automaticMode?.() === true,
      setBusy: (message) => this.ocupado(message),
      translate: (key) => this.t(key),
      notify: (message, level) => this.avisar(message, level),
    });
    if (!payload) return null;
    const originals = [];
    payload.regiones.forEach((region, index) => {
      if (region.area > 0) originals.push({ ...region, idx: index });
    });
    originals.sort((left, right) => right.area - left.area);
    if (!originals.length) {
      this.avisar(this.t('tf.c.svg-sin-zonas'), 'error');
      return null;
    }

    const thumbnail = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(texto)}`;
    const image = new Image();
    image.addEventListener('load', () => this._pintarLienzo(), { once: true });
    image.src = thumbnail;
    const bounds = cajaDe(originals);

    return {
      avisos: payload.svg?.avisos || [],
      fuente: {
        tipo: 'svg', nombre, originales, caja: bounds,
        miniatura: thumbnail, imagenSVG: image,
        mapaBase: payload.mapa, motorVector: payload.motor || null,
        pocos: originals.length <= MAX_POCOS, ejemplo,
      },
    };
  }

  _nuevo(source) {
    this.fuente = source;
    this.motorVector = source?.motorVector || null;
    Object.assign(this, {
      colores: [], cantidad: null, e: null, asignacion: null,
      regionesSVG: null, dibujoSVG: null, nivel: ALISADO_PREDEFINIDO,
      mapa: null, regionesImg: null, dibujoImg: null, _mapaAlDia: false,
      _pendiente: null, fondo: { pix: null }, grupos: [], _gid: 0,
      _fondoPend: !source.ejemplo && !source.deEditor,
      _fondoProp: null, _famPend: null, historial: [], futuro: [],
      sel: null, zoom: 1, ver: 'separado',
      borde: {
        activo: false, ancho: 0, color: null, hacia: 'afuera',
        huecos: true, minHueco: 10,
      },
    });
    this._cerrarFondo();
    const familyDialog = $('tf-familias');
    if (familyDialog) familyDialog.hidden = true;
    this.ponerHerramienta(source.tipo === 'svg' ? 'varita' : 'zona');
    $('tf-2d-zoom').textContent = '100 %';
    const compareButton = $('tf-2d-ab');
    compareButton.textContent = 'A/B';
    compareButton.setAttribute('aria-pressed', 'false');
    this.version += 1;
  }

  // ---------- «Mis trabajos»: lo que se guarda de esta pantalla y cómo se vuelve a poner ----------
  // Solo lo que no se puede recalcular: colores, cantidad, alisado, borde y grupos; en las imágenes, además, la paleta,
  // el ancho con que se etiquetó, los colores juntados por color de la paleta y los cambios a mano por píxel (en tramos).
  // Las etiquetas por píxel y las regiones del SVG salen otra vez del archivo original al abrir.
  fotoProyecto() {
    const source = this.fuente;
    if (!source) return null;
    const raster = source.tipo === 'imagen';
    const snapshot = {
      tipo: source.tipo,
      cantidad: this.cantidad,
      nivel: this.nivel,
      colores: this.colores.map((entry) => ({ ...entry })),
      borde: { ...this.borde },
      grupos: this.grupos.map((group) => ({ ...group })),
      gid: this._gid,
      e: null,
      fondo: null,
      asignacion: null,
    };

    if (raster && this.e) {
      snapshot.e = encodeRasterPaletteProject(this, enTramos);
      if (this.fondo?.pix) {
        snapshot.fondo = {
          pix: enRangos(this.fondo.pix),
          color: this.fondo.color ?? null,
        };
      }
    } else if (!raster && this.asignacion) {
      snapshot.asignacion = Array.from(this.asignacion);
    }
    return snapshot;
  }

  async restaurar(archivo, snapshot) {
    let source;
    if (archivo.tipo === 'svg') {
      const parsed = await this._leerSVG({ texto: archivo.texto, nombre: archivo.nombre, ejemplo: Boolean(archivo.ejemplo) });
      if (!parsed) return false;
      source = { ...parsed.fuente, deEditor: Boolean(archivo.deEditor), diseno: archivo.diseno || null };
    } else {
      const blob = new Blob([archivo.datos], { type: archivo.mime || 'image/png' });
      const parsed = await this._leerImagen(blob, archivo.nombre);
      if (!parsed) return false;
      source = parsed.fuente;
    }

    this._nuevo(source);
    this._fondoPend = false;
    if (snapshot.cantidad == null || !snapshot.colores?.length) {
      this._todo();
      return true;
    }

    this.cantidad = snapshot.cantidad;
    this.nivel = snapshot.nivel ?? this.nivel;
    this.colores = snapshot.colores.map((entry) => ({ ...entry }));
    this.borde = { ...this.borde, ...(snapshot.borde || {}) };
    this.grupos = (snapshot.grupos || []).map((group) => ({ ...group }));
    this._gid = snapshot.gid ?? 0;

    if (source.tipo === 'imagen') {
      if (!snapshot.e) throw new Error(this.t('tf.c.faltan-colores'));
      const stored = snapshot.e;
      const prepared = this._etiquetar(stored.paleta, this.nivel, stored.ancho);
      const state = estadoNuevo(prepared.etq, source.w, source.h, stored.paleta.length);
      Object.assign(state, {
        par: prepared.par,
        fr: prepared.fr,
        paleta: stored.paleta.slice(),
        ancho: prepared.ancho,
        grupo: Int16Array.from(stored.grupo),
        over: deTramos(stored.over, Int16Array, source.w * source.h),
      });
      this.e = state;
      this.fondo = snapshot.fondo
        ? { pix: deRangos(snapshot.fondo.pix), color: snapshot.fondo.color }
        : { pix: null };
      this._recalcular();
    } else {
      this.asignacion = snapshot.asignacion
        ? Array.from(snapshot.asignacion)
        : source.originales.map((_, index) => index);
      await this._rehacerSVG();
    }
    this._notificarCambio();
    return true;
  }

  // ---------- separar en N ----------
  _coloresDe(hexes) {
    return createPaletteEntries(hexes);
  }

  // imagen: con paleta dada (colores detectados) o sugerida. Devuelve true si el fondo de afuera se quitó solo esta vez.
  _separarImagen(n, paleta = null) {
    const source = this.fuente;
    let segmentation;

    if (source.pocos) {
      const detected = source.paletaDetectada;
      const prepared = this._obtenerMapaEtiquetado(this.nivel);
      let slotColours = detected;
      let sourceToSlot = null;
      if (n < detected.length) {
        const areaBySource = new Float64Array(detected.length);
        for (const label of prepared.etq) if (label >= 0) areaBySource[label] += 1;
        const grouping = sugerirGrupos(
          detected.map((color, index) => ({ color, area: areaBySource[index] })), n,
        );
        slotColours = grouping.grupos.map(({ color }) => color);
        sourceToSlot = detected.map((color) => grouping.asignacion[color] ?? 0);
      }
      segmentation = {
        labels: prepared.etq,
        palette: slotColours,
        sourcePalette: detected,
        details: prepared,
        sourceToSlot,
      };
    } else {
      const suggested = paleta || sugerirPaleta(source.imgChica, n);
      const prepared = this._etiquetar(suggested);
      segmentation = {
        labels: prepared.etq,
        palette: suggested,
        sourcePalette: suggested,
        details: prepared,
        sourceToSlot: null,
      };
    }

    const state = estadoNuevo(
      segmentation.labels, source.w, source.h, segmentation.sourcePalette.length,
    );
    Object.assign(state, {
      par: segmentation.details.par,
      fr: segmentation.details.fr,
      paleta: segmentation.sourcePalette,
      ancho: segmentation.details.ancho,
    });
    if (segmentation.sourceToSlot) state.grupo = Int16Array.from(segmentation.sourceToSlot);

    const offerBackgroundRemoval = Boolean(this.fondo?.pix) && !this._fondoPend;
    this._publicarSegmentacion(state, n, segmentation, offerBackgroundRemoval);
  }

  _publicarSegmentacion(state, quantity, segmentation, offerBackgroundRemoval) {
    this.e = state;
    this.cantidad = quantity;
    this.colores = this._coloresDe(segmentation.palette);
    this.borde.color = null;
    this._nombres();
    this.fondo = { pix: null };
    this.sel = null;
    this._recalcular();

    const backgroundAction = this._fondoPend
      ? () => this._proponerFondo()
      : offerBackgroundRemoval ? () => this._quitarFondo(false) : null;
    backgroundAction?.();
    this._aplicarBordeInicial();
  }

  _aplicarBordeInicial() {
    const preferredBorder = this._colorBordePredefinido();
    this.borde.color = preferredBorder;
    this._recalcular();
  }

  // etiquetado de la imagen de pocos colores con el alisado n; se guardan los últimos usados para ir y volver rápido
  _obtenerMapaEtiquetado(level) {
    const source = this.fuente;
    source.bases ||= { entries: [], clock: 0 };
    return readPaletteBase(
      source.bases,
      level,
      () => this._etiquetar(source.paletaDetectada, level),
      MAX_BASES,
    );
  }

  _etiquetar(palette, level = this.nivel, widthMm = this.anchoPieza()) {
    const source = this.fuente;
    const physicalScale = widthMm / Math.max(source.w, source.h);
    const result = etiquetarImagen(source.img, palette, {
      nivel: level,
      mmPorPx: physicalScale,
      factor: source.factor || 1,
    });
    return { ...result, ancho: widthMm };
  }

  _capturarNivelDuranteAlisado(level) {
    if (!this._alisando) return false;
    this._alisadoPend = level;
    return true;
  }

  _normalizarNivelAlisado(value) {
    const numeric = typeof value === 'string'
      ? (ALISADO[value] ?? Number.parseFloat(value.replace(',', '.')))
      : Number(value);
    return Math.round(numeric);
  }

  _nivelAlisadoAdmitido(level, source) {
    return Number.isFinite(level)
      && level >= 0
      && level <= 10
      && source?.tipo === 'imagen'
      && this.colores.length > 0;
  }

  async _actualizarMapaConNivel(source, level) {
    if (!this.e) return;
    this.ocupado('Alisando…');
    await pausa();
    const palette = this.e.paleta;
    const relabelled = source.pocos
      ? this._obtenerMapaEtiquetado(level)
      : this._etiquetar(palette, level);
    this.e = {
      ...this.e,
      base: relabelled.etq,
      par: relabelled.par,
      fr: relabelled.fr,
      ancho: relabelled.ancho,
    };
  }

  async _resolverNivelPendiente(source) {
    const queuedLevel = this._alisadoPend;
    this._alisadoPend = null;
    const sourceStillActive = this.fuente === source;
    if (queuedLevel == null || queuedLevel === this.nivel || !sourceStillActive) return;
    await this.ponerNivel(queuedLevel);
  }

  async ponerNivel(value) {
    const level = this._normalizarNivelAlisado(value);
    const source = this.fuente;
    if (!this._nivelAlisadoAdmitido(level, source)) {
      this._pintarNivel();
      return;
    }
    if (this._capturarNivelDuranteAlisado(level)) return;
    if (level === this.nivel) {
      this._pintarNivel();
      return;
    }

    this._guardar();
    this.nivel = level;
    this._mapaAlDia = false;
    this._alisando = true;
    try {
      await this._actualizarMapaConNivel(source, level);
      this._recalcular();
      this._notificarCambio();
    } finally {
      this._alisando = false;
      this.ocupado(null);
    }
    await this._resolverNivelPendiente(source);
  }

  async _separarSVG(requestedCount) {
    const originalRegions = this.fuente.originales;
    const count = Math.min(originalRegions.length, Math.max(1, Math.round(requestedCount)));
    let palette;
    let regionToColour;

    if (count === originalRegions.length) {
      palette = originalRegions.map((region) => region.color);
      regionToColour = originalRegions.map((_, index) => index);
    } else {
      const groups = sugerirGrupos(
        originalRegions.map(({ color, area }) => ({ color, area })),
        count,
      );
      palette = groups.grupos.map((group) => group.color);
      regionToColour = originalRegions.map((region) => groups.asignacion[region.color] ?? 0);
    }

    this.cantidad = count;
    this.colores = this._coloresDe(palette);
    this.asignacion = regionToColour;
    this._nombres();
    this.sel = null;
    const renderPlan = {
      background: this._fondoPend ? this._proponerFondoSVG() : null,
      borderColour: this._colorBordePredefinido(),
    };
    this.borde.color = renderPlan.borderColour;
    await this._rehacerSVG();
    if (renderPlan.background) this._mostrarFondo(renderPlan.background);
  }

  async elegirCantidad(value) {
    if (!this.fuente) return;
    const count = Math.max(1, Math.min(Math.round(Number(value)), this._maxCantidad()));
    if (!Number.isFinite(count) || count === this.cantidad) return;

    this._guardar();
    if (count > MAX_IMPRESORA) {
      this.avisar(this.t('tf.c.con-n-colores', { n: count, max: MAX_IMPRESORA }), 'info');
    }
    await this._reprocesarFuente(count);
    this._notificarCambio();
  }

  async sugerirDeNuevo() {
    const canRegenerate = Boolean(this.fuente) && this.cantidad !== null && this.cantidad !== undefined;
    if (!canRegenerate) return;
    this._guardar();
    await this._reprocesarFuente(this.cantidad);
    this._notificarCambio();
  }

  async _reprocesarFuente(quantity) {
    if (this.fuente?.tipo === 'svg') {
      await this._separarSVG(quantity);
      return;
    }
    this.ocupado(this.t('tf.c.separando'));
    try {
      await pausa();
      this._separarImagen(quantity);
    } finally {
      this.ocupado(null);
    }
  }

  _maxCantidad() {
    const source = this.fuente;
    if (!source) return 1;
    if (source.tipo === 'svg') return source.originales.length;
    return source.pocos ? Math.max(1, source.paletaDetectada.length) : 16;
  }

  _nombres() {
    const independent = this.colores.filter((entry) => entry.grupo == null);
    const enabled = independent.filter((entry) => entry.juntadoEn == null && !entry.quitado);
    const disabled = independent.filter((entry) => entry.juntadoEn != null || entry.quitado);
    const ordered = [...enabled, ...disabled];
    const labels = ordered.map((entry) => etiquetaColor(entry.color, this.t));
    const counts = new Map();
    for (const label of labels) counts.set(label, (counts.get(label) || 0) + 1);
    const ordinal = new Map();
    ordered.forEach((entry, index) => {
      const label = labels[index];
      const next = (ordinal.get(label) || 0) + 1;
      ordinal.set(label, next);
      entry.nombre = counts.get(label) > 1 ? `${label} ${next}` : label;
    });

    for (const entry of this.colores) {
      if (entry.grupo == null) continue;
      const origin = this.colores[entry.de];
      const group = this.grupos.find((item) => item.id === entry.grupo);
      const base = origin?.nombre || etiquetaColor(entry.color, this.t);
      entry.nombre = `${base} · ${group?.nombre || this.t('tf.c.grupo')}`;
    }
  }

  // ---------- historial (solo referencias: los arreglos no se modifican en su lugar) ----------
  _foto() {
    return capturePaletteFrame(this);
  }

  // tipo 'medida' = el paso cambió el tamaño, el estirado o el ancho del borde: solo esos pasos devuelven esas medidas al deshacer
  _guardar(tipo) {
    if (this.shouldSkipHistory()) return;
    recordPaletteHistory(this.historial, this.futuro, this._foto(), tipo, 60);
    this.alCambiar?.();
  }
  _volver(frame) {
    const restored = applyPaletteFrame(this, frame);
    this._recalcular();
    this._notificarCambio();
    const svgGeometryChanged = this.fuente?.tipo === 'svg'
      && ((frame.rSVG ?? 1) !== this._estirado() || frame.borde.ancho !== this.borde.ancho);
    if (svgGeometryChanged) this._pendSVG = this._rehacerSVG();
    return restored;
  }

  deshacer() {
    const snapshot = takePaletteUndo(this.historial, this.futuro, this._foto());
    if (snapshot) this._volver(snapshot);
  }
  rehacer() {
    const snapshot = takePaletteRedo(this.historial, this.futuro, this._foto());
    if (snapshot) this._volver(snapshot);
  }
  puedeDeshacer() { return paletteHistoryState(this.historial, this.futuro).canUndo; }
  puedeRehacer() { return paletteHistoryState(this.historial, this.futuro).canRedo; }

  // ---------- estado calculado ----------
  _id(id) {
    return resolvePaletteIndex(this.colores, id);
  }
  // los colores de los grupos de altura no se listan como colores (tienen el tono de su color de origen y van en «Grupos de altura»)
  // colores del 3MF en el orden de sus nombres (Color 1 = filamento 1)
  ordenFilamentos() { return filamentColourSequence(this.colores); }
  _visibles() { return visiblePaletteEntries(this.colores); }
  _colorBordePredefinido() {
    const candidates = this._visibles();
    if (candidates.length === 0) return null;
    const darkest = masOscuro(candidates.map(({ c }) => c.color));
    return candidates.find(({ c }) => c.color === darkest)?.k ?? candidates[0].k;
  }

  _bordeAdentro() {
    return this.borde?.hacia === 'adentro';
  }

  hayHuecos() {
    const contours = this.fuente?.tipo === 'svg' ? this.dibujoSVG : this.dibujoImg;
    if (!Array.isArray(contours) || contours.length === 0) return null;
    return Boolean(this.huecosChicos) || contours.some((ring) => areaAnillo(ring) < 0);
  }

  _huecosBorde(unitsPerMillimetre) {
    const border = this.borde || {};
    return {
      activo: border.huecos !== false,
      minimo: (border.minHueco ?? 10) * unitsPerMillimetre,
    };
  }

  _margen() {
    const source = this.fuente;
    const borderIndex = this._idBorde();
    if (!source || this._bordeAdentro() || !this.borde?.activo || borderIndex < 0) return 0;
    if (source.tipo === 'imagen') {
      return this.caja && this.mmPorPx > 0 ? this.borde.ancho / this.mmPorPx : 0;
    }
    return this._margenSVG || 0;
  }

  _idBorde() {
    if (!this.borde?.activo || this.borde.color == null) return -1;
    const resolved = this._id(this.borde.color);
    if (!Number.isInteger(resolved) || resolved < 0 || resolved >= this.colores.length) return -1;
    return this.colores[resolved]?.quitado ? -1 : resolved;
  }

  _recalcular() {
    const source = this.fuente;
    if (!source || !this.colores.length) {
      this.etq = null;
      this.etqSin = null;
      this.res = null;
      this.caja = null;
      return;
    }

    if (source.tipo === 'svg') {
      const regions = this.regionesSVG || [];
      const printableArea = regions.reduce((sum, region) => sum + (region?.area || 0), 0) || 1;
      this.res = this.colores.map((entry, index) => {
        const region = regions[index];
        return {
          zonas: contarZonas(region?.poligonos || []),
          parte: (100 * (region?.area || 0)) / printableArea,
        };
      });
      return;
    }

    const labels = etiquetasDe(this.e, this.colores);
    this.etqSin = labels;
    const bounds = cajaPieza(labels, source.w, source.h);
    this.caja = bounds;
    const stretchedHeight = bounds ? (bounds.y1 - bounds.y0 + 1) * this._estirado() : 0;
    const naturalWidth = bounds ? bounds.x1 - bounds.x0 + 1 : 0;
    this.mmPorPx = bounds ? this.anchoPieza() / Math.max(naturalWidth, stretchedHeight) : 1;

    const borderSlot = this._idBorde();
    const needsInnerStroke = borderSlot >= 0 && bounds && this._bordeAdentro();
    this.etq = needsInnerStroke
      ? aplicarBorde(labels, source.w, source.h, this.borde.ancho / this.mmPorPx, borderSlot)
      : labels;

    const statistics = resumen(this.etq, source.w, source.h, this.colores.length);
    const printablePixels = statistics.reduce((sum, item) => sum + item.pixeles, 0) || 1;
    this.res = statistics.map((item) => ({
      zonas: item.zonas,
      parte: 100 * item.pixeles / printablePixels,
    }));
    this._pintarSeparado();
    this._vectorizar();
  }

  _estirado() {
    const scale = Number(this.estirar?.());
    return Number.isFinite(scale) && scale > 0 ? scale : 1;
  }

  _paramsSVG() {
    const source = this.fuente;
    const colourLookup = new Array(source.mapaBase.colores.length).fill(AFUERA);
    source.originales.forEach((region, originalIndex) => {
      const slot = this._id(this.asignacion[originalIndex]);
      const validSlot = Number.isInteger(slot) && slot >= 0 && !this.colores[slot]?.quitado;
      colourLookup[region.idx] = validSlot ? slot : AFUERA;
    });

    let border = null;
    const borderSlot = this._idBorde();
    if (borderSlot >= 0) {
      const activeRegions = source.originales.filter((region) => colourLookup[region.idx] >= 0);
      const bounds = cajaDe(activeRegions);
      if (bounds) {
        const width = bounds.max[0] - bounds.min[0];
        const height = (bounds.max[1] - bounds.min[1]) * this._estirado();
        const largestSide = Math.max(width, height);
        if (largestSide > 0) {
          const unitsPerMillimetre = largestSide / this.anchoPieza();
          border = {
            ancho: this.borde.ancho * unitsPerMillimetre,
            k: borderSlot,
            hacia: this._bordeAdentro() ? 'adentro' : 'afuera',
            huecos: this._huecosBorde(unitsPerMillimetre),
          };
        }
      }
    }
    return { colorDe: colourLookup, borde: border };
  }

  _cajaSVG() {
    const bounds = this.fuente.caja;
    const factorY = this._rSVG || 1;
    if (factorY === 1) return bounds;
    return {
      min: [bounds.min[0], bounds.min[1] * factorY],
      max: [bounds.max[0], bounds.max[1] * factorY],
    };
  }

  proporcion() {
    const source = this.fuente;
    if (!source || !this.colores.length) return null;
    if (source.tipo === 'imagen') {
      if (!this.caja) return null;
      return (this.caja.y1 - this.caja.y0 + 1) / (this.caja.x1 - this.caja.x0 + 1);
    }
    const { colorDe } = this._paramsSVG();
    const visibleRegions = source.originales.filter((region) => colorDe[region.idx] >= 0);
    const bounds = cajaDe(visibleRegions);
    if (!bounds) return null;
    const width = bounds.max[0] - bounds.min[0];
    return width > 0 ? (bounds.max[1] - bounds.min[1]) / width : null;
  }

  async _rehacerSVG() {
    const source = this.fuente;
    const parameters = this._paramsSVG();
    const stretch = this._estirado();
    this.ocupado(this.t('tf.c.juntando'));
    this._margenSVG = parameters.borde && !this._bordeAdentro() ? parameters.borde.ancho : 0;

    let response;
    try {
      response = await this.calc.calcular('mapaSVG', {
        mapa: source.mapaBase,
        colorDe: parameters.colorDe,
        colores: this.colores.map(({ color }) => color),
        borde: parameters.borde,
        estirarY: stretch,
        strictNative: this.automaticMode?.() === true,
      });
    } finally {
      this.ocupado(null);
    }
    if (response?.cancelado) return;
    if (response?.error) {
      this.avisar(response.error, 'error');
      return;
    }

    const result = response.resultado;
    this.motorVector = result.motor || null;
    this.regionesSVG = result.regiones.map((region, index) => ({
      color: this.colores[index].color,
      area: region.area,
      poligonos: region.poligonos,
    }));
    this.dibujoSVG = result.dibujo || null;
    this.huecosChicos = result.huecosChicos || 0;
    this._rSVG = stretch;
    this._recalcular();
    this._todo();
  }

  // pedido al trabajador para vectorizar la imagen (con el borde uniforme hecho sobre el mapa)
  _datosImagen() {
    const source = this.fuente;
    const state = this.e;
    const count = source.w * source.h;
    const manualLabels = new Int16Array(count);
    const blend = new Float32Array(count);
    manualLabels.fill(-2);

    if (state.par) {
      for (let pixel = 0; pixel < count; pixel++) {
        if (state.over[pixel] !== -2) continue;
        const candidate = state.par[pixel];
        if (candidate === -2) continue;
        let resolved = candidate === AFUERA ? AFUERA : state.grupo[candidate];
        if (resolved >= 0 && this.colores[resolved]?.quitado) resolved = AFUERA;
        if (resolved === this.etqSin[pixel]) continue;
        manualLabels[pixel] = resolved;
        blend[pixel] = state.fr[pixel];
      }
    }

    const borderColour = this._idBorde();
    const borderOptions = borderColour >= 0 && this.caja
      ? {
        ancho: this.borde.ancho,
        k: borderColour,
        hacia: this._bordeAdentro() ? 'adentro' : 'afuera',
        huecos: this._huecosBorde(1),
      }
      : null;

    return {
      etq: this.etqSin,
      par: manualLabels,
      fr: blend,
      w: source.w,
      h: source.h,
      nivel: this.nivel,
      ancho: source.w * this.mmPorPx,
      factor: source.factor || 1,
      estirarY: this._estirado(),
      colores: this.colores.map(({ color }) => color),
      borde: borderOptions,
      strictNative: this.automaticMode?.() === true,
    };
  }

  _vectorizar() {
    const source = this.fuente;
    if (source?.tipo !== 'imagen' || !this.etqSin || !this.e) return;

    const requestId = ++this._versionMapa;
    const dimensions = {
      widthMm: this.mmPorPx * source.w,
      heightMm: this.mmPorPx * source.h * this._estirado(),
    };
    this._mapaAlDia = false;

    const request = Promise.resolve(this.calc.calcular('mapaImagen', this._datosImagen()))
      .then((response) => {
        if (requestId !== this._versionMapa || response.cancelado) return;
        if (response.error) throw new Error(response.error);

        const result = response.resultado;
        this.mapa = result.mapa;
        this.motorVector = result.motor || null;
        this.regionesImg = result.regiones || [];
        this.dibujoImg = result.dibujo || null;
        this.huecosChicos = result.huecosChicos || 0;
        this.cajaImg = {
          min: [0, 0],
          max: [dimensions.widthMm, dimensions.heightMm],
        };
        this._mapaAlDia = true;

        const area = this.regionesImg.reduce((sum, region) => sum + (region?.area || 0), 0) || 1;
        this.res = this.colores.map((_, index) => {
          const region = this.regionesImg[index];
          return {
            zonas: contarZonas(region?.poligonos || []),
            parte: 100 * (region?.area || 0) / area,
          };
        });
        this._pintarLienzo();
        this._pintarLista();
        this._pintarMotorVector();
      })
      .catch((error) => {
        if (requestId === this._versionMapa) this.avisar(error.message || String(error), 'error');
      });

    this._pendiente = request;
  }

  // después de cambiar algo: recalcular y repintar (imagen al tiro; SVG pasa por el trabajador)
  async _aplicar() {
    const update = this.fuente?.tipo === 'svg'
      ? this._rehacerSVG()
      : this._recalcular();
    await update;
    this._notificarCambio();
  }

  _notificarCambio() {
    this.version = Number.isSafeInteger(this.version) ? this.version + 1 : 1;
    const notify = this.alCambiar;
    this._nombres();
    this._todo();
    if (typeof notify === 'function') notify();
  }

  // al cambiar de idioma: actualiza los nombres sin volver a etiquetar la imagen
  alCambiarIdioma() {
    this._titulos2D();
    const hasImportedSource = this.fuente !== null && this.fuente !== undefined;
    if (hasImportedSource) this._notificarCambio();
  }
  // globitos de A/B y de la trama, que dependen de lo que se ve
  _titulos2D() {
    $('tf-2d-ab').title = this.t(PALETTE_VIEW_TITLE_KEYS.get(this.ver));
    $('tf-2d-cuadros-btn').title = this.cuadros ? this.t('tf.p.fondo-liso-quita-los') : this.t('tf.c.mostrar-trama');
  }
  _pintarMotorVector() {
    const el = $('tf-2d-engine-status');
    if (!el) return;
    const motor = this.motorVector;
    const sourceType = this.fuente?.tipo;
    const visible = (sourceType === 'svg' || sourceType === 'imagen') && !!motor;
    el.hidden = !visible;
    if (!visible) { el.textContent = ''; el.dataset.motor = ''; return; }
    const native = motor.id === 'moldlab-core';
    el.dataset.motor = native ? 'moldlab' : 'compatibility';
    const raster = sourceType === 'imagen';
    if (native) {
      const metadata = motor.metadata || {};
      el.textContent = this.t(raster ? 'tf.c.moldlab-raster-active' : 'tf.c.moldlab-svg-active', {
        version: motor.version || '2.26.0',
        n: metadata.generatedRegions || 0,
        ms: Math.round(motor.elapsedMs || 0),
      });
    } else {
      el.textContent = this.t(raster ? 'tf.c.moldlab-raster-fallback' : 'tf.c.moldlab-svg-fallback', { reason: motor.reason || 'native-vector-unavailable' });
    }
  }
  async anchoCambio() {
    const source = this.fuente;
    if (source == null || this.colores.length === 0) return;

    if (source.tipo !== 'svg') {
      this._recalcular();
      this._todo();
      return;
    }

    await this._rehacerSVG();
  }

  // ---------- acciones sobre colores ----------
  async cambiarColor(k, hex) {
    if (!this.colores[k] || typeof hex !== 'string') return;
    this._guardar();
    this.colores = recolorPaletteEntry(this.colores, k, hex);
    if (this.fuente?.tipo === 'svg' && this.regionesSVG?.[k]) {
      this.regionesSVG = this.regionesSVG.map((region, indice) => indice === k ? { ...region, color: hex } : region);
    }
    this._recalcular();
    this._notificarCambio();
  }
  async juntar(origen, destino) {
    if (Object.is(origen, destino) || !this.colores[origen] || !this.colores[destino]) return false;
    this._guardar();
    this._aplicarFusionInterna(origen, destino);
    await this._aplicar();
    return true;
  }
  _aplicarFusionInterna(origen, destino) {
    const fusion = mergePaletteEntries({
      colores: this.colores,
      origen,
      destino,
      grupo: this.e?.grupo,
      over: this.e?.over,
      colorBorde: this.borde?.color,
    });
    this.colores = fusion.colores;
    const imagenEditable = this.fuente?.tipo === 'imagen' && this.e;
    if (imagenEditable) this.e = { ...this.e, grupo: fusion.grupo, over: fusion.over };
    if (this.borde && fusion.colorBorde !== this.borde.color) {
      this.borde = { ...this.borde, color: fusion.colorBorde };
    }
    this.sel = null;
    return fusion;
  }
  async quitar(k, si = true) {
    if (!this.colores[k]) return;
    this._guardar();
    this.colores = setPaletteEntryDisabled(this.colores, k, si);
    this.sel = null;
    await this._aplicar();
  }

  // ---------- fondo ----------
  // Pantalla «¿Tu dibujo tiene fondo?» (Josue, 3-nov-2026): sale una vez al cargar, antes de los colores, con la
  // imagen o el SVG; muestra «Dejar como está» y «Quitar el fondo» lado a lado, marca la sugerencia (ya puesta)
  // y la persona elige. Luego se cambia en «Fondo» (profesional) o con «Cambiar fondo» (principiante).
  _proponerFondo() {
    this._fondoPend = false;
    const source = this.fuente;
    const labels = this.etqSin;
    const proposal = sugerirFondo(labels, source.w, source.h);
    if (!proposal) return;

    const backgroundPixels = new Set(proposal.pixeles);
    const previewLabels = Int16Array.from(labels, (label, index) =>
      backgroundPixels.has(index) ? -1 : label,
    );
    if (proposal.sugerencia === 'quitar') this._quitarFondo(false);

    const swatchName = this.colores[proposal.color]?.nombre || this.t('tf.c.su-color');
    const percentage = Math.round(proposal.parte * 100);
    const isTransparent = Boolean(proposal.transparente);
    const details = {
      tipo: 'imagen',
      sugerencia: proposal.sugerencia,
      con: this._vistaEtq(labels),
      sin: this._vistaEtq(previewLabels),
      textoDejar: this.t(isTransparent ? 'tf.c.ya-sin-fondo' : 'tf.c.imprime-todo'),
      tituloQuitar: this.t('tf.c.quitar-fondo-de', { nombre: swatchName }),
      textoQuitar: this.t(isTransparent ? 'tf.c.ojo-borraria' : 'tf.c.afuera-no', { n: percentage }),
    };
    this._mostrarFondo(details);
  }

  _proponerFondoSVG() {
    this._fondoPend = false;
    const { originales, caja } = this.fuente;
    const proposal = sugerirFondoSVG(originales, caja);
    if (!proposal) return null;

    const paletteIndex = this.asignacion?.[proposal.i];
    if (!Number.isInteger(paletteIndex) || paletteIndex < 0 || this.colores.length < 2) return null;
    const swatch = this.colores[paletteIndex];
    if (proposal.sugerencia === 'quitar') {
      this.colores[paletteIndex] = { ...swatch, quitado: true };
    }

    const name = swatch.nombre || this.t('tf.c.ese-color');
    const removeSuggested = proposal.sugerencia === 'quitar';
    const preview = {
      con: this._vistaSVG(-1),
      sin: this._vistaSVG(proposal.i),
    };
    return {
      tipo: 'svg',
      i: proposal.i,
      sugerencia: proposal.sugerencia,
      ...preview,
      textoDejar: this.t(removeSuggested ? 'tf.c.imprime-rect' : 'tf.c.no-parece-fondo'),
      tituloQuitar: this.t('tf.c.quitar-color', { nombre: name }),
      textoQuitar: this.t(removeSuggested ? 'tf.c.fondo-detras' : 'tf.c.ojo-parte'),
    };
  }

  // vista chica (para la pantalla del fondo) de un mapa de etiquetas o de las regiones del SVG sin la región `sin`
  _vistaEtq(labels, resolveColour = (index) => this.colores[index].color) {
    const source = this.fuente;
    const canvas = document.createElement('canvas');
    canvas.width = source.w;
    canvas.height = source.h;
    const context = canvas.getContext('2d');
    const pixels = context.createImageData(source.w, source.h);
    const swatches = this.colores.map((_, index) => rgbDe(resolveColour(index)));

    for (let index = 0; index < labels.length; index++) {
      const swatch = swatches[labels[index]];
      if (!swatch) continue;
      const offset = index * 4;
      pixels.data[offset] = swatch[0];
      pixels.data[offset + 1] = swatch[1];
      pixels.data[offset + 2] = swatch[2];
      pixels.data[offset + 3] = 255;
    }
    context.putImageData(pixels, 0, 0);
    return this._achicar(canvas);
  }

  _vistaSVG(excludedIndex, applyCurrent = false, resolveColour = (index) => this.colores[index].color) {
    const source = this.fuente;
    const bounds = source.caja;
    const width = bounds.max[0] - bounds.min[0];
    const height = bounds.max[1] - bounds.min[1];
    const scale = 600 / Math.max(width, height);
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const context = canvas.getContext('2d');

    for (let index = 0; index < source.originales.length; index++) {
      if (index === excludedIndex) continue;
      const region = source.originales[index];
      let fill = region.color;
      if (applyCurrent) {
        let paletteIndex = this.asignacion?.[index];
        const seen = new Set();
        while (paletteIndex != null && this.colores[paletteIndex]?.juntadoEn != null && !seen.has(paletteIndex)) {
          seen.add(paletteIndex);
          paletteIndex = this.colores[paletteIndex].juntadoEn;
        }
        if (paletteIndex == null || paletteIndex < 0 || this.colores[paletteIndex]?.quitado) continue;
        fill = resolveColour(paletteIndex);
      }
      context.fillStyle = fill;
      context.fill(caminoSVG(region.poligonos, bounds, scale), 'evenodd');
    }
    return this._achicar(canvas);
  }

  _achicar(canvas) {
    const largestSide = Math.max(canvas.width, canvas.height);
    if (largestSide <= 600) return canvas.toDataURL('image/png');
    const factor = 600 / largestSide;
    const preview = document.createElement('canvas');
    preview.width = Math.max(1, Math.round(canvas.width * factor));
    preview.height = Math.max(1, Math.round(canvas.height * factor));
    preview.getContext('2d').drawImage(canvas, 0, 0, preview.width, preview.height);
    return preview.toDataURL('image/png');
  }
  // Estado efectivo de la propuesta: SVG consulta la región asignada;
  // las imágenes raster consultan el resultado de la máscara de fondo.
  _fondoQuitado() {
    const propuesta = this._fondoProp;
    if (propuesta == null) return false;

    if (propuesta.tipo !== 'svg') {
      return Boolean(this.fondo && this.fondo.pix);
    }

    const indiceColor = this.asignacion?.[propuesta.i];
    const color = Number.isInteger(indiceColor) ? this.colores[indiceColor] : null;
    return Boolean(color && color.quitado);
  }

  hayFondoParaElegir() {
    return this._fondoProp !== null && this._fondoProp !== undefined;
  }

  abrirFondo() {
    const propuestaActual = this._fondoProp;
    if (!propuestaActual) return false;
    return this._mostrarFondo(propuestaActual);
  }

  _mostrarFondo(propuesta) {
    this._fondoProp = propuesta;
    const dialog = $('tf-fondo');
    if (!dialog) return false;

    const opcionActiva = this._fondoQuitado() ? 'quitar' : 'dejar';
    const opciones = [
      {
        id: 'dejar',
        image: propuesta.con,
        heading: this.t('tf.c.dejar'),
        detail: propuesta.textoDejar,
      },
      {
        id: 'quitar',
        image: propuesta.sin,
        heading: propuesta.tituloQuitar,
        detail: propuesta.textoQuitar,
      },
    ];

    for (const opcion of opciones) {
      const control = dialog.querySelector(`[data-tf-fondo="${opcion.id}"]`);
      if (!control) continue;

      const campos = [
        ['img', 'src', opcion.image],
        ['b', 'textContent', opcion.heading],
        ['span', 'textContent', opcion.detail],
      ];
      for (const [selector, propiedad, valor] of campos) {
        const nodo = control.querySelector(selector);
        if (nodo) nodo[propiedad] = valor ?? '';
      }

      const marca = control.querySelector('em');
      if (marca) marca.hidden = propuesta.sugerencia !== opcion.id;
      control.setAttribute('aria-pressed', String(opcionActiva === opcion.id));
    }

    dialog.hidden = false;
    const recomendada = dialog.querySelector(`[data-tf-fondo="${propuesta.sugerencia}"]`);
    recomendada?.focus();
    return true;
  }

  _cerrarFondo(opcionElegida = null) {
    const dialog = $('tf-fondo');
    if (dialog) dialog.hidden = true;
    const pending = this._famPend;
    if (!pending) return;

    this._famPend = null;
    const activeSource = this.fuente;
    pending.antesTexto = opcionElegida
      ? this.t('tf.c.fondo-elegido', { elegido: opcionElegida })
      : null;
    setTimeout(() => {
      if (this.fuente === activeSource) this._mostrarFamilias(pending);
    }, 400);
  }

  proponerFamilias(maximo = MAX_IMPRESORA) {
    const visibles = this._visibles();
    if (visibles.length < 2) return false;

    const borderIndex = this.borde?.activo ? this.borde.color : null;
    const { all: candidates, excludingBorder: eligible } = collectPaletteFamilyCandidates(
      this.colores, this.res, borderIndex,
    );
    const makeGroups = (items, limit) => familiasDeColores(
      items.map(({ color, area }) => ({ color, area })), limit,
    ).map((indexes) => indexes.map((index) => items[index].index));

    let groups = null;
    if (borderIndex !== null && eligible.length !== candidates.length) {
      const bodyGroups = makeGroups(eligible, Math.max(1, maximo - 1));
      if (bodyGroups.length + 1 <= maximo) groups = [...bodyGroups, [borderIndex]];
    }
    if (!groups) groups = makeGroups(candidates, maximo);
    if (groups.length >= visibles.length) return false;

    const destinationBySource = new Map();
    for (const group of groups) {
      const target = group[0];
      group.forEach((source) => destinationBySource.set(source, target));
    }
    const colourAfterMerge = (index) => this.colores[destinationBySource.get(index) ?? index].color;
    const previewIsSvg = this.fuente.tipo === 'svg';
    const renderPreview = (merged) => previewIsSvg
      ? this._vistaSVG(-1, true, merged ? colourAfterMerge : undefined)
      : this._vistaEtq(this.etqSin, merged ? colourAfterMerge : undefined);

    const proposal = {
      fams: groups,
      n: groups.length,
      antes: visibles.length,
      con: renderPreview(true),
      sin: renderPreview(false),
    };
    if (!$('tf-fondo')?.hidden) {
      this._famPend = proposal;
    } else {
      this._mostrarFamilias(proposal);
    }
    return true;
  }

  _mostrarFamilias(propuesta) {
    const dialog = $('tf-familias');
    if (!dialog) return;
    this._famProp = propuesta;

    const previousStep = $('tf-familias-paso');
    if (previousStep) {
      previousStep.textContent = propuesta.antesTexto || '';
      previousStep.hidden = !propuesta.antesTexto;
    }
    const subtitle = $('tf-familias-texto');
    if (subtitle) subtitle.textContent = this.t('tf.w.guide.family-subtitle', {
      before: propuesta.antes, after: propuesta.n,
    });

    const applyButton = dialog.querySelector('[data-tf-familias="juntar"]');
    const keepButton = dialog.querySelector('[data-tf-familias="yo"]');
    if (!applyButton || !keepButton) return;
    const applyImage = applyButton.querySelector('img');
    const keepImage = keepButton.querySelector('img');
    if (applyImage) applyImage.src = propuesta.con;
    if (keepImage) keepImage.src = propuesta.sin;
    const applyLabel = applyButton.querySelector('b');
    if (applyLabel) applyLabel.textContent = this.t('tf.w.guide.family-apply', { n: nColores(propuesta.n, this.t) });

    const rows = propuesta.fams.map((family) => {
      const row = document.createElement('span');
      row.className = 'tf-familia';
      const swatch = (index, retained = false) => {
        const mark = document.createElement('i');
        mark.style.background = this.colores[index].color;
        if (retained) mark.classList.add('queda');
        return mark;
      };
      family.forEach((index) => row.append(swatch(index)));
      if (family.length > 1) {
        row.append(document.createTextNode(' → '), swatch(family[0], true));
      }
      return row;
    });
    applyButton.querySelector('.tf-familias-lista')?.replaceChildren(...rows);
    applyButton.setAttribute('aria-pressed', 'true');
    keepButton.setAttribute('aria-pressed', 'false');
    dialog.hidden = false;
    applyButton.focus();
  }

  async elegirFamilias(opcion) {
    const proposal = this._famProp;
    const dialog = $('tf-familias');
    if (dialog) dialog.hidden = true;
    this._famProp = null;

    if (opcion !== 'juntar' || !proposal) {
      this._notificarCambio();
      return;
    }
    this._guardar();
    for (const family of proposal.fams) {
      const [survivor, ...absorbed] = family;
      for (const index of absorbed) {
        if (this.colores[index]?.juntadoEn == null) this._aplicarFusionInterna(index, survivor);
      }
    }
    await this._aplicar();
  }

  async elegirFondo(choice) {
    const proposal = this._fondoProp;
    const message = choice === 'quitar' ? proposal?.tituloQuitar : this.t('tf.c.dejar');
    this._cerrarFondo(message);
    if (!proposal || (choice === 'quitar') === this._fondoQuitado()) {
      this._notificarCambio();
      return;
    }

    if (proposal.tipo === 'svg') {
      const paletteIndex = this.asignacion?.[proposal.i];
      if (paletteIndex == null || paletteIndex < 0) this._notificarCambio();
      else await this.quitar(paletteIndex, choice === 'quitar');
      return;
    }
    if (choice === 'dejar') return this.devolverFondo();

    this._guardar();
    if (this._quitarFondo(false)) this._refreshAfterPixelEdit();
  }

  quitarFondo() {
    if (this.fuente?.tipo !== 'imagen' || !this.e) return false;
    this._guardar();
    const changed = this._quitarFondo(true);
    if (changed) this._refreshAfterPixelEdit();
    return changed;
  }

  _quitarFondo(showNotice = false) {
    const source = this.fuente;
    const candidate = quitarFondoDeAfuera(this.etqSin, source.w, source.h);
    if (!candidate?.pixeles?.length) {
      if (showNotice) this.avisar(this.t('tf.c.sin-fondo-quitar'), 'info');
      return false;
    }

    const result = removeBackgroundPixels(this.e.over, candidate.pixeles, this.colores[candidate.color]?.nombre);
    if (!result.removed) {
      if (showNotice) this.avisar(this.t('tf.c.sin-fondo-quitar'), 'info');
      return false;
    }
    this._aplicarTransicionFondo(result);
    return true;
  }

  _aplicarTransicionFondo(result) {
    this.e = Object.assign({}, this.e, { over: result.overrides });
    this.fondo = result.background;
    this.etqSin = etiquetasDe(this.e, this.colores);
  }

  devolverFondo() {
    if (!this.fondo?.pix) return false;
    this._guardar();
    const result = restoreBackgroundPixels(this.e.over, this.fondo.pix);
    this._aplicarTransicionFondo(result);
    this._refreshAfterPixelEdit();
    return true;
  }

  // ---------- zonas (solo imagen) ----------
  async zonaA(destination) {
    const selection = this.sel;
    if (!selection?.pix?.length || this.fuente?.tipo !== 'imagen') return;
    this._guardar();
    const overrides = Int16Array.from(this.e.over);

    if (destination === 'devolver') {
      for (const pixel of selection.pix) {
        if (overrides[pixel] === -1) overrides[pixel] = -2;
      }
    } else {
      let target = destination;
      if (destination === 'nuevo') {
        const average = colorPromedio(this.fuente.img, selection.pix);
        this.colores = [...this.colores, {
          color: average, sugerido: average, quitado: false,
          juntadoEn: null, extra: 'zona',
        }];
        this._nombres();
        target = this.colores.length - 1;
      }
      for (const pixel of selection.pix) overrides[pixel] = target;
    }

    this.e = { ...this.e, over: overrides };
    this.sel = null;
    this._recalcular();
    this._notificarCambio();
  }

  _miembros(groupId) {
    const members = [];
    this.colores.forEach((entry, index) => {
      if (entry.grupo === groupId && entry.juntadoEn == null) members.push({ c: entry, k: index });
    });
    return members;
  }

  agrupar(groupId = null) {
    const selection = this.sel;
    if (!selection?.pix?.length || this.fuente?.tipo !== 'imagen') return;
    this._guardar();

    let group = groupId == null ? null : this.grupos.find((entry) => entry.id === groupId);
    if (!group) {
      const suffixes = this.grupos.map((entry) => Number(/(\d+)$/.exec(entry.nombre)?.[1] || 0));
      const nextName = Math.max(0, ...suffixes) + 1;
      group = { id: ++this._gid, nombre: this.t('tf.c.grupo-n', { n: nextName }) };
      this.grupos = [...this.grupos, group];
    }

    const overrides = Int16Array.from(this.e.over);
    const palette = this.colores.slice();
    const slotForOrigin = new Map(this._miembros(group.id).map(({ c, k }) => [c.de, k]));
    let assigned = 0;

    for (const pixel of selection.pix) {
      const label = this.etqSin[pixel];
      if (label < 0) continue;
      const origin = palette[label].grupo == null ? label : palette[label].de;
      let slot = slotForOrigin.get(origin);
      if (slot == null) {
        const source = palette[origin];
        slot = palette.length;
        palette.push({
          color: source.color, sugerido: source.color, quitado: false,
          juntadoEn: null, extra: 'grupo', grupo: group.id, de: origin,
        });
        slotForOrigin.set(origin, slot);
      }
      overrides[pixel] = slot;
      assigned += 1;
    }

    if (!assigned) {
      this.historial.pop();
      if (!this.grupos.some((entry) => entry.id === group.id)) this.grupos = this.grupos.filter((entry) => entry.id !== group.id);
      return;
    }
    this.colores = palette;
    this._nombres();
    this.e = { ...this.e, over: overrides };
    this.sel = null;
    this._cerrarMenuZona();
    this._recalcular();
    this._notificarCambio();
    this.avisar(this.t('tf.c.grupo-listo', { nombre: group.nombre }), 'info');
  }

  renombrarGrupo(groupId, requestedName) {
    const group = this.grupos.find((entry) => entry.id === groupId);
    const name = String(requestedName || '').trim().slice(0, 24);
    if (!group || !name || name === group.nombre) return;
    this._guardar();
    this.grupos = this.grupos.map((entry) => entry.id === groupId ? { ...entry, nombre: name } : entry);
    this._nombres();
    this._notificarCambio();
  }

  borrarGrupo(groupId) {
    const members = this._miembros(groupId);
    if (!this.grupos.some((entry) => entry.id === groupId)) return;
    this._guardar();

    const restored = restorePaletteGroupSources(this.colores, members, this.e.over);
    this.colores = restored.palette;
    this.grupos = this.grupos.filter((entry) => entry.id !== groupId);
    this._commitOverrides(restored.overrides);
  }

  _commitOverrides(overrides) {
    this.e = Object.assign({}, this.e, { over: overrides });
    this.sel = undefined;
    this._refreshAfterPixelEdit();
  }

  _refreshAfterPixelEdit() {
    this._recalcular();
    this._notificarCambio();
  }

  // ---------- borde ----------
  // opciones: { tipo } para marcar el paso en el historial; { sinHistorial } cuando lo guarda quien lo llama (la 3D)
  // la 3D cambia el ancho del borde y guarda ella su propio paso de deshacer
  ponerBordeAncho(width) {
    return this.ponerBorde({ ancho: width }, { sinHistorial: true });
  }

  ponerBorde(changes, options = {}) {
    const { tipo, sinHistorial = false } = options;
    if (!sinHistorial) this._guardar(tipo);

    const updated = { ...this.borde, ...changes };
    if (changes.color === 'otro') {
      const customColour = changes.hex || '#202020';
      const slot = this.colores.length;
      this.colores = [...this.colores, {
        color: customColour, sugerido: customColour,
        quitado: false, juntadoEn: null, extra: 'borde',
      }];
      this._nombres();
      updated.color = slot;
    }
    this.borde = updated;
    return this._aplicar();
  }

  // ---------- pasar a 3D ----------
  // el color del borde siempre se usa (hacia afuera, la franja no está en la vista previa por píxeles)
  _usado(index) {
    const visibleArea = Number(this.res?.[index]?.parte) || 0;
    const isActiveBorder = index === this._idBorde() && index >= 0;
    return visibleArea > 0 || isActiveBorder;
  }
  // listo para la 3D: hay al menos un color encendido con zonas (ya no se aprueban uno por uno: todos vienen encendidos)
  listo() {
    if (!this.fuente || this.cantidad == null || !this.colores.length) return false;
    for (const { k } of this._visibles()) if (this._usado(k)) return true;
    return false;
  }

  // → { regiones, colores } alineados (un elemento por color; los quitados o juntados van vacíos y sin incluir)
  async diseno() {
    const source = this.fuente;
    if (!source) return null;

    const palette = this.colores.map((entry, index) => ({
      color: entry.color,
      nombre: entry.nombre,
      incluir: entry.juntadoEn == null && !entry.quitado && this._usado(index),
      grupo: entry.grupo ?? null,
      de: entry.de ?? null,
    }));
    const frame = (drawing) => {
      const included = Boolean(drawing?.length);
      const border = included ? {
        width: this.borde.ancho,
        isInward: this._bordeAdentro(),
      } : null;
      return {
        dibujo: included ? drawing : null,
        borde: border ? { ancho: border.width, hacia: border.isInward ? 'adentro' : 'afuera' } : null,
      };
    };

    if (source.tipo === 'svg') {
      const pending = this._pendSVG;
      if (pending) {
        await pending;
        if (this._pendSVG === pending) this._pendSVG = null;
      }
      const regions = this.regionesSVG.map((region, index) => palette[index].incluir
        ? region
        : { ...region, area: 0, poligonos: [] });
      return { regiones: regions, colores: palette, ...frame(this.dibujoSVG) };
    }

    this.ocupado(this.t('tf.c.preparando'));
    let completed;
    do {
      completed = this._pendiente;
      if (completed) await completed;
    } while (completed !== this._pendiente);
    this.ocupado(null);

    if (!this._mapaAlDia || !Array.isArray(this.regionesImg)) {
      this.avisar(this.t('tf.c.no-formas'), 'error');
      return null;
    }
    const regions = palette.map((entry, index) => {
      const region = this.regionesImg[index];
      if (!entry.incluir || !region) return { color: entry.color, area: 0, poligonos: [] };
      return { color: entry.color, area: region.area, poligonos: region.poligonos };
    });
    return {
      regiones: regions,
      colores: palette,
      grupos: this.grupos.map(({ id, nombre }) => ({ id, nombre })),
      ...frame(this.dibujoImg),
    };
  }

  _pintarSeparado() {
    const source = this.fuente;
    if (!source || !this.etq) return;
    const canvas = this.cvSep || (this.cvSep = document.createElement('canvas'));
    canvas.width = source.w;
    canvas.height = source.h;
    const ctx = canvas.getContext('2d');
    const pixels = ctx.createImageData(source.w, source.h);
    const swatches = this.colores.map(({ color }) => rgbDe(color));
    const labels = this.etq;
    for (let offset = 0; offset < labels.length; offset++) {
      const paletteIndex = labels[offset];
      if (paletteIndex < 0 || !swatches[paletteIndex]) continue;
      const rgbaOffset = offset * 4;
      const [red, green, blue] = swatches[paletteIndex];
      pixels.data[rgbaOffset] = red;
      pixels.data[rgbaOffset + 1] = green;
      pixels.data[rgbaOffset + 2] = blue;
      pixels.data[rgbaOffset + 3] = 255;
    }
    ctx.putImageData(pixels, 0, 0);
  }

  _mascaraResaltado() {
    const source = this.fuente;
    if (source?.tipo !== 'imagen' || !this.etq) return null;
    const selection = this.sel?.tipo === 'zona' && this.resaltado == null
      ? this.sel.pix
      : this.resaltado ?? (this.sel?.tipo === 'color' ? this.sel.id : null);
    if (selection == null) return null;

    const cacheKey = Array.isArray(selection) ? selection.join(':') : String(selection);
    const cached = this._cacheMasc;
    if (cached?.cacheKey === cacheKey && cached.labels === this.etq && cached.source === source) return cached.canvas;

    const width = source.w, height = source.h, length = width * height;
    const selected = new Uint8Array(length);
    if (Array.isArray(selection)) {
      for (const index of selection) if (index >= 0 && index < length) selected[index] = 1;
    } else {
      for (let index = 0; index < length; index++) if (this.etq[index] === selection) selected[index] = 1;
    }

    // A multi-source breadth-first pass gives the distance from the selection edge
    // on both sides. This creates a crisp inner amber stroke and a soft white halo.
    const distanceInside = new Int16Array(length); distanceInside.fill(-1);
    const distanceOutside = new Int16Array(length); distanceOutside.fill(-1);
    const queue = new Int32Array(length);
    let head = 0, tail = 0;
    const neighbours = (index, visit) => {
      const x = index % width;
      if (x > 0) visit(index - 1);
      if (x + 1 < width) visit(index + 1);
      if (index >= width) visit(index - width);
      if (index + width < length) visit(index + width);
    };
    for (let index = 0; index < length; index++) {
      if (!selected[index]) continue;
      let edge = false;
      neighbours(index, (next) => { if (!selected[next]) edge = true; });
      if (edge) { distanceInside[index] = 0; queue[tail++] = index; }
    }
    const thickness = Math.max(2, Math.round(Math.max(width, height) / 220));
    while (head < tail) {
      const current = queue[head++], nextDistance = distanceInside[current] + 1;
      if (nextDistance >= thickness) continue;
      neighbours(current, (next) => {
        if (selected[next] && distanceInside[next] < 0) {
          distanceInside[next] = nextDistance;
          queue[tail++] = next;
        }
      });
    }

    head = 0; tail = 0;
    for (let index = 0; index < length; index++) {
      if (selected[index]) continue;
      let edge = false;
      neighbours(index, (next) => { if (selected[next]) edge = true; });
      if (edge) { distanceOutside[index] = 0; queue[tail++] = index; }
    }
    while (head < tail) {
      const current = queue[head++], nextDistance = distanceOutside[current] + 1;
      if (nextDistance >= thickness) continue;
      neighbours(current, (next) => {
        if (!selected[next] && distanceOutside[next] < 0) {
          distanceOutside[next] = nextDistance;
          queue[tail++] = next;
        }
      });
    }

    const canvas = document.createElement('canvas');
    canvas.width = width; canvas.height = height;
    const context = canvas.getContext('2d');
    const overlay = context.createImageData(width, height);
    for (let index = 0; index < length; index++) {
      const offset = index * 4;
      if (distanceOutside[index] >= 0) {
        overlay.data[offset] = 255;
        overlay.data[offset + 1] = 255;
        overlay.data[offset + 2] = 255;
        overlay.data[offset + 3] = 235;
      } else if (distanceInside[index] >= 0) {
        overlay.data[offset] = 213;
        overlay.data[offset + 1] = 130;
        overlay.data[offset + 2] = 26;
        overlay.data[offset + 3] = 255;
      }
    }
    context.putImageData(overlay, 0, 0);
    this._cacheMasc = { cacheKey, labels: this.etq, source, canvas };
    return canvas;
  }

  _medidas() {
    const host = $('tf-2d-zona');
    const source = this.fuente;
    const margin = this._margen();
    const svgBounds = source.tipo === 'svg' ? this._cajaSVG() : null;
    const contentWidth = source.tipo === 'imagen' ? source.w : svgBounds.max[0] - svgBounds.min[0];
    const contentHeight = source.tipo === 'imagen' ? source.h * this._estirado() : svgBounds.max[1] - svgBounds.min[1];
    const W = contentWidth + margin * 2;
    const H = contentHeight + margin * 2;
    const availableWidth = Math.max(100, host.clientWidth - 48);
    const availableHeight = Math.max(100, host.clientHeight - 84);
    const scale = Math.min(availableWidth / W, availableHeight / H) * this.zoom;
    return {
      W, H, m: margin,
      cw: Math.max(1, Math.round(W * scale)),
      ch: Math.max(1, Math.round(H * scale)),
    };
  }

  _pintarLienzo() {
    const canvas = $('tf-2d-lienzo');
    const source = this.fuente;
    if (!canvas || !source) return;

    const layout = this._medidas();
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    canvas.style.width = `${layout.cw}px`;
    canvas.style.height = `${layout.ch}px`;
    canvas.width = Math.round(layout.cw * ratio);
    canvas.height = Math.round(layout.ch * ratio);
    const context = canvas.getContext('2d');
    context.clearRect(0, 0, canvas.width, canvas.height);

    const view = this.colores.length ? this.ver : 'original';
    const scaleX = canvas.width / layout.W;
    const scaleY = canvas.height / layout.H;
    const insetX = layout.m * scaleX;
    const insetY = layout.m * scaleY;
    const drawWidth = canvas.width - insetX * 2;
    const drawHeight = canvas.height - insetY * 2;
    const paddedBounds = (bounds) => {
      if (!layout.m) return bounds;
      const offset = source.tipo === 'imagen' ? layout.m * this.mmPorPx : layout.m;
      return {
        min: [bounds.min[0] - offset, bounds.min[1] - offset],
        max: [bounds.max[0] + offset, bounds.max[1] + offset],
      };
    };
    const drawOriginal = () => {
      context.imageSmoothingEnabled = true;
      if (source.tipo === 'imagen') context.drawImage(source.original, insetX, insetY, drawWidth, drawHeight);
      else if (source.imagenSVG.complete) context.drawImage(source.imagenSVG, insetX, insetY, drawWidth, drawHeight);
    };
    const drawRegions = () => {
      if (source.tipo === 'imagen' && !this._mapaAlDia) {
        context.imageSmoothingEnabled = false;
        if (this.cvSep) context.drawImage(this.cvSep, insetX, insetY, drawWidth, drawHeight);
        return;
      }
      const bounds = paddedBounds(source.tipo === 'imagen' ? this.cajaImg : this._cajaSVG());
      const scale = canvas.width / (bounds.max[0] - bounds.min[0]);
      context.lineJoin = 'round';
      context.lineWidth = 1;
      const regions = source.tipo === 'imagen' ? this.regionesImg : this.regionesSVG;
      for (const [index, region] of (regions || []).entries()) {
        if (!region?.poligonos?.length) continue;
        const path = caminoSVG(region.poligonos, bounds, scale);
        const fill = this.colores[index]?.color || '#999';
        context.fillStyle = fill;
        context.strokeStyle = fill;
        context.fill(path, 'evenodd');
        context.stroke(path);
      }
    };

    if (view === 'original') drawOriginal();
    else if (view === 'separado') drawRegions();
    else {
      const divider = Math.round(canvas.width * this.corte);
      context.save(); context.beginPath(); context.rect(0, 0, divider, canvas.height); context.clip(); drawOriginal(); context.restore();
      context.save(); context.beginPath(); context.rect(divider, 0, canvas.width - divider, canvas.height); context.clip(); drawRegions(); context.restore();
    }

    const highlight = this._mascaraResaltado();
    if (highlight && view !== 'original') {
      context.imageSmoothingEnabled = false;
      context.drawImage(highlight, insetX, insetY, drawWidth, drawHeight);
    }
    if (source.tipo === 'svg' && view !== 'original') {
      const selected = this.resaltado ?? (this.sel?.tipo === 'color' ? this.sel.id : null);
      const region = selected == null ? null : this.regionesSVG?.[selected];
      if (region?.poligonos?.length) {
        const bounds = paddedBounds(this._cajaSVG());
        const scale = canvas.width / (bounds.max[0] - bounds.min[0]);
        context.save();
        context.lineWidth = 3 * ratio;
        context.strokeStyle = '#d5821a';
        context.setLineDash([6 * ratio, 5 * ratio]);
        context.stroke(caminoSVG(region.poligonos, bounds, scale));
        context.restore();
      }
    }

    const dividerLine = $('tf-2d-corte');
    dividerLine.hidden = view !== 'comparar';
    if (view === 'comparar') {
      const zoneRect = $('tf-2d-zona').getBoundingClientRect();
      const canvasRect = canvas.getBoundingClientRect();
      dividerLine.style.left = `${canvasRect.left - zoneRect.left + canvasRect.width * this.corte}px`;
      dividerLine.style.top = `${Math.max(0, canvasRect.top - zoneRect.top)}px`;
      dividerLine.style.height = `${Math.min(zoneRect.height, canvasRect.height)}px`;
    }
    $('tf-2d-etq-a').hidden = view !== 'comparar';
    $('tf-2d-etq-b').hidden = view !== 'comparar';
  }

  _pixelEn(event) {
    const canvas = $('tf-2d-lienzo');
    const bounds = canvas.getBoundingClientRect();
    if (!bounds.width || !bounds.height) return null;
    const screenX = (event.clientX - bounds.left) / bounds.width;
    const screenY = (event.clientY - bounds.top) / bounds.height;
    if (screenX < 0 || screenY < 0 || screenX >= 1 || screenY >= 1) return null;

    const { W, H, m } = this._medidas();
    if (!m) return { u: screenX, v: screenY };
    return {
      u: (screenX * W - m) / (W - 2 * m),
      v: (screenY * H - m) / (H - 2 * m),
      enMargen: true,
    };
  }

  _clic(event) {
    const source = this.fuente;
    if (!source || !this.colores.length) return;
    const point = this._pixelEn(event);
    const clearSelection = () => {
      this.sel = null;
      this._cerrarMenuZona();
      this._pintarLienzo();
      this._pintarLista();
    };
    if (!point) { clearSelection(); return; }

    if (source.tipo === 'svg') {
      if (this.herramienta === 'gotas') {
        this.avisar(this.t('tf.c.gotas-svg'), 'info');
        return;
      }
      const bounds = this._cajaSVG();
      const px = bounds.min[0] + point.u * (bounds.max[0] - bounds.min[0]);
      const py = bounds.max[1] - point.v * (bounds.max[1] - bounds.min[1]);
      const index = colorEnPunto(this.regionesSVG || [], px, py);
      this.sel = index >= 0 ? { tipo: 'color', id: index } : null;
      this._pintarLienzo();
      this._pintarLista();
      return;
    }

    if (point.u < 0 || point.v < 0 || point.u >= 1 || point.v >= 1) { clearSelection(); return; }
    const x = Math.min(source.w - 1, Math.floor(point.u * source.w));
    const y = Math.min(source.h - 1, Math.floor(point.v * source.h));
    const pixel = y * source.w + x;
    const colourIndex = this.etq[pixel];

    if (this.herramienta === 'gotas') {
      if (colourIndex < 0) {
        this.avisar(this.t('tf.c.punto-fondo'), 'info');
        return;
      }
      const offset = pixel * 4;
      const rgb = [0, 1, 2].map((channel) => source.img.data[offset + channel].toString(16).padStart(2, '0')).join('');
      this.cambiarColor(colourIndex, `#${rgb}`);
      this.avisar(this.t('tf.c.tomo-color', { nombre: this.colores[colourIndex].nombre }), 'info');
      return;
    }

    const label = this.etqSin[pixel];
    if (this.herramienta === 'varita') {
      this.sel = label < 0 ? null : { tipo: 'color', id: label };
      this._cerrarMenuZona();
      this._pintarLienzo();
      this._pintarLista();
      return;
    }
    if (label < 0 && event.shiftKey) return;

    const selectedPixels = zonaEn(this.etqSin, source.w, source.h, pixel);
    if (event.shiftKey && this.sel?.tipo === 'zona' && this.sel.zonas) {
      const existing = this.sel.zonas.findIndex((zone) => zone.pix.includes(pixel));
      const zones = existing < 0
        ? [...this.sel.zonas, { pix: selectedPixels, id: label }]
        : this.sel.zonas.filter((_, index) => index !== existing);
      if (!zones.length) { clearSelection(); return; }
      this.sel = { tipo: 'zona', zonas, pix: zones.flatMap((zone) => zone.pix), id: zones[0].id };
    } else {
      this.sel = { tipo: 'zona', zonas: [{ pix: selectedPixels, id: label }], pix: selectedPixels, id: label };
    }

    this._pintarLienzo();
    this._pintarLista();
    const mixed = this.sel.zonas.length > 1;
    this._abrirMenuZona(event, mixed ? 'mezcla' : label, this.sel.pix.length);
  }

  _abrirMenuZona(event, colourIndex, pixelCount) {
    const menu = $('tf-2d-menu');
    const zoneBounds = $('tf-2d-zona').getBoundingClientRect();
    menu.replaceChildren();

    const availablePixels = this.caja
      ? this.etqSin.reduce((count, label) => count + (label >= 0 ? 1 : 0), 0)
      : 1;
    const share = (100 * pixelCount) / Math.max(1, availablePixels);
    const heading = document.createElement('div');
    heading.className = 'tf-2d-menu-titulo';
    const title = document.createElement('b');

    if (colourIndex === 'mezcla') {
      title.textContent = `${nZonas(this.sel.zonas.length, this.t)} · ${pct(share)} %`;
      title.title = this.t('tf.c.mayus-clic');
      heading.append(title);
    } else if (colourIndex >= 0) {
      const swatch = document.createElement('span');
      swatch.className = 'tf-punto';
      swatch.style.background = this.colores[colourIndex].color;
      title.textContent = `${this.colores[colourIndex].nombre} · ${pct(share)} %`;
      title.title = this.t('tf.c.zona-de-pct', { nombre: this.colores[colourIndex].nombre, n: pct(share) });
      heading.append(swatch, title);
    } else {
      title.textContent = this.t('tf.c.fondo-no-imprime');
      heading.append(title);
    }
    menu.append(heading);

    if (colourIndex !== 'mezcla' && colourIndex < 0) {
      const restorable = this.sel.pix.some((index) => this.e.over[index] === -1);
      const note = document.createElement('span');
      note.textContent = restorable ? this.t('tf.c.quito-fondo') : this.t('tf.c.transparente');
      menu.append(note);
      if (restorable) menu.append(botonMenu(this.t('tf.c.devolver-color'), () => this.zonaA('devolver')));
    } else {
      const prompt = document.createElement('span');
      prompt.textContent = this.t('tf.c.pasar-a');
      const swatches = document.createElement('div');
      swatches.className = 'tf-2d-menu-colores';
      for (const { c: entry, k } of this._visibles()) {
        if (k === colourIndex) continue;
        const control = document.createElement('button');
        control.type = 'button';
        control.className = 'tf-2d-mini';
        control.style.background = entry.color;
        control.title = this.t('tf.c.pasar-a-n', { nombre: entry.nombre });
        control.setAttribute('aria-label', control.title);
        control.addEventListener('click', () => this.zonaA(k));
        swatches.append(control);
      }
      const transfer = document.createElement('div');
      transfer.className = 'tf-2d-menu-pasar';
      transfer.append(prompt, swatches);
      menu.append(transfer);

      const actions = document.createElement('div');
      actions.className = 'tf-2d-menu-acciones';
      actions.append(
        botonMenu(this.t('tf.c.color-nuevo'), () => this.zonaA('nuevo'), this.t('tf.c.color-nuevo-ayuda')),
        botonMenu(this.t('tf.c.quitar'), () => this.zonaA(-1), this.t('tf.c.quitar-ayuda')),
      );
      const group = botonMenu(this.t('tf.c.agrupar'), () => this.agrupar(), this.t('tf.c.agrupar-ayuda'));
      group.dataset.tfAvanzado = '';
      actions.append(group);
      menu.append(actions);
    }

    menu.hidden = false;
    menu.style.left = `${Math.max(8, zoneBounds.width - menu.offsetWidth - 12)}px`;
    menu.style.top = '12px';
  }
  _cerrarMenuZona() {
    const popup = $('tf-2d-menu');
    if (popup) popup.hidden = true;
  }

  ponerHerramienta(tool) {
    const selectedTool = String(tool || 'zona');
    this.herramienta = selectedTool;
    const controls = Array.from(document.querySelectorAll('[data-tf-herramienta]'));
    controls.forEach((control) => {
      const pressed = control.dataset.tfHerramienta === selectedTool;
      control.setAttribute('aria-pressed', pressed ? 'true' : 'false');
    });
    const surface = $('tf-2d-lienzo');
    if (surface) surface.dataset.herramienta = selectedTool;
    this._cerrarMenuZona();
  }

  cambiarVer() {
    const transitions = new Map([
      ['separado', 'original'],
      ['original', 'comparar'],
      ['comparar', 'separado'],
    ]);
    this.ver = transitions.get(this.ver) || 'separado';
    const control = $('tf-2d-ab');
    const labels = new Map([['separado', 'A/B'], ['original', 'A'], ['comparar', 'A|B']]);
    control.setAttribute('aria-pressed', this.ver === 'separado' ? 'false' : 'true');
    control.textContent = labels.get(this.ver);
    this._titulos2D();
    this._pintarLienzo();
  }

  ponerZoom(valor) {
    const requested = Number(valor);
    const safeZoom = Number.isFinite(requested) ? Math.min(6, Math.max(0.5, requested)) : 1;
    this.zoom = safeZoom;

    const readout = $('tf-2d-zoom');
    if (readout) readout.textContent = `${Math.round(safeZoom * 100)} %`;
    this._pintarLienzo();
  }

  // ---------- panel ----------
  _todo() {
    const sourceType = this.fuente?.tipo ?? null;
    renderPalettePanel(this);
    this._actualizarHerramientasDeFuente(sourceType);

    if (sourceType === 'svg' && this.herramienta !== 'varita') {
      this.ponerHerramienta('varita');
    }

    this._pintarLienzo();
    this._pintarMotorVector();
    this.alPintar?.();
  }

  _actualizarHerramientasDeFuente(sourceType) {
    const rasterOnly = sourceType === 'svg';
    const controls = document.querySelectorAll(
      '[data-tf-herramienta="zona"], [data-tf-herramienta="gotas"]',
    );
    for (const control of controls) control.disabled = rasterOnly;
  }

  _pintarFondo() { renderPaletteBackground(this); }
  _pintarBorde() { renderPaletteBorder(this); }
  _pintarNivel() { renderPaletteSmoothing(this); }
  _pintarCantidad() { renderPaletteQuantity(this); }
  _pintarGrupos() { renderPaletteGroups(this); }
  _pintarLista() { renderPaletteList(this); }
  _menuColor(ancla, k, antes = null) { return openPaletteColorMenu(this, ancla, k, antes); }
  _pintarPaso3() { renderPaletteStep3(this); }

  // ---------- eventos ----------
  // Fondo de la 2D: con una trama fina de rombos (marca lo que no se imprime sin ser pesada); el botón «Trama» lo deja liso
  ponerCuadros(activado) {
    this.cuadros = Boolean(activado);
    const host = $('entorno-termoformado');
    const control = $('tf-2d-cuadros-btn');

    host?.toggleAttribute('data-tf-cuadros', this.cuadros);
    control?.setAttribute('aria-pressed', String(this.cuadros));
    this._titulos2D();
  }

  _eventos() { this._eventCleanup = installPaletteEvents(this); }
}

function botonMenu(label, action, help = '') {
  const control = document.createElement('button');
  control.type = 'button';
  control.className = 'btn contorno';
  control.textContent = label;
  if (help) control.title = help;
  control.addEventListener('click', action);
  return control;
}

// ---------- ayudas ----------
function pausa() { return new Promise((r) => setTimeout(r, 20)); }
function cajaDe(regiones) {
  let left = Infinity, bottom = Infinity, right = -Infinity, top = -Infinity;
  for (const region of regiones || []) {
    for (const polygon of region.poligonos || []) {
      for (const point of polygon) {
        const [x, y] = point;
        if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
        left = Math.min(left, x); bottom = Math.min(bottom, y);
        right = Math.max(right, x); top = Math.max(top, y);
      }
    }
  }
  return Number.isFinite(left) ? { min: [left, bottom], max: [right, top] } : null;
}

function caminoSVG(poligonos, caja, escala) {
  const path = new Path2D();
  for (const polygon of poligonos || []) {
    if (!polygon?.length) continue;
    const [firstX, firstY] = polygon[0];
    path.moveTo((firstX - caja.min[0]) * escala, (caja.max[1] - firstY) * escala);
    for (let index = 1; index < polygon.length; index++) {
      const [x, y] = polygon[index];
      path.lineTo((x - caja.min[0]) * escala, (caja.max[1] - y) * escala);
    }
    path.closePath();
  }
  return path;
}

function areaPol(polygon) {
  if (!polygon || polygon.length < 3) return 0;
  let twiceArea = 0;
  let previous = polygon[polygon.length - 1];
  for (const current of polygon) {
    twiceArea += previous[0] * current[1] - current[0] * previous[1];
    previous = current;
  }
  return twiceArea / 2;
}

function contarZonas(poligonos) {
  let count = 0;
  for (const polygon of poligonos || []) if (areaPol(polygon) > 0) count++;
  return count;
}

function dentro(polygon, x, y) {
  if (!polygon || polygon.length < 3 || !Number.isFinite(x) || !Number.isFinite(y)) return false;
  let crossings = 0;
  for (let index = 0, previous = polygon.length - 1; index < polygon.length; previous = index++) {
    const [ax, ay] = polygon[previous];
    const [bx, by] = polygon[index];
    if ((ay > y) === (by > y)) continue;
    const crossingX = ax + ((bx - ax) * (y - ay)) / (by - ay);
    if (x < crossingX) crossings++;
  }
  return (crossings & 1) === 1;
}

function colorEnPunto(regiones, x, y) {
  for (let index = (regiones?.length || 0) - 1; index >= 0; index--) {
    let containedRings = 0;
    for (const polygon of regiones[index]?.poligonos || []) {
      if (dentro(polygon, x, y)) containedRings++;
    }
    if (containedRings % 2 === 1) return index;
  }
  return -1;
}

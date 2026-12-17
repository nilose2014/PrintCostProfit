// DOM presentation layer for the palette editor. It consumes controller state
// and invokes controller commands, but never owns or mutates palette data.
const $ = (id) => document.getElementById(id);
const MAX_POCOS = 8;
const CHIPS_MUCHOS = [2, 3, 4, 5, 6, 8];
const MAX_IMPRESORA = 4;

const nColores = (n, tr) => (n === 1 ? tr('tf.c.1-color') : tr('tf.c.n-colores', { n }));
const nZonas = (n, tr) => (n === 1 ? tr('tf.c.1-zona') : tr('tf.c.n-zonas', { n }));
const pct = (value) => (value >= 10 ? Math.round(value) : value >= 1 ? value.toFixed(0) : value > 0 ? '<1' : '0');

export function renderPaletteBackground(c) {
  const remove = $('tf-quitar-fondo');
  const restore = $('tf-devolver-fondo');
  const status = $('tf-fondo-estado');
  const f = c.fuente;
  const isImage = f?.tipo === 'imagen' && c.colores.length > 0;
  if (remove) remove.disabled = !isImage || !!c.fondo?.pix;
  if (restore) restore.disabled = !c.fondo?.pix;
  if (!status) return;
  if (f?.tipo === 'svg') status.textContent = c.t('tf.c.fondo-svg');
  else if (!c.colores.length) status.textContent = c.t('tf.c.primero-separa');
  else if (c.fondo?.pix) status.textContent = c.t('tf.c.fondo-quitado', { nombre: c.fondo.color || c.t('tf.c.su-color') });
  else status.textContent = c.t('tf.c.quita-solo');
}

export function renderPaletteBorder(c) {
  const state = c.borde || { activo: false };
  const active = $('tf-borde-activo');
  const select = $('tf-borde-color');
  const direction = $('tf-borde-hacia');
  const sample = $('tf-borde-muestra');
  if (active) {
    active.checked = !!state.activo;
    active.disabled = !c.colores.length;
  }
  if (select) {
    select.replaceChildren();
    for (const { c: entry, k } of c._visibles()) {
      const option = document.createElement('option');
      option.value = String(k); option.textContent = entry.nombre;
      select.append(option);
    }
    const other = document.createElement('option');
    other.value = 'otro'; other.textContent = c.t('tf.c.otro-color');
    select.append(other);
    const borderIndex = c._idBorde();
    select.value = borderIndex >= 0 ? String(borderIndex) : (select.options[0]?.value ?? 'otro');
    select.disabled = !state.activo || !c.colores.length;
    if (sample) sample.style.background = borderIndex >= 0 ? c.colores[borderIndex].color : 'transparent';
  }
  if (direction) {
    direction.value = state.hacia === 'adentro' ? 'adentro' : 'afuera';
    direction.disabled = !state.activo || !c.colores.length;
  }
}

export function renderPaletteSmoothing(c) {
  const f = c.fuente;
  const disabled = !f || f.tipo === 'svg' || !c.colores.length;
  const slider = $('tf-alisado');
  if (slider) {
    slider.disabled = disabled;
    slider.value = String(c.nivel);
    const value = $('tf-alisado-valor');
    if (value) value.textContent = String(c.nivel);
    slider.setAttribute('aria-valuetext', c.nivel === c.alisadoPredeterminado
      ? c.t('tf.c.nivel-pred', { n: c.nivel })
      : c.t('tf.c.nivel', { n: c.nivel }));
  }
  const hint = $('tf-suavizado');
  if (hint) hint.title = f?.tipo === 'svg' ? c.t('tf.c.svg-no-alisar') : c.t('tf.p.cuanto-se-limpian-las');
}

export function renderPaletteQuantity(c) {
  const source = c.fuente;
  const chipsBox = $('tf-chips');
  const question = $('tf-2d-pregunta');
  if (!chipsBox || !question) return;
  chipsBox.replaceChildren();
  const join = $('tf-juntar-parecidos');
  if (join) join.hidden = !source || c._visibles().length < 2;
  if (!source) return;

  const max = c._maxCantidad();
  let chips;
  const classLabel = $('tf-2d-clase');
  if (source.pocos) {
    chips = Array.from({ length: Math.min(max, MAX_POCOS) }, (_, index) => index + 1);
    if (classLabel) classLabel.textContent = nColores(max, c.t);
    question.textContent = source.tipo === 'svg'
      ? c.t('tf.c.svg-no-mas', { colores: nColores(max, c.t) })
      : c.t('tf.c.imagen-no-mas', { colores: nColores(max, c.t) });
  } else {
    chips = CHIPS_MUCHOS.filter((number) => number <= max);
    if (classLabel) classLabel.textContent = c.t('tf.c.muchos');
    question.textContent = c.cantidad == null
      ? (source.tipo === 'svg' ? c.t('tf.c.svg-cuantos', { n: max }) : c.t('tf.c.imagen-cuantos'))
      : c.t('tf.c.separada');
  }

  for (const count of chips) {
    const button = document.createElement('button');
    button.type = 'button'; button.className = 'tf-chip'; button.textContent = String(count);
    button.setAttribute('aria-pressed', String(count === c.cantidad));
    button.title = count === c.cantidad
      ? c.t('tf.c.cantidad-actual')
      : count === MAX_IMPRESORA && !source.pocos
        ? c.t('tf.c.separar-en-ams', { colores: nColores(count, c.t) })
        : c.t('tf.c.separar-en', { colores: nColores(count, c.t) });
    if (!source.pocos && count === MAX_IMPRESORA) button.classList.add('predefinido');
    button.addEventListener('click', () => c.elegirCantidad(count));
    chipsBox.append(button);
  }

  if (source.pocos && source.tipo === 'imagen') {
    for (let count = max + 1; count <= Math.min(MAX_IMPRESORA, MAX_POCOS) && count <= max + 2; count++) {
      const button = document.createElement('button');
      button.type = 'button'; button.className = 'tf-chip'; button.textContent = String(count); button.disabled = true;
      button.title = c.t('tf.c.solo-tiene', { colores: nColores(max, c.t) });
      chipsBox.append(button);
    }
  }
  if (!source.pocos) {
    const input = document.createElement('input');
    input.type = 'text'; input.inputMode = 'numeric'; input.className = 'tf-cant'; input.placeholder = c.t('tf.c.otro');
    input.setAttribute('aria-label', c.t('tf.c.otra-cantidad'));
    input.title = c.t('tf.c.otra-cantidad-max', { max });
    if (c.cantidad != null && !chips.includes(c.cantidad)) input.value = String(c.cantidad);
    input.addEventListener('change', () => { const count = parseInt(input.value, 10); if (count > 0) c.elegirCantidad(count); });
    chipsBox.append(input);
  }
  const suggest = $('tf-sugerir');
  if (suggest) suggest.disabled = c.cantidad == null;
}

export function renderPaletteGroups(c) {
  const list = $('tf-grupos');
  const note = $('tf-grupos-nota');
  if (!list) return;
  list.replaceChildren();
  const source = c.fuente;
  const isImage = source?.tipo === 'imagen';
  if (note) note.textContent = !source ? '' : !isImage
    ? c.t('tf.c.grupos-imagenes')
    : c.grupos.length ? c.t('tf.c.grupos-altura-paso2') : c.t('tf.c.grupos-como');

  for (const group of c.grupos) {
    const members = c._miembros(group.id);
    const ids = members.map(({ k }) => k);
    const zoneCount = members.reduce((total, { k }) => total + (c.res?.[k]?.zonas || 0), 0);
    const row = document.createElement('li'); row.className = 'tf-grupo';
    const dots = document.createElement('span'); dots.className = 'tf-grupo-puntos';
    for (const color of new Set(members.map(({ c: entry }) => entry.color))) {
      const dot = document.createElement('span'); dot.className = 'tf-punto'; dot.style.background = color; dots.append(dot);
    }
    const name = document.createElement('input'); name.type = 'text'; name.value = group.nombre; name.maxLength = 24;
    name.setAttribute('aria-label', c.t('tf.c.nombre-grupo'));
    name.title = c.t('tf.c.nombre-grupo-ayuda');
    name.addEventListener('change', () => c.renombrarGrupo(group.id, name.value));
    const count = document.createElement('small'); count.textContent = nZonas(zoneCount, c.t);
    const add = document.createElement('button'); add.type = 'button'; add.className = 'btn solo contorno tf-grupo-btn'; add.textContent = '＋';
    add.title = c.t('tf.c.sumar-grupo'); add.setAttribute('aria-label', c.t('tf.c.sumar-a', { nombre: group.nombre }));
    add.disabled = !(c.sel?.tipo === 'zona' && c.sel.pix?.length);
    add.addEventListener('click', () => c.agrupar(group.id));
    const remove = document.createElement('button'); remove.type = 'button'; remove.className = 'btn solo contorno tf-grupo-btn'; remove.textContent = '✕';
    remove.title = c.t('tf.c.borrar-grupo'); remove.setAttribute('aria-label', c.t('tf.c.borrar-n', { nombre: group.nombre }));
    remove.addEventListener('click', () => c.borrarGrupo(group.id));
    row.addEventListener('pointerenter', () => { c.resaltado = ids; c._pintarLienzo(); });
    row.addEventListener('pointerleave', () => { c.resaltado = null; c._pintarLienzo(); });
    row.append(dots, name, count, add, remove);
    list.append(row);
  }
}

export function renderPaletteList(c) {
  const list = $('tf-2d-colores');
  if (!list) return;
  list.replaceChildren();
  if (!c.fuente) return;
  const visible = c._visibles();
  const disabled = c.colores.map((entry, index) => ({ c: entry, k: index }))
    .filter(({ c: entry }) => entry.juntadoEn == null && entry.quitado && entry.grupo == null);
  for (const { c: entry, k } of [...visible, ...disabled]) {
    const stats = c.res?.[k];
    const info = entry.quitado ? c.t('tf.c.apagado-info')
      : !c._usado(k) ? c.t('tf.c.sin-zonas')
        : `${nZonas(stats?.zonas || 0, c.t)} · ${pct(stats?.parte || 0)} %${k === c._idBorde() ? ' · ' + c.t('tf.c.borde') : ''}`;
    const row = c.renglon({
      color: entry.color, nombre: entry.nombre, info, activo: !entry.quitado,
      interruptor: (enabled) => c.quitar(k, !enabled),
      editarColor: (hex) => c.cambiarColor(k, hex),
      menu: (anchor) => c._menuColor(anchor, k),
      clase: c.sel && c.sel.id === k ? 'elegida' : '',
    });
    row.dataset.color = String(k);
    row.addEventListener('pointerenter', () => { c.resaltado = k; c._pintarLienzo(); });
    row.addEventListener('pointerleave', () => { c.resaltado = null; c._pintarLienzo(); });
    list.append(row);
  }
  const note = $('tf-2d-nota-impresora');
  if (note) {
    note.hidden = visible.length <= MAX_IMPRESORA;
    note.textContent = c.t('tf.c.nota-impresora', { n: visible.length, max: MAX_IMPRESORA });
  }
}

function menuButton(text, callback, help) {
  const button = document.createElement('button');
  button.type = 'button'; button.className = 'btn contorno tf-2d-accion'; button.textContent = text;
  if (help) button.title = help;
  button.addEventListener('click', callback);
  return button;
}

export function openPaletteColorMenu(c, anchor, index, before = null) {
  const menu = c._menuColorEl || $('tf-2d-menu-color');
  if (!menu || !c.colores[index]) return;
  c._menuColorEl = menu;
  let host = c._menuColorHost;
  if (!host) {
    host = document.createElement('li');
    host.id = 'tf-2d-menu-color-host'; host.className = 'tf-2d-menu-color-host';
    c._menuColorHost = host;
  }
  host.hidden = false;
  host.replaceChildren(menu);
  menu.replaceChildren();
  const current = c.colores[index];
  if (!current.quitado) {
    const others = c._visibles().filter((entry) => entry.k !== index);
    if (others.length) {
      const label = document.createElement('small'); label.textContent = c.t('tf.c.juntar-con');
      menu.append(label);
      for (const { c: other, k } of others) {
        const button = menuButton(other.nombre, () => { before?.(); c.juntar(index, k); }, c.t('tf.c.pasa-a-ser', { a: current.nombre, b: other.nombre }));
        const dot = document.createElement('span'); dot.className = 'tf-punto'; dot.style.background = other.color;
        button.prepend(dot); button.setAttribute('role', 'menuitem'); menu.append(button);
      }
    }
    const disable = menuButton(c.t('tf.c.apagar'), () => { before?.(); c.quitar(index, true); }, c.t('tf.c.apagar-ayuda'));
    disable.setAttribute('role', 'menuitem'); menu.append(disable);
  } else {
    const enable = menuButton(c.t('tf.c.encender'), () => { before?.(); c.quitar(index, false); });
    enable.setAttribute('role', 'menuitem'); menu.append(enable);
  }
  const row = anchor?.closest?.('li.tf-renglon');
  if (row?.parentElement) row.after(host);
  else $('tf-2d-colores')?.append(host);
  menu.hidden = false;
  Object.assign(menu.style, {
    position: 'static', top: 'auto', right: 'auto', bottom: 'auto', left: 'auto',
    width: '100%', minWidth: '0', maxWidth: '100%', boxSizing: 'border-box',
  });
  menu.dataset.color = String(index);
}

export function renderPaletteStep3(c) {
  const button = $('tf-ir-3d');
  const warning = $('tf-falta');
  if (!button || !warning) return;
  const source = c.fuente;
  const ready = c.listo();
  button.disabled = !ready;
  if (!source) warning.textContent = '';
  else if (c.cantidad == null) warning.textContent = c.t('tf.c.primero-elige');
  else if (!ready) warning.textContent = c.t('tf.c.enciende-uno');
  else warning.textContent = '';
  warning.hidden = !warning.textContent;
  warning.classList.toggle('falta', !!source && c.cantidad != null && !ready);
}

export function renderPalettePanel(c) {
  renderPaletteBackground(c);
  renderPaletteBorder(c);
  renderPaletteQuantity(c);
  renderPaletteSmoothing(c);
  renderPaletteList(c);
  renderPaletteGroups(c);
  renderPaletteStep3(c);
}

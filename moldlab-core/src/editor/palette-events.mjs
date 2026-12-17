// Owns DOM listener lifetime for the palette editor. The controller remains
// the command/state API; this module handles only event-to-command wiring.
const $ = (id) => document.getElementById(id);

export function installPaletteEvents(controller) {
  controller._eventCleanup?.();
  const cleanups = [];
  const listen = (target, type, callback, options) => {
    if (!target?.addEventListener) return;
    target.addEventListener(type, callback, options);
    cleanups.push(() => target.removeEventListener?.(type, callback, options));
  };
  const canvas = $('tf-2d-lienzo');
  const scroll = $('tf-2d-scroll');
  const menu = controller._menuColorEl || $('tf-2d-menu-color');

  listen($('tf-2d-cuadros-btn'), 'click', () => controller.ponerCuadros(!controller.cuadros));
  let draggingCompare = false;
  listen(canvas, 'pointerdown', (event) => {
    if (controller.ver !== 'comparar' || !canvas?.getBoundingClientRect) return;
    const rect = canvas.getBoundingClientRect();
    if (Math.abs(event.clientX - (rect.left + rect.width * controller.corte)) < 10) {
      draggingCompare = true;
      canvas.setPointerCapture?.(event.pointerId);
    }
  });
  listen(canvas, 'pointermove', (event) => {
    if (!draggingCompare) return;
    const rect = canvas.getBoundingClientRect();
    if (!rect.width) return;
    controller.corte = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
    controller._pintarLienzo();
  });
  const releaseCompare = () => { draggingCompare = false; };
  listen(canvas, 'pointercancel', releaseCompare);
  listen(canvas, 'lostpointercapture', releaseCompare);
  listen(canvas, 'pointerup', (event) => {
    if (draggingCompare) { releaseCompare(); return; }
    controller._clic(event);
  });

  listen(scroll, 'scroll', () => { if (controller.ver === 'comparar') controller._pintarLienzo(); });
  listen(scroll, 'pointerdown', (event) => {
    if (event.target?.id !== 'tf-2d-scroll') return;
    controller.sel = null;
    controller._cerrarMenuZona();
    controller._pintarLienzo();
    controller._pintarLista();
  });
  for (const button of document.querySelectorAll('[data-tf-herramienta]')) {
    listen(button, 'click', () => controller.ponerHerramienta(button.dataset.tfHerramienta));
  }
  listen($('tf-2d-ab'), 'click', () => controller.cambiarVer());
  listen($('tf-2d-mas'), 'click', () => controller.ponerZoom(controller.zoom * 1.25));
  listen($('tf-2d-menos'), 'click', () => controller.ponerZoom(controller.zoom / 1.25));
  listen($('tf-2d-zoom'), 'click', () => controller.ponerZoom(1));
  listen($('tf-quitar-fondo'), 'click', () => controller.quitarFondo());
  listen($('tf-juntar-parecidos'), 'click', () => {
    if (!controller.proponerFamilias()) controller.avisar(controller.t('tf.c.no-parecidos'), 'info');
  });
  for (const button of document.querySelectorAll('[data-tf-familias]')) {
    listen(button, 'click', () => controller.elegirFamilias(button.dataset.tfFamilias));
  }
  listen(window, 'keydown', (event) => {
    if (event.key === 'Escape' && !$('tf-familias')?.hidden) {
      event.preventDefault();
      controller.elegirFamilias('cancelar');
    }
  });
  for (const button of document.querySelectorAll('[data-tf-fondo]')) {
    listen(button, 'click', () => controller.elegirFondo(button.dataset.tfFondo));
  }
  listen($('tf-devolver-fondo'), 'click', () => controller.devolverFondo());
  listen($('tf-borde-activo'), 'change', (event) => controller.ponerBorde({ activo: event.target.checked }));
  listen($('tf-borde-color'), 'change', (event) => {
    if (event.target.value === 'otro') { $('tf-borde-otro')?.click(); controller._pintarBorde(); return; }
    controller.ponerBorde({ color: Number(event.target.value) });
  });
  listen($('tf-borde-otro'), 'change', (event) => controller.ponerBorde({ color: 'otro', hex: event.target.value }));
  listen($('tf-borde-hacia'), 'change', (event) => controller.ponerBorde({ hacia: event.target.value }));
  listen($('tf-sugerir'), 'click', () => controller.sugerirDeNuevo());
  const smoothing = $('tf-alisado');
  listen(smoothing, 'input', () => { const value = $('tf-alisado-valor'); if (value) value.textContent = smoothing.value; });
  listen(smoothing, 'change', () => controller.ponerNivel(parseInt(smoothing.value, 10)));
  listen($('tf-ir-3d'), 'click', () => controller.alPedir3D?.());

  const closeColorMenu = () => {
    const activeMenu = controller._menuColorEl || $('tf-2d-menu-color');
    if (activeMenu) activeMenu.hidden = true;
    if (controller._menuColorHost) controller._menuColorHost.hidden = true;
  };
  listen(document, 'pointerdown', (event) => {
    const activeMenu = controller._menuColorEl || $('tf-2d-menu-color');
    const target = event.target;
    if (activeMenu && !activeMenu.hidden && !target?.closest?.('#tf-2d-menu-color, .tf-mas-color')) closeColorMenu();
  });
  listen(menu, 'click', (event) => { if (event.target?.closest?.('button')) closeColorMenu(); });

  let observer = null;
  const zone = $('tf-2d-zona');
  if (typeof ResizeObserver === 'function' && zone) {
    observer = new ResizeObserver(() => controller._pintarLienzo());
    observer.observe(zone);
    cleanups.push(() => observer?.disconnect());
  } else {
    listen(window, 'resize', () => controller._pintarLienzo());
  }

  const cleanup = () => {
    for (const remove of cleanups.splice(0).reverse()) remove();
    controller._eventCleanup = null;
  };
  controller._eventCleanup = cleanup;
  return cleanup;
}

/** Geometry and viewport math used by the 2D editor. All document values are millimetres. */
const round2 = (value) => Math.round(Number(value) * 100) / 100;
const finite = (value, fallback = 0) => Number.isFinite(Number(value)) ? Number(value) : fallback;

/** Convert a DOM pointer position into canvas-local pixels without coupling the controller to layout details. */
export function clientPointToDesignCanvas(event, canvas) {
  if (!canvas || typeof canvas.getBoundingClientRect !== 'function') throw new TypeError('A design canvas is required.');
  const bounds = canvas.getBoundingClientRect();
  const x = Number(event?.clientX), y = Number(event?.clientY);
  if (!Number.isFinite(x) || !Number.isFinite(y)) throw new TypeError('Pointer coordinates must be finite.');
  return [x - bounds.left, y - bounds.top];
}

export function createDesignViewport(width, height, bounds, frame = null) {
  const w = Math.max(0, finite(width));
  const h = Math.max(0, finite(height));
  if (!w || !h) return null;
  let target = frame;
  if (!target) {
    const bw = bounds ? Math.max(0, finite(bounds.x1) - finite(bounds.x0)) : 0;
    const bh = bounds ? Math.max(0, finite(bounds.y1) - finite(bounds.y0)) : 0;
    target = {
      cx: bounds ? (finite(bounds.x0) + finite(bounds.x1)) / 2 : 0,
      cy: bounds ? (finite(bounds.y0) + finite(bounds.y1)) / 2 : 0,
      mw: Math.max(120, bw + 40),
      mh: Math.max(90, bh + 40),
    };
  }
  const scale = Math.min(w / Math.max(1e-9, target.mw), h / Math.max(1e-9, target.mh));
  if (!Number.isFinite(scale) || scale <= 0) return null;
  return {
    w, h, k: scale, cx: target.cx, cy: target.cy,
    ox: w / 2 - target.cx * scale,
    oy: h / 2 - target.cy * scale,
    frame: { cx: target.cx, cy: target.cy, mw: target.mw, mh: target.mh },
  };
}

export function worldToScreen(view, point) {
  return [view.ox + point[0] * view.k, view.oy + point[1] * view.k];
}

export function screenToWorld(view, x, y) {
  return [(x - view.ox) / view.k, (y - view.oy) / view.k];
}

export function frameContainsBounds(frame, bounds) {
  if (!frame || !bounds) return true;
  const { cx, cy, mw, mh } = frame;
  return bounds.x0 >= cx - mw / 2 && bounds.x1 <= cx + mw / 2
    && bounds.y0 >= cy - mh / 2 && bounds.y1 <= cy + mh / 2;
}

/** Compute resize/rotate anchors in screen space, independent from Canvas rendering. */
export function designHandles(view, element, localBox, rotateOffset = 26) {
  const angle = finite(element.giro) * Math.PI / 180;
  const c = Math.cos(angle), s = Math.sin(angle);
  const halfW = Math.max(0, finite(localBox.w)) / 2;
  const halfH = Math.max(0, finite(localBox.h)) / 2;
  const project = (x, y) => worldToScreen(view, [
    finite(element.x) + x * c - y * s,
    finite(element.y) + x * s + y * c,
  ]);
  const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  const sides = [[0, -1], [1, 0], [0, 1], [-1, 0]];
  const points = corners.map(([sx, sy]) => ({ type: 'corner', sx, sy, point: project(sx * halfW, sy * halfH) }));
  if (element.forma !== 'circulo') {
    for (const [sx, sy] of sides) points.push({ type: 'side', sx, sy, point: project(sx * halfW, sy * halfH) });
  }
  const top = project(0, -halfH);
  const rotate = { type: 'rotate', point: [top[0] + s * rotateOffset, top[1] - c * rotateOffset] };
  points.push(rotate);
  return { points, corners: points.slice(0, 4).map((item) => item.point), top, rotate };
}

/** Non-zero winding rule with explicit edge inclusion for stable mouse picking. */
export function pointInDesignRings(rings, x, y, epsilon = 1e-9) {
  if (!Array.isArray(rings)) return false;
  let winding = 0;
  for (const ring of rings) {
    if (!Array.isArray(ring) || ring.length < 3) continue;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const a = ring[j], b = ring[i];
      const cross = (b[0] - a[0]) * (y - a[1]) - (x - a[0]) * (b[1] - a[1]);
      const dot = (x - a[0]) * (x - b[0]) + (y - a[1]) * (y - b[1]);
      if (Math.abs(cross) <= epsilon && dot <= epsilon) return true;
      if (a[1] <= y) {
        if (b[1] > y && cross > 0) winding++;
      } else if (b[1] <= y && cross < 0) winding--;
    }
  }
  return winding !== 0;
}

export function hitTestDesignElements(elements, x, y, { ringsFor, boundsFor } = {}) {
  // Walk the paint stack once: each candidate is tested with its native geometry first,
  // then with the relaxed text bounds before any lower layer can steal the click.
  for (let index = elements.length - 1; index >= 0; index--) {
    const element = elements[index];
    const rings = ringsFor?.(element) || [];
    if (pointInDesignRings(rings, x, y)) return index;
    if (element.tipo === 'texto') {
      const bounds = boundsFor?.(element);
      if (bounds && x >= bounds.x0 && x <= bounds.x1 && y >= bounds.y0 && y <= bounds.y1) return index;
    }
  }
  return null;
}

/** Resize around the opposite anchor in the element's rotated local coordinate frame. */
export function resizeDesignElement(element, original, localBox, anchor, mouseX, mouseY, proportional) {
  const angle = finite(original.giro) * Math.PI / 180;
  const c = Math.cos(angle), s = Math.sin(angle);
  const dx = mouseX - original.x, dy = mouseY - original.y;
  const localX = dx * c + dy * s;
  const localY = -dx * s + dy * c;
  const halfW = localBox.w / 2, halfH = localBox.h / 2;
  const fixedX = -anchor.sx * halfW, fixedY = -anchor.sy * halfH;
  let width = localBox.w, height = localBox.h;
  if (anchor.sx) width = Math.max(1, anchor.sx * (localX - fixedX));
  if (anchor.sy) height = Math.max(1, anchor.sy * (localY - fixedY));
  if (proportional) {
    const factor = Math.max(anchor.sx ? width / localBox.w : 0, anchor.sy ? height / localBox.h : 0) || 1;
    width = Math.max(1, localBox.w * factor);
    height = Math.max(1, localBox.h * factor);
  }
  const centerX = anchor.sx ? fixedX + anchor.sx * width / 2 : 0;
  const centerY = anchor.sy ? fixedY + anchor.sy * height / 2 : 0;
  element.x = round2(original.x + centerX * c - centerY * s);
  element.y = round2(original.y + centerX * s + centerY * c);

  if (original.tipo === 'texto') {
    const yFactor = height / localBox.h;
    const xFactor = width / localBox.w;
    element.alto = round2(Math.max(1, original.alto * yFactor));
    if (proportional) {
      if (original.ancho) element.ancho = round2(original.ancho * yFactor);
    } else if (anchor.sx) element.ancho = round2(width);
    else element.ancho = round2(original.ancho || localBox.w);
    if (proportional && !original.ancho && Math.abs(xFactor - yFactor) > 1e-9) element.ancho = round2(width);
  } else if (original.forma === 'circulo') {
    const diameter = round2(Math.max(width, height));
    element.ancho = diameter;
    element.alto = diameter;
  } else if (original.tipo === 'trazo') {
    const sx = width / Math.max(1e-9, localBox.w);
    const sy = height / Math.max(1e-9, localBox.h);
    element.anillos = (original.anillos || []).map((ring) => ring.map(([x, y]) => [round2(x * sx), round2(y * sy)]));
  } else {
    element.ancho = round2(width);
    element.alto = round2(height);
  }
  return element;
}

export function rotateDesignElement(element, original, mouseX, mouseY, { snap = true, step = 45, tolerance = 4 } = {}) {
  let angle = (Math.atan2(mouseY - original.y, mouseX - original.x) * 180) / Math.PI + 90;
  angle = ((angle % 360) + 360) % 360;
  if (snap && step > 0) {
    const nearest = Math.round(angle / step) * step;
    if (Math.abs(angle - nearest) < tolerance) angle = nearest;
  }
  element.giro = round2(angle % 360);
  return element;
}

export function getDesignPointerPoint(canvas, event) {
  const rect = canvas.getBoundingClientRect();
  return [event.clientX - rect.left, event.clientY - rect.top];
}

export function clampDesignValue(key, value) {
  if (!Number.isFinite(value)) return null;
  const minimum = key === 'interior' ? 0.1 : key === 'puntas' || key === 'lados' ? 3 : key === 'giro' || key === 'espaciado' ? -Infinity : 0;
  return key === 'giro' || key === 'espaciado' ? value : Math.max(minimum, value);
}

/** Canvas renderer for the 2D design editor. It consumes geometry; it never mutates the document. */
import { worldToScreen, screenToWorld } from './design-editor-geometry.mjs?build=2.1.0';

const isWhite = (colour) => /^#(?:f{3}|f{6})$/i.test(String(colour || ''));

function drawLine(context, x0, y0, x1, y1) {
  context.moveTo(x0, y0);
  context.lineTo(x1, y1);
}

function drawGrid(context, view, colour, { visible = true, pageWidth = 220, pageHeight = 220, gridStep = 5 } = {}) {
  const [left, top] = screenToWorld(view, 0, 0);
  const [right, bottom] = screenToWorld(view, view.w, view.h);
  const width = Math.max(1, Number(pageWidth) || 220);
  const height = Math.max(1, Number(pageHeight) || 220);

  // A faint, bounded artboard gives alignment commands a stable physical reference.
  context.save();
  const pageA = worldToScreen(view, [-width / 2, -height / 2]);
  const pageB = worldToScreen(view, [width / 2, -height / 2]);
  const pageC = worldToScreen(view, [width / 2, height / 2]);
  const pageD = worldToScreen(view, [-width / 2, height / 2]);
  context.globalAlpha = 0.9;
  context.fillStyle = '#ffffff';
  context.beginPath();
  context.moveTo(...pageA); context.lineTo(...pageB); context.lineTo(...pageC); context.lineTo(...pageD); context.closePath();
  context.fill?.();
  context.globalAlpha = 1;
  context.strokeStyle = '#b7c5d3';
  context.lineWidth = 1.6;
  context.stroke();
  context.restore();

  if (visible) {
    // Draw the configured snap step (or a clean multiple of it at distant zoom).
    // This keeps the visible grid and snapping behaviour physically consistent.
    let interval = Math.max(0.1, Number(gridStep) || 5);
    while (interval * view.k < 10 && interval < 1000) interval *= 2;
    const major = interval * 5;
    for (const [step, alpha, lineColour] of [[interval, 0.075, colour], [major, 0.16, colour]]) {
      context.lineWidth = 1;
      context.strokeStyle = lineColour;
      context.globalAlpha = alpha;
      context.beginPath();
      const firstX = Math.ceil(left / step) * step;
      const firstY = Math.ceil(top / step) * step;
      const maxLines = 1200;
      let count = 0;
      for (let x = firstX; x <= right && count < maxLines; x += step, count++) {
        const px = Math.round(view.ox + x * view.k) + 0.5;
        drawLine(context, px, 0, px, view.h);
      }
      count = 0;
      for (let y = firstY; y <= bottom && count < maxLines; y += step, count++) {
        const py = Math.round(view.oy + y * view.k) + 0.5;
        drawLine(context, 0, py, view.w, py);
      }
      context.stroke();
    }
  }
  context.globalAlpha = 1;
  // Stronger origin axes remain visible even when the minor grid is hidden.
  context.strokeStyle = '#7f91a5';
  context.lineWidth = 1.2;
  context.beginPath();
  if (view.ox >= 0 && view.ox <= view.w) drawLine(context, view.ox, 0, view.ox, view.h);
  if (view.oy >= 0 && view.oy <= view.h) drawLine(context, 0, view.oy, view.w, view.oy);
  context.stroke();
}
function buildPath(rings) {
  const path = new Path2D();
  for (const ring of rings) {
    if (!Array.isArray(ring) || ring.length < 3) continue;
    path.moveTo(ring[0][0], ring[0][1]);
    for (let index = 1; index < ring.length; index++) path.lineTo(ring[index][0], ring[index][1]);
    path.closePath();
  }
  return path;
}

export function renderDesignCanvas({
  canvas, context, view, elements, selectedElement, dataFor, handlesFor,
  measureNode, actionButtons, devicePixelRatio = 1, pageWidth = 220, pageHeight = 220,
  showGrid = true, gridStep = 5, selectedIndices = [], selectionMarquee = null,
}) {
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  if (!width || !height || !view) return false;
  const pixelRatio = Math.max(1, Number(devicePixelRatio) || 1);
  const pixelWidth = Math.round(width * pixelRatio);
  const pixelHeight = Math.round(height * pixelRatio);
  if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
  if (canvas.height !== pixelHeight) canvas.height = pixelHeight;

  context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
  context.clearRect(0, 0, width, height);
  drawGrid(context, view, getComputedStyle(canvas).getPropertyValue('--tinta').trim() || '#1f2937', { visible: showGrid, pageWidth, pageHeight, gridStep });

  context.save();
  context.setTransform(pixelRatio * view.k, 0, 0, pixelRatio * view.k, pixelRatio * view.ox, pixelRatio * view.oy);
  for (const element of elements) {
    const geometry = dataFor(element);
    const rings = geometry.rings || geometry.anillos || [];
    if (!rings.length) continue;
    const cachedPath = geometry.path || geometry.camino;
    const path = cachedPath || buildPath(rings);
    if (!cachedPath) geometry.camino = path;
    context.fillStyle = element.color;
    context.fill(path, 'nonzero');
    if (isWhite(element.color)) {
      context.lineWidth = 0.6 / view.k;
      context.strokeStyle = 'rgba(0,0,0,.25)';
      context.stroke(path);
    }
  }
  context.restore();

  if (selectedIndices?.length > 1) {
    context.save();
    context.strokeStyle = '#0f9f92';
    context.lineWidth = 1.25;
    context.setLineDash([4, 3]);
    for (const index of selectedIndices) {
      const element = elements[index];
      if (!element || element === selectedElement) continue;
      const rings = dataFor(element).rings || dataFor(element).anillos || [];
      const points = rings.flat();
      if (!points.length) continue;
      const xs = points.map((point) => point[0]);
      const ys = points.map((point) => point[1]);
      const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
      const a = worldToScreen(view, [x0, y0]);
      const b = worldToScreen(view, [x1, y1]);
      context.strokeRect?.(a[0], a[1], b[0] - a[0], b[1] - a[1]);
      if (!context.strokeRect) {
        context.beginPath(); drawLine(context, a[0], a[1], b[0], a[1]);
        drawLine(context, b[0], a[1], b[0], b[1]); drawLine(context, b[0], b[1], a[0], b[1]);
        drawLine(context, a[0], b[1], a[0], a[1]); context.stroke();
      }
    }
    context.restore();
  }

  if (selectionMarquee) {
    const x = Math.min(selectionMarquee.start[0], selectionMarquee.current[0]);
    const y = Math.min(selectionMarquee.start[1], selectionMarquee.current[1]);
    const width = Math.abs(selectionMarquee.current[0] - selectionMarquee.start[0]);
    const height = Math.abs(selectionMarquee.current[1] - selectionMarquee.start[1]);
    context.save();
    context.fillStyle = 'rgba(15,159,146,.10)';
    context.strokeStyle = '#0f9f92';
    context.lineWidth = 1.2;
    context.setLineDash([5, 3]);
    context.fillRect?.(x, y, width, height);
    context.strokeRect?.(x, y, width, height);
    context.restore();
  }

  if (selectedElement) {
    const anchors = handlesFor(selectedElement);
    context.strokeStyle = '#e08a1e';
    context.lineWidth = 1.5;
    context.setLineDash([5, 4]);
    context.beginPath();
    anchors.corners.forEach(([x, y], index) => index ? context.lineTo(x, y) : context.moveTo(x, y));
    context.closePath();
    context.stroke();
    context.setLineDash([]);
    context.beginPath();
    context.moveTo(...anchors.top);
    context.lineTo(...anchors.rotate.point);
    context.stroke();
    context.fillStyle = '#fff';
    for (const anchor of anchors.points) {
      context.beginPath();
      if (anchor.type === 'rotate') context.arc(anchor.point[0], anchor.point[1], 7, 0, Math.PI * 2);
      else context.rect(anchor.point[0] - 6, anchor.point[1] - 6, 12, 12);
      context.fill();
      context.stroke();
    }
  }

  const allBounds = elements.flatMap((element) => { const data = dataFor(element); return data.rings || data.anillos || []; });
  if (allBounds.length) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const ring of allBounds) for (const point of ring) {
      x0 = Math.min(x0, point[0]); y0 = Math.min(y0, point[1]);
      x1 = Math.max(x1, point[0]); y1 = Math.max(y1, point[1]);
    }
    const fmt = (value) => String(Math.round(value * 100) / 100).replace('.', ',');
    measureNode.textContent = `Tu diseño: ${fmt(x1 - x0)} × ${fmt(y1 - y0)} mm`;
  } else measureNode.textContent = 'Tu diseño está vacío';

  for (const button of actionButtons) button.refresh?.();
  return true;
}

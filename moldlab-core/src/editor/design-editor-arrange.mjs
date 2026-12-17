/** Selection arrangement helpers for the MoldLab 2D editor. */
const finite = (value, fallback = 0) => Number.isFinite(Number(value)) ? Number(value) : fallback;
const rounded = (value) => Math.round(finite(value) * 100) / 100;

function selectedRecords(elements, indices, boundsFor) {
  const unique = [...new Set((indices || []).filter(Number.isInteger))]
    .filter((index) => index >= 0 && index < elements.length)
    .sort((a, b) => a - b);
  return unique.map((index) => {
    const element = elements[index];
    const bounds = boundsFor?.(element, index);
    if (!bounds || ![bounds.x0, bounds.y0, bounds.x1, bounds.y1].every((value) => Number.isFinite(Number(value)))) return null;
    return { index, element, bounds: {
      x0: Number(bounds.x0), y0: Number(bounds.y0), x1: Number(bounds.x1), y1: Number(bounds.y1),
    } };
  }).filter(Boolean);
}

function moveRecord(record, dx, dy) {
  record.element.x = rounded(finite(record.element.x) + dx);
  record.element.y = rounded(finite(record.element.y) + dy);
}

/**
 * Align selected objects to each other, distribute them, or align their group to the
 * configurable work area. Bounds are supplied by the owning geometry engine.
 */
export function arrangeDesignElements(elements, indices, boundsFor, mode, page = {}) {
  if (!Array.isArray(elements) || typeof boundsFor !== 'function') return false;
  const records = selectedRecords(elements, indices, boundsFor);
  if (!records.length) return false;

  const minX = Math.min(...records.map((item) => item.bounds.x0));
  const maxX = Math.max(...records.map((item) => item.bounds.x1));
  const minY = Math.min(...records.map((item) => item.bounds.y0));
  const maxY = Math.max(...records.map((item) => item.bounds.y1));
  const centreX = (minX + maxX) / 2;
  const centreY = (minY + maxY) / 2;
  const moveAxis = (axis, target) => {
    for (const record of records) {
      const lower = axis === 'x' ? record.bounds.x0 : record.bounds.y0;
      const upper = axis === 'x' ? record.bounds.x1 : record.bounds.y1;
      moveRecord(record, axis === 'x' ? target - (lower + upper) / 2 : 0,
        axis === 'y' ? target - (lower + upper) / 2 : 0);
    }
  };

  switch (mode) {
    case 'align-left':
      if (records.length < 2) return false;
      for (const record of records) moveRecord(record, minX - record.bounds.x0, 0);
      break;
    case 'align-center-x':
      if (records.length < 2) return false;
      moveAxis('x', centreX);
      break;
    case 'align-right':
      if (records.length < 2) return false;
      for (const record of records) moveRecord(record, maxX - record.bounds.x1, 0);
      break;
    case 'align-top':
      if (records.length < 2) return false;
      for (const record of records) moveRecord(record, 0, minY - record.bounds.y0);
      break;
    case 'align-center-y':
      if (records.length < 2) return false;
      moveAxis('y', centreY);
      break;
    case 'align-bottom':
      if (records.length < 2) return false;
      for (const record of records) moveRecord(record, 0, maxY - record.bounds.y1);
      break;
    case 'center-page':
      moveAxis('x', 0); moveAxis('y', 0);
      break;
    case 'center-page-x': moveAxis('x', 0); break;
    case 'center-page-y': moveAxis('y', 0); break;
    case 'page-left': {
      const target = -Math.max(1, finite(page.width, 220)) / 2;
      for (const record of records) moveRecord(record, target - minX, 0);
      break;
    }
    case 'page-right': {
      const target = Math.max(1, finite(page.width, 220)) / 2;
      for (const record of records) moveRecord(record, target - maxX, 0);
      break;
    }
    case 'page-top': {
      const target = -Math.max(1, finite(page.height, 220)) / 2;
      for (const record of records) moveRecord(record, 0, target - minY);
      break;
    }
    case 'page-bottom': {
      const target = Math.max(1, finite(page.height, 220)) / 2;
      for (const record of records) moveRecord(record, 0, target - maxY);
      break;
    }
    case 'distribute-x': {
      if (records.length < 3) return false;
      const sorted = [...records].sort((a, b) => a.bounds.x0 - b.bounds.x0);
      const totalWidth = sorted.reduce((sum, item) => sum + item.bounds.x1 - item.bounds.x0, 0);
      const gap = (sorted[sorted.length - 1].bounds.x1 - sorted[0].bounds.x0 - totalWidth) / (sorted.length - 1);
      let cursor = sorted[0].bounds.x1 + gap;
      for (let i = 1; i < sorted.length - 1; i++) {
        const record = sorted[i];
        moveRecord(record, cursor - record.bounds.x0, 0);
        cursor += (record.bounds.x1 - record.bounds.x0) + gap;
      }
      break;
    }
    case 'distribute-y': {
      if (records.length < 3) return false;
      const sorted = [...records].sort((a, b) => a.bounds.y0 - b.bounds.y0);
      const totalHeight = sorted.reduce((sum, item) => sum + item.bounds.y1 - item.bounds.y0, 0);
      const gap = (sorted[sorted.length - 1].bounds.y1 - sorted[0].bounds.y0 - totalHeight) / (sorted.length - 1);
      let cursor = sorted[0].bounds.y1 + gap;
      for (let i = 1; i < sorted.length - 1; i++) {
        const record = sorted[i];
        moveRecord(record, 0, cursor - record.bounds.y0);
        cursor += (record.bounds.y1 - record.bounds.y0) + gap;
      }
      break;
    }
    default: return false;
  }
  return true;
}

export function snapDesignPoint(point, step = 1) {
  if (!Array.isArray(point) || point.length < 2) throw new TypeError('A 2D point is required.');
  const unit = Math.max(0.01, finite(step, 1));
  return point.slice(0, 2).map((value) => rounded(Math.round(finite(value) / unit) * unit));
}

/** Keep the world point below the cursor fixed while changing viewport scale. */
export function zoomDesignFrameAtPoint(view, frame, screenPoint, factor) {
  if (!view || !frame || !Array.isArray(screenPoint)) return null;
  const scaleFactor = Math.max(0.1, Math.min(10, finite(factor, 1)));
  const nextScale = Math.max(0.02, Math.min(100, view.k * scaleFactor));
  const anchorX = (screenPoint[0] - view.ox) / view.k;
  const anchorY = (screenPoint[1] - view.oy) / view.k;
  const cx = anchorX - (screenPoint[0] - view.w / 2) / nextScale;
  const cy = anchorY - (screenPoint[1] - view.h / 2) / nextScale;
  return { cx: rounded(cx), cy: rounded(cy), mw: view.w / nextScale, mh: view.h / nextScale };
}

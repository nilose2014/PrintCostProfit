/** Pointer gesture state machine for the 2D design editor. */
import { cloneDesignElements } from './design-document.mjs?build=2.1.0';
import { screenToWorld, hitTestDesignElements, rotateDesignElement, resizeDesignElement } from './design-editor-geometry.mjs?build=2.1.0';

const within = (a, b, radius) => Math.hypot(a[0] - b[0], a[1] - b[1]) <= radius;

export function beginDesignGesture({ elements, selectedIndex, screenPoint, view, handlesFor, getLocalBox, getRings, getBounds, cloneAtIndex, hitRadius = 10 }) {
  let selection = selectedIndex;
  let gesture = null;
  const active = Number.isInteger(selection) ? elements[selection] : null;

  if (active) {
    const handleSet = handlesFor(active);
    const candidates = handleSet.points || (handleSet.lista || []).map((item) => ({
      ...item, type: item.type || ({ esquina: 'corner', lado: 'side', giro: 'rotate' }[item.tipo] || item.tipo), point: item.point || item.p,
    }));
    const grip = candidates.find((candidate) => within(candidate.point, screenPoint, hitRadius));
    if (grip) {
      gesture = {
        kind: grip.type,
        elementIndex: selection,
        anchor: grip,
        original: cloneAtIndex ? cloneAtIndex(selection) : cloneDesignElements([active])[0],
        localBox: { ...getLocalBox(active) },
        startDocument: JSON.stringify(elements),
        changed: false,
      };
    }
  }

  if (!gesture) {
    const world = screenToWorld(view, screenPoint[0], screenPoint[1]);
    selection = hitTestDesignElements(elements, world[0], world[1], { ringsFor: getRings, boundsFor: getBounds });
    if (selection != null) {
      gesture = {
        kind: 'move',
        elementIndex: selection,
        original: cloneAtIndex ? cloneAtIndex(selection) : cloneDesignElements([elements[selection]])[0],
        startWorld: world,
        startDocument: JSON.stringify(elements),
        changed: false,
      };
    }
  }
  return { selectedIndex: selection, gesture };
}

export function updateDesignGesture({ elements, gesture, screenPoint, view, altKey = false }) {
  if (!gesture) return false;
  const element = elements[gesture.elementIndex];
  if (!element) return false;
  const world = screenToWorld(view, screenPoint[0], screenPoint[1]);
  const [x, y] = world;
  if (gesture.kind === 'move') {
    element.x = Math.round((gesture.original.x + x - gesture.startWorld[0]) * 100) / 100;
    element.y = Math.round((gesture.original.y + y - gesture.startWorld[1]) * 100) / 100;
  } else if (gesture.kind === 'rotate') {
    rotateDesignElement(element, gesture.original, x, y, { snap: !altKey });
  } else {
    resizeDesignElement(element, gesture.original, gesture.localBox, gesture.anchor, x, y,
      gesture.kind === 'corner' || gesture.original.forma === 'circulo');
  }
  gesture.changed = true;
  return true;
}

export function finishDesignGesture(gesture) {
  if (!gesture?.changed) return null;
  return gesture.startDocument;
}

export function designKeyboardAction(event) {
  const targetTag = String(event?.target?.tagName || '').toUpperCase();
  const editing = /^(INPUT|TEXTAREA|SELECT)$/.test(targetTag) || event?.target?.isContentEditable;
  const key = String(event?.key || '');
  const command = !!(event?.ctrlKey || event?.metaKey);
  if (editing) return null;
  if (command && key.toLowerCase() === 'z') return { type: event.shiftKey ? 'redo' : 'undo', preventDefault: true };
  if (command && key.toLowerCase() === 'y') return { type: 'redo', preventDefault: true };
  if (command && key.toLowerCase() === 'd') return { type: 'duplicate', preventDefault: true };
  if (key === 'Delete' || key === 'Backspace') return { type: 'delete', preventDefault: true };
  if (key === 'Escape') return { type: 'deselect', preventDefault: false };
  let movement = null;
  switch (key) {
    case 'ArrowLeft': movement = [-1, 0]; break;
    case 'ArrowRight': movement = [1, 0]; break;
    case 'ArrowUp': movement = [0, -1]; break;
    case 'ArrowDown': movement = [0, 1]; break;
    default: break;
  }
  if (movement !== null) {
    const step = event.shiftKey ? 10 : 1;
    return { type: 'nudge', vector: movement, distance: step, repeated: Boolean(event.repeat), preventDefault: true };
  }
  return null;
}

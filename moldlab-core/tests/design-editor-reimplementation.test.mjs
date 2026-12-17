import test from 'node:test';
import assert from 'node:assert/strict';
import { DesignEditorSession } from '../src/editor/design-editor-session.mjs?build=2.0.664';
import {
  createDesignViewport, worldToScreen, screenToWorld, designHandles,
  pointInDesignRings, hitTestDesignElements, resizeDesignElement,
  rotateDesignElement, frameContainsBounds,
} from '../src/editor/design-editor-geometry.mjs?build=2.0.664';
import {
  beginDesignGesture, updateDesignGesture, finishDesignGesture, designKeyboardAction,
} from '../src/editor/design-editor-gestures.mjs?build=2.0.664';
import { getDesignNumericFields } from '../src/editor/design-editor-panel.mjs?build=2.0.664';
import { createDesignShape, createDesignText } from '../src/editor/design-document.mjs?build=2.0.664';

const square = (cx = 0, cy = 0, half = 10) => [[
  [cx - half, cy - half], [cx + half, cy - half],
  [cx + half, cy + half], [cx - half, cy + half],
]];

test('design session isolates imported documents and keeps bounded undo/redo history', () => {
  const session = new DesignEditorSession({ historyLimit: 3 });
  const source = [createDesignShape('cuadrado', { x: 2, y: 3, color: '#2f6fd6' })];
  session.load(source);
  session.elements[0].x = 88;
  assert.equal(source[0].x, 2);

  session.addText('PCP', { x: 0, y: 0 }, '#ffffff');
  assert.equal(session.selectedIndex, 1);
  assert.equal(session.elements.length, 2);
  session.setColour('#ff0000');
  assert.equal(session.selected.color, '#ff0000');
  session.duplicate(4);
  assert.equal(session.elements.length, 3);
  session.reorder(-1);
  assert.equal(session.selectedIndex, 0);
  session.remove();
  assert.equal(session.elements.length, 2);
  assert.ok(session.past.length <= 3);
  assert.equal(session.undo(), true);
  assert.equal(session.redo(), true);
});

test('viewport maps millimetres and pixels in both directions and keeps an explicit frame', () => {
  const bounds = { x0: -20, y0: -10, x1: 20, y1: 10 };
  const view = createDesignViewport(400, 200, bounds);
  assert.ok(view);
  assert.equal(view.frame.cx, 0);
  assert.equal(view.frame.cy, 0);
  const screen = worldToScreen(view, [13.25, -4.5]);
  const world = screenToWorld(view, ...screen);
  assert.ok(Math.abs(world[0] - 13.25) < 1e-10);
  assert.ok(Math.abs(world[1] + 4.5) < 1e-10);
  assert.equal(frameContainsBounds(view.frame, bounds), true);
  assert.equal(frameContainsBounds(view.frame, { x0: -100, y0: -10, x1: 100, y1: 10 }), false);
});

test('selection handles are stable for rectangles and circles', () => {
  const view = { ox: 100, oy: 100, k: 2 };
  const rect = designHandles(view, { x: 5, y: 6, giro: 0, forma: 'cuadrado' }, { w: 20, h: 12 });
  assert.equal(rect.points.length, 9);
  assert.deepEqual(rect.corners[0], [90, 100]);
  const circle = designHandles(view, { x: 0, y: 0, giro: 0, forma: 'circulo' }, { w: 14, h: 14 });
  assert.equal(circle.points.length, 5);
});

test('winding hit-testing includes outer contour and excludes oppositely wound holes', () => {
  const outer = square(0, 0, 10)[0];
  const inner = square(0, 0, 3)[0].slice().reverse();
  assert.equal(pointInDesignRings([outer, inner], 7, 0), true);
  assert.equal(pointInDesignRings([outer, inner], 0, 0), false);
  assert.equal(pointInDesignRings([outer], 10, 0), true, 'points exactly on an edge remain selectable');
});

test('hit test selects the topmost object and gives text a bounding-box target', () => {
  const elements = [{ tipo: 'forma', id: 'lower' }, { tipo: 'texto', id: 'upper' }];
  const result = hitTestDesignElements(elements, 0, 0, {
    ringsFor: (element) => element.id === 'lower' ? square() : [],
    boundsFor: (element) => element.id === 'upper' ? { x0: -2, y0: -2, x1: 2, y1: 2 } : null,
  });
  assert.equal(result, 1);
});

test('proportional resize keeps the opposite corner anchored and circles remain round', () => {
  const original = { tipo: 'forma', forma: 'cuadrado', x: 0, y: 0, giro: 0, ancho: 20, alto: 10 };
  const resized = { ...original };
  resizeDesignElement(resized, original, { w: 20, h: 10 }, { sx: 1, sy: 1 }, 15, 10, false);
  assert.equal(resized.ancho, 25);
  assert.equal(resized.alto, 15);
  assert.ok(Math.abs(resized.x - resized.ancho / 2 + 10) < 1e-8);
  assert.ok(Math.abs(resized.y - resized.alto / 2 + 5) < 1e-8);
  const circle = { tipo: 'forma', forma: 'circulo', x: 0, y: 0, giro: 0, ancho: 20, alto: 20 };
  resizeDesignElement(circle, { ...circle }, { w: 20, h: 20 }, { sx: 1, sy: 1 }, 18, 12, true);
  assert.equal(circle.ancho, circle.alto);
});

test('rotation snaps to 45-degree increments unless Alt is pressed by the gesture caller', () => {
  const element = { giro: 0 };
  rotateDesignElement(element, { x: 0, y: 0 }, 1, 0);
  assert.equal(element.giro, 90);
  const free = { giro: 0 };
  rotateDesignElement(free, { x: 0, y: 0 }, 1, 0.1, { snap: false });
  assert.notEqual(free.giro, 90);
});

test('pointer gesture uses detached start state, updates the live item and produces one history snapshot', () => {
  const elements = [{ tipo: 'forma', forma: 'cuadrado', x: 0, y: 0, giro: 0, ancho: 20, alto: 20, color: '#2f6fd6' }];
  const view = { ox: 100, oy: 100, k: 1 };
  const gestureStart = beginDesignGesture({
    elements, selectedIndex: null, screenPoint: [100, 100], view,
    handlesFor: () => ({ points: [] }),
    getLocalBox: () => ({ w: 20, h: 20 }),
    getRings: () => square(),
    getBounds: () => ({ x0: -10, y0: -10, x1: 10, y1: 10 }),
  });
  assert.equal(gestureStart.selectedIndex, 0);
  assert.notStrictEqual(gestureStart.gesture.original, elements[0]);
  assert.equal(updateDesignGesture({ elements, gesture: gestureStart.gesture, screenPoint: [105, 103], view }), true);
  assert.deepEqual([elements[0].x, elements[0].y], [5, 3]);
  const snapshot = finishDesignGesture(gestureStart.gesture);
  assert.equal(JSON.parse(snapshot)[0].x, 0);
});

test('gesture rotation respects angle snapping and Alt free rotation', () => {
  const make = () => [{ tipo: 'forma', forma: 'cuadrado', x: 0, y: 0, giro: 0, ancho: 20, alto: 20, color: '#2f6fd6' }];
  const view = { ox: 100, oy: 100, k: 1 };
  const start = (elements) => beginDesignGesture({
    elements, selectedIndex: 0, screenPoint: [100, 64], view,
    handlesFor: () => ({ points: [{ type: 'rotate', point: [100, 64] }] }),
    getLocalBox: () => ({ w: 20, h: 20 }), getRings: () => square(), getBounds: () => null,
  }).gesture;
  const snapped = make();
  const dragA = start(snapped);
  updateDesignGesture({ elements: snapped, gesture: dragA, screenPoint: [120, 101], view });
  assert.equal(snapped[0].giro, 90);
  const free = make();
  const dragB = start(free);
  updateDesignGesture({ elements: free, gesture: dragB, screenPoint: [120, 101], view, altKey: true });
  assert.notEqual(free[0].giro, 90);
});

test('keyboard bindings ignore editable controls and support movement and edit commands', () => {
  assert.equal(designKeyboardAction({ key: 'z', ctrlKey: true, target: { tagName: 'INPUT' } }), null);
  assert.deepEqual(designKeyboardAction({ key: 'z', ctrlKey: true, target: { tagName: 'CANVAS' } }), { type: 'undo', preventDefault: true });
  assert.deepEqual(designKeyboardAction({ key: 'ArrowRight', shiftKey: true, target: { tagName: 'CANVAS' }, repeat: false }), {
    type: 'nudge', vector: [1, 0], distance: 10, repeated: false, preventDefault: true,
  });
  assert.equal(designKeyboardAction({ key: 'Escape', target: { tagName: 'CANVAS' } }).type, 'deselect');
});

test('panel numeric schema exposes only parameters supported by each item kind', () => {
  const shapeFields = getDesignNumericFields({ tipo: 'forma', forma: 'estrella' }).map(([key]) => key);
  assert.deepEqual(shapeFields, ['ancho', 'alto', 'giro', 'puntas', 'interior']);
  const textFields = getDesignNumericFields(createDesignText('PCP')).map(([key]) => key);
  assert.deepEqual(textFields, ['alto', 'espaciado', 'ancho', 'giro']);
});

test('canvas renderer draws from model geometry and updates print-size readout', async () => {
  const { renderDesignCanvas } = await import('../src/editor/design-editor-canvas.mjs?build=2.0.664');
  const previousPath2D = globalThis.Path2D;
  const previousGetComputedStyle = globalThis.getComputedStyle;
  class MockPath2D { moveTo() {} lineTo() {} closePath() {} }
  globalThis.Path2D = MockPath2D;
  globalThis.getComputedStyle = () => ({ getPropertyValue: () => '#334455' });
  const calls = [];
  const context = Object.fromEntries(['setTransform', 'clearRect', 'beginPath', 'moveTo', 'lineTo', 'stroke', 'save', 'restore', 'fill', 'setLineDash', 'closePath']
    .map((key) => [key, (...args) => calls.push([key, ...args])]));
  Object.assign(context, { arc: (...args) => calls.push(['arc', ...args]), rect: (...args) => calls.push(['rect', ...args]) });
  const canvas = { clientWidth: 240, clientHeight: 120, width: 0, height: 0 };
  const measureNode = { textContent: '' };
  try {
    const rendered = renderDesignCanvas({
      canvas, context, view: { w: 240, h: 120, k: 2, ox: 120, oy: 60 },
      elements: [{ color: '#2f6fd6' }], selectedElement: null,
      dataFor: () => ({ rings: [[[-5, -4], [5, -4], [5, 4], [-5, 4]]] }),
      handlesFor: () => null, measureNode, actionButtons: [], devicePixelRatio: 2,
    });
    assert.equal(rendered, true);
    assert.equal(canvas.width, 480);
    assert.equal(canvas.height, 240);
    assert.equal(measureNode.textContent, 'Tu diseño: 10 × 8 mm');
    assert.ok(calls.some(([name]) => name === 'fill'));
  } finally {
    if (previousPath2D === undefined) delete globalThis.Path2D; else globalThis.Path2D = previousPath2D;
    if (previousGetComputedStyle === undefined) delete globalThis.getComputedStyle; else globalThis.getComputedStyle = previousGetComputedStyle;
  }
});

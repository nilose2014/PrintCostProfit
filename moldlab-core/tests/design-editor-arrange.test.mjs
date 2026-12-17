import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { arrangeDesignElements, snapDesignPoint, zoomDesignFrameAtPoint } from '../src/editor/design-editor-arrange.mjs?build=2.0.664';

const bounds = (element) => ({
  x0: element.x - element.w / 2, x1: element.x + element.w / 2,
  y0: element.y - element.h / 2, y1: element.y + element.h / 2,
});

test('multi-selection aligns edges and centres without changing object sizes', () => {
  const elements = [{ x: 10, y: 8, w: 10, h: 8 }, { x: 40, y: -3, w: 20, h: 12 }, { x: 25, y: 22, w: 6, h: 6 }];
  assert.equal(arrangeDesignElements(elements, [0, 1, 2], bounds, 'align-left'), true);
  const lefts = elements.map((item) => bounds(item).x0);
  assert.deepEqual(lefts, [5, 5, 5]);
  assert.deepEqual(elements.map(({ w, h }) => [w, h]), [[10, 8], [20, 12], [6, 6]]);
  assert.equal(arrangeDesignElements(elements, [0, 1], bounds, 'align-center-y'), true);
  assert.ok(Math.abs((bounds(elements[0]).y0 + bounds(elements[0]).y1) / 2 - (bounds(elements[1]).y0 + bounds(elements[1]).y1) / 2) < 1e-8);
});

test('distribution creates equal gaps while keeping the outside objects fixed', () => {
  const elements = [{ x: 0, y: 0, w: 10, h: 10 }, { x: 16, y: 0, w: 4, h: 10 }, { x: 50, y: 0, w: 10, h: 10 }];
  assert.equal(arrangeDesignElements(elements, [0, 1, 2], bounds, 'distribute-x'), true);
  const gaps = elements.map(bounds);
  assert.equal(gaps[1].x0 - gaps[0].x1, gaps[2].x0 - gaps[1].x1);
  assert.equal(elements[0].x, 0);
  assert.equal(elements[2].x, 50);
});

test('work-area centring moves selected group centre to origin and page-edge alignment uses dimensions', () => {
  const elements = [{ x: 20, y: 15, w: 20, h: 10 }, { x: 50, y: 35, w: 10, h: 10 }];
  assert.equal(arrangeDesignElements(elements, [0, 1], bounds, 'center-page'), true);
  const group = elements.map(bounds);
  const centreX = (Math.min(...group.map((b) => b.x0)) + Math.max(...group.map((b) => b.x1))) / 2;
  const centreY = (Math.min(...group.map((b) => b.y0)) + Math.max(...group.map((b) => b.y1))) / 2;
  assert.ok(Math.abs(centreX) < 1e-8 && Math.abs(centreY) < 1e-8);
  assert.equal(arrangeDesignElements(elements, [0, 1], bounds, 'page-right', { width: 200 }), true);
  assert.equal(Math.max(...elements.map((item) => bounds(item).x1)), 100);
});

test('snap rounds millimetre deltas to the configured grid step', () => {
  assert.deepEqual(snapDesignPoint([7.4, -7.6], 5), [5, -10]);
  assert.deepEqual(snapDesignPoint([1.24, 1.26], 0.5), [1, 1.5]);
});

test('cursor anchored zoom keeps the world coordinate beneath the cursor stable', () => {
  const view = { w: 800, h: 500, k: 2, ox: 400, oy: 250 };
  const point = [135, 320];
  const world = [(point[0] - view.ox) / view.k, (point[1] - view.oy) / view.k];
  const frame = zoomDesignFrameAtPoint(view, { cx: 0, cy: 0, mw: 400, mh: 250 }, point, 1.5);
  const nextScale = view.k * 1.5;
  const nextOx = view.w / 2 - frame.cx * nextScale;
  const nextOy = view.h / 2 - frame.cy * nextScale;
  assert.ok(Math.abs((point[0] - nextOx) / nextScale - world[0]) < 0.01);
  assert.ok(Math.abs((point[1] - nextOy) / nextScale - world[1]) < 0.01);
});


test('new 2D editor controls are requested by Workspace and translated in all seven additional languages', async () => {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
  const dictionary = await readFile(path.join(root, 'js/traducciones.js'), 'utf8');
  const workspace = await readFile(path.join(root, 'moldlab-workspace/workspace.mjs'), 'utf8');
  const phrases = [
    'Área de trabajo (mm)', 'Sin selección', 'Objetos seleccionados: {n}', 'Coordenadas: X {x} mm · Y {y} mm',
    'Alinear objetos', 'Centro horizontal', 'Centro vertical', 'Distribuir ↔', 'Distribuir ↕',
    'Centrar en el área de trabajo', 'Vista y malla', 'Borde izquierdo', 'Borde derecho',
    'Borde superior', 'Borde inferior', 'Centrar X', 'Centrar Y', 'Girar 90°', 'Alejar', 'Acercar', 'Paso de malla', 'Triángulo', 'Pentágono', 'Rombo',
  ];
  for (const phrase of phrases) {
    assert.ok(workspace.includes(JSON.stringify(phrase)) || workspace.includes(`'${phrase}'`), `Workspace must request ${phrase}`);
    const escaped = JSON.stringify(phrase).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const match = dictionary.match(new RegExp(`^\\s*${escaped}: \\[([^\\]]+)\\],?$`, 'm'));
    assert.ok(match, `missing translation phrase: ${phrase}`);
    const locales = JSON.parse(`[${match[1]}]`);
    assert.equal(locales.length, 7, `phrase needs seven additional languages: ${phrase}`);
    assert.ok(locales.every((value) => typeof value === 'string' && value.trim()), `empty translation: ${phrase}`);
  }
});


test('canvas and controller use the configured grid spacing and expose cursor coordinates', async () => {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
  const controller = await readFile(path.join(root, 'moldlab-core/src/editor/design-editor-controller.mjs'), 'utf8');
  const canvas = await readFile(path.join(root, 'moldlab-core/src/editor/design-editor-canvas.mjs'), 'utf8');
  const shell = await readFile(path.join(root, 'moldlab-core/src/editor/design-editor-shell.mjs'), 'utf8');
  assert.match(controller, /gridStep:\s*this\.gridStep/);
  assert.match(controller, /_actualizarCoordenadas\(view, screenPoint\)/);
  assert.match(canvas, /Number\(gridStep\)\s*\|\|\s*5/);
  assert.match(shell, /tf-d2-grid-step/);
  assert.match(shell, /tf-d2-coordenadas/);
});

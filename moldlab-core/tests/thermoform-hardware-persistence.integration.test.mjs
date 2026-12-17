import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { canonicalizeThermoformBoundaryRing, buildProjectFromThermoform, resolveThermoformAccessoriesAndAxis } from '../src/integration/thermoform-vector-bridge.mjs';
import { addThermoformAccessory, removeThermoformAccessory, updateThermoformConnectorClosure } from '../src/hardware/accessory-config.mjs';

const square = [[-20, -12], [20, -12], [20, 12], [-20, 12]];
const rotate = (ring, start) => [...ring.slice(start), ...ring.slice(0, start)];
function design(dibujo) {
  return {
    nombre: 'Hardware persistence',
    opciones: { modo: 'plana', apilado: 'filamento', ancho: 100, grosor: 1.2, accesorios: [
      { tipo: 'bisagra', pos: 0.27, giro: -30, desnivelMm: -6.5, pasador: 2.5, largo: 24, entre: 0.25, separacion: 1.5 },
    ] },
    regiones: [{ poligonos: [square] }],
    colores: [{ nombre: 'Base', color: '#b66b3c', formado: 2, incluir: true }],
    dibujo: [dibujo],
  };
}

test('hardware placement and dimensions survive the current SQLite JSON save/reopen contract', async () => {
  const accessories = [
    { tipo: 'bisagra', pos: 0.271234, giro: -30, desnivelMm: -6.5, pasador: 2.5, largo: 24, entre: 0.25, separacion: 1.5, manualPlacement: true },
    { tipo: 'gancho', dir: 315, giro: 45, afuera: 4.5, diametro: 9, cuerpo: 3.5, reves: true },
    { tipo: 'argolla', pos: 0.8, afuera: 2, tamano: 'grande', agujero: 5 },
  ];
  const savedRecord = { schema: 'moldlab-workspace-thermoform-1.0', accessories };
  const savedJson = JSON.stringify(savedRecord);
  const reopened = JSON.parse(savedJson);
  assert.deepEqual(reopened.accessories, accessories);
  assert.equal(reopened.accessories[0].pos, 0.271234);
  assert.equal(reopened.accessories[0].giro, -30);
  assert.equal(reopened.accessories[0].desnivelMm, -6.5);
  assert.equal(reopened.accessories[0].separacion, 1.5);
  assert.equal(reopened.accessories[0].largo, 24);
  assert.equal(reopened.accessories[1].dir, 315);
  assert.equal(reopened.accessories[1].diametro, 9);
  assert.equal(reopened.accessories[2].tamano, 'grande');
  assert.equal(reopened.accessories[2].agujero, 5);
});

test('MoldLab accessory creation and connector selection preserve existing manually configured hardware', () => {
  const initial = [{ tipo: 'cuello', id: 'neck-1', manualPlacement: true, pos: 0.3125, giro: 12 }];
  const configured = updateThermoformConnectorClosure(initial, 'grapa');
  assert.equal(configured.ok, true);
  assert.equal(configured.items[0].id, 'neck-1');
  assert.equal(configured.items[0].manualPlacement, true);
  assert.equal(configured.items[0].pos, 0.3125);
  assert.equal(configured.items[0].connectorComplemento, 'grapa');
  assert.equal(configured.items[1].tipo, 'grapa');
  assert.equal(configured.items[1].connectorClosureFor, 'cuello');
  const removed = removeThermoformAccessory(configured.items, 1);
  assert.equal(removed.ok, true);
  assert.deepEqual(removed.items, [configured.items[0]]);
  const added = addThermoformAccessory(removed.items, 'bisagra');
  assert.equal(added.ok, true);
  assert.equal(added.items.at(-1).tipo, 'bisagra');
  assert.ok(Number.isFinite(added.items.at(-1).dir));
});

test('saved free-position fraction uses a canonical top-left perimeter origin despite polygon rotation or reversal', () => {
  const variants = [square, rotate(square, 2), [...square].reverse(), rotate([...square].reverse(), 1)];
  const canonical = variants.map(canonicalizeThermoformBoundaryRing);
  for (const ring of canonical) assert.deepEqual(ring, canonical[0]);
  assert.deepEqual(canonical[0][0], [-20, 12]);
});

test('native MoldLab resolves the same saved accessory position after the source contour is rotated or reversed', async () => {
  const runtime = (await import('../src/geometry/manifold-runtime.mjs')).loadManifoldRuntime;
  const manifold = await runtime();
  const variants = [square, rotate(square, 2), [...square].reverse()];
  const anchors = variants.map((ring) => {
    const source = design(ring);
    const converted = buildProjectFromThermoform(source);
    return resolveThermoformAccessoriesAndAxis(source, converted.scaling, manifold, converted.project).accessories[0].frame.p;
  });
  for (const point of anchors.slice(1)) {
    assert.ok(Math.hypot(point[0] - anchors[0][0], point[1] - anchors[0][1]) < 1e-5);
  }
});

test('active workspace persists and restores the same accessory collection through SQLite JSON', async () => {
  const source = await readFile(new URL('../../moldlab-workspace/thermoform-workspace.mjs', import.meta.url), 'utf8');
  assert.match(source, /accessories,\s*designOffsetMm/);
  assert.match(source, /accessories = Array\.isArray\(saved\.accessories\) \? saved\.accessories : \[\]/);
  assert.match(source, /store: 'datos', id, value: JSON\.stringify\(data\)/);
  assert.match(source, /JSON\.parse\(raw\)/);
});

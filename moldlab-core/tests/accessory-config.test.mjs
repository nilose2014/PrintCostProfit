import test from 'node:test';
import assert from 'node:assert/strict';
import {
  medidasUnion,
  addThermoformAccessory,
  updateThermoformConnectorClosure,
  removeThermoformAccessory,
  PASADOR_BISAGRA,
  SEPARACION_DEF,
  ENTRE_DEF,
} from '../src/hardware/accessory-config.mjs';

test('ring, eyelet and hook dimensions are resolved by the Core configuration module', () => {
  const ring = medidasUnion({ tipo: 'argolla' });
  assert.equal(ring.R, 5);
  assert.equal(ring.ri, 2.5);
  assert.equal(ring.redonda, true);

  const flatRing = medidasUnion({ tipo: 'argolla', forma: 'plana', tamano: 'grande' });
  assert.equal(flatRing.redonda, false);
  assert.equal(flatRing.R, 6.5);

  const handEyelet = medidasUnion({ tipo: 'arito', tamano: 'mano', diametro: 8, agujero: 3 });
  assert.equal(handEyelet.R, 4);
  assert.equal(handEyelet.ri, 1.5);

  const hook = medidasUnion({ tipo: 'gancho', tamano: 'mano', diametro: 8, cuerpo: 2 });
  assert.equal(hook.ri, 4);
  assert.equal(hook.R, 6);
  assert.equal(hook.w, 2);
});

test('unsupported union dimension requests fail explicitly', () => {
  assert.throws(() => medidasUnion({ tipo: 'cuello' }), /Unsupported union accessory type/);
});

test('threaded connector is standalone by default and does not create an automatic hinge', () => {
  const result = addThermoformAccessory([], 'cuello');
  assert.equal(result.ok, true);
  assert.equal(result.addedNeck, true);
  assert.deepEqual(result.items, [{ tipo: 'cuello', dir: 90, connectorComplemento: 'none' }]);
  assert.equal(addThermoformAccessory(result.items, 'cuello').reason, 'neck-already-exists');
});

test('threaded connector can explicitly add a hinge or a grapa companion', () => {
  const withHinge = addThermoformAccessory([], 'cuello', { connectorClosure: 'bisagra' });
  assert.deepEqual(withHinge.items.map((item) => item.tipo), ['cuello', 'bisagra']);
  assert.equal(withHinge.items[0].connectorComplemento, 'bisagra');
  assert.equal(withHinge.addedHinge, true);
  const withClip = addThermoformAccessory([], 'cuello', { connectorClosure: 'grapa' });
  assert.deepEqual(withClip.items.map((item) => item.tipo), ['cuello', 'grapa']);
  assert.equal(withClip.items[0].connectorComplemento, 'grapa');
  assert.equal(withClip.addedClip, true);
});

test('connector closure can be changed without deleting manually placed hardware', () => {
  const manualHinge = { tipo: 'bisagra', dir: 225, pasador: 3, manualPlacement: true };
  const withNeck = addThermoformAccessory([manualHinge], 'cuello').items;
  const selectedClip = updateThermoformConnectorClosure(withNeck, 'grapa');
  assert.equal(selectedClip.ok, true);
  assert.strictEqual(selectedClip.items[0], manualHinge);
  assert.equal(selectedClip.items.find((item) => item.tipo === 'cuello').connectorComplemento, 'grapa');
  assert.ok(selectedClip.items.some((item) => item.tipo === 'grapa' && item.connectorClosureFor === 'cuello'));
  const standalone = updateThermoformConnectorClosure(selectedClip.items, 'none');
  assert.equal(standalone.items.some((item) => item.connectorClosureFor === 'cuello'), false);
  assert.ok(standalone.items.includes(manualHinge));
});

test('accessories use preferred free perimeter positions and then fall back to a perimeter fraction', () => {
  const first = addThermoformAccessory([], 'argolla');
  const second = addThermoformAccessory(first.items, 'bisagra');
  const third = addThermoformAccessory(second.items, 'gancho');
  assert.deepEqual(first.items[0], { tipo: 'argolla', dir: 90 });
  assert.deepEqual(second.items[1], { tipo: 'bisagra', dir: 270, pasador: PASADOR_BISAGRA });
  assert.deepEqual(third.items[2], { tipo: 'gancho', dir: 0 });

  let crowded = [];
  for (const dir of [90, 270, 0, 180, 45, 135, 225, 315]) crowded.push({ tipo: 'argolla', dir });
  const fallback = addThermoformAccessory(crowded, 'rosca');
  assert.equal(fallback.items.at(-1).tipo, 'rosca');
  assert.equal(Number.isFinite(fallback.items.at(-1).pos), true);
});

test('remove operation is immutable and validates the requested index', () => {
  const source = [{ tipo: 'argolla' }, { tipo: 'bisagra' }];
  const removed = removeThermoformAccessory(source, 0);
  assert.equal(removed.ok, true);
  assert.deepEqual(removed.items, [{ tipo: 'bisagra' }]);
  assert.equal(source.length, 2);
  assert.equal(removeThermoformAccessory(source, 9).ok, false);
});

test('hardware UI defaults are shared with fabrication', () => {
  assert.equal(PASADOR_BISAGRA, 2.5);
  assert.equal(SEPARACION_DEF, 0);
  assert.equal(ENTRE_DEF, 0.2);
});

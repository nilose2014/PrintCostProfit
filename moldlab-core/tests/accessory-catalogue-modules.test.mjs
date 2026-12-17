import test from 'node:test';
import assert from 'node:assert/strict';
import * as facade from '../src/hardware/catalogue-components.mjs?build=2.0.664';
import * as rings from '../src/hardware/accessory-catalogue-rings.mjs?build=2.0.664';
import * as hook from '../src/hardware/accessory-catalogue-hook.mjs?build=2.0.664';
import * as thread from '../src/hardware/accessory-catalogue-thread-tower.mjs?build=2.0.664';
import * as grapa from '../src/hardware/accessory-catalogue-grapa.mjs?build=2.0.664';
import * as protrusion from '../src/hardware/accessory-catalogue-protrusion.mjs?build=2.0.664';
import { CATALOGUE, SIZE, UNION } from '../src/hardware/accessory-catalogue-shared.mjs?build=2.0.664';

test('catalogue facade delegates each accessory family to its own geometry builder', () => {
  assert.equal(facade.buildEyelet, rings.buildEyelet);
  assert.equal(facade.buildHook, hook.buildHook);
  assert.equal(facade.buildThreadTower, thread.buildThreadTower);
  assert.equal(facade.buildGrapa, grapa.buildGrapa);
  assert.equal(facade.buildSalienteTab, protrusion.buildSalienteTab);
});

test('catalogue dimensions and defaults are single-source values shared by every builder', () => {
  assert.equal(facade.CATALOGUE_HARDWARE_DEFAULTS.catalogue, CATALOGUE);
  assert.equal(facade.CATALOGUE_HARDWARE_DEFAULTS.sizes, SIZE);
  assert.equal(facade.CATALOGUE_HARDWARE_DEFAULTS.union, UNION);
  assert.deepEqual(facade.CATALOGUE_HARDWARE_TYPES, ['argolla', 'arito', 'rosca', 'gancho', 'cuello', 'bisagra', 'grapa', 'saliente']);
});

test('each family exports an explicit builder and the facade rejects unsupported types', () => {
  for (const builder of [rings.buildEyelet, hook.buildHook, thread.buildThreadTower, grapa.buildGrapa, protrusion.buildSalienteTab]) {
    assert.equal(typeof builder, 'function');
  }
  assert.throws(() => facade.buildCatalogueHardware({ Manifold: {}, CrossSection: {} }, { tipo: 'unknown', frame: { p: [0, 0] } }), /Unsupported catalogue hardware type/);
});

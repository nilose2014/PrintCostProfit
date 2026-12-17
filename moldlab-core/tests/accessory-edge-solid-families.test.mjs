import test from 'node:test';
import assert from 'node:assert/strict';
import * as facade from '../src/hardware/accessory-edge-solids.mjs?build=2.0.664';
import * as ring from '../src/hardware/accessory-edge-solid-ring.mjs?build=2.0.664';
import * as fixed from '../src/hardware/accessory-edge-solid-fixed-joint.mjs?build=2.0.664';
import * as projecting from '../src/hardware/accessory-edge-solid-projecting-joint.mjs?build=2.0.664';
import * as tower from '../src/hardware/accessory-edge-solid-thread-tower.mjs?build=2.0.664';
import * as primitives from '../src/hardware/accessory-edge-solids-primitives.mjs?build=2.0.664';
import * as dispatch from '../src/hardware/accessory-edge-solid-dispatch.mjs?build=2.0.664';

test('public accessory-solid facade preserves the historical constructor identities', () => {
  assert.equal(facade.argollaRedonda, ring.argollaRedonda);
  assert.equal(facade.cejaGrapa, fixed.cejaGrapa);
  assert.equal(facade.grapaU, fixed.grapaU);
  assert.equal(facade.pestanaSaliente, projecting.pestanaSaliente);
  assert.equal(facade.pinzaSaliente, projecting.pinzaSaliente);
  assert.equal(facade.torreRosca, tower.torreRosca);
  assert.equal(facade.solidosDeAccesorio, dispatch.solidosDeAccesorio);
});

test('solid family modules do not import the facade or the integration bridge', async () => {
  const { readFile } = await import('node:fs/promises');
  const files = [
    '../src/hardware/accessory-edge-solid-ring.mjs',
    '../src/hardware/accessory-edge-solid-fixed-joint.mjs',
    '../src/hardware/accessory-edge-solid-projecting-joint.mjs',
    '../src/hardware/accessory-edge-solid-thread-tower.mjs',
    '../src/hardware/accessory-edge-solid-dispatch.mjs',
  ];
  for (const relative of files) {
    const source = await readFile(new URL(relative, import.meta.url), 'utf8');
    assert.doesNotMatch(source, /accessory-edge-solids\.mjs|thermoform-vector-bridge\.mjs|moldlab-workspace/);
  }
});

test('shared primitive module exposes finite, deterministic placement helpers', () => {
  assert.equal(primitives.ACCESSORY_PART_SPACING_MM, 3);
  assert.deepEqual(primitives.perfilRedondo(2, 4, 3, 4).slice(0, 2), [[2, 0], [6, 0]]);
  assert.deepEqual(primitives.cajaN instanceof Function, true);
  assert.deepEqual(primitives.cilX instanceof Function, true);
  assert.deepEqual(primitives.echarSobrePlano instanceof Function, true);
});

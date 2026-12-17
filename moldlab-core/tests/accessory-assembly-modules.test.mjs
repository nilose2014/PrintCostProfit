import test from 'node:test';
import assert from 'node:assert/strict';
import * as facade from '../src/hardware/thermoform-accessory-assembly.mjs?build=2.0.664';
import * as elevation from '../src/hardware/accessory-surface-elevation.mjs?build=2.0.664';
import * as annotation from '../src/hardware/accessory-mesh-annotations.mjs?build=2.0.664';

test('assembly facade delegates elevation and printable-role annotation to separate policies', () => {
  assert.equal(facade.applyAccessorySurfaceElevations, elevation.applyAccessorySurfaceElevations);
  assert.equal(facade.sampleAccessorySurfaceHeight, elevation.sampleAccessorySurfaceHeight);
  assert.equal(facade.annotateAccessoryMeshes, annotation.annotateAccessoryMeshes);
});

test('mesh annotation creates a new record and preserves caller mesh ownership', () => {
  const mesh = { vert: new Float32Array([0, 0, 0]), tri: new Uint32Array([]) };
  const source = { id: 'tf-accessory-2-grapa-clip', tipo: 'grapa', role: 'grapa-clip', malla: mesh, metadata: { tag: 'preserve' } };
  const [result] = facade.annotateAccessoryMeshes([source]);
  assert.notEqual(result, source);
  assert.equal(result.malla, mesh);
  assert.equal(result.accessoryIndex, 1);
  assert.equal(result.metadata.tag, 'preserve');
  assert.equal(source.accessoryIndex, undefined);
});

test('assembly keeps source vertices immutable when applying a vertical offset', () => {
  const mesh = { vert: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 2]), tri: new Uint32Array([0, 1, 2]) };
  const [placed] = facade.assembleThermoformAccessoryMeshes(
    [{ id: 'tf-accessory-1-tab', tipo: 'saliente', role: 'saliente-tab', malla: mesh, mallaImpresion: mesh }],
    [{ tipo: 'saliente', desnivelMm: 1.75 }], null, 0.8,
  );
  assert.equal(mesh.vert[2], 0);
  assert.equal(placed.malla.vert[2], 1.75);
  assert.notEqual(placed.malla, mesh);
});

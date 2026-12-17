import test from 'node:test';
import assert from 'node:assert/strict';
import { assembleThermoformAccessoryMeshes } from '../src/hardware/thermoform-accessory-assembly.mjs';

function accessoryMesh(minZ = 0, maxZ = 2) {
  return {
    vert: new Float32Array([0, 0, minZ, 1, 0, minZ, 0, 1, maxZ]),
    tri: new Uint32Array([0, 1, 2]),
    norm: new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]),
  };
}

test('assembly assigns stable editor accessory index and preserves attached hardware export role', () => {
  const source = accessoryMesh();
  const [result] = assembleThermoformAccessoryMeshes(
    [{ id: 'tf-accessory-1-ring', tipo: 'argolla', role: 'argolla', malla: source, mallaImpresion: source }],
    [{ tipo: 'argolla', desnivelMm: 0 }], null, 0.8,
  );
  assert.equal(result.accessoryIndex, 0);
  assert.equal(result.printableSeparately, false);
  assert.equal(result.metadata.accessoryIndex, 0);
  assert.equal(result.malla, source);
  assert.equal(result.mallaImpresion, source);
});

test('assembly applies the explicit accessory height without requiring a height field', () => {
  const source = accessoryMesh(0, 2);
  const [result] = assembleThermoformAccessoryMeshes(
    [{ id: 'tf-accessory-1-tab', tipo: 'saliente', role: 'saliente-tab', malla: source, mallaImpresion: source }],
    [{ tipo: 'saliente', desnivelMm: 2.5 }], null, 0.8,
  );
  assert.deepEqual([...result.malla.vert], [0, 0, 2.5, 1, 0, 2.5, 0, 1, 4.5]);
  assert.equal(result.malla, result.mallaImpresion);
  assert.equal(result.metadata.totalZOffsetMm, 2.5);
  assert.deepEqual(result.metadata.boundsMm, { min: [0, 0, 2.5], max: [1, 1, 4.5] });
  // A placement offset must not mutate the source mesh owned by the builder.
  assert.equal(source.vert[2], 0);
});

test('bed-resting neck hardware is placed on the specified assembly bed plane', () => {
  const source = accessoryMesh(0, 3);
  const [result] = assembleThermoformAccessoryMeshes(
    [{ id: 'tf-accessory-1-neck', tipo: 'cuello', role: 'neck-front', malla: source, mallaImpresion: source }],
    [{ tipo: 'cuello' }], null, 0.8,
    { mode: 'pressed', bedPlaneZ: -1.4, contourTopZ: 5 },
  );
  // Neck hardware retains its own local print-bed Z=0; the pressed assembly's
  // negative bed plane is applied specifically to the attached physical hinge.
  assert.equal(result.metadata.totalZOffsetMm, 0);
  assert.equal(result.metadata.bedContactConstraint.required, true);
  assert.equal(result.metadata.bedContactConstraint.onBed, true);
  assert.equal(result.metadata.boundsMm.min[2], 0);
});

test('attached hinge is clamped between the real bed plane and structural contour top', () => {
  const source = accessoryMesh(0, 3);
  const [result] = assembleThermoformAccessoryMeshes(
    [{ id: 'tf-accessory-1-hinge', tipo: 'bisagra', role: 'hinge', malla: source, mallaImpresion: source }],
    [{ tipo: 'bisagra', desnivelMm: 25, contourHeightMm: 5 }], null, 0.8,
    { mode: 'pressed', bedPlaneZ: -2, contourTopZ: 4, contourHeightMm: 6 },
  );
  assert.equal(result.metadata.totalZOffsetMm, -2);
  assert.equal(result.metadata.verticalFitLimit.bottomOnBed, true);
  assert.equal(result.metadata.verticalFitLimit.topWithinContour, true);
  assert.equal(result.metadata.verticalFitLimit.clamped, true);
});

test('attached hinge rejects an impossible bed-to-contour fit instead of silently shifting', () => {
  const source = accessoryMesh(0, 4);
  assert.throws(() => assembleThermoformAccessoryMeshes(
    [{ id: 'tf-accessory-1-hinge', tipo: 'bisagra', role: 'hinge', malla: source, mallaImpresion: source }],
    [{ tipo: 'bisagra', contourHeightMm: 1 }], null, 0.8,
    { mode: 'pressed', bedPlaneZ: -2, contourTopZ: 1, contourHeightMm: 3 },
  ), (error) => error?.code === 'HINGE_BED_AND_CONTOUR_FIT_FAILED');
});

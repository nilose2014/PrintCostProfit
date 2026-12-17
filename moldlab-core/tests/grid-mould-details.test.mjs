import test from 'node:test';
import assert from 'node:assert/strict';
import { loadManifoldRuntime, withWasmArena } from '../src/geometry/manifold-runtime.mjs';
import { applyThermoformGridMouldDetails, findThermoformGridExtrema } from '../src/fabrication/grid-mould-details.mjs';

let runtimePromise;
const runtime = () => (runtimePromise ??= loadManifoldRuntime());

function fieldWithPlateau(height) {
  const nx = 11, ny = 11;
  const H = new Float32Array(nx * ny);
  const etiqueta = new Int16Array(nx * ny).fill(0);
  for (let y = 4; y <= 6; y += 1) for (let x = 4; x <= 6; x += 1) H[y * nx + x] = height;
  return { nx, ny, x0: 0, y0: 0, paso: 1, H, etiqueta };
}

function baseSolids(wasm, keep) {
  const male = keep(wasm.Manifold.cube([10, 10, 8]).translate([0, 0, -8]));
  const female = keep(wasm.Manifold.cube([10, 10, 12]));
  return { male, female };
}

test('grid extrema keep one centred target per positive or negative plateau', () => {
  const positive = fieldWithPlateau(2);
  const peaks = findThermoformGridExtrema(positive);
  assert.equal(peaks.length, 1);
  assert.equal(peaks[0].sign, 1);
  assert.equal(peaks[0].index, 5 * positive.nx + 5);
  assert.equal(peaks[0].height, 2);
  assert.equal(peaks[0].cells, 9);

  const negative = fieldWithPlateau(-2);
  const valleys = findThermoformGridExtrema(negative);
  assert.equal(valleys.length, 1);
  assert.equal(valleys[0].sign, -1);
  assert.equal(valleys[0].index, 5 * negative.nx + 5);
  assert.equal(valleys[0].height, -2);
  assert.equal(valleys[0].cells, 9);
});

test('printed pins are joined to the male and female bores preserve clearance', async () => {
  const wasm = await runtime();
  withWasmArena((keep) => {
    const { male, female } = baseSolids(wasm, keep);
    const field = fieldWithPlateau(0);
    const femaleSurface = new Float32Array(field.H.length).fill(2);
    const result = applyThermoformGridMouldDetails(wasm, {
      male, female, field, femaleSurface, maleBaseZ: -8, femaleTopZ: 12,
      mould: { pines: 'impresos', diametroPin: 4, holguraPin: 0.3, altoPin: 4 },
      arena: { keep },
    });
    assert.equal(result.points.length, 4);
    assert.equal(result.loosePins, null);
    assert.ok(result.male.volume() > male.volume(), 'four integral pins add material to the male');
    assert.ok(result.female.volume() < female.volume(), 'the female receives four clearance bores');
    assert.equal(result.male.status(), 'NoError');
    assert.equal(result.female.status(), 'NoError');
  });
});

test('loose and filament pins retain their separate male/female hole policies', async () => {
  const wasm = await runtime();
  for (const mode of ['sueltos', 'filamento']) {
    withWasmArena((keep) => {
      const { male, female } = baseSolids(wasm, keep);
      const field = fieldWithPlateau(0);
      const femaleSurface = new Float32Array(field.H.length).fill(2);
      const result = applyThermoformGridMouldDetails(wasm, {
        male, female, field, femaleSurface, maleBaseZ: -8, femaleTopZ: 12,
        mould: { pines: mode, diametroPin: 4, holguraPin: 0.3, altoPin: 4 },
        arena: { keep },
      });
      assert.equal(result.points.length, 4);
      assert.ok(result.male.volume() < male.volume(), 'male receives four pin bores');
      assert.ok(result.female.volume() < female.volume(), 'female receives the matching pin bores');
      if (mode === 'sueltos') assert.ok(result.loosePins && result.loosePins.volume() > 0);
      else assert.equal(result.loosePins, null);
    });
  }
});

test('positive extrema cut female vents and negative extrema cut male vents', async () => {
  const wasm = await runtime();
  withWasmArena((keep) => {
    const { male, female } = baseSolids(wasm, keep);
    const field = fieldWithPlateau(2);
    const femaleSurface = new Float32Array(field.H.length).fill(2);
    const result = applyThermoformGridMouldDetails(wasm, {
      male, female, field, femaleSurface, maleBaseZ: -8, femaleTopZ: 12,
      mould: { pines: 'ninguno', respiraderos: true, diametroRespiradero: 1.2 },
      arena: { keep },
    });
    assert.equal(result.vents.length, 1);
    assert.equal(result.vents[0].sign, 1);
    assert.ok(result.female.volume() < female.volume());
    assert.ok(Math.abs(result.male.volume() - male.volume()) < 1e-5);
  });
  withWasmArena((keep) => {
    const { male, female } = baseSolids(wasm, keep);
    const field = fieldWithPlateau(-2);
    const femaleSurface = new Float32Array(field.H.length).fill(0);
    const result = applyThermoformGridMouldDetails(wasm, {
      male, female, field, femaleSurface, maleBaseZ: -8, femaleTopZ: 12,
      mould: { pines: 'ninguno', respiraderos: true, diametroRespiradero: 1.2 },
      arena: { keep },
    });
    assert.equal(result.vents.length, 1);
    assert.equal(result.vents[0].sign, -1);
    assert.ok(result.male.volume() < male.volume());
    assert.ok(Math.abs(result.female.volume() - female.volume()) < 1e-5);
  });
});

test('disabled grid details leave both mould solids unchanged', async () => {
  const wasm = await runtime();
  withWasmArena((keep) => {
    const { male, female } = baseSolids(wasm, keep);
    const field = fieldWithPlateau(2);
    const femaleSurface = new Float32Array(field.H.length).fill(2);
    const result = applyThermoformGridMouldDetails(wasm, {
      male, female, field, femaleSurface, maleBaseZ: -8, femaleTopZ: 12,
      mould: { pines: 'ninguno', respiraderos: false },
      arena: { keep },
    });
    assert.equal(result.male, male);
    assert.equal(result.female, female);
    assert.equal(result.loosePins, null);
    assert.deepEqual(result.points, []);
    assert.deepEqual(result.vents, []);
  });
});


test('separate pin locations follow the production flange registration offset', async () => {
  const wasm = await runtime();
  withWasmArena((keep) => {
    const male = keep(wasm.Manifold.cube([30, 30, 8]).translate([0, 0, -8]));
    const female = keep(wasm.Manifold.cube([30, 30, 12]));
    const field = fieldWithPlateau(0);
    field.nx = 41; field.ny = 41; field.paso = 0.5;
    field.H = new Float32Array(field.nx * field.ny);
    field.etiqueta = new Int16Array(field.nx * field.ny).fill(0);
    field.x0 = -10; field.y0 = -10;
    field.margenRejillaMm = 9.3;
    field.pinFlangeWidthMm = 7.6;
    field.pinGridInsetMm = 12.72;
    const femaleSurface = new Float32Array(field.H.length).fill(2);
    const result = applyThermoformGridMouldDetails(wasm, {
      male, female, field, femaleSurface, maleBaseZ: -8, femaleTopZ: 12,
      mould: { pines: 'sueltos', diametroPin: 6, holguraPin: 0.4, altoPin: 5 },
      arena: { keep },
    });
    assert.equal(result.points.length, 4);
    assert.equal(result.pinFlangeWidthMm, 7.6);
    assert.ok(Math.abs(result.pinGridInsetMm - 12.72) < 1e-8);
    assert.ok(Math.abs(result.points[0][0] - 2.72) < 1e-8 && Math.abs(result.points[0][1] - 2.72) < 1e-8);
    const xmax = field.x0 + (field.nx - 1) * field.paso;
    const ymax = field.y0 + (field.ny - 1) * field.paso;
    assert.ok(Math.abs(result.points[2][0] - (xmax - 12.72)) < 1e-8 && Math.abs(result.points[2][1] - (ymax - 12.72)) < 1e-8);
  });
});

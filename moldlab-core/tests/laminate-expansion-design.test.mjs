import test from 'node:test';
import assert from 'node:assert/strict';
import { loadManifoldRuntime } from '../src/geometry/manifold-runtime.mjs';
import { buildThermoformExpansionDesign } from '../src/fabrication/laminate-expansion-design.mjs';

let runtimePromise;
const runtime = () => (runtimePromise ??= loadManifoldRuntime());
const rectangle = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];

function baseDesign(overrides = {}) {
  return {
    dibujo: [rectangle(0, 0, 10, 10), rectangle(3, 3, 7, 7).reverse()],
    borde: { ancho: 2, hacia: 'afuera' },
    regiones: [
      { color: '#ff0000', poligonos: [rectangle(-2, -2, 12, 12)] },
      { color: '#00ff00', poligonos: [rectangle(-1, -1, 11, 11)] },
    ],
    colores: [{ color: '#ff0000' }, { color: '#00ff00' }],
    ...overrides,
  };
}

test('expansion offsets drawing and outside colour regions and preserves the original hole', async () => {
  const wasm = await runtime();
  const source = baseDesign();
  const result = buildThermoformExpansionDesign(wasm, source, 2, 10);
  assert.equal(result.applied, true);
  assert.equal(result.warning, null);
  assert.equal(result.imageOffset, 2);
  assert.equal(result.design.expansor.ancho, 2);
  assert.equal(result.design.expansor.color, 0);
  assert.equal(result.design.dibujo.length, 2);
  assert.ok(result.design.dibujo.some((ring) => ring.length === 4 && ring.every(([x, y]) => x >= 0 && x <= 10 && y >= 0 && y <= 10)));
  assert.ok(result.design.regiones[0].poligonos.length > 0);
  assert.ok(result.design.regiones[1].poligonos.length > 0);
  assert.equal(source.expansor, undefined);
  assert.equal(source.dibujo[0][1][0], 10, 'source design remains immutable');
});

test('expansion colour is selected by the largest region outside the original drawing', async () => {
  const wasm = await runtime();
  const design = baseDesign({ regiones: [
    { color: '#ff0000', poligonos: [rectangle(-1, -1, 11, 11)] },
    { color: '#00ff00', poligonos: [rectangle(-3, -3, 13, 13)] },
  ] });
  const result = buildThermoformExpansionDesign(wasm, design, 2, 10);
  assert.equal(result.applied, true);
  assert.equal(result.design.expansor.color, 1);
});

test('existing expansion metadata prevents applying the expansion a second time', async () => {
  const wasm = await runtime();
  const design = baseDesign({ expansor: { dibujo: [rectangle(0, 0, 10, 10)], ancho: 2, color: 0 } });
  const result = buildThermoformExpansionDesign(wasm, design, 2, 10);
  assert.equal(result.applied, false);
  assert.equal(result.design, design);
  assert.equal(result.imageOffset, 0);
});

test('zero width leaves the design unchanged and does not allocate geometry', async () => {
  const wasm = await runtime();
  const design = baseDesign();
  const result = buildThermoformExpansionDesign(wasm, design, 0, 10);
  assert.equal(result.applied, false);
  assert.equal(result.design, design);
  assert.equal(result.warning, null);
});

test('missing or inward uniform border reports the stable host warning code', async () => {
  const wasm = await runtime();
  for (const border of [null, { ancho: 0, hacia: 'afuera' }, { ancho: 2, hacia: 'adentro' }]) {
    const design = baseDesign({ borde: border });
    const result = buildThermoformExpansionDesign(wasm, design, 2, 10);
    assert.equal(result.applied, false);
    assert.equal(result.design, design);
    assert.equal(result.warning, 'expansion-requires-outward-uniform-border');
  }
});

test('empty positive drawing rings return the original design without a false warning', async () => {
  const wasm = await runtime();
  const design = baseDesign({ dibujo: [rectangle(0, 0, 10, 10).reverse()] });
  const result = buildThermoformExpansionDesign(wasm, design, 2, 10);
  assert.equal(result.applied, false);
  assert.equal(result.design, design);
  assert.equal(result.warning, null);
});

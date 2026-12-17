import test from 'node:test';
import assert from 'node:assert/strict';
import { loadManifoldRuntime } from '../src/geometry/manifold-runtime.mjs';
import { buildThermoformLevelGeometry, radiosDelEscalon } from '../src/fabrication/thermoform-level-geometry.mjs';

let runtimePromise;
const runtime = () => (runtimePromise ??= loadManifoldRuntime());
const rectangle = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];

function arena() {
  const handles = [];
  return {
    keep(value) { if (value && typeof value.delete === 'function') handles.push(value); return value; },
    dispose() { for (let i = handles.length - 1; i >= 0; i -= 1) { try { handles[i].delete(); } catch { /* already consumed */ } } },
  };
}

const options = { borde: 'redondeado', medida: 0.5, curvaBase: 0.2, arco: 0.2, muestrasMax: 8, simplificar: 0 };

test('Core returns an empty level contract when every colour has zero formed height', () => {
  const empty = buildThermoformLevelGeometry(null, null, {
    options,
    heights: new Map([[0, 0], [1, 0]]),
    colorSections: new Map(),
    interior: null,
    base: null,
    boundsRect: null,
  });
  assert.deepEqual(empty, { tramos: [], escalones: [], finas: [], paso: 0 });
});

test('Core builds the rounded profile, ordered slices and exact top plateau for one height', async () => {
  const wasm = await runtime();
  const scope = arena();
  try {
    const base = scope.keep(wasm.CrossSection.ofPolygons([rectangle(0, 0, 10, 10)], 'EvenOdd'));
    const boundsRect = scope.keep(wasm.CrossSection.ofPolygons([rectangle(-20, -20, 30, 30)], 'EvenOdd'));
    const result = buildThermoformLevelGeometry(wasm, scope.keep.bind(scope), {
      options,
      heights: new Map([[0, 2]]),
      colorSections: new Map([[0, base]]),
      interior: base,
      base,
      boundsRect,
    });
    assert.equal(result.maximo, 2);
    assert.ok(result.tramos.length > 1, 'curved profile must be split into sampled Z slices');
    assert.equal(result.tramos[0].za, 0);
    assert.equal(result.tramos.at(-1).zb, 2);
    for (let i = 0; i < result.tramos.length; i += 1) {
      const slice = result.tramos[i];
      assert.ok(slice.zb > slice.za);
      assert.ok(slice.S.area() > 0);
      if (i) assert.ok(Math.abs(result.tramos[i - 1].zb - slice.za) < 1e-8, 'slices must remain contiguous');
    }
    const top = result.tramos.at(-1).S;
    assert.ok(Math.abs(top.area() - 81) < 1e-4, '0.5 mm rounded upper rim must preserve the 9 × 9 mm plateau');
    assert.deepEqual(result.escalones, [{ alto: 2, bajo: 0, arriba: 0.5, abajo: 0.2, reducido: false }]);
  } finally { scope.dispose(); }
});

test('Core preserves adjacent colour transitions and their lower/upper step relationships', async () => {
  const wasm = await runtime();
  const scope = arena();
  try {
    const left = scope.keep(wasm.CrossSection.ofPolygons([rectangle(0, 0, 5, 10)], 'EvenOdd'));
    const right = scope.keep(wasm.CrossSection.ofPolygons([rectangle(5, 0, 10, 10)], 'EvenOdd'));
    const base = scope.keep(wasm.CrossSection.union([left, right]));
    const boundsRect = scope.keep(wasm.CrossSection.ofPolygons([rectangle(-20, -20, 30, 30)], 'EvenOdd'));
    const result = buildThermoformLevelGeometry(wasm, scope.keep.bind(scope), {
      options,
      heights: new Map([[0, 1], [1, 2]]),
      colorSections: new Map([[0, left], [1, right]]),
      interior: base,
      base,
      boundsRect,
    });
    assert.equal(result.maximo, 2);
    assert.ok(result.tramos.length > 2);
    assert.ok(result.escalones.some((step) => step.alto === 1 && step.bajo === 0));
    assert.ok(result.escalones.some((step) => step.alto === 2 && step.bajo === 1));
    assert.ok(result.tramos.every(({ za, zb, S }) => zb > za && S.area() > 0));
    assert.ok(result.tramos.some(({ za, zb }) => Math.abs(za - 1) < 1e-8 || Math.abs(zb - 1) < 1e-8), 'the level transition must remain an exact slice boundary at 1 mm');
  } finally { scope.dispose(); }
});

test('Core keeps the established radius reduction rule when both curves exceed a step height', () => {
  const reduced = radiosDelEscalon({ borde: 'redondeado', medida: 2, curvaBase: 2 }, 3, true);
  assert.equal(reduced.reducido, true);
  assert.ok(Math.abs(reduced.arriba + reduced.abajo - 3) < 1e-9);
  assert.ok(Math.abs(reduced.arriba - 1.5) < 1e-9);
  assert.ok(Math.abs(reduced.abajo - 1.5) < 1e-9);
  assert.deepEqual(radiosDelEscalon({ borde: 'recto', medida: 2, curvaBase: 2 }, 3, true), { arriba: 0, abajo: 2, reducido: false });
});

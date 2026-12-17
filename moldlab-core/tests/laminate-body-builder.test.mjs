import test from 'node:test';
import assert from 'node:assert/strict';
import { loadManifoldRuntime } from '../src/geometry/manifold-runtime.mjs';
import { buildThermoformLaminateBodies, repartirLamina, LAMINATE_LAYER_EPSILON_MM } from '../src/fabrication/laminate-body-builder.mjs';

let runtimePromise;
const runtime = () => (runtimePromise ??= loadManifoldRuntime());
const rectangle = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];

function arena() {
  const handles = [];
  return {
    keep(value) { if (value && typeof value.delete === 'function') handles.push(value); return value; },
    dispose() { for (let index = handles.length - 1; index >= 0; index -= 1) { try { handles[index].delete(); } catch { /* best-effort WASM cleanup */ } } handles.length = 0; },
  };
}

async function sectionsFor(wasm, scope, ...polygons) {
  return polygons.map((polygon) => scope.keep(wasm.CrossSection.ofPolygons([polygon], 'EvenOdd')));
}

 test('Core merges flat laminate sections by colour and preserves expected volume', async () => {
  const wasm = await runtime();
  const scope = arena();
  try {
    const [large, small] = await sectionsFor(wasm, scope, rectangle(0, 0, 10, 10), rectangle(12, 0, 17, 10));
    const result = buildThermoformLaminateBodies(wasm, scope.keep.bind(scope), {
      columnas: [{ k: 3, sec: large, alto: 1 }, { k: 3, sec: small, alto: 2 }],
      niveles: [{ k: 3, z: 2 }], apilado: 'plana', nombre: (key) => `colour-${key}`,
    });
    assert.equal(result.cuerpos.length, 1);
    assert.equal(result.cuerpos[0].color, 3);
    assert.equal(result.cuerpos[0].manifold.status(), 'NoError');
    assert.ok(Math.abs(result.cuerpos[0].manifold.volume() - 200) < 0.02);
  } finally { scope.dispose(); }
});

test('Core keeps separate multicolour bodies instead of merging different colour IDs', async () => {
  const wasm = await runtime();
  const scope = arena();
  try {
    const [left, right] = await sectionsFor(wasm, scope, rectangle(0, 0, 10, 10), rectangle(12, 0, 17, 10));
    const result = buildThermoformLaminateBodies(wasm, scope.keep.bind(scope), {
      columnas: [{ k: 2, sec: left, alto: 1 }, { k: 7, sec: right, alto: 1 }],
      niveles: [{ k: 2, z: 1 }, { k: 7, z: 1 }], apilado: 'multicolor', nombre: (key) => `colour-${key}`,
    });
    assert.deepEqual(result.cuerpos.map((body) => body.color).sort(), [2, 7]);
    assert.ok(result.cuerpos.every((body) => body.manifold.status() === 'NoError'));
    const volumeByColour = new Map(result.cuerpos.map((body) => [body.color, body.manifold.volume()]));
    assert.ok(Math.abs(volumeByColour.get(2) - 100) < 0.02);
    assert.ok(Math.abs(volumeByColour.get(7) - 50) < 0.02);
  } finally { scope.dispose(); }
});

test('filament stacking builds horizontal bands without zero-thickness colour sheets', async () => {
  const wasm = await runtime();
  const scope = arena();
  try {
    const [base, upper] = await sectionsFor(wasm, scope, rectangle(0, 0, 10, 10), rectangle(12, 0, 17, 10));
    const result = buildThermoformLaminateBodies(wasm, scope.keep.bind(scope), {
      columnas: [{ k: 0, sec: base, alto: 1 }, { k: 1, sec: upper, alto: 2 }],
      niveles: [{ k: 0, z: 1 }, { k: 1, z: 2 }], apilado: 'filamento', nombre: (key) => `colour-${key}`,
    });
    const volumeByColour = new Map(result.cuerpos.map((body) => [body.color, body.manifold.volume()]));
    assert.deepEqual(result.cambios, [{ altura: 0, color: 0 }, { altura: 1, color: 1 }]);
    assert.ok(Math.abs(volumeByColour.get(0) - 150) < 0.02, 'the first filament forms the complete base band');
    assert.ok(Math.abs(volumeByColour.get(1) - 50) < 0.02, 'the second filament forms only the raised region');
    assert.ok(result.cuerpos.every((body) => body.manifold.status() === 'NoError'));
  } finally { scope.dispose(); }
});

test('equal print heights are coalesced inside the established tolerance and warn once', async () => {
  const wasm = await runtime();
  const scope = arena();
  try {
    const [first, second] = await sectionsFor(wasm, scope, rectangle(0, 0, 10, 10), rectangle(12, 0, 17, 10));
    const result = buildThermoformLaminateBodies(wasm, scope.keep.bind(scope), {
      columnas: [{ k: 0, sec: first, alto: 1 }, { k: 1, sec: second, alto: 1 }],
      niveles: [{ k: 0, z: 1 }, { k: 1, z: 1 + LAMINATE_LAYER_EPSILON_MM / 2 }],
      apilado: 'filamento', nombre: (key) => `colour-${key}`,
    });
    assert.equal(result.cambios.length, 1);
    assert.equal(result.avisos.length, 1);
    assert.match(result.avisos[0], /misma altura de impresión/);
    assert.equal(result.cuerpos.length, 1);
    assert.ok(Math.abs(result.cuerpos[0].manifold.volume() - 150) < 0.02);
  } finally { scope.dispose(); }
});

test('historical repartirLamina name remains an exact compatibility alias', () => {
  assert.equal(repartirLamina, buildThermoformLaminateBodies);
  assert.equal(LAMINATE_LAYER_EPSILON_MM, 0.005);
});

test('successive layers assigned to the same filament collapse into one continuous body', async () => {
  const wasm = await runtime();
  const scope = arena();
  try {
    const [footprint] = await sectionsFor(wasm, scope, rectangle(0, 0, 10, 10));
    const result = buildThermoformLaminateBodies(wasm, scope.keep.bind(scope), {
      columnas: [{ k: 3, sec: footprint, alto: 3 }],
      niveles: [{ k: 3, z: 1 }, { k: 3, z: 2 }],
      apilado: 'filamento',
    });
    assert.deepEqual(result.cambios, [{ altura: 0, color: 3 }]);
    assert.equal(result.avisos.length, 0);
    assert.equal(result.cuerpos.length, 1);
    assert.ok(Math.abs(result.cuerpos[0].manifold.volume() - 300) < 0.02);
  } finally { scope.dispose(); }
});

test('a filament reused after an intervening colour produces one pause warning', async () => {
  const wasm = await runtime();
  const scope = arena();
  try {
    const [footprint] = await sectionsFor(wasm, scope, rectangle(0, 0, 4, 4));
    const result = buildThermoformLaminateBodies(wasm, scope.keep.bind(scope), {
      columnas: [{ k: 0, sec: footprint, alto: 3 }],
      niveles: [{ k: 0, z: 1 }, { k: 1, z: 2 }, { k: 0, z: 3 }],
      apilado: 'filamento',
      nombre: (key) => `filamento-${key}`,
    });
    assert.deepEqual(result.cambios, [{ altura: 0, color: 0 }, { altura: 1, color: 1 }, { altura: 2, color: 0 }]);
    assert.equal(result.avisos.length, 1);
    assert.match(result.avisos[0], /filamento-0[^]*sale en más de una franja/);
    const volumes = new Map(result.cuerpos.map((body) => [body.color, body.manifold.volume()]));
    assert.ok(Math.abs(volumes.get(0) - 32) < 0.02);
    assert.ok(Math.abs(volumes.get(1) - 16) < 0.02);
  } finally { scope.dispose(); }
});

test('extra solid is clipped to each filament band before colour assignment', async () => {
  const wasm = await runtime();
  const scope = arena();
  try {
    const tower = scope.keep(wasm.Manifold.cube([2, 2, 3], true).translate([0, 0, 1.5]));
    const result = buildThermoformLaminateBodies(wasm, scope.keep.bind(scope), {
      columnas: [], extras: [{ k: 'thread-tower', solido: tower }],
      niveles: [{ k: 1, z: 1 }, { k: 2, z: 2 }],
      apilado: 'filamento',
    });
    const volumes = new Map(result.cuerpos.map((body) => [body.color, body.manifold.volume()]));
    assert.ok(Math.abs(volumes.get(1) - 4) < 0.02);
    assert.ok(Math.abs(volumes.get(2) - 8) < 0.02);
    assert.ok(result.cuerpos.every((body) => body.manifold.status() === 'NoError'));
  } finally { scope.dispose(); }
});

test('invalid negative print heights are rejected before creating geometry', () => {
  assert.throws(() => buildThermoformLaminateBodies({}, (value) => value, {
    columnas: [], extras: [], niveles: [{ k: 0, z: -0.1 }], apilado: 'filamento',
  }), /finite non-negative height/);
});

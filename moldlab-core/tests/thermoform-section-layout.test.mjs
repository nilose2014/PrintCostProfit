import test from 'node:test';
import assert from 'node:assert/strict';
import { loadManifoldRuntime } from '../src/geometry/manifold-runtime.mjs';
import { buildThermoformSectionLayout } from '../src/fabrication/thermoform-section-layout.mjs';

let runtimePromise;
const runtime = () => (runtimePromise ??= loadManifoldRuntime());
const rect = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];

function arena() {
  const handles = [];
  return {
    keep(value) { if (value && typeof value.delete === 'function') handles.push(value); return value; },
    dispose() {
      for (let i = handles.length - 1; i >= 0; i -= 1) {
        try { handles[i].delete(); } catch { /* already consumed during a failed Manifold operation */ }
      }
      handles.length = 0;
    },
  };
}

function converted(regions, metadata = {}, scaleMmPerSourceUnit = 1) {
  return {
    project: { regions, metadata },
    scaling: { centre: [0, 0], scaleMmPerSourceUnit },
    baseColorIndex: 0,
  };
}

function region(contour, sourceColorIndex = 0, holes = []) {
  return { contour, holes, sourceColorIndex };
}

test('Core composes region union, outline, structural frame, wall and printable base', async () => {
  const wasm = await runtime();
  const scope = arena();
  try {
    const result = buildThermoformSectionLayout(wasm, {
      dibujo: [rect(-2, -2, 12, 12)],
      colores: [{ incluir: true }],
      opciones: { marco: { activo: true, ancho: 2 }, pared: { activa: true, ancho: 1 } },
    }, converted([region(rect(0, -10, 10, 0))]), scope);
    assert.equal(result.supported, true);
    assert.equal(result.sections.length, 1);
    assert.ok(Math.abs(result.occupied.area() - 100) < 1e-5);
    assert.ok(Math.abs(result.outline.area() - 196) < 1e-4);
    assert.ok(result.baseSection.area() > 0);
    assert.ok(result.frameBand.area() > 0);
    assert.ok(result.wallBand.area() > 0);
    assert.equal(result.frameWidth, 2);
    assert.equal(result.wallWidth, 1);
  } finally { scope.dispose(); }
});

test('Core accepts the source silhouette expanded by an outward editor border', async () => {
  const wasm = await runtime();
  const scope = arena();
  try {
    const result = buildThermoformSectionLayout(wasm, {
      dibujo: [rect(-1, -1, 11, 11)],
      borde: { hacia: 'afuera', ancho: 2 },
      colores: [{ incluir: true }], opciones: {},
    }, converted([region(rect(-1, -11, 11, 1))]), scope);
    assert.equal(result.supported, true);
    assert.equal(result.outsideBorderWidth, 2);
    assert.ok(result.outline.area() > 144, 'outward offset must expand the manufacturing silhouette');
    assert.ok(result.designBorderBand.area() > 0);
  } finally { scope.dispose(); }
});

test('Core converts editor border widths from source units into millimetres before offsets', async () => {
  const wasm = await runtime();
  const scope = arena();
  try {
    const result = buildThermoformSectionLayout(wasm, {
      dibujo: [rect(-10, -10, 10, 10)],
      borde: { hacia: 'afuera', ancho: 2 },
      colores: [{ incluir: true }], opciones: {},
    }, converted([region(rect(-16, -16, 16, 16))], {}, 2), scope);
    assert.equal(result.supported, true);
    assert.equal(result.outsideBorderWidth, 4);
    assert.ok(result.outline.area() > 1600);
  } finally { scope.dispose(); }
});

test('Core keeps the inward editor border as a separate structural band', async () => {
  const wasm = await runtime();
  const scope = arena();
  try {
    const result = buildThermoformSectionLayout(wasm, {
      dibujo: [rect(0, 0, 10, 10)],
      borde: { hacia: 'adentro', ancho: 1 },
      colores: [{ incluir: true }], opciones: {},
    }, converted([region(rect(1, -9, 9, -1))]), scope);
    assert.equal(result.supported, true);
    assert.equal(result.insideBorderWidth, 1);
    assert.ok(Math.abs(result.designBorderBand.area() - 36) < 1e-4);
  } finally { scope.dispose(); }
});

test('Core rejects overlapping or out-of-outline colour regions with the established reasons', async () => {
  const wasm = await runtime();
  const overlapArena = arena();
  try {
    const overlap = buildThermoformSectionLayout(wasm, {
      dibujo: [rect(-1, -1, 11, 11)], colores: [{ incluir: true }, { incluir: true }], opciones: {},
    }, converted([region(rect(0, -10, 6, 0), 0), region(rect(5, -10, 10, 0), 1)]), overlapArena);
    assert.deepEqual({ supported: overlap.supported, reason: overlap.reason }, { supported: false, reason: 'overlapping-regions' });
  } finally { overlapArena.dispose(); }

  const outsideArena = arena();
  try {
    const outside = buildThermoformSectionLayout(wasm, {
      dibujo: [rect(0, 0, 10, 10)], colores: [{ incluir: true }], opciones: {},
    }, converted([region(rect(-1, -10, 10, 0))]), outsideArena);
    assert.equal(outside.supported, false);
    assert.equal(outside.reason, 'regions-outside-outline');
    assert.match(outside.error, /outsideAreaMm2=/);
  } finally { outsideArena.dispose(); }
});

test('Core treats exclusive raster label partitions as non-overlapping without pairwise boolean cuts', async () => {
  const wasm = await runtime();
  const scope = arena();
  try {
    const result = buildThermoformSectionLayout(wasm, {
      dibujo: [rect(0, 0, 10, 10)], colores: [{ incluir: true }, { incluir: true }], opciones: {},
    }, converted([region(rect(0, -10, 5, 0), 0), region(rect(5, -10, 10, 0), 1)], { rasterLabelPartition: true }), scope);
    assert.equal(result.supported, true);
    assert.ok(Math.abs(result.occupied.area() - 100) < 1e-4);
  } finally { scope.dispose(); }
});

test('grapa selection cuts the reference D-shaped opening into sheet variants but not tooling cross-sections', async () => {
  const wasm = await runtime();
  const baselineArena = arena(), grapaArena = arena();
  try {
    const source = {
      dibujo: [rect(-10, -10, 10, 10)],
      colores: [{ incluir: true }],
      opciones: { marco: { activo: true, ancho: 4 }, pared: { activa: true, ancho: 6 } },
    };
    const convertedProject = converted([region(rect(-10, -10, 10, 10))]);
    const baseline = buildThermoformSectionLayout(wasm, source, convertedProject, baselineArena);
    const resolved = { accessories: [{ tipo: 'grapa', frame: { p: [14, 0], t: [0, 1], n: [1, 0] } }] };
    const result = buildThermoformSectionLayout(wasm, source, convertedProject, grapaArena, resolved);
    assert.equal(result.supported, true);
    assert.equal(result.grapaNotches.count, 1);
    assert.equal(result.grapaNotches.holes[0].profile, 'moldlab-parametric-d-arch-v1');
    assert.ok(result.sheetWallOuter.area() < result.wallOuter.area() - 50, 'the outer sheet wall includes the through-hole');
    for (const key of ['sections', 'occupied', 'outline', 'outerFrame', 'wallOuter', 'frameBand', 'wallBand', 'baseSection']) {
      const a = baseline[key], b = result[key];
      if (Array.isArray(a)) {
        assert.equal(a.length, b.length);
        assert.ok(Math.abs(a[0].area() - b[0].area()) < 1e-6, `${key} must remain unchanged`);
      } else {
        assert.ok(Math.abs(a.area() - b.area()) < 1e-6, `${key} must remain unchanged`);
      }
    }
  } finally { baselineArena.dispose(); grapaArena.dispose(); }
});

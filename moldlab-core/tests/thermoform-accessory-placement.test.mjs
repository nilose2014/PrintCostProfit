import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canonicalizeThermoformBoundaryRing,
  resolveThermoformAccessoriesAndAxis,
  projectThermoformPointerToBoundary,
} from '../src/hardware/thermoform-accessory-placement.mjs?build=2.0.664';

const square = [[-10, -10], [10, -10], [10, 10], [-10, 10]];
const rotate = (ring, start) => [...ring.slice(start), ...ring.slice(0, start)];

function signedArea(ring) {
  return ring.reduce((sum, point, index) => {
    const next = ring[(index + 1) % ring.length];
    return sum + point[0] * next[1] - next[0] * point[1];
  }, 0) / 2;
}

function createFakeRuntime() {
  const calls = { offsets: [], sectionsCreated: 0, sectionsDeleted: 0 };
  class FakeSection {
    constructor(rings) {
      this.rings = rings.map((ring) => ring.map((point) => [...point]));
      this.deleted = false;
      calls.sectionsCreated += 1;
    }
    isEmpty() { return !this.rings.length; }
    area() { return Math.abs(signedArea(this.rings[0] || [])); }
    clone() { return new FakeSection(this.rings); }
    toPolygons() { return this.rings.map((ring) => ring.map((point) => [...point])); }
    offset(amount) {
      calls.offsets.push(amount);
      const ring = this.rings[0];
      const xs = ring.map(([x]) => x), ys = ring.map(([, y]) => y);
      const x0 = Math.min(...xs) - amount, x1 = Math.max(...xs) + amount;
      const y0 = Math.min(...ys) - amount, y1 = Math.max(...ys) + amount;
      return new FakeSection([[[x0, y0], [x1, y0], [x1, y1], [x0, y1]]]);
    }
    delete() {
      if (!this.deleted) { this.deleted = true; calls.sectionsDeleted += 1; }
    }
  }
  return {
    calls,
    CrossSection: {
      ofPolygons(rings) { return new FakeSection(rings); },
      union(sections) {
        const largest = sections.slice().sort((a, b) => b.area() - a.area())[0];
        return new FakeSection(largest?.rings || []);
      },
    },
  };
}

function project(regions = [{ id: 'base', contour: square, height: 3.25, sourceColorIndex: 0 }]) {
  return { name: 'placement test', plate: { thickness: 1.2 }, regions, tooling: { clearance: 0.3 } };
}

function design(overrides = {}) {
  return {
    dibujo: [square],
    regiones: [{ poligonos: [square] }],
    colores: [{ nombre: 'Base', color: '#b66b3c', grupo: 'rim', incluir: true }],
    grupos: [],
    borde: null,
    opciones: { marco: { activo: true, ancho: 2 }, pared: { activa: true, ancho: 3 }, accesorios: [], ...overrides },
  };
}

test('canonical boundary ring is invariant to source rotation and winding reversal', () => {
  const variants = [square, rotate(square, 2), [...square].reverse(), rotate([...square].reverse(), 1)];
  const canonical = variants.map(canonicalizeThermoformBoundaryRing);
  for (const ring of canonical) assert.deepEqual(ring, canonical[0]);
  assert.deepEqual(canonical[0][0], [-10, 10]);
  assert.ok(signedArea(canonical[0]) > 0);
});

test('invalid, degenerate and non-finite rings are rejected without throwing', () => {
  assert.equal(canonicalizeThermoformBoundaryRing(null), null);
  assert.equal(canonicalizeThermoformBoundaryRing([[0, 0], [1, 1], [2, 2]]), null);
  assert.equal(canonicalizeThermoformBoundaryRing([[0, 0], [1, 0], [NaN, 1]]), null);
});

test('manufactured contour offsets are applied independently in border-frame-wall order', () => {
  const runtime = createFakeRuntime();
  const source = design({ accesorios: [{ tipo: 'bisagra', dir: 0 }] });
  source.borde = { hacia: 'afuera', ancho: 1 };
  const resolved = resolveThermoformAccessoriesAndAxis(source,
    { centre: [0, 0], scaleMmPerSourceUnit: 1 }, runtime, project());
  assert.deepEqual(runtime.calls.offsets, [1, 2, 3]);
  assert.deepEqual(resolved.manufacturedEnvelopeMm, { drawingBorderMm: 1, frameOuterMm: 2, wallOuterMm: 3, totalMm: 6 });
  assert.equal(resolved.accessories.length, 1);
  assert.ok(Math.abs(resolved.accessories[0].frame.p[0] - 16) < 1e-8);
  assert.ok(Math.abs(resolved.accessories[0].frame.p[1]) < 1e-8);
  assert.equal(resolved.axisSource, 'hinge');
  assert.deepEqual(resolved.axis.p, resolved.accessories[0].frame.p);
  assert.deepEqual(resolved.axis.t, resolved.accessories[0].frame.n,
    'the mirror transform consumes the normal to the hinge fold line, not its tangent');
  assert.equal(resolved.accessories[0].contourHeightMm, 4.45);
  assert.equal(runtime.calls.sectionsCreated, runtime.calls.sectionsDeleted, 'temporary Manifold sections are released');
});

test('saved direction remains in the editor Y-up convention and selects the top edge', () => {
  const runtime = createFakeRuntime();
  const source = design({ accesorios: [{ tipo: 'gancho', dir: 90 }] });
  source.opciones.marco = { activo: false, ancho: 0 };
  source.opciones.pared = { activa: false, ancho: 0 };
  const resolved = resolveThermoformAccessoriesAndAxis(source,
    { centre: [0, 0], scaleMmPerSourceUnit: 1 }, runtime, project());
  assert.ok(Math.abs(resolved.accessories[0].frame.p[0]) < 1e-8);
  assert.ok(Math.abs(resolved.accessories[0].frame.p[1] - 10) < 1e-8);
  assert.ok(resolved.accessories[0].frame.n[1] > 0.99);
});

test('hinge defines the closure axis so the rear face folds at the hinge instead of the threaded neck', () => {
  const runtime = createFakeRuntime();
  const source = design({ accesorios: [{ tipo: 'bisagra', dir: 0 }, { tipo: 'cuello', dir: 180 }] });
  const resolved = resolveThermoformAccessoriesAndAxis(source,
    { centre: [0, 0], scaleMmPerSourceUnit: 1 }, runtime, project());
  assert.equal(resolved.axisSource, 'hinge');
  assert.deepEqual(resolved.axis.p, resolved.accessories[0].frame.p);
});

test('threaded closure pair is normalised to neck top and hinge bottom even in legacy swapped saves', () => {
  const runtime = createFakeRuntime();
  const source = design({ accesorios: [
    { tipo: 'cuello', dir: 270, pos: 0.75 },
    { tipo: 'bisagra', dir: 90, pos: 0.25 },
  ] });
  source.opciones.marco = { activo: false, ancho: 0 };
  source.opciones.pared = { activa: false, ancho: 0 };
  const resolved = resolveThermoformAccessoriesAndAxis(source,
    { centre: [0, 0], scaleMmPerSourceUnit: 1 }, runtime, project());
  const neck = resolved.accessories.find((item) => item.tipo === 'cuello');
  const hinge = resolved.accessories.find((item) => item.tipo === 'bisagra');
  assert.ok(neck.frame.p[1] > 9.99, 'threaded neck must be on the top edge');
  assert.ok(hinge.frame.p[1] < -9.99, 'hinge must be on the bottom edge');
  assert.equal(neck.dir, 90);
  assert.equal(hinge.dir, 270);
});

test('manual mouse placement is preserved for the threaded neck and hinge pair', () => {
  const runtime = createFakeRuntime();
  const source = design({ accesorios: [
    { tipo: 'cuello', dir: 0, manualPlacement: true },
    { tipo: 'bisagra', dir: 180, manualPlacement: true },
  ] });
  source.opciones.marco = { activo: false, ancho: 0 };
  source.opciones.pared = { activa: false, ancho: 0 };
  const resolved = resolveThermoformAccessoriesAndAxis(source,
    { centre: [0, 0], scaleMmPerSourceUnit: 1 }, runtime, project());
  const neck = resolved.accessories.find((item) => item.tipo === 'cuello');
  const hinge = resolved.accessories.find((item) => item.tipo === 'bisagra');
  assert.ok(neck.frame.p[0] > 9.99, 'manually moved neck stays at the right edge');
  assert.ok(hinge.frame.p[0] < -9.99, 'manually moved hinge stays at the left edge');
  assert.equal(neck.manualPlacement, true);
  assert.equal(hinge.manualPlacement, true);
});

test('grapa uses the tallest local contour band, even when the frame envelope is lower', () => {
  const runtime = createFakeRuntime();
  const source = design({ accesorios: [{ tipo: 'grapa', dir: 0 }] });
  const tallBorder = { id: 'raised-contour', contour: square, height: 4.425, sourceColorIndex: 1 };
  const baseRegion = { id: 'base', contour: square, height: 2.6, sourceColorIndex: 0 };
  const resolved = resolveThermoformAccessoriesAndAxis(source,
    { centre: [0, 0], scaleMmPerSourceUnit: 1 }, runtime,
    project([baseRegion, tallBorder]), { contourHeightMm: 4.2 });
  assert.equal(resolved.accessories[0].measuredContourHeightMm, 5.625,
    'plate thickness is added to the tallest region touching the outside edge');
  assert.equal(resolved.accessories[0].contourHeightMm, 5.625,
    'a low structural-envelope height must not undersize a grapa for a taller contour');
  assert.equal(resolved.accessories[0].contourHeightSource, 'maximum-local-contour-region-and-plate-thickness');
});

test('manual contour height overrides measured region height without changing placement', () => {
  const runtime = createFakeRuntime();
  const source = design({ accesorios: [{ tipo: 'bisagra', pos: 0.25 }] });
  const resolved = resolveThermoformAccessoriesAndAxis(source,
    { centre: [0, 0], scaleMmPerSourceUnit: 1 }, runtime, project(), { contourHeightMm: 8.125 });
  assert.equal(resolved.accessories[0].contourHeightMm, 8.125);
  assert.ok(Array.isArray(resolved.accessories[0].frame.p));
});

test('without a closure accessory the axis follows the longest manufactured dimension', () => {
  const runtime = createFakeRuntime();
  const wide = [[-15, -5], [15, -5], [15, 5], [-15, 5]];
  const source = design({ accesorios: [] });
  source.dibujo = [wide];
  const resolved = resolveThermoformAccessoriesAndAxis(source,
    { centre: [0, 0], scaleMmPerSourceUnit: 1 }, runtime,
    project([{ id: 'base', contour: wide, height: 2, sourceColorIndex: 0 }]));
  assert.equal(resolved.axisSource, 'inferred-longest-axis');
  assert.deepEqual(resolved.axis.t, [0, 1], 'a horizontal mirror line uses its vertical normal');
});

test('empty accessory design still returns manufactured contour and releases temporary sections', () => {
  const runtime = createFakeRuntime();
  const source = design({ accesorios: [] });
  source.opciones.marco = { activo: false, ancho: 0 };
  source.opciones.pared = { activa: false, ancho: 0 };
  const resolved = resolveThermoformAccessoriesAndAxis(source,
    { centre: [0, 0], scaleMmPerSourceUnit: 1 }, runtime, project());
  assert.equal(resolved.accessories.length, 0);
  assert.equal(resolved.axisSource, 'inferred-longest-axis');
  assert.equal(resolved.contorno.length, 4);
  assert.equal(runtime.calls.sectionsCreated, runtime.calls.sectionsDeleted);
});


test('threaded neck reaches the pointed tip and hinge anchors the opposite end of an asymmetric tree outline', () => {
  const runtime = createFakeRuntime();
  // Editor/source contour is Y-down: the pointed visual tip is negative Y.
  const tree = [[0, -15], [3, -8], [6, -7], [4, -4], [8, -2], [5, 1], [9, 4], [6, 7], [0, 12], [-6, 7], [-9, 4], [-5, 1], [-8, -2], [-4, -4], [-6, -7], [-3, -8]];
  const source = design({ accesorios: [{ tipo: 'cuello', dir: 270 }, { tipo: 'bisagra', dir: 90 }] });
  source.dibujo = [tree];
  source.opciones.marco = { activo: false, ancho: 0 };
  source.opciones.pared = { activa: false, ancho: 0 };
  const resolved = resolveThermoformAccessoriesAndAxis(source,
    { centre: [0, 0], scaleMmPerSourceUnit: 1 }, runtime, project([{ id: 'tree', contour: tree, height: 2, sourceColorIndex: 0 }]));
  const neck = resolved.accessories.find((item) => item.tipo === 'cuello');
  const hinge = resolved.accessories.find((item) => item.tipo === 'bisagra');
  assert.ok(Math.abs(neck.frame.p[0]) < 1e-8 && Math.abs(neck.frame.p[1] - 15) < 1e-8, 'neck must sit at the exact pointed tip');
  assert.ok(Math.abs(hinge.frame.p[1] + 12) < 1e-8, 'hinge must sit at the opposite base edge');
  assert.equal(resolved.axisSource, 'hinge');
  assert.deepEqual(resolved.axis.p, hinge.frame.p);
});


test('mouse projection maps edge movement and outward displacement independently', () => {
  const ring = canonicalizeThermoformBoundaryRing(square);
  const rightOut = projectThermoformPointerToBoundary(ring, [14, 2]);
  assert.ok(Math.abs(rightOut.point[0] - 10) < 1e-8);
  assert.ok(Math.abs(rightOut.offsetOutMm - 4) < 1e-8);
  assert.ok(rightOut.normal[0] > 0.99, 'right side must use the right-facing outward normal');

  const leftOut = projectThermoformPointerToBoundary(ring, [-14, -2]);
  assert.ok(Math.abs(leftOut.point[0] + 10) < 1e-8);
  assert.ok(Math.abs(leftOut.offsetOutMm - 4) < 1e-8);
  assert.ok(leftOut.normal[0] < -0.99, 'left side must use the left-facing outward normal');

  const rightHigh = projectThermoformPointerToBoundary(ring, [10, 7]);
  const rightLow = projectThermoformPointerToBoundary(ring, [10, -7]);
  assert.notEqual(rightHigh.pos, rightLow.pos, 'moving along the edge changes the perimeter position');
});

test('outward mouse displacement is applied to the generated hardware frame', () => {
  const runtime = createFakeRuntime();
  const source = design({ accesorios: [{ tipo: 'bisagra', dir: 0, offsetOutMm: 4 }] });
  source.borde = { hacia: 'afuera', ancho: 1 };
  const resolved = resolveThermoformAccessoriesAndAxis(source,
    { centre: [0, 0], scaleMmPerSourceUnit: 1 }, runtime, project());
  assert.ok(Math.abs(resolved.accessories[0].frame.p[0] - 20) < 1e-8,
    '4 mm dragged outward must move the hardware frame 4 mm beyond the normal outer contour frame');
  assert.equal(resolved.accessories[0].offsetOutMm, 4);
  assert.ok(resolved.accessories[0].frame.n[0] > 0.99);
});

test('grapa anchors to the outside of the full manufactured contour including the reinforcing wall', () => {
  const runtime = createFakeRuntime();
  const source = design({ accesorios: [{ tipo: 'grapa', dir: 0 }] });
  source.borde = { hacia: 'afuera', ancho: 1 };
  const resolved = resolveThermoformAccessoriesAndAxis(source,
    { centre: [0, 0], scaleMmPerSourceUnit: 1 }, runtime, project());
  assert.ok(Math.abs(resolved.accessories[0].frame.p[0] - 16) < 1e-8,
    'the clip is positioned on the final outside contour: drawing border + frame + reinforcing wall');
  assert.equal(resolved.accessories[0].contourHeightMm, 4.45,
    'the measured manufactured contour envelope is carried into the grapa sizing calculation');
  assert.equal(resolved.manufacturedEnvelopeMm.totalMm, 6,
    'the resolved attachment frame includes border, frame and reinforcing wall');
  assert.deepEqual(runtime.calls.offsets, [1, 2, 3]);
  assert.equal(runtime.calls.sectionsCreated, runtime.calls.sectionsDeleted, 'temporary grapa contour is disposed');
});

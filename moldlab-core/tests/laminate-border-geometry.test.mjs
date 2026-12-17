import test from 'node:test';
import assert from 'node:assert/strict';
import { loadManifoldRuntime } from '../src/geometry/manifold-runtime.mjs';
import {
  buildThermoformFrameBand,
  splitThermoformFlexibleFrame,
  buildThermoformExpansionGeometry,
  LAMINATE_FRAME_MIN_SOLID_MM,
} from '../src/fabrication/laminate-border-geometry.mjs';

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

async function section(wasm, scope, rings, fill = 'NonZero') {
  return scope.keep(new wasm.CrossSection(rings, fill));
}

test('frame band without a uniform border keeps the historical inward offset and area', async () => {
  const wasm = await runtime();
  const scope = arena();
  try {
    const silhouette = await section(wasm, scope, [rectangle(0, 0, 20, 20)]);
    const result = buildThermoformFrameBand(wasm, scope.keep.bind(scope), {
      filledSilhouette: silhouette,
      frameOptions: { activo: true, ancho: 4, huecos: false },
    });
    assert.equal(result.widthMm, 4);
    assert.ok(result.band);
    assert.ok(Math.abs(result.band.area() - 256) < 0.02);
  } finally { scope.dispose(); }
});

test('uniform outward border uses the supplied drawing section as the inner boundary', async () => {
  const wasm = await runtime();
  const scope = arena();
  try {
    const silhouette = await section(wasm, scope, [rectangle(0, 0, 20, 20)]);
    const drawing = await section(wasm, scope, [rectangle(4, 4, 16, 16)]);
    const result = buildThermoformFrameBand(wasm, scope.keep.bind(scope), {
      filledSilhouette: silhouette,
      drawingSection: drawing,
      border: { ancho: 4, hacia: 'afuera' },
      frameOptions: { activo: true, ancho: 2, huecos: false },
    });
    assert.equal(result.widthMm, 4);
    assert.ok(Math.abs(result.band.area() - 256) < 0.02);
  } finally { scope.dispose(); }
});

test('uniform inward border preserves the inward offset geometry', async () => {
  const wasm = await runtime();
  const scope = arena();
  try {
    const silhouette = await section(wasm, scope, [rectangle(0, 0, 20, 20)]);
    const drawing = await section(wasm, scope, [rectangle(0, 0, 20, 20)]);
    const result = buildThermoformFrameBand(wasm, scope.keep.bind(scope), {
      filledSilhouette: silhouette,
      drawingSection: drawing,
      border: { ancho: 4, hacia: 'adentro' },
      frameOptions: { activo: true, ancho: 0, huecos: false },
    });
    assert.ok(Math.abs(result.band.area() - 256) < 0.02);
  } finally { scope.dispose(); }
});

test('large drawing holes receive the additional frame ring when enabled', async () => {
  const wasm = await runtime();
  const scope = arena();
  try {
    const silhouette = await section(wasm, scope, [rectangle(0, 0, 20, 20)]);
    const hole = await section(wasm, scope, [rectangle(8, 8, 12, 12)], 'Positive');
    const withoutHoleFrame = buildThermoformFrameBand(wasm, scope.keep.bind(scope), {
      filledSilhouette: silhouette,
      largeHoles: hole,
      frameOptions: { activo: true, ancho: 4, huecos: false },
    });
    const withHoleFrame = buildThermoformFrameBand(wasm, scope.keep.bind(scope), {
      filledSilhouette: silhouette,
      holesSection: hole,
      largeHoles: hole,
      frameOptions: { activo: true, ancho: 4, huecos: true },
    });
    assert.ok(withHoleFrame.band.area() > withoutHoleFrame.band.area() + 1);
  } finally { scope.dispose(); }
});

test('disabled frame returns no band but preserves configured border width', async () => {
  const wasm = await runtime();
  const scope = arena();
  try {
    const silhouette = await section(wasm, scope, [rectangle(0, 0, 20, 20)]);
    const result = buildThermoformFrameBand(wasm, scope.keep.bind(scope), {
      filledSilhouette: silhouette,
      border: { ancho: 5, hacia: 'afuera' },
      drawingSection: silhouette,
      frameOptions: { activo: false, ancho: 4 },
    });
    assert.equal(result.band, null);
    assert.equal(result.widthMm, 5);
  } finally { scope.dispose(); }
});

test('flexible frame strip leaves the minimum solid outside rim and exact total band area', async () => {
  const wasm = await runtime();
  const scope = arena();
  try {
    const silhouette = await section(wasm, scope, [rectangle(0, 0, 20, 20)]);
    const frame = buildThermoformFrameBand(wasm, scope.keep.bind(scope), {
      filledSilhouette: silhouette,
      frameOptions: { activo: true, ancho: 4, huecos: false },
    });
    const split = splitThermoformFlexibleFrame(wasm, scope.keep.bind(scope), {
      filledSilhouette: silhouette,
      band: frame.band,
      frameWidthMm: frame.widthMm,
      requestedFlexWidthMm: 1,
    });
    assert.ok(split.solidBand && split.flexibleBand);
    assert.equal(split.flexWidthMm, 1);
    // Rounded Manifold offsets preserve curved corner arcs; compare with the historical operation order.
    const innerArea = scope.keep(silhouette.subtract(frame.band));
    const oldSolid = scope.keep(frame.band.subtract(scope.keep(innerArea.offset(1, 'Round', 2, 64))));
    const oldFlexible = scope.keep(frame.band.subtract(oldSolid));
    assert.ok(Math.abs(split.solidBand.area() - oldSolid.area()) < 0.001);
    assert.ok(Math.abs(split.flexibleBand.area() - oldFlexible.area()) < 0.001);
    assert.ok(Math.abs(split.solidBand.area() + split.flexibleBand.area() - frame.band.area()) < 0.03);
    assert.equal(LAMINATE_FRAME_MIN_SOLID_MM, 1.5);
  } finally { scope.dispose(); }
});

test('flexible strip is clamped so it cannot consume the minimum solid frame width', async () => {
  const wasm = await runtime();
  const scope = arena();
  try {
    const silhouette = await section(wasm, scope, [rectangle(0, 0, 20, 20)]);
    const frame = buildThermoformFrameBand(wasm, scope.keep.bind(scope), {
      filledSilhouette: silhouette,
      frameOptions: { activo: true, ancho: 2, huecos: false },
    });
    const split = splitThermoformFlexibleFrame(wasm, scope.keep.bind(scope), {
      filledSilhouette: silhouette, band: frame.band, frameWidthMm: 2, requestedFlexWidthMm: 8,
    });
    assert.equal(split.flexWidthMm, 0.5);
    assert.ok(split.solidBand.area() > 0);
  } finally { scope.dispose(); }
});

test('expansion ring is the expanded outline minus its original drawing and frame', async () => {
  const wasm = await runtime();
  const scope = arena();
  try {
    const expanded = await section(wasm, scope, [rectangle(0, 0, 20, 20)]);
    const frame = await section(wasm, scope, [
      rectangle(0, 0, 20, 20),
      rectangle(2, 2, 18, 18),
    ], 'EvenOdd');
    const result = buildThermoformExpansionGeometry(wasm, scope.keep.bind(scope), {
      expandedDrawingSection: expanded,
      originalDrawingPolygons: [rectangle(3, 3, 17, 17)],
      frameBand: frame,
    });
    assert.ok(result.originalDrawingSection);
    assert.ok(result.ring);
    assert.ok(Math.abs(result.ring.area() - (400 - 196 - 144)) < 0.03);
  } finally { scope.dispose(); }
});

test('expansion ring uses the same centring and scale transform as the host drawing', async () => {
  const wasm = await runtime();
  const scope = arena();
  try {
    const expanded = await section(wasm, scope, [rectangle(-10, -10, 10, 10)]);
    const result = buildThermoformExpansionGeometry(wasm, scope.keep.bind(scope), {
      expandedDrawingSection: expanded,
      originalDrawingPolygons: [rectangle(2, 2, 8, 8)],
      centerX: 5, centerY: 5, scale: 2,
    });
    assert.ok(Math.abs(result.originalDrawingSection.area() - 144) < 0.03);
    assert.ok(Math.abs(result.ring.area() - 256) < 0.03);
  } finally { scope.dispose(); }
});

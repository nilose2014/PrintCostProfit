import test from 'node:test';
import assert from 'node:assert/strict';
import { loadManifoldRuntime } from '../src/geometry/manifold-runtime.mjs';
import { buildQuestionHookEdgeGeometry, buildCircularThermoformEdgeConnector } from '../src/hardware/accessory-edge-connectors.mjs?test=2.0.593';

let runtimePromise;
const runtime = () => (runtimePromise ??= loadManifoldRuntime());
function arena() {
  const held = [];
  return {
    keep(value) { if (value && typeof value.delete === 'function') held.push(value); return value; },
    dispose() { for (const value of held.reverse()) { try { value.delete(); } catch {} } held.length = 0; },
  };
}
const rect = (x0,y0,x1,y1) => [[x0,y0],[x1,y0],[x1,y1],[x0,y1]];

test('circular edge connector normalises its normal vector and produces the same footprint', async () => {
  const wasm = await runtime();
  const scope = arena();
  try {
    const a = buildCircularThermoformEdgeConnector(wasm, scope.keep.bind(scope), {
      point: [0,0], normal: [0,1], outerRadiusMm: 4, innerRadiusMm: 2, outwardOffsetMm: 1, hollow: true,
    });
    const b = buildCircularThermoformEdgeConnector(wasm, scope.keep.bind(scope), {
      point: [0,0], normal: [0,5], outerRadiusMm: 4, innerRadiusMm: 2, outwardOffsetMm: 1, hollow: true,
    });
    assert.deepEqual(a.center, [0,5.5]);
    assert.deepEqual(b.center, a.center);
    assert.ok(Math.abs(a.section.area() - b.section.area()) < 1e-7);
    assert.throws(() => buildCircularThermoformEdgeConnector(wasm, scope.keep.bind(scope), {
      point: [0,0], normal: [0,0], outerRadiusMm: 4,
    }), /cannot be zero/);
    assert.throws(() => buildCircularThermoformEdgeConnector(wasm, scope.keep.bind(scope), {
      point: [0,0], normal: [0,1], outerRadiusMm: 4, innerRadiusMm: 4,
    }), /smaller/);
  } finally { scope.dispose(); }
});

test('question hook uses a normalised orthogonal frame and retains non-zero tip geometry', async () => {
  const wasm = await runtime();
  const scope = arena();
  try {
    const filled = scope.keep(new wasm.CrossSection([rect(0,0,20,20)], 'NonZero'));
    const a = buildQuestionHookEdgeGeometry(wasm, scope.keep.bind(scope), {
      point: [10,0], normal: [0,-1], tangent: [1,0], innerRadiusMm: 2, bodyWidthMm: 1.2,
      filledSilhouette: filled,
    });
    const b = buildQuestionHookEdgeGeometry(wasm, scope.keep.bind(scope), {
      point: [10,0], normal: [0,-5], tangent: [3,0], innerRadiusMm: 2, bodyWidthMm: 1.2,
      filledSilhouette: filled,
    });
    assert.ok(a.section.area() > 0);
    assert.ok(Math.abs(a.section.area() - b.section.area()) < 1e-6);
    assert.ok(Number.isFinite(a.tipContactAreaMm2));
    assert.throws(() => buildQuestionHookEdgeGeometry(wasm, scope.keep.bind(scope), {
      point: [0,0], normal: [0,0], tangent: [1,0], innerRadiusMm: 2, bodyWidthMm: 1,
      filledSilhouette: filled,
    }), /cannot be zero/);
  } finally { scope.dispose(); }
});

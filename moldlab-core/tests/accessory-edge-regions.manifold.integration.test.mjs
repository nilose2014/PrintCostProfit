import test from 'node:test';
import assert from 'node:assert/strict';
import { loadManifoldRuntime, withWasmArena } from '../src/geometry/manifold-runtime.mjs';
import { analyzeThermoformEdgeRegions } from '../src/hardware/accessory-edge-regions.mjs';

const rectangle = (x0,y0,x1,y1) => [[x0,y0],[x1,y0],[x1,y1],[x0,y1]];
let runtimePromise;
const runtime = () => (runtimePromise ??= loadManifoldRuntime());

 test('real Manifold extracts holes, retains only the large hole and selects the dominant outer-edge colour', async () => {
  const wasm = await runtime();
  withWasmArena((keep) => {
    const filled = keep(new wasm.CrossSection([rectangle(0,0,30,20)], 'NonZero'));
    const holes = keep(new wasm.CrossSection([rectangle(14,6,22,14), rectangle(2,2,4,4)], 'Positive'));
    const redBase = keep(new wasm.CrossSection([rectangle(0,0,8,20)], 'NonZero'));
    const blueBase = keep(new wasm.CrossSection([rectangle(8,0,30,20)], 'NonZero'));
    const red = keep(redBase.subtract(holes));
    const blue = keep(blueBase.subtract(holes));
    const result = analyzeThermoformEdgeRegions(wasm, keep, {
      colorSections: new Map([['red', red], ['blue', blue]]),
      filledSilhouette: filled,
      minHoleMm: 6,
      requestedFrameColor: null,
    });
    assert.ok(result.holes && !result.holes.isEmpty());
    assert.ok(result.largeHoles && !result.largeHoles.isEmpty());
    assert.equal(result.smallHoleCount, 1);
    assert.ok(result.contour && !result.contour.isEmpty());
    assert.equal(result.frameColor, 'blue');
  });
});

test('real Manifold respects a valid manually selected frame colour and skips hole analysis when disabled', async () => {
  const wasm = await runtime();
  withWasmArena((keep) => {
    const filled = keep(new wasm.CrossSection([rectangle(0,0,20,20)], 'NonZero'));
    const red = keep(new wasm.CrossSection([rectangle(0,0,10,20)], 'NonZero'));
    const blue = keep(new wasm.CrossSection([rectangle(10,0,20,20)], 'NonZero'));
    const result = analyzeThermoformEdgeRegions(wasm, keep, {
      colorSections: new Map([['red', red], ['blue', blue]]),
      filledSilhouette: filled,
      requestedFrameColor: 'red',
      analyseHoles: false,
    });
    assert.equal(result.holes, null);
    assert.equal(result.largeHoles, null);
    assert.equal(result.contour, filled);
    assert.equal(result.smallHoleCount, 0);
    assert.equal(result.frameColor, 'red');
  });
});

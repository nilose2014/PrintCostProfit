import test from 'node:test';
import assert from 'node:assert/strict';
import { loadManifoldRuntime, withWasmArena } from '../src/geometry/manifold-runtime.mjs';
import { applyThermoformEdgeAttachmentCuts } from '../src/hardware/accessory-edge-composition.mjs';

const rectangle = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
let runtimePromise;
const runtime = () => (runtimePromise ??= loadManifoldRuntime());

 test('Core unions staple cuts once and applies the correct wall/sheet/frame subtraction', async () => {
  const wasm = await runtime();
  withWasmArena((keep) => {
    const reinforcementWall = keep(new wasm.CrossSection([rectangle(0, 0, 20, 10)], 'NonZero'));
    const wallCuts = [
      keep(new wasm.CrossSection([rectangle(2, 0, 6, 10)], 'NonZero')),
      keep(new wasm.CrossSection([rectangle(10, 0, 14, 10)], 'NonZero')),
    ];
    const red = keep(new wasm.CrossSection([rectangle(0, 0, 10, 10)], 'NonZero'));
    const blue = keep(new wasm.CrossSection([rectangle(10, 0, 20, 10)], 'NonZero'));
    const colorSections = new Map([['red', red], ['blue', blue]]);
    const frameBand = keep(new wasm.CrossSection([rectangle(0, 0, 20, 5)], 'NonZero'));
    const sheetCuts = [keep(new wasm.CrossSection([rectangle(9, 0, 11, 4)], 'NonZero'))];

    const result = applyThermoformEdgeAttachmentCuts(keep, {
      reinforcementWall,
      reinforcementCuts: wallCuts,
      colorSections,
      sheetCuts,
      frameBand,
    });

    assert.ok(result.reinforcementWall);
    assert.ok(Math.abs(result.reinforcementWall.area() - 120) < 0.02);
    assert.equal(result.colorSections, colorSections, 'the host Map identity is preserved for downstream consumers');
    assert.ok(Math.abs(colorSections.get('red').area() - 96) < 0.02);
    assert.ok(Math.abs(colorSections.get('blue').area() - 96) < 0.02);
    assert.ok(result.frameBand);
    assert.ok(Math.abs(result.frameBand.area() - 92) < 0.02);
  });
});

test('Core leaves geometry unchanged when no staple cuts are provided and returns null for an emptied wall', async () => {
  const wasm = await runtime();
  withWasmArena((keep) => {
    const wall = keep(new wasm.CrossSection([rectangle(0, 0, 5, 5)], 'NonZero'));
    const untouchedBand = keep(new wasm.CrossSection([rectangle(0, 0, 5, 2)], 'NonZero'));
    const unchanged = applyThermoformEdgeAttachmentCuts(keep, {
      reinforcementWall: wall,
      colorSections: new Map(),
      frameBand: untouchedBand,
    });
    assert.equal(unchanged.reinforcementWall, wall);
    assert.equal(unchanged.frameBand, untouchedBand);

    const fullCut = keep(new wasm.CrossSection([rectangle(-1, -1, 6, 6)], 'NonZero'));
    const removed = applyThermoformEdgeAttachmentCuts(keep, {
      reinforcementWall: wall,
      reinforcementCuts: [fullCut],
    });
    assert.equal(removed.reinforcementWall, null);
  });
});

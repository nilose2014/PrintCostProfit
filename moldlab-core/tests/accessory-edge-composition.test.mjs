import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { loadManifoldRuntime } from '../src/geometry/manifold-runtime.mjs';
import {
  EDGE_ATTACHMENT_MAX_OUTWARD_OFFSET_MM,
  EDGE_REINFORCEMENT_INSIDE_MM,
  calculateEdgeFrameInsertion,
  clampEdgeAccessoryOutwardOffset,
  normaliseEdgeAccessoryRotation,
  rotateEdgeVector2,
  calculateEdgeRotationClearance,
  isThermoformBoundaryStraight,
  buildThermoformEdgeFrameBox,
  buildThermoformAccessoryEdgeFoot,
  buildRotatedThermoformEdgeFill,
  buildThermoformReinforcementWall,
  subtractThermoformReinforcementCuts,
  applyThermoformEdgeAttachmentCuts,
  buildQuestionHookEdgeGeometry,
  buildCircularThermoformEdgeConnector,
} from '../src/hardware/accessory-edge-composition.mjs';

let runtimePromise;
const runtime = () => (runtimePromise ??= loadManifoldRuntime());
const rectangle = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
function arena() {
  const held = [];
  return {
    keep(value) { if (value && typeof value.delete === 'function') held.push(value); return value; },
    dispose() { for (const value of held.reverse()) { try { value.delete(); } catch { /* WASM cleanup is best effort. */ } } held.length = 0; },
  };
}

// Pure placement rules retain the original PCP behavior.
test('edge placement clamps insertion, outward offset, rotation and rotated clearance', () => {
  assert.equal(calculateEdgeFrameInsertion(0), 2);
  assert.equal(calculateEdgeFrameInsertion(1), 0.8);
  assert.equal(calculateEdgeFrameInsertion(0.2), 0.5);
  assert.equal(calculateEdgeFrameInsertion(8), 2);
  assert.equal(clampEdgeAccessoryOutwardOffset(-2), 0);
  assert.equal(clampEdgeAccessoryOutwardOffset(24), EDGE_ATTACHMENT_MAX_OUTWARD_OFFSET_MM);
  assert.equal(normaliseEdgeAccessoryRotation({ tipo: 'cuello', giro: 15 }, new Set(['cuello']), 20), 15);
  assert.equal(normaliseEdgeAccessoryRotation({ tipo: 'argolla', giro: 15 }, new Set(['cuello']), 20), 0);
  assert.deepEqual(rotateEdgeVector2([1, 0], 90).map((value) => Number(value.toFixed(8))), [0, 1]);
  assert.ok(Math.abs(calculateEdgeRotationClearance(4, 45) - 4) < 1e-10);
});

test('boundary straightness check uses the historical local tangent tolerance', () => {
  const straight = [[-10, 0], [-5, 0], [0, 0], [5, 0], [10, 0]];
  const curved = [[-10, 0], [-5, 0.8], [0, 0], [5, 0.8], [10, 0]];
  assert.equal(isThermoformBoundaryStraight(straight, [0, 0], [1, 0], 6), true);
  assert.equal(isThermoformBoundaryStraight(curved, [0, 0], [1, 0], 6), false);
});

test('Core creates rectangles in the same local edge frame as the legacy helper', async () => {
  const wasm = await runtime();
  const scope = arena();
  try {
    const edge = { p: [10, 0], tg: [1, 0] };
    const box = buildThermoformEdgeFrameBox(wasm, scope.keep.bind(scope), edge, -2, -3, 2, 1);
    assert.ok(Math.abs(box.area() - 16) < 0.02);
    const bounds = box.bounds();
    assert.ok(Math.abs(bounds.min[0] - 8) < 0.02);
    assert.ok(Math.abs(bounds.max[0] - 12) < 0.02);
    assert.ok(Math.abs(bounds.min[1] + 1) < 0.02);
    assert.ok(Math.abs(bounds.max[1] - 3) < 0.02);
  } finally { scope.dispose(); }
});

test('Core accessory foot follows a straight boundary and keeps the historic footprint area', async () => {
  const wasm = await runtime();
  const scope = arena();
  try {
    const filled = scope.keep(new wasm.CrossSection([rectangle(0, 0, 20, 20)], 'NonZero'));
    const edge = { p: [10, 0], tg: [1, 0] };
    const foot = buildThermoformAccessoryEdgeFoot(wasm, scope.keep.bind(scope), {
      edge, filledSilhouette: filled, xMin: -2, xMax: 2, outerY: 4, insertionDepthMm: 2,
    });
    assert.ok(foot && !foot.isEmpty());
    assert.ok(foot.area() > 0);
    assert.ok(foot.area() < 40, 'the attachment foot should only add a local edge patch');
  } finally { scope.dispose(); }
});

test('rotated accessory fill joins the trimmed sheet edge without creating an empty section', async () => {
  const wasm = await runtime();
  const scope = arena();
  try {
    const trimmed = scope.keep(new wasm.CrossSection([rectangle(0, 0, 20, 20)], 'NonZero'));
    const edge = { p: [10, 0], tg: [1, 0] };
    const fill = buildRotatedThermoformEdgeFill(wasm, scope.keep.bind(scope), {
      edge, trimmedInterior: trimmed, halfWidthMm: 4, depthMm: 6,
    });
    assert.ok(fill && !fill.isEmpty());
    assert.ok(fill.area() > 0);
  } finally { scope.dispose(); }
});

test('reinforcement wall preserves the fixed 0.8 mm inward anchoring and grows the rest outward', async () => {
  const wasm = await runtime();
  const scope = arena();
  try {
    const filled = scope.keep(new wasm.CrossSection([rectangle(0, 0, 20, 20)], 'NonZero'));
    const result = buildThermoformReinforcementWall(wasm, scope.keep.bind(scope), {
      filledSilhouette: filled, widthMm: 4, insideMm: EDGE_REINFORCEMENT_INSIDE_MM, includeHoleWalls: false,
    });
    assert.equal(result.insideMm, 0.8);
    assert.ok(Math.abs(result.outsideMm - 3.2) < 1e-10);
    assert.ok(result.wall && !result.wall.isEmpty());
    assert.ok(Math.abs(result.wall.area() - 358.4) < 0.1);
  } finally { scope.dispose(); }
});

test('reinforcement wall adds inner perimeters for classified large holes only when enabled', async () => {
  const wasm = await runtime();
  const scope = arena();
  try {
    const filled = scope.keep(new wasm.CrossSection([rectangle(0, 0, 40, 40)], 'NonZero'));
    const hole = scope.keep(new wasm.CrossSection([rectangle(10, 10, 20, 20)], 'Positive'));
    const outsideOnly = buildThermoformReinforcementWall(wasm, scope.keep.bind(scope), {
      filledSilhouette: filled, widthMm: 3, insideMm: 0.8, largeHoles: hole, includeHoleWalls: false,
    });
    const withHole = buildThermoformReinforcementWall(wasm, scope.keep.bind(scope), {
      filledSilhouette: filled, widthMm: 3, insideMm: 0.8, largeHoles: hole, includeHoleWalls: true,
    });
    assert.ok(withHole.wall.area() > outsideOnly.wall.area());
    const disabled = buildThermoformReinforcementWall(wasm, scope.keep.bind(scope), {
      filledSilhouette: filled, widthMm: 3, insideMm: 0.8, largeHoles: hole, includeHoleWalls: true, enabled: false,
    });
    assert.equal(disabled.wall, null);
    assert.equal(disabled.insideMm, 0.8);
  } finally { scope.dispose(); }
});

test('attachment cuts are applied to the reinforcement wall and empty results become null', async () => {
  const wasm = await runtime();
  const scope = arena();
  try {
    const filled = scope.keep(new wasm.CrossSection([rectangle(0, 0, 20, 20)], 'NonZero'));
    const wall = buildThermoformReinforcementWall(wasm, scope.keep.bind(scope), {
      filledSilhouette: filled, widthMm: 3, insideMm: 0.8, includeHoleWalls: false,
    }).wall;
    const cuts = scope.keep(new wasm.CrossSection([rectangle(-10, -10, 30, 30)], 'NonZero'));
    assert.equal(subtractThermoformReinforcementCuts(scope.keep.bind(scope), wall, cuts), null);
    assert.equal(subtractThermoformReinforcementCuts(scope.keep.bind(scope), null, cuts), null);
  } finally { scope.dispose(); }
});

test('Core builds the hook outline and exposes a geometric tip-contact measurement', async () => {
  const wasm = await runtime();
  const scope = arena();
  try {
    const filled = scope.keep(new wasm.CrossSection([rectangle(0, 0, 20, 20)], 'NonZero'));
    const hook = buildQuestionHookEdgeGeometry(wasm, scope.keep.bind(scope), {
      point: [10, 0], normal: [0, -1], tangent: [1, 0], innerRadiusMm: 2, bodyWidthMm: 1.2,
      reverse: false, rotationDegrees: 0, outwardOffsetMm: 2, filledSilhouette: filled, insertionDepthMm: 2,
    });
    assert.ok(hook.section && !hook.section.isEmpty());
    assert.ok(Number.isFinite(hook.center[0]) && Number.isFinite(hook.center[1]));
    assert.ok(Number.isFinite(hook.tipContactAreaMm2) && hook.tipContactAreaMm2 >= 0);
  } finally { scope.dispose(); }
});

test('Core builds circular edge connectors with the same ring and stem composition', async () => {
  const wasm = await runtime();
  const scope = arena();
  try {
    const connector = buildCircularThermoformEdgeConnector(wasm, scope.keep.bind(scope), {
      point: [0, 0], normal: [0, 1], outerRadiusMm: 4, innerRadiusMm: 2,
      outwardOffsetMm: 1, hollow: true,
    });
    assert.ok(connector.section && !connector.section.isEmpty());
    assert.ok(connector.section.area() > 0);
    assert.deepEqual(connector.center, [0, 5.5]);
    const solid = buildCircularThermoformEdgeConnector(wasm, scope.keep.bind(scope), {
      point: [0, 0], normal: [0, 1], outerRadiusMm: 3, innerRadiusMm: 1,
      hollow: false,
    });
    assert.ok(solid.section.area() > connector.section.area() * 0.4);
  } finally { scope.dispose(); }
});

test('MoldLab Core owns reusable edge geometry and the active workspace does not load the retired motor', async () => {
  const core = await readFile(new URL('../src/hardware/accessory-edge-composition.mjs', import.meta.url), 'utf8');
  const reinforcement = await readFile(new URL('../src/hardware/accessory-edge-reinforcement.mjs', import.meta.url), 'utf8');
  const connectors = await readFile(new URL('../src/hardware/accessory-edge-connectors.mjs', import.meta.url), 'utf8');
  const index = await readFile(new URL('../src/index.mjs', import.meta.url), 'utf8');
  const workspace = await readFile(new URL('../../moldlab-workspace/thermoform-workspace.mjs', import.meta.url), 'utf8');
  assert.match(core, /applyThermoformEdgeAttachmentCuts/);
  assert.match(core, /buildThermoformReinforcementWall/);
  assert.match(core, /buildThermoformAccessoryEdgeFoot/);
  assert.match(core, /buildQuestionHookEdgeGeometry/);
  assert.match(core, /buildCircularThermoformEdgeConnector/);
  assert.match(reinforcement, /export function applyThermoformEdgeAttachmentCuts\(/);
  assert.match(reinforcement, /export function buildThermoformReinforcementWall\(/);
  assert.match(reinforcement, /export function buildThermoformAccessoryEdgeFoot\(/);
  assert.match(connectors, /export function buildQuestionHookEdgeGeometry\(/);
  assert.match(connectors, /export function buildCircularThermoformEdgeConnector\(/);
  for (const name of ['applyThermoformEdgeAttachmentCuts', 'buildThermoformReinforcementWall', 'buildThermoformAccessoryEdgeFoot', 'buildQuestionHookEdgeGeometry', 'buildCircularThermoformEdgeConnector']) {
    assert.ok(index.includes(name), `${name} is part of the public MoldLab Core API`);
  }
  assert.match(workspace, /moldlab-core\/src\/hardware\/accessory-panel-controller/);
  assert.doesNotMatch(`${workspace}\n${core}`, /from ['"].*thermoform-engine/);
  await assert.rejects(readFile(new URL('../../thermoform-engine/termoformado/motor/bordes.js', import.meta.url), 'utf8'), { code: 'ENOENT' });
});

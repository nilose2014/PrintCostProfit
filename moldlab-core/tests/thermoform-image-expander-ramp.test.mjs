import test from 'node:test';
import assert from 'node:assert/strict';
import { loadManifoldRuntime } from '../src/geometry/manifold-runtime.mjs';
import { calculateVertexNormals } from '../src/geometry/mesh-normals.mjs';
import { buildThermoformImageExpanderRamp, thermoformSignedFormedHeight } from '../src/fabrication/thermoform-image-expander-ramp.mjs';

let runtimePromise;
const runtime = () => (runtimePromise ??= loadManifoldRuntime());
const rect = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];

function arena() {
  const handles = [];
  return {
    keep(value) { if (value && typeof value.delete === 'function') handles.push(value); return value; },
    dispose() {
      for (let index = handles.length - 1; index >= 0; index -= 1) {
        try { handles[index].delete(); } catch { /* best effort for test teardown */ }
      }
      handles.length = 0;
    },
  };
}

function extruder(runtime, scope) {
  return (section, z0, z1) => {
    if (!(z1 - z0 > 0.03) || section.isEmpty() || section.area() < 0.01) return null;
    const solid = scope.keep(section.extrude(z1 - z0, 1, 0, [1, 1]).translate([0, 0, z0]));
    if (solid.status() !== 'NoError' || solid.isEmpty()) return null;
    const raw = solid.getMesh();
    const count = raw.vertProperties.length / raw.numProp;
    const vert = new Float32Array(count * 3);
    for (let index = 0; index < count; index += 1) {
      vert[index * 3] = raw.vertProperties[index * raw.numProp];
      vert[index * 3 + 1] = raw.vertProperties[index * raw.numProp + 1];
      vert[index * 3 + 2] = raw.vertProperties[index * raw.numProp + 2];
    }
    const tri = Uint32Array.from(raw.triVerts);
    return { vert, tri, norm: calculateVertexNormals(vert, tri) };
  };
}

async function makeContext() {
  const wasm = await runtime();
  const scope = arena();
  const expanderCore = scope.keep(wasm.CrossSection.ofPolygons([rect(0, 0, 5, 5)], 'EvenOdd'));
  const outline = scope.keep(wasm.CrossSection.ofPolygons([rect(-2, -2, 7, 7)], 'EvenOdd'));
  const expanderBand = scope.keep(outline.subtract(expanderCore));
  return {
    wasm,
    scope,
    context: {
      arena: scope,
      project: { regions: [{ sourceColorIndex: 2 }] },
      sections: [scope.keep(expanderCore.clone())],
      expanderCore,
      expanderBand,
      expanderWidthMm: 2,
    },
  };
}


function previousBridgeRamp({ context, design, baseZ, frameColor, extrudeSection }) {
  const EPS = 1e-6;
  const formedHeight = (sourceColorIndex) => {
    const colour = design.colores?.[sourceColorIndex] || {};
    const formed = Math.max(0, Number.isFinite(Number(colour.formado)) ? Number(colour.formado) : 0);
    return colour.sentido === 'adentro' ? -formed : formed;
  };
  if (!context.expanderBand || !context.expanderCore || !(context.expanderWidthMm > EPS)) return [];
  const { arena, expanderCore, expanderBand, expanderWidthMm: width } = context;
  const innerBoundary = arena.keep(expanderCore.offset(-0.06, 'Round', 2, 32));
  const bodies = [];
  for (let index = 0; index < context.project.regions.length; index += 1) {
    const region = context.project.regions[index];
    const height = formedHeight(region.sourceColorIndex);
    if (!(height > 0.05)) continue;
    const inside = arena.keep(context.sections[index].intersect(expanderCore));
    const edge = arena.keep(inside.subtract(innerBoundary));
    if (edge.isEmpty() || edge.area() < 0.01) continue;
    const steps = Math.max(1, Math.min(16, Math.floor(height / 0.06), Math.ceil(width / 0.3)));
    for (let step = 0; step < steps; step += 1) {
      const d0 = width * step / steps, d1 = width * (step + 1) / steps;
      const a = d0 > EPS ? arena.keep(edge.offset(d0, 'Round', 2, 32)) : edge;
      const b = arena.keep(edge.offset(d1, 'Round', 2, 32));
      const strip = arena.keep(b.subtract(a).intersect(expanderBand));
      const z0 = height * (1 - (step + 1) / steps), z1 = height * (1 - step / steps);
      const mesh = extrudeSection(strip, z0, z1);
      if (mesh) bodies.push({ color: region.sourceColorIndex, malla: mesh, solido: true, accesorio: 'image-expander-ramp', nombre: 'Image protection ramp' });
    }
  }
  const foot = extrudeSection(expanderBand, baseZ, 0);
  if (foot) bodies.push({ color: frameColor, malla: foot, solido: true, accesorio: 'image-expander-foot', nombre: 'Image protection foot' });
  return bodies;
}

function meshBounds(mesh) {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (let index = 0; index < mesh.vert.length; index += 3) {
    for (let axis = 0; axis < 3; axis += 1) {
      min[axis] = Math.min(min[axis], mesh.vert[index + axis]);
      max[axis] = Math.max(max[axis], mesh.vert[index + axis]);
    }
  }
  return { min, max };
}

test('signed formed height preserves positive and inward-negative colour levels', () => {
  assert.equal(thermoformSignedFormedHeight({ colores: [{ formado: 1.25 }] }, 0), 1.25);
  assert.equal(thermoformSignedFormedHeight({ colores: [{ formado: 1.25, sentido: 'adentro' }] }, 0), -1.25);
  assert.equal(thermoformSignedFormedHeight({ colores: [{ formado: -4 }] }, 0), 0);
  assert.equal(thermoformSignedFormedHeight({ colores: [] }, 4), 0);
});

test('builds stepped positive ramp strips and the continuous annular foot with real Manifold', async () => {
  const { wasm, scope, context } = await makeContext();
  try {
    const bodies = buildThermoformImageExpanderRamp({
      context,
      design: { colores: [{}, {}, { formado: 0.6 }] },
      baseZ: -1.4,
      frameColor: 0,
      extrudeSection: extruder(wasm, scope),
    });
    assert.equal(bodies.length, 8, 'seven ramp strips plus one annular foot');
    assert.equal(bodies.filter((body) => body.accesorio === 'image-expander-ramp').length, 7);
    const foot = bodies.find((body) => body.accesorio === 'image-expander-foot');
    assert.ok(foot);
    assert.equal(foot.color, 0);
    assert.equal(foot.nombre, 'Image protection foot');
    for (const body of bodies) {
      assert.equal(body.solido, true);
      assert.ok(body.malla.vert.length > 0);
      assert.ok(body.malla.tri.length > 0);
      assert.equal(body.malla.norm.length, body.malla.vert.length);
    }
    const rampBounds = bodies.filter((body) => body.accesorio === 'image-expander-ramp').map((body) => meshBounds(body.malla));
    assert.ok(Math.abs(Math.max(...rampBounds.map((bounds) => bounds.max[2])) - 0.6) < 1e-5);
    assert.ok(Math.abs(Math.min(...rampBounds.map((bounds) => bounds.min[2]))) < 1e-5);
    assert.ok(Math.abs(meshBounds(foot.malla).min[2] + 1.4) < 1e-5);
    assert.ok(Math.abs(meshBounds(foot.malla).max[2]) < 1e-5);
  } finally {
    scope.dispose();
  }
});

test('inward and too-short reliefs do not create an outward ramp but retain the foot', async () => {
  const { wasm, scope, context } = await makeContext();
  try {
    const inward = buildThermoformImageExpanderRamp({
      context,
      design: { colores: [{}, {}, { formado: 1, sentido: 'adentro' }] },
      baseZ: -1,
      frameColor: 0,
      extrudeSection: extruder(wasm, scope),
    });
    assert.deepEqual(inward.map((body) => body.accesorio), ['image-expander-foot']);
    const shallow = buildThermoformImageExpanderRamp({
      context,
      design: { colores: [{}, {}, { formado: 0.05 }] },
      baseZ: -1,
      frameColor: 0,
      extrudeSection: extruder(wasm, scope),
    });
    assert.deepEqual(shallow.map((body) => body.accesorio), ['image-expander-foot']);
  } finally {
    scope.dispose();
  }
});


test('Core ramp output is byte-for-byte identical to the previous production-bridge algorithm', async () => {
  const current = await makeContext();
  const reference = await makeContext();
  try {
    const currentBodies = buildThermoformImageExpanderRamp({
      context: current.context,
      design: { colores: [{}, {}, { formado: 0.6 }] },
      baseZ: -1.4, frameColor: 0, extrudeSection: extruder(current.wasm, current.scope),
    });
    const previousBodies = previousBridgeRamp({
      context: reference.context,
      design: { colores: [{}, {}, { formado: 0.6 }] },
      baseZ: -1.4, frameColor: 0, extrudeSection: extruder(reference.wasm, reference.scope),
    });
    assert.equal(currentBodies.length, previousBodies.length);
    for (let index = 0; index < currentBodies.length; index += 1) {
      assert.equal(currentBodies[index].color, previousBodies[index].color);
      assert.equal(currentBodies[index].solido, previousBodies[index].solido);
      assert.equal(currentBodies[index].accesorio, previousBodies[index].accesorio);
      assert.equal(currentBodies[index].nombre, previousBodies[index].nombre);
      assert.deepEqual(currentBodies[index].malla.vert, previousBodies[index].malla.vert);
      assert.deepEqual(currentBodies[index].malla.tri, previousBodies[index].malla.tri);
      assert.deepEqual(currentBodies[index].malla.norm, previousBodies[index].malla.norm);
    }
  } finally {
    current.scope.dispose();
    reference.scope.dispose();
  }
});

test('disabled or empty expander context creates no bodies and never calls the host adapter', () => {
  let calls = 0;
  const extrudeSection = () => { calls += 1; return {}; };
  assert.deepEqual(buildThermoformImageExpanderRamp({ context: {}, design: {}, baseZ: -1, frameColor: 0, extrudeSection }), []);
  assert.equal(calls, 0);
});

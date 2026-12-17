import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildFoldableAssemblyGuide,
  createFoldableExplodedTransforms,
  createFoldableAssemblyStepTransforms,
} from '../../src/foldable/foldable-assembly-guide.mjs';
import { loadManifoldRuntime } from '../../src/geometry/manifold-runtime.mjs';
import { FOLDABLE_DEFAULTS } from '../../src/foldable/foldable-options.mjs';
import { buildFoldableAssembly, buildFoldableCompactAssembly, buildFoldableAntennaAssembly } from '../../src/foldable/foldable-geometry.mjs';

const bounds = (x, y, z, size = 10) => ({
  min: [x - size / 2, y - size / 2, z - size / 2],
  max: [x + size / 2, y + size / 2, z + size / 2],
});
const part = (id, name, group, metadata = {}, centre = [0, 0, 0]) => ({
  id, name, group, metadata, bounds: bounds(...centre),
  mesh: { vert: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]), tri: new Uint32Array([0, 1, 2]) },
  color: '#789ABC',
});
const makeAssembly = (model, parts, extraOptions = {}, dimensions = {}) => ({
  model, options: { name: 'Test', model, floors: 1, ...extraOptions }, dimensions, parts,
});

test('Apilado guide covers every exported component exactly once in a physical assembly order', () => {
  const parts = [
    part('base', 'Base integral', 'base'),
    part('central-rod', 'Varilla central', 'mechanism'),
    part('tube-1', 'Tubo 1', 'tube', { floor: 1 }, [0, 0, 25]),
    part('crown-1', 'Corona 1', 'crown', { floor: 1 }, [0, 0, 35]),
    part('tube-lock-pin-1-1', 'Pasador 1', 'tube-lock-pin', { floor: 1 }, [10, 0, 20]),
    part('tube-lock-pin-1-2', 'Pasador 2', 'tube-lock-pin', { floor: 1 }, [-10, 0, 20]),
    part('hinge-anchor-1-1', 'Anclaje 1', 'hinge-anchor', { floor: 1, drawerCentreAngleDeg: 0 }, [20, 0, 30]),
    part('petal-1-1', 'Cajón 1', 'petal', { floor: 1, drawerCentreAngleDeg: 0 }, [25, 0, 30]),
    part('hinge-1-1', 'Pasador bisagra', 'hinge', { floor: 1 }, [22, 1, 30]),
    part('hinge-retainer-1-1', 'Retén bisagra', 'hinge-retainer', { floor: 1 }, [23, 1, 30]),
    part('lid', 'Tapa', 'lid'),
    part('lid-tube-pin-1', 'Pasador tapa', 'lid-retainer'),
    part('handle', 'Asa', 'lid'),
    part('handle-pivot-pin-1', 'Pasador asa', 'lid-retainer'),
    part('lid-closure-cap', 'Cierre', 'lid-retainer'),
  ];
  const guide = buildFoldableAssemblyGuide(makeAssembly('apilado', parts));
  const covered = guide.steps.flatMap((step) => step.partIds);
  assert.equal(guide.schema, 'moldlab.foldable-assembly-guide');
  assert.equal(guide.steps[0].id, 'base');
  assert.equal(guide.steps[1].id, 'central-rod');
  assert.ok(guide.steps.findIndex((step) => step.id === 'tube-stage-1') < guide.steps.findIndex((step) => step.id === 'tube-pins-1'));
  assert.ok(guide.steps.some((step) => step.id === 'drawers-1' && step.partIds.includes('hinge-1-1')));
  assert.ok(guide.steps.some((step) => step.id === 'lid-and-handle' && step.partIds.includes('lid-closure-cap')));
  assert.deepEqual([...covered].sort(), parts.map((item) => item.id).sort());
  assert.equal(new Set(covered).size, parts.length);
});

test('Compacto and Antena guides use the component identifiers emitted by their own builders', () => {
  const compact = makeAssembly('compacto', [
    part('compact-base-fixed-tube', 'Base Compacto', 'base'),
    part('compact-tube-1', 'Tubo Compacto', 'tube', { floor: 1 }, [0, 0, 15]),
    part('compact-lock-pin-1-1', 'Pasador C1', 'tube-lock-pin', { floor: 1 }, [10, 0, 10]),
    part('compact-lock-pin-1-2', 'Pasador C2', 'tube-lock-pin', { floor: 1 }, [-10, 0, 10]),
    part('compact-knob', 'Perilla', 'knob'),
    part('compact-knob-pin', 'Pasador perilla', 'knob-pin'),
  ], {}, { tubeStages: [{}, {}] });
  const antenna = makeAssembly('antena', [
    part('antenna-base-fixed-sleeve', 'Base antena', 'base'),
    part('antenna-tube-1', 'Tubo antena', 'tube', { floor: 1 }, [0, 0, 15]),
    part('antenna-lock-pin-1-1', 'Pasador A1', 'tube-lock-pin', { joint: 1, floor: 1 }, [10, 0, 10]),
    part('antenna-lock-pin-1-2', 'Pasador A2', 'tube-lock-pin', { joint: 1, floor: 1 }, [-10, 0, 10]),
    part('antenna-knob', 'Cabezal', 'knob'),
    part('antenna-knob-pin', 'Pasador cabezal', 'knob-pin'),
  ], {}, { tubeStages: [{}, {}] });
  const compactGuide = buildFoldableAssemblyGuide(compact);
  const antennaGuide = buildFoldableAssemblyGuide(antenna);
  assert.ok(compactGuide.steps.some((step) => step.id === 'top-knob' && step.partIds.includes('compact-knob-pin')));
  assert.ok(antennaGuide.steps.some((step) => step.id === 'pins-1' && step.partIds.includes('antenna-lock-pin-1-1')));
  assert.equal(compactGuide.steps.flatMap((step) => step.partIds).length, compact.parts.length);
  assert.equal(antennaGuide.steps.flatMap((step) => step.partIds).length, antenna.parts.length);
});

test('unknown future components remain visible in a final explicit assembly step', () => {
  const assembly = makeAssembly('apilado', [
    part('base', 'Base', 'base'),
    part('unclassified-new-part', 'Nuevo componente', 'custom'),
  ]);
  const guide = buildFoldableAssemblyGuide(assembly);
  const fallback = guide.steps.at(-1);
  assert.equal(fallback.id, 'other-components');
  assert.deepEqual(fallback.partIds, ['unclassified-new-part']);
});

test('exploded transforms separate real components for display and leave the base at its datum', () => {
  const assembly = makeAssembly('apilado', [
    part('base', 'Base', 'base', {}, [0, 0, 0]),
    part('tube-1', 'Tubo', 'tube', { floor: 1 }, [0, 0, 20]),
    part('petal-1-1', 'Cajón', 'petal', { floor: 1, drawerCentreAngleDeg: 0 }, [20, 0, 25]),
    part('lid', 'Tapa', 'lid', {}, [0, 0, 45]),
  ]);
  const before = assembly.parts.map((item) => [...item.mesh.vert]);
  const transforms = createFoldableExplodedTransforms(assembly);
  assert.equal(transforms.base, undefined);
  assert.ok(transforms['tube-1'].translation[2] > 0);
  assert.ok(transforms['petal-1-1'].translation[0] > 0);
  assert.ok(transforms.lid.translation[2] > transforms['tube-1'].translation[2]);
  assert.deepEqual(assembly.parts.map((item) => [...item.mesh.vert]), before);
  for (const transform of Object.values(transforms)) {
    assert.equal(transform.translation.length, 3);
    assert.ok(transform.translation.every(Number.isFinite));
  }
});

test('assembly animation progressively seats completed components while future parts stay exploded', () => {
  const assembly = makeAssembly('apilado', [
    part('base', 'Base integral', 'base', {}, [0, 0, 0]),
    part('central-rod', 'Varilla central', 'mechanism', {}, [0, 0, 12]),
    part('tube-1', 'Tubo 1', 'tube', { floor: 1 }, [0, 0, 24]),
    part('crown-1', 'Corona 1', 'crown', { floor: 1 }, [0, 0, 34]),
  ]);
  const guide = buildFoldableAssemblyGuide(assembly);
  const first = createFoldableAssemblyStepTransforms(assembly, guide, 0);
  const second = createFoldableAssemblyStepTransforms(assembly, guide, 1);
  const last = createFoldableAssemblyStepTransforms(assembly, guide, guide.steps.length - 1);
  assert.equal(first.base, undefined);
  assert.ok(first['central-rod']);
  assert.equal(second['central-rod'], undefined, 'the current and previous steps are seated at their assembly positions');
  assert.ok(second['tube-1'], 'future stages remain exploded');
  assert.deepEqual(Object.keys(last), [], 'the final step restores the complete assembled geometry');
});

test('invalid assemblies, duplicate IDs and invalid part names fail instead of hiding components', () => {
  assert.throws(() => buildFoldableAssemblyGuide({}), /conjunto plegable/i);
  assert.throws(() => buildFoldableAssemblyGuide(makeAssembly('apilado', [part('base', 'Base', 'base'), part('base', 'Duplicada', 'base')])), /duplicados/i);
  assert.throws(() => buildFoldableAssemblyGuide(makeAssembly('apilado', [{ id: 'base', group: 'base' }])), /sin identificador o nombre/i);
  assert.throws(() => createFoldableExplodedTransforms({ parts: [], options: {} }), /límites geométricos/i);
});


test('all three native MoldLab builders produce complete guides covering their real fabrication parts', async () => {
  const runtime = await loadManifoldRuntime();
  const cases = [
    ['apilado', () => buildFoldableAssembly(FOLDABLE_DEFAULTS, { manifoldRuntime: runtime })],
    ['compacto', () => buildFoldableCompactAssembly({ floors: 3 }, { manifoldRuntime: runtime })],
    ['antena', () => buildFoldableAntennaAssembly({}, { manifoldRuntime: runtime })],
  ];
  for (const [model, build] of cases) {
    const assembly = build();
    const guide = buildFoldableAssemblyGuide(assembly);
    const covered = guide.steps.flatMap((step) => step.partIds);
    assert.equal(guide.model, model);
    assert.equal(covered.length, assembly.parts.length, `${model}: every production component is included`);
    assert.equal(new Set(covered).size, assembly.parts.length, `${model}: no component is assigned twice`);
    assert.deepEqual([...covered].sort(), assembly.parts.map((part) => part.id).sort(), `${model}: component IDs match the geometry builder`);
    const exploded = createFoldableExplodedTransforms(assembly);
    assert.ok(Object.keys(exploded).length >= assembly.parts.length - 1, `${model}: all movable parts receive a display transform`);
  }
});

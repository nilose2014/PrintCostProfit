import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { FOLDABLE_DEFAULTS, resolveFoldableDimensions } from '../../src/foldable/foldable-options.mjs';
import { buildFoldableAssembly } from '../../src/foldable/foldable-geometry.mjs';
import { createFoldableHingeCalibrationKit } from '../../src/foldable/foldable-calibration.mjs';
import { loadManifoldRuntime } from '../../src/geometry/manifold-runtime.mjs';

const runtime = await loadManifoldRuntime();
const missingRuntimeMessage = /Manifold todavía no está inicializado/i;

test('Apilado builder refuses the former preview-only fallback without Manifold', () => {
  assert.throws(() => buildFoldableAssembly(FOLDABLE_DEFAULTS), missingRuntimeMessage);
});

test('hinge calibration refuses to take a production pin from preview-only geometry', () => {
  assert.throws(() => createFoldableHingeCalibrationKit(FOLDABLE_DEFAULTS), missingRuntimeMessage);
});

test('Apilado production assembly uses native grooved sleeves, drilled rod and keyed lid closure', () => {
  const assembly = buildFoldableAssembly({ ...FOLDABLE_DEFAULTS, floors: 2, petalCount: 4 }, { manifoldRuntime: runtime });
  const tube = assembly.parts.find((part) => part.id === 'tube-1');
  const rod = assembly.parts.find((part) => part.id === 'central-rod');
  const closure = assembly.parts.find((part) => part.id === 'lid-closure-cap');
  const base = assembly.parts.find((part) => part.id === 'base');
  assert.ok(tube && rod && closure && base);
  assert.equal(base.metadata.centralRodHeadSeat.booleanCut, true);
  assert.equal(tube.metadata.solidValidation, 'NoError');
  assert.equal(rod.metadata.solidValidation, 'NoError');
  assert.equal(closure.metadata.solidValidation, 'NoError');
  assert.ok(base.metadata.fixedTubeBayonetGroove, 'fixed mast must include the first real L groove');
  assert.ok(tube.metadata.bayonetGroove, 'lower telescopic sleeve must include the next real L groove');
  assert.equal(assembly.parts.some((part) => part.metadata.previewOnly || String(part.metadata.retention || '').includes('preview-fallback')), false);
});


test('custom tall Apilado keeps at least 1.2 mm of lid roof above the highest telescopic sleeve', () => {
  const options = { ...FOLDABLE_DEFAULTS, model: 'stacked', floors: 4, floorHeightMm: 25 };
  const dimensions = resolveFoldableDimensions(options);
  assert.ok(dimensions.lidRoofTopZMm >= dimensions.tubeSections.at(-1).topZMm + 1.2 - 1e-8);
  const assembly = buildFoldableAssembly(options, { manifoldRuntime: runtime });
  const lid = assembly.parts.find((part) => part.id === 'lid');
  assert.ok(lid, 'custom tall Apilado must still produce its native lid');
  assert.equal(lid.metadata.nativeSolidValidation, 'NoError');
});

test('native Manifold initialization warning is registered in all eight application languages', () => {
  const source = readFileSync(new URL('../../../js/traducciones.js', import.meta.url), 'utf8');
  const key = '"El motor geométrico Manifold todavía no está inicializado. Vuelve a abrir Diseños plegables.": [';
  const start = source.indexOf(key);
  assert.ok(start >= 0, 'the runtime warning must use the central translation dictionary');
  const arrayStart = source.indexOf('[', start);
  const end = source.indexOf(']', arrayStart);
  assert.ok(end > arrayStart, 'the runtime warning translation array must be complete');
  const entries = source.slice(arrayStart + 1, end).match(/"(?:\\.|[^"\\])*"/g) || [];
  assert.equal(entries.length, 7, 'the Spanish dictionary key plus seven secondary locales are required');
});

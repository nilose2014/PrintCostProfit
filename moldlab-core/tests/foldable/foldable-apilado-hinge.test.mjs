import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import {
  FOLDABLE_DEFAULTS, normaliseFoldableOptions, validateFoldableOptions,
} from '../../src/foldable/foldable-options.mjs';
import { resolveApiladoHingeDesign } from '../../src/foldable/foldable-apilado-hinge.mjs';
import { buildFoldableAssembly as buildFoldableAssemblyCore, inspectFoldableMesh } from '../../src/foldable/foldable-geometry.mjs';
import { buildFoldableAssemblyWithRuntime as buildFoldableAssembly } from './foldable-test-runtime.mjs';

test('Apilado hinge contract derives the carrier clip and retainer from explicit tolerances', () => {
  const d = resolveApiladoHingeDesign(FOLDABLE_DEFAULTS, { petalHeightMm: 30 });
  assert.equal(d.schema, 'moldlab.apilado-hinge-design');
  assert.equal(d.pinDiameterMm, 4);
  assert.equal(d.boreDiameterMm, 4.4);
  assert.equal(d.clipClearanceMm, 0.16);
  assert.equal(d.retainerInterferenceMm, 0.16);
  assert.ok(d.clipRetentionOverlapMm > 0.2);
  assert.ok(d.retainerBoreDiameterMm < d.pinDiameterMm);
  assert.ok(d.retainerWallMm >= 0.6);
});

test('user fit settings flow through normalisation, the resolver and saved project options', () => {
  const options = normaliseFoldableOptions({
    ...FOLDABLE_DEFAULTS,
    hingeClipClearanceMm: 0.12,
    hingeRetainerInterferenceMm: 0.22,
  });
  const result = validateFoldableOptions(options);
  assert.equal(result.valid, true);
  const design = resolveApiladoHingeDesign(result.options);
  assert.equal(design.clipClearanceMm, 0.12);
  assert.equal(design.retainerInterferenceMm, 0.22);
});

test('hinge fit validation rejects a clip clearance that can lose its carrier retention', () => {
  const result = validateFoldableOptions({
    ...FOLDABLE_DEFAULTS, wallMm: 0.8, hingeClipClearanceMm: 0.3,
  });
  assert.equal(result.valid, false);
  assert.ok(result.errors.some((entry) => entry.field === 'hingeClipClearanceMm'));
});

test('hinge fit validation rejects a retainer interference that closes the bore', () => {
  const result = validateFoldableOptions({
    ...FOLDABLE_DEFAULTS, hingePinDiameterMm: 1.2, hingeRetainerInterferenceMm: 0.8,
  });
  assert.equal(result.valid, false);
  assert.ok(result.errors.some((entry) => entry.field === 'hingeRetainerInterferenceMm'));
});

test('Apilado mesh metadata and manufactured retainer use the same resolved hinge tolerances', () => {
  const assembly = buildFoldableAssembly({
    ...FOLDABLE_DEFAULTS,
    floors: 1,
    petalCount: 4,
    hingeClipClearanceMm: 0.1,
    hingeRetainerInterferenceMm: 0.2,
  });
  const anchor = assembly.parts.find((part) => part.id === 'hinge-anchor-1-1');
  const petal = assembly.parts.find((part) => part.id === 'petal-1-1');
  const pin = assembly.parts.find((part) => part.id === 'hinge-1-1');
  const retainer = assembly.parts.find((part) => part.id === 'hinge-retainer-1-1');
  assert.equal(anchor.metadata.hingeClipClearanceMm, 0.1);
  assert.equal(petal.metadata.hingeRetainerInterferenceMm, 0.2);
  assert.equal(retainer.metadata.pressFitInterferenceMm, 0.2);
  assert.equal(retainer.metadata.retainerBoreDiameterMm, 3.8);
  assert.equal(inspectFoldableMesh(retainer.mesh).closed, true);
  assert.equal(pin.metadata.pinDiameterMm, 4);
});


test('new Apilado hinge controls and validation messages have seven secondary-language translations', () => {
  const here = dirname(fileURLToPath(import.meta.url));
  const dictionarySource = readFileSync(resolve(here, '../../../js/traducciones.js'), 'utf8');
  for (const phrase of [
    'Holgura del clip del soporte de bisagra',
    'Interferencia de la arandela retenedora',
    'La holgura del clip supera el 25 % de la pared disponible y puede perder retención.',
    'La interferencia de la arandela deja un taladro demasiado pequeño para fabricar.',
    'La arandela no conserva un diámetro interior mínimo de 0,6 mm.',
  ]) {
    const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const match = dictionarySource.match(new RegExp(`['"]${escaped}['"]\\s*:\\s*\\[([^\\]]+)\\]`));
    assert.ok(match, `missing translation entry: ${phrase}`);
    assert.equal((match[1].match(/'(?:\\.|[^'])*'|\"(?:\\.|[^\"])*\"/g) || []).length, 7, `expected seven translations: ${phrase}`);
  }
});

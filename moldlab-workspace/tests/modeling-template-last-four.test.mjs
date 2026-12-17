import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = (file) => fs.readFileSync(new URL(file, import.meta.url), 'utf8');
const html = read('../index.html');
const studio = read('../modeling-studio.mjs');
const core = read('../../moldlab-core/src/modeling/modeling-operations.mjs');
const phrases = studio.match(/export const MODELING_STUDIO_PHRASES\s*=\s*\[([\s\S]*?)\n\];/)?.[1] || '';
const translations = read('../../js/traducciones.js');

test('four final modelling templates have dedicated usable presets and visible names', () => {
  for (const phrase of ['Cremallera', 'Bandeja compartimentada con pestañas a presión', 'Bandeja apilable', 'Caja con tapa deslizante']) {
    assert.ok(phrases.includes(`'${phrase}'`), `missing modelling translation phrase ${phrase}`);
  }
  for (const [kind, name] of [
    ['gear-rack', 'Cremallera'],
    ['compartment-box', 'Bandeja compartimentada con pestañas a presión'],
    ['stackable-tray', 'Bandeja apilable'],
    ['lidded-box', 'Caja con tapa deslizante'],
  ]) {
    assert.ok(core.includes(`'${kind}'`), `missing Core geometry ${kind}`);
    assert.ok(studio.includes(`'${kind}': '${name}'`), `missing visible object name for ${kind}`);
  }
  assert.match(studio, /const gearRack = kind === 'gear-rack'/);
  assert.match(studio, /teethField\.hidden = !\(gear \|\| gearRack\)/);
  assert.match(studio, /\['gear', 'gear-rack'\]\.includes\(kind\)/);
  assert.match(studio, /part\.material = material\.clone\(\)/, 'generated assembly meshes must not retain Three.js default white materials');
  assert.match(studio, /mergeClosureTemplateAssembly\(assembly\)/, 'snap-fit and sliding assemblies must be merged as separate printable body/lid solids');
  assert.match(studio, /booleanMeshOperation\(runtime, THREE, meshes, 'union'\)/, 'closure bodies and lids must be real Manifold solids');
  assert.match(html, /id="modeling-template-clearance"/);
  assert.match(studio, /getParametricTemplateDefaults\(kind\)/);
  assert.match(html, /id="modeling-template-wall-label"/);
  assert.match(studio, /Altura de diente \(mm\)/);
  assert.match(html, /(?=[^>]*id="modeling-template-teeth-field")(?=[^>]*\bhidden(?:="")?)[^>]*>/);
});

test('gear-rack height label is translated in all seven secondary languages', () => {
  const entry = translations.match(/"Altura de diente \(mm\)"\s*:\s*\[([^\]]+)\]/);
  assert.ok(entry, 'missing central translation entry for rack tooth height');
  assert.equal([...entry[1].matchAll(/"(?:\\.|[^"\\])*"/g)].length, 7);
  const clearance = translations.match(/"Holgura de cierre \(mm\)"\s*:\s*\[([^\]]+)\]/);
  assert.ok(clearance, 'missing seven-language closure clearance label');
  assert.equal([...clearance[1].matchAll(/"(?:\\.|[^"\\])*"/g)].length, 7);
});

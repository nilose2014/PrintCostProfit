'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..');
const read = p => fs.readFileSync(path.join(root, p), 'utf8');
const facil = read('moldlab-workspace/termoformado/facil/facil.js');
const planner = read('moldlab-core/src/automatic/thermoform-planner.mjs');
const raster = read('moldlab-core/src/automatic/raster-mould.mjs');
const bridge = read('moldlab-core/src/integration/thermoform-vector-bridge.mjs');
const placement = read('moldlab-core/src/hardware/thermoform-accessory-placement.mjs');
const hinge = read('moldlab-core/src/hardware/thermoform-hinge.mjs');
const assembly = read('moldlab-core/src/hardware/thermoform-accessory-assembly.mjs');
const html = read('moldlab-workspace/index.html');
const env = read('moldlab-workspace/termoformado/entorno.js');
const translations = read('js/traducciones.js');

assert.equal(read('VERSION').trim(), '2.0.361');
assert.equal(read('BUILD_ID').trim(), '2.0.361');
assert.match(read('package.json'), /"version"\s*:\s*"2\.0\.361"/);
assert.match(read('moldlab-core/package.json'), /"version"\s*:\s*"2\.128\.0"/);
console.log('OK  PCP/Core version and build are synchronized');

assert.match(facil, /maxColorChannels:\s*4/);
assert.match(facil, /maxColorChannels:\s*\[1,\s*4\]/);
assert.match(facil, /\[1,\s*2,\s*3,\s*4\]\.map/);
assert.match(facil, /reduce|Canales de impresión/);
assert.match(raster, /Math\.min\(4,\s*requestedChannels\)/);
assert.match(raster, /reducePaletteToChannels\(analysis\.palette\s*\?\?\s*\[\],\s*maxColorChannels/);
console.log('OK  palette reduction is bounded to 1–4 output channels');

assert.match(planner, /preferences\.heightMode\s*===\s*'color-steps'\s*\?\s*'color-steps'\s*:\s*'uniform'/);
assert.match(facil, /heightMode:\s*'uniform'/);
assert.match(facil, /value:\s*'uniform',[^\n]*selected:\s*this\.ajustesImagen\.heightMode\s*===\s*'uniform'/);
console.log('OK  uniform elevation is the default; stepped relief is opt-in');

assert.match(placement, /const drawingBorderMm = diseno\.borde\?\.hacia === 'afuera'/, 'outward drawing borders are measured in millimetres');
assert.match(placement, /const manufacturedOutsideOffsetMm = drawingBorderMm \+ frameOuterMm \+ wallOuterMm/, 'accessory placement accounts for the complete manufactured contour');
assert.match(placement, /for \(const offsetMm of \[drawingBorderMm, frameOuterMm, wallOuterMm\]\)/, 'manufactured bands are applied independently in build order');
assert.match(placement, /silhouette\.offset\(offsetMm/);
assert.match(placement, /canonicalizeThermoformBoundaryRing\(outerSource\)/);
assert.match(assembly, /topWithinContour/);
assert.match(hinge, /contourHeightMm[\s\S]*?requestedProfileHeight/);
assert.match(hinge, /profileCompactedForContour/);
console.log('OK  hardware placement uses the external manufactured contour and hinge Z envelope');

const responsive = html.slice(html.indexOf('<style id="pcp-moldlab-responsive-guide-213">'));
assert.ok(responsive.includes('tf-facil-analysis *') && responsive.includes('overflow-wrap:anywhere'));
assert.ok(responsive.includes('tf-facil-auto-plan-head>button'));
assert.ok(responsive.includes('tf-facil-image-mould-downloads .btn'));
assert.ok(responsive.includes('grid-template-columns:repeat(auto-fit,minmax(min(100%,132px),1fr))'));
console.log('OK  narrow inspector, metrics, warnings and downloads use non-overlapping responsive layouts');

for (const phrase of [
  'Canales de impresión',
  'Combina automáticamente los tonos similares para imprimir con menos colores.',
  'Colores originales: {original} · Canales de salida: {channels}.',
  'La bisagra no cabe entre la cama y la altura real del contorno blanco. Reduce el pasador o aumenta la altura estructural del borde.',
]) assert.ok(translations.includes(phrase), `Missing central translation: ${phrase}`);
assert.ok(assembly.includes('La bisagra no cabe entre la cama y la altura real del contorno blanco. Reduce el pasador o aumenta la altura estructural del borde.'), 'hinge warning must use the centrally translated source string');
assert.match(facil, /clase:\s*'tf-facil-analysis-channel-help'/);
assert.doesNotMatch(facil, /\{\s*class\s*:/);
console.log('OK  new control, status and hinge warning are centralized/translatable; UI helper uses clase');
console.log('PASS: PCP 2.0.317 visual/manufacturing regression checks (6 groups).');

const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
const pkg = JSON.parse(read('package.json'));
const lock = JSON.parse(read('package-lock.json'));
const core = JSON.parse(read('moldlab-core/package.json'));
assert.equal(pkg.version, '2.0.361');
assert.equal(lock.version, '2.0.361');
assert.equal(lock.packages[''].version, '2.0.361');
assert.equal(core.version, '2.128.0');
assert.equal(read('VERSION').trim(), '2.0.361');
assert.equal(read('BUILD_ID').trim(), '2.0.361');
const html = read('Print_Cost_Profit.html');
assert.ok(html.includes('v2.0.325'));
const facil = read('moldlab-workspace/termoformado/facil/facil.js');
assert.ok(facil.includes('thermoform-planner.mjs?build=2.0.325'));
for (const phrase of ['_panelPlanAutomaticoImagen','_aplicarPlanAutomaticoImagen','materialEstimate','qualityReport','maxColorChannels']) assert.ok(facil.includes(phrase));
const auto = read('moldlab-core/src/automatic/automatic-thermoform.mjs');
assert.ok(auto.includes("engineVersion: '2.63.0'"));
assert.ok(auto.includes('estimateSolidEquivalentMaterial'));
assert.ok(auto.includes('inspectRasterManufacturingQuality'));
const raster = read('moldlab-core/src/automatic/raster-mould.mjs');
assert.ok(raster.includes('reducePaletteToChannels'));
assert.ok(raster.includes('maxColorChannels'));
const manifest = read('moldlab-core/src/export/browser-3mf.mjs');
assert.ok(manifest.includes('materialEstimate: workflow.materialEstimate'));
assert.ok(manifest.includes('rasterQuality: workflow.qualityReport'));
const translations = read('js/traducciones.js');
const phrases = [
 'Plan automático de fabricación','Propuesta inicial: {colors} colores · {regions} regiones · material {material}.',
 'Aplicar configuración automática','Escala estimada por píxel','Cobertura de imagen','Detalles que requieren revisión',
 'Avisos del plan automático','La altura se asigna según la luminosidad de los colores; no se recupera profundidad real de una imagen plana.',
 'Material del filamento','Ancho de línea / boquilla (mm)','Diámetro del filamento (mm)','Canales disponibles',
 'Equivalente macizo estimado: {volume} cm³ · {grams} g · {length} m de filamento.',
 'Hay {count} advertencias geométricas que requieren revisión.','Aviso automático [{code}] (elementos: {count}).',
 'Revisión necesaria antes de fabricar','Se han agrupado {original} colores de origen en {channels} canales imprimibles. Revisa los colores resultantes.'
];
for (const phrase of phrases) assert.ok(translations.includes(phrase), `Missing translation ${phrase}`);
const block = '/* v2.0.180 — plan de fabricación automático, perfiles de material y estimación de filamento (8 idiomas). */';
assert.ok(translations.includes(block));
for (const phrase of phrases) assert.equal(translations.split(`'${phrase}'`).length - 1, 1, `Duplicate central translation ${phrase}`);
const fallbacks = read('moldlab-workspace/editor/idioma-map.js');
for (const key of ['title','subtitle','apply','pixel-scale','coverage','details-review','warnings','depth-note','warning','material','nozzle-width','filament-diameter','max-channels','material-estimate','quality-review','status-review','channel-merge']) {
 const entry = `FALLBACK['tf.w.auto-plan.${key}']`;
 assert.ok(fallbacks.includes(entry), `Missing fallback ${entry}`);
 assert.equal(fallbacks.split(entry).length - 1, 1, `Duplicate fallback ${entry}`);
}
console.log('PASS: PCP 2.0.325 automatic manufacturing plan, material profiles, solid-equivalent filament estimate, raster quality review, palette-channel reduction, translations and synchronized versions.');

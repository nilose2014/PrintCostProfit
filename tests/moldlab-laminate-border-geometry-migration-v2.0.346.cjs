const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

(async () => {
  const corePath = 'moldlab-core/src/fabrication/laminate-border-geometry.mjs';
  const core = read(corePath);
  for (const name of ['buildThermoformFrameBand', 'splitThermoformFlexibleFrame', 'buildThermoformExpansionGeometry']) {
    assert.match(core, new RegExp(`export function ${name}\\(`));
  }
  assert.doesNotMatch(core, /from ['"].*moldlab-workspace/);
  assert.doesNotMatch(core, /document\\.|window\\.|localStorage/);

  const edges = read('moldlab-workspace/termoformado/motor/bordes.js');
  assert.match(edges, /buildThermoformFrameBand[\s\S]*from ['"].*laminate-border-geometry\.mjs\?build=2\.0\.346['"]/);
  assert.match(edges, /const marco = buildThermoformFrameBand\(/);
  assert.match(edges, /let banda = marco\.band/);
  assert.doesNotMatch(edges, /banda = t\(llena\.subtract\(t\(dib\.offset/);
  assert.doesNotMatch(edges, /banda = t\(llena\.subtract\(t\(llena\.offset/);

  const laminate = read('moldlab-workspace/termoformado/motor/lamina.js');
  assert.match(laminate, /splitThermoformFlexibleFrame[\s\S]*buildThermoformExpansionGeometry/);
  assert.match(laminate, /const marcoFlexible = splitThermoformFlexibleFrame\(/);
  assert.match(laminate, /const geometriaExpansor = diseno\.expansor/);
  assert.doesNotMatch(laminate, /adentro\.offset\(flex, 'Round', 2, 64\)/);
  assert.doesNotMatch(laminate, /anilloExp = t\(dib\.subtract\(dibL\)\)/);

  const pressed = read('moldlab-workspace/termoformado/motor/forma3d.js');
  assert.match(pressed, /buildThermoformExpansionGeometry/);
  assert.match(pressed, /const expansorGeometry = buildThermoformExpansionGeometry\(/);
  assert.doesNotMatch(pressed, /anillo: t\(dib\.subtract\(dibL\)\)/);


  const expansion = read('moldlab-core/src/fabrication/laminate-expansion-design.mjs');
  assert.match(expansion, /export function buildThermoformExpansionDesign\(/);
  assert.match(expansion, /THERMOFORM_EXPANSION_OFFSET_SEGMENTS = 64/);
  assert.doesNotMatch(expansion, /from ['"].*moldlab-workspace/);
  const expansionAdapter = read('moldlab-workspace/termoformado/motor/expansor.js');
  assert.match(expansionAdapter, /buildThermoformExpansionDesign[\s\S]*from ['"].*laminate-expansion-design\.mjs\?build=2\.0\.346['"]/);
  assert.doesNotMatch(expansionAdapter, /new wasm\.CrossSection|\.offset\(|\.subtract\(/);

  const index = read('moldlab-core/src/index.mjs');
  assert.match(index, /buildThermoformFrameBand[\s\S]*splitThermoformFlexibleFrame[\s\S]*buildThermoformExpansionGeometry[\s\S]*laminate-border-geometry\.mjs\?build=2\.0\.350/);

  const pkg = JSON.parse(read('package.json'));
  assert.equal(pkg.version, '2.0.361');
  assert.ok(pkg.scripts['test:moldlab-laminate-border-geometry']);
  const corePkg = JSON.parse(read('moldlab-core/package.json'));
  assert.equal(corePkg.version, '2.128.0');

  const coreModule = await import('../moldlab-core/src/fabrication/laminate-border-geometry.mjs?build=2.0.350');
  const expansionModule = await import('../moldlab-core/src/fabrication/laminate-expansion-design.mjs?build=2.0.350');
  assert.equal(typeof expansionModule.buildThermoformExpansionDesign, 'function');
  assert.equal(expansionModule.THERMOFORM_EXPANSION_OFFSET_SEGMENTS, 64);
  const expansionRuntimeAdapter = await import('../moldlab-workspace/termoformado/motor/expansor.js?build=2.0.350');
  const { loadManifoldRuntime } = await import('../moldlab-core/src/geometry/manifold-runtime.mjs');
  const wasm = await loadManifoldRuntime();
  const rectangle = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
  const sampleDesign = {
    dibujo: [rectangle(0, 0, 10, 10)],
    borde: { ancho: 2, hacia: 'afuera' },
    regiones: [{ poligonos: [rectangle(-2, -2, 12, 12)] }],
  };
  const adapted = expansionRuntimeAdapter.conExpansor(wasm, sampleDesign, 2, 10);
  assert.equal(adapted.aviso, null);
  assert.equal(adapted.diseno.expansor.ancho, 2);
  assert.equal(adapted.diseno.expansor.color, 0);
  const unsupported = expansionRuntimeAdapter.conExpansor(wasm, { ...sampleDesign, borde: { ancho: 2, hacia: 'adentro' } }, 2, 10);
  assert.equal(unsupported.aviso, 'expansor-sin-borde');

  for (const name of ['buildThermoformFrameBand', 'splitThermoformFlexibleFrame', 'buildThermoformExpansionGeometry']) {
    assert.equal(typeof coreModule[name], 'function');
  }

  console.log('PASS PCP 2.0.346: frame band, flexible strip, expansion ring and expansion-design offsets/colour booleans are Core-owned; PCP keeps thin host adapters.');
})().catch((error) => { console.error(error); process.exitCode = 1; });

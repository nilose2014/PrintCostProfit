const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
(async () => {
  const source = read('moldlab-workspace/termoformado/motor/lamina.js');
  const modulePath = "../../../moldlab-core/src/fabrication/laminate-field.mjs?build=2.0.346";
  assert.ok(source.includes(modulePath), 'legacy laminate orchestrator must import Core-owned field operations');
  assert.match(source, /polygonBounds as caja/);
  assert.match(source, /rasterizeEvenOddGrid as rasterizar/);
  assert.match(source, /createThermoformHeightField/);
  assert.match(source, /measureHeightFieldSlope/);
  assert.match(source, /findUnreachedHeightRegions/);
  assert.match(source, /findHeightFieldPeaks as cimas/);
  assert.match(source, /export function rasterizar\([^)]*\) \{ rasterizarCore\([^;]+; \}/, 'legacy rasterizer must be a thin Core adapter');
  assert.doesNotMatch(source, /const filas = Array\.from\(\{ length: ny \}/, 'legacy motor must not retain the polygon scan-conversion algorithm');
  assert.doesNotMatch(source, /function desenfoqueCaja\(/);
  assert.doesNotMatch(source, /function encoger\(/);
  assert.doesNotMatch(source, /function dilatarBola\(/);
  assert.doesNotMatch(source, /function cimas\(/);
  assert.match(source, /buildClosedHeightFieldMesh/);
  assert.match(source, /dilateHeightFieldBall/);
  const core = read('moldlab-core/src/fabrication/laminate-field.mjs');
  for (const name of ['polygonBounds', 'rasterizeEvenOddGrid', 'createThermoformHeightField', 'measureHeightFieldSlope', 'findUnreachedHeightRegions', 'findHeightFieldPeaks']) {
    assert.match(core, new RegExp(`export function ${name}\\(`));
  }
  const index = read('moldlab-core/src/index.mjs');
  assert.match(index, /createThermoformHeightField[\s\S]*from ['"]\.\/fabrication\/laminate-field\.mjs\?build=2\.0\.350['"]/);
  const pkg = JSON.parse(read('package.json'));
  assert.equal(pkg.version, '2.0.361');
  const corePkg = JSON.parse(read('moldlab-core/package.json'));
  assert.equal(corePkg.version, '2.128.0');
  const legacy = await import('../moldlab-workspace/termoformado/motor/lamina.js?migration=2.0.346');
  const grid = { nx: 4, ny: 4, x0: 0, y0: 0, paso: 1 };
  const marks = new Int16Array(16).fill(-1);
  assert.equal(legacy.rasterizar([[[0, 0], [3, 0], [3, 3], [0, 3]]], grid, marks, 7), undefined,
    'the legacy adapter preserves its historical undefined return contract');
  assert.ok(marks.includes(7), 'the legacy rasterizer adapter delegates to Core and mutates the caller buffer');
  const solid = legacy.solidoDeAlturas(new Float32Array(16), grid, -2, true);
  assert.equal(solid.vert.length, (16 + 12 + 1) * 3);
  assert.ok(solid.tri.every((index) => index < solid.vert.length / 3));
  console.log('PASS PCP 2.0.346: laminate grid, relief analysis and vent peak geometry are Core-owned; PCP keeps only the compatibility orchestration and Manifold host adapter.');
})().catch((error) => { console.error(error); process.exitCode = 1; });

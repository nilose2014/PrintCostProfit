const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const foldableRoot = path.join(root, 'moldlab-core/src/foldable');
const sourceFiles = fs.readdirSync(foldableRoot)
  .filter((name) => name.endsWith('.mjs'))
  .map((name) => path.join(foldableRoot, name));
assert.ok(sourceFiles.length >= 15, 'the native Foldable Core source set must be present');

const legacyModuleNames = [
  'calculo.js', 'campos.js', 'centro-avisos.js', 'centro-base.js',
  'centro-corona.js', 'centro-encaje.js', 'centro-impresion.js',
  'centro-medidas.js', 'centro-petalo.js', 'centro-pruebas.js',
  'centro-tapa.js', 'centro-tubos.js', 'centro.js', 'entorno.js',
  'guardar.js', 'prototipo-tapa.js', 'tamanos.js', 'visor.js',
];
const runtimeSources = sourceFiles.map((file) => ({
  file: path.relative(root, file),
  source: fs.readFileSync(file, 'utf8'),
}));
for (const { file, source } of runtimeSources) {
  assert.doesNotMatch(source, /from\s+['"][^'"]*(?:\.\.\/plegable|retired-external-app)/i, `${file}: no legacy source imports`);
  for (const moduleName of legacyModuleNames) {
    assert.ok(!source.includes(moduleName), `${file}: must not refer to reference module ${moduleName}`);
  }
  assert.doesNotMatch(source, /TUBO_POR_PISOS|tuboAuto\s*\(|paredAuto\s*\(|medidasInvertido\s*\(|piezasInvertido\s*\(/i, `${file}: no copied implementation entry points`);
}

const options = fs.readFileSync(path.join(foldableRoot, 'foldable-options.mjs'), 'utf8');
assert.match(options, /export function resolveFoldableTubeSizing\(/);
assert.match(options, /moldlab-continuous-load-envelope-v1/);
assert.match(options, /stageLoadCorrection/);
assert.doesNotMatch(options, /TUBO_POR_PISOS|tuboAuto|paredAuto/);

const architectures = fs.readFileSync(path.join(foldableRoot, 'foldable-model-architectures.mjs'), 'utf8');
assert.match(architectures, /anchorInnerRadiusMm\s*\+\s*index\s*\*\s*radialPitchMm/);
assert.match(architectures, /anchorOuterRadiusMm\s*-\s*index\s*\*\s*radialPitchMm/);
assert.doesNotMatch(architectures, /radialSections\[index\s*[+-]\s*1\]/, 'all telescope stages must resolve from the shared radial datum');

const kinematics = fs.readFileSync(path.join(foldableRoot, 'foldable-kinematics.mjs'), 'utf8');
assert.match(kinematics, /function solveSerialStageStroke\(/);
assert.match(kinematics, /intervalStartMm/);
assert.match(kinematics, /function solveSequentialLockRotation\(/);
assert.doesNotMatch(kinematics, /remainingTravel|remainingLock/);

const geometry = fs.readFileSync(path.join(foldableRoot, 'foldable-geometry.mjs'), 'utf8');
assert.doesNotMatch(geometry, /datosGajo|angulosPisos|medidasInvertido|centro-tubos\.js|centro-medidas\.js/i);
assert.match(geometry, /buildFoldableAssembly/);
assert.match(geometry, /Manifold/);

const foldableTestsRoot = path.join(root, 'moldlab-core/tests/foldable');
const previousParityTest = path.join(foldableTestsRoot, 'foldable-native-original-parity.test.mjs');
assert.equal(fs.existsSync(previousParityTest), false, 'source-parity fixture must not be used as the specification');
const manufacturingContract = path.join(foldableTestsRoot, 'foldable-native-manufacturing-contract.test.mjs');
assert.equal(fs.existsSync(manufacturingContract), true, 'mechanical contracts replace source-datum parity checks');

console.log(`PASS Foldable source-independence audit: ${runtimeSources.length} native modules, continuous sizing, fixed-datum tower equations, interval-based kinematics and manufacturing-contract tests.`);

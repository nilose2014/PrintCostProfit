const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const exists = (file) => fs.existsSync(path.join(root, file));

(async () => {
  const version = read('VERSION').trim();
  const buildId = read('BUILD_ID').trim();
  const pkg = JSON.parse(read('package.json'));
  const lock = JSON.parse(read('package-lock.json'));
  const corePkg = JSON.parse(read('moldlab-core/package.json'));
  const expectedCore = corePkg.version;
  assert.match(version, /^\d+\.\d+\.\d+$/);
  assert.equal(buildId, version);
  assert.equal(pkg.version, version);
  assert.equal(lock.version, version);
  assert.equal(lock.packages[''].version, version);
  assert.equal(corePkg.version, expectedCore);
  assert.equal(lock.packages['moldlab-core'].version, expectedCore);
  assert.equal(pkg.license, 'GPL-3.0-only');
  assert.equal(corePkg.license, 'GPL-3.0-only');

  const licenseRoot = fs.readFileSync(path.join(root, 'LICENSE'));
  const licenseCore = fs.readFileSync(path.join(root, 'moldlab-core/LICENSE'));
  assert.equal(crypto.createHash('sha256').update(licenseRoot).digest('hex'), crypto.createHash('sha256').update(licenseCore).digest('hex'));

  const html = read('Print_Cost_Profit.html');
  const cacheMatch = html.match(/app-33-monitor-refresh-animation-v[^\"]+\.css\?b=([^\"]+)/);
  assert.ok(cacheMatch, 'The Monitor stylesheet must have an explicit cache key.');
  const cacheKey = cacheMatch[1];
  const css = `css/app-33-monitor-refresh-animation-v${version}.css`;
  assert.ok(exists(css), 'The current Monitor refresh stylesheet must exist.');
  assert.ok(html.includes(`id=\"pcpHeaderVersion\">v${version}</`));
  assert.ok(html.includes(`${css}?b=${cacheKey}`), 'HTML must load the current Monitor stylesheet with the current cache key.');
  assert.ok(read('desktop/electron/main.cjs').includes(`PUBLIC_VERSION = '${version}'`));
  assert.ok(read('moldlab-workspace/index.html').includes(`PCP ${version}`));
  assert.ok(read('moldlab-workspace/workspace.mjs').includes(`PCP ${version}`));
  assert.ok(read('moldlab-core/src/export/browser-3mf.mjs').includes(`MOLDLAB_CORE_PACKAGE_VERSION = '${expectedCore}'`));
  assert.ok(exists('js/traducciones.js'));

  const required = [
    'build/installer.nsh',
    `tests/installer-nsis-resource-v${version}.cjs`,
    'moldlab-core/src/validation/mesh-buffer-analysis.mjs',
    'moldlab-core/src/domain/project-region-validation.mjs',
    'moldlab-core/src/automatic/preview-integrity.mjs',
    'moldlab-core/tests/mesh-buffer-analysis.test.mjs',
    'moldlab-core/tests/preview-integrity.test.mjs',
    'tests/thermoform-geometry-migration-v2.0.595.cjs',
    'tests/moldlab-mesh-accessory-migration-v2.0.595.cjs',
    'tests/thermoform-moldlab-release-v2.0.597.cjs',
    'tests/release-package-audit-v2.0.597.cjs',
    'tests/accessory-edge-refactor-v2.0.595.cjs',
    'tests/accessory-edge-regions-refactor-v2.0.595.cjs',
    'tests/accessory-edge-cuts-refactor-v2.0.595.cjs',
    'moldlab-core/src/hardware/accessory-edge-geometry.mjs',
    'moldlab-core/src/hardware/accessory-edge-frame.mjs',
    'moldlab-core/src/hardware/accessory-edge-reinforcement.mjs',
    'moldlab-core/src/hardware/accessory-edge-connectors.mjs',
    'moldlab-core/src/hardware/accessory-edge-solids-primitives.mjs',
    'moldlab-core/src/hardware/accessory-edge-solid-ring.mjs',
    'moldlab-core/src/hardware/accessory-edge-solid-fixed-joint.mjs',
    'moldlab-core/src/hardware/accessory-edge-solid-projecting-joint.mjs',
    'moldlab-core/src/hardware/accessory-edge-solid-thread-tower.mjs',
    'moldlab-core/src/hardware/accessory-edge-solid-dispatch.mjs',
        'moldlab-core/src/hardware/accessory-edge-regions.mjs',
    'moldlab-core/src/hardware/accessory-edge-composition.mjs',
    'moldlab-core/src/workflow/thermoform-project-serialization.mjs',
    'moldlab-core/tests/accessory-edge-geometry-robustness.test.mjs',
    'moldlab-core/tests/accessory-edge-frame.test.mjs',
    'moldlab-core/tests/accessory-edge-connectors.test.mjs',
    'moldlab-core/tests/accessory-edge-regions.manifold.integration.test.mjs',
    'moldlab-core/tests/thermoform-project-serialization-hardening.test.mjs',
    'tests/accessory-edge-refactor-v2.0.594.cjs',
    'tests/accessory-edge-regions-refactor-v2.0.594.cjs',
    'tests/accessory-edge-cuts-refactor-v2.0.594.cjs',
    'moldlab-core/tests/accessory-edge-solid-families.test.mjs',
    'tests/moldlab-mesh-accessory-migration-v2.0.594.cjs',
    'tests/thermoform-geometry-migration-v2.0.594.cjs',
    'tests/thermoform-moldlab-release-v2.0.594.cjs',
  ];
  for (const file of required) assert.ok(exists(file), `Missing expected migrated file: ${file}`);

  const edgeGeometry = read('moldlab-core/src/hardware/accessory-edge-geometry.mjs');
  assert.doesNotMatch(edgeGeometry, /viewer\/accessory-placement|moldlab-workspace/);
  const regions = read('moldlab-core/src/hardware/accessory-edge-regions.mjs');
  assert.match(regions, /export function analyzeThermoformEdgeRegions\(/);
  const reinforcement = read('moldlab-core/src/hardware/accessory-edge-reinforcement.mjs');
  assert.match(reinforcement, /export function applyThermoformEdgeAttachmentCuts\(/);
  const serialization = read('moldlab-core/src/workflow/thermoform-project-serialization.mjs');
  assert.match(serialization, /MAX_SERIALIZED_PIXEL_ITEMS\s*=\s*100_000_000/);
  assert.match(serialization, /createNumericTypedArray/);
  assert.doesNotMatch(serialization, /moldlab-workspace|window\.|document\./);

  const index = read('moldlab-core/src/index.mjs');
  for (const token of ['mesh-buffer-analysis.mjs', 'project-region-validation.mjs', 'preview-integrity.mjs'].map((name) => `${name}?build=${version}`)) assert.ok(index.includes(token), `Core index missing new manufacturing-assurance export: ${token}`);
  assert.ok(pkg.scripts['test:mesh-manufacturing-assurance']?.includes('mesh-buffer-analysis.test.mjs'));
  assert.ok(pkg.scripts['test:release-package-audit']?.includes(path.basename(__filename)));
  for (const token of [
    `accessory-edge-geometry.mjs?build=${version}`,
    `accessory-edge-composition.mjs?build=${version}`,
    `accessory-edge-regions.mjs?build=${version}`,
    `accessory-edge-solids.mjs?build=${version}`,
  ]) assert.ok(index.includes(token), `Core index missing versioned export: ${token}`);

  const geometryUrl = `${pathToFileURL(path.join(root, 'moldlab-core/src/hardware/accessory-edge-geometry.mjs')).href}?build=${version}`;
  const regionsUrl = `${pathToFileURL(path.join(root, 'moldlab-core/src/hardware/accessory-edge-regions.mjs')).href}?build=${version}`;
  const reinforcementUrl = `${pathToFileURL(path.join(root, 'moldlab-core/src/hardware/accessory-edge-reinforcement.mjs')).href}?build=${version}`;
  const [geometry, regionApi, reinforcementApi] = await Promise.all([import(geometryUrl), import(regionsUrl), import(reinforcementUrl)]);
  for (const name of ['areaAnillo', 'normalizarAnilloBorde', 'puntoDentroAnillo', 'puntoInteriorAnillo']) assert.equal(typeof geometry[name], 'function');
  assert.equal(typeof regionApi.analyzeThermoformEdgeRegions, 'function');
  assert.equal(typeof reinforcementApi.applyThermoformEdgeAttachmentCuts, 'function');

  const solidFacade = read('moldlab-core/src/hardware/accessory-edge-solids.mjs');
  for (const [file, symbol] of [
    ['accessory-edge-solid-ring.mjs', 'argollaRedonda'],
    ['accessory-edge-solid-fixed-joint.mjs', 'grapaU'],
    ['accessory-edge-solid-projecting-joint.mjs', 'pinzaSaliente'],
    ['accessory-edge-solid-thread-tower.mjs', 'torreRosca'],
    ['accessory-edge-solid-dispatch.mjs', 'solidosDeAccesorio'],
  ]) {
    assert.ok(solidFacade.includes(`${file}?build=${version}`));
    assert.match(read(`moldlab-core/src/hardware/${file}`), new RegExp(`export function ${symbol}\\b`));
  }
  const solidsUrl = `${pathToFileURL(path.join(root, 'moldlab-core/src/hardware/accessory-edge-solids.mjs')).href}?build=${version}`;
  const solids = await import(solidsUrl);
  for (const name of ['argollaRedonda', 'cejaGrapa', 'grapaU', 'pestanaSaliente', 'pinzaSaliente', 'torreRosca', 'solidosDeAccesorio']) {
    assert.equal(typeof solids[name], 'function');
  }

  for (const [script, expected] of [
    ['test:moldlab-accessory-edge-geometry', 'accessory-edge-refactor-v2.0.597.cjs'],
    ['test:moldlab-accessory-edge-regions', 'accessory-edge-regions-refactor-v2.0.597.cjs'],
    ['test:moldlab-accessory-edge-cuts', 'accessory-edge-cuts-refactor-v2.0.597.cjs'],
  ]) assert.ok(pkg.scripts[script]?.includes(expected), `Script ${script} must run ${expected}`);

  assert.ok(pkg.scripts['test:installer-nsis-resource']?.includes('installer-nsis-resource-v'));
  console.log(`PASS PCP ${version} / MoldLab Core ${expectedCore}: versions, cache resources, GPL licence parity, new mesh/project/preview validation APIs, public Core exports and migration tests are synchronised.`);
})().catch((error) => { console.error(error); process.exitCode = 1; });

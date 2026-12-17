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
  assert.ok(read('moldlab-workspace/workspace.mjs').includes(`?build=${version}`), 'The MoldLab workspace must load its Core modules with the current build cache key.');
  assert.ok(read('moldlab-core/src/export/browser-3mf.mjs').includes(`MOLDLAB_CORE_PACKAGE_VERSION = '${expectedCore}'`));
  assert.ok(read('moldlab-core/pcp-bridge.mjs').includes(`PCP_MOLDLAB_CORE_VERSION = '${expectedCore}'`));
  assert.ok(read('moldlab-core/pcp-bridge.mjs').includes(`PCP_MOLDLAB_INTEGRATION_VERSION = '${version}'`));
  assert.ok(exists('js/traducciones.js'));
  const rootResources = pkg.build.extraResources.find((entry) => entry.from === '.' && entry.to === 'pcp-app');
  const coreResources = pkg.build.extraResources.find((entry) => entry.from === 'moldlab-core' && entry.to === 'pcp-app/moldlab-core');
  assert.ok(rootResources?.filter.includes('licenses/**/*'));
  assert.ok(rootResources?.filter.includes('js/**/*'), 'Electron resources must include the Bambu job association script.');
  assert.ok(rootResources?.filter.includes('THIRD_PARTY_NOTICES.md'));
  assert.ok(rootResources?.filter.includes('CHANGELOG.md'), 'The application changelog must be copied next to Print_Cost_Profit.html.');
  assert.ok(coreResources?.filter.includes('licenses/**/*'), 'MoldLab Core third-party licence files must be shipped');
  for (const file of [
    'licenses/manifold-3d-LICENSE.txt', 'licenses/DEJAVU-FONT-LICENSE.txt',
    'licenses/NotoSansArabic-OFL-1.1.txt', 'licenses/NotoSansSC-OFL-1.1.txt',
    'moldlab-core/licenses/OPENTYPE-MIT-LICENSE.txt',
    'moldlab-core/licenses/TINY-INFLATE-MIT-LICENSE.txt',
    'moldlab-core/licenses/CODEPOINTAT-MIT-LICENSE.txt',
    'tests/packaged-third-party-licenses-v2.0.664.cjs',
    'tests/installed-third-party-licenses-v2.0.664.cjs',
  ]) assert.ok(exists(file), `Required release/licence file missing: ${file}`);

  const buildSuffix = version.replace(/\D/g, '');
  assert.match(html, new RegExp('js/printer-cameras-v2\\.0\\.20\\.js\\?b=\\d{8}-' + buildSuffix));
  assert.match(html, new RegExp('js/bambu-job-association\\.js\\?b=\\d{8}-' + buildSuffix), 'The Bambu job association module must use the current build cache key.');
  assert.ok(exists('js/bambu-job-association.js'), 'The Bambu job association module must exist in the package source.');
  assert.ok(JSON.parse(read('package.json')).build.files.includes('desktop/electron/bambu-camera-client.cjs'));
  assert.match(read('desktop/electron/preload.cjs'), /bambuFrame:ip=>ipcRenderer.invoke\('pcp-camera:bambu-frame',ip\)/);
  assert.equal(pkg.dependencies.three, '0.180.0');
  assert.equal(lock.packages[''].dependencies.three, '0.180.0');
  assert.equal(lock.packages['node_modules/three'].version, '0.180.0');
  assert.equal(lock.packages['node_modules/three'].license, 'MIT');
  assert.match(lock.packages['node_modules/three'].integrity, /^sha512-/);
  const threeRuntime = pkg.build.extraResources.find((entry) => entry.from === 'build/three-runtime/three' && entry.to === 'pcp-app/node_modules/three');
  assert.ok(threeRuntime, 'The full Three.js runtime must be copied from its physical staging directory.');
  assert.ok(!rootResources.filter.includes('node_modules/three/**/*'), 'The package must not rely on traversing the shared node_modules junction.');
  assert.ok(pkg.build.files.includes('desktop/electron/moldlab-assets-server.cjs'));
  assert.ok(exists('scripts/prepare-three-runtime-resource.cjs'));
  assert.ok(exists('tests/three-runtime-resource-v2.0.650.test.cjs'));
  assert.match(html, new RegExp(`desktop-api\\.js\\?b=\\d{8}-${buildSuffix}`));
  assert.doesNotMatch(html, /\?b=20261209-555/);
  assert.match(read('moldlab-workspace/index.html'), /"three": "\/node_modules\/three\/build\/three\.module\.js"/);
  assert.match(read('moldlab-workspace/index.html'), /"three\/addons\/": "\/node_modules\/three\/examples\/jsm\/"/);

  const required = [
    'build/installer.nsh',
    `BAMBU_A1_SETUP_${version}.md`,
    'tests/bambu-active-print-association-v2.0.655.test.cjs',
    'tests/bambu-no-modal-gcode-guidance-v2.0.655.cjs',
    'tests/bambu-automatic-gcode-v2.0.655.cjs',
    'desktop/electron/bambu-ftps-client.cjs',
    'desktop/electron/bambu-gcode-metadata.cjs',
    'desktop/electron/tests/bambu-ftps-gcode.test.cjs',
    `RELEASE_AUDIT_${version}.md`,
    `MOLDLAB_I18N_AUDIT_${version}.md`,
    'moldlab-core/tests/source-independence-config-contracts.test.mjs',
    'moldlab-workspace/translation-matching.mjs',
    'tests/moldlab-i18n-completeness-v2.0.655.test.mjs',
    'tests/monitor-u1-spool-index-null-guard-v2.0.655.test.cjs',
    'tests/monitor-live-filament-i18n-v2.0.610.test.cjs',
    read('COMPILAR_RAPIDO_WINDOWS.ps1').match(/tests\\installer-nsis-resource-v[0-9.]+\.cjs/)?.[0]?.replaceAll('\\', '/') || 'tests/installer-nsis-resource-v2.0.664.cjs',
    'moldlab-core/src/editor/palette-base-cache.mjs',
    'moldlab-core/src/color/rgb-distance.mjs', 'moldlab-core/tests/rgb-distance.test.mjs',
    'moldlab-core/src/fabrication/priority-zone-partitioner.mjs',
    'moldlab-core/src/editor/raster-distance-transform.mjs',
    'moldlab-core/src/editor/raster-region-merger.mjs',
    'moldlab-core/src/editor/palette-list-ui.mjs',
    'moldlab-core/src/editor/font-resource-loader.mjs',
    'moldlab-core/tests/font-resource-loader.test.mjs',
    'tests/inherited-ui-reimplementation-v2.0.633.cjs',
    'moldlab-core/tests/palette-list-ui-reimplementation.test.mjs',
    'tests/palette-list-ui-reimplementation-v2.0.633.cjs',
    'moldlab-core/tests/raster-region-merger.test.mjs',
    'moldlab-core/tests/raster-distance-transform.test.mjs',
    'moldlab-core/tests/image-analysis-distance-regression.test.mjs',
    'tests/independent-algorithm-reimplementation-v2.0.633.cjs',
    'moldlab-core/tests/priority-zone-partitioner.test.mjs',
    'tests/print-zone-priority-migration-v2.0.633.cjs', 'moldlab-core/src/editor/palette-history-frame.mjs',
    'moldlab-core/src/editor/palette-project-snapshot.mjs',
    'moldlab-core/src/editor/design-product-presets.mjs',
    'moldlab-core/tests/design-product-presets.test.mjs',
    `RELEASE_AUDIT_${version}.md`,
    `MOLDLAB_I18N_AUDIT_${version}.md`,
    'moldlab-core/tests/palette-history-frame.test.mjs',
    'moldlab-core/tests/palette-project-snapshot.test.mjs',
    'moldlab-core/tests/palette-color-identity.test.mjs',
    'moldlab-core/src/editor/svg-analysis-request.mjs',
    'moldlab-core/src/viewer/tooling-station-frame.mjs',
    'moldlab-core/tests/palette-base-cache.test.mjs',
    'moldlab-core/tests/svg-analysis-request.test.mjs',
    'moldlab-core/tests/tooling-station-frame.test.mjs',
    'moldlab-core/src/validation/mesh-buffer-analysis.mjs',
    'moldlab-core/src/domain/project-region-validation.mjs',
    'moldlab-core/src/automatic/preview-integrity.mjs',
    'moldlab-core/tests/mesh-buffer-analysis.test.mjs',
    'moldlab-core/tests/preview-integrity.test.mjs',
    'desktop/electron/bambu-lan-client.cjs',
    'desktop/electron/bambu-camera-client.cjs', 'desktop/electron/tests/bambu-camera-client.test.cjs',
    'js/printer-cameras-v2.0.20.js', 'tests/bambu-camera-integration-v2.0.664.cjs',
    'tests/bambu-a1-integration-v2.0.664.cjs',
    'tests/desktop-runtime-assets-v2.0.664.cjs',
    'tests/windows-build-version-sync-v2.0.664.cjs',
    'desktop/electron/tests/bambu-lan-client.test.cjs',
    'tests/bambu-lan-client-v2.0.610.test.cjs',
    'js/monitor-bambu-a1.js',
    'tests/bambu-a1-integration-v2.0.610.cjs',
    'tests/bambu-a1-integration-v2.0.633.cjs',
    'tests/windows-build-version-sync-v2.0.664.cjs',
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

  assert.match(read('moldlab-core/src/editor/color-palette-controller.mjs'), /readPaletteBase/);
  assert.doesNotMatch(read('moldlab-core/src/editor/color-palette-controller.mjs'), /_juntarSin|source\.bases instanceof Map/);
  assert.match(read('moldlab-core/src/viewer/thermoform-viewer.mjs'), /measureToolingStationFrame/);
  assert.match(read('moldlab-core/src/editor/color-palette-controller.mjs'), /requestSvgAnalysis/);
  assert.ok(pkg.scripts['test:tooling-station-frame']);
  assert.ok(pkg.scripts['test:svg-analysis-request']);

  const index = read('moldlab-core/src/index.mjs');
  assert.match(index, /nombreColor, identificadorColor/);
  assert.ok(pkg.scripts['test:palette-color-identity']?.includes('palette-color-identity.test.mjs'));
  assert.ok(pkg.scripts['test:rgb-distance']?.includes('rgb-distance.test.mjs'));
  assert.ok(pkg.scripts['test:print-zone-priority-reimplementation']?.includes('priority-zone-partitioner.test.mjs'));
  assert.ok(pkg.scripts['test:laminate-fabrication-reimplementation']?.includes('test:inherited-algorithm-reimplementation'));
  assert.ok(pkg.scripts['test:palette-reimplementation']?.includes('raster-region-merger.test.mjs'));
  assert.ok(pkg.scripts['test:palette-reimplementation']?.includes('palette-list-ui-reimplementation.test.mjs'));
  assert.ok(pkg.scripts['test:moldlab-palette-feedback']?.includes('palette-list-ui-reimplementation.test.mjs'));
  assert.ok(read('moldlab-core/src/editor/color-palette-controller.mjs').includes(`palette-list-ui.mjs?build=${version}`));
  assert.match(read('moldlab-core/src/editor/palette-list-ui.mjs'), /function materialize\(/);
  assert.match(read('moldlab-core/src/editor/design-editor-controller.mjs'), /loadDesignFontResource/);
  assert.ok(pkg.scripts['test:moldlab-design-editor']?.includes('font-resource-loader.test.mjs'));
  assert.ok(pkg.scripts['test:moldlab-design-editor']?.includes('inherited-ui-reimplementation-v2.0.642.cjs'));
  assert.match(read('moldlab-core/src/fabrication/native-print-zones.mjs'), /partitionByPriorityCuts/);
  assert.match(read('moldlab-core/src/editor/palette-raster.mjs'), /distanceToOutside/);
  assert.match(read('moldlab-core/src/editor/palette-image.mjs'), /mergeSmallRasterRegions/);
  assert.doesNotMatch(read('moldlab-core/src/editor/palette-image.mjs'), /for \(let pass = 0; pass < 2; pass\+\+\)/);
  assert.ok(pkg.scripts['test:inherited-algorithm-reimplementation']?.includes('raster-region-merger.test.mjs'));
  assert.ok(pkg.scripts['test:inherited-algorithm-reimplementation']?.includes('raster-distance-transform.test.mjs'));
  assert.match(read('moldlab-core/src/fabrication/print-zones.mjs'), /partitionByPriorityCuts/);
  assert.ok(exists('moldlab-core/tests/palette-color-identity.test.mjs'));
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
  const bambuIntegrationContract = pkg.scripts['test:bambu-a1-integration']?.match(/tests\/bambu-a1-integration-v[0-9.]+\.cjs/)?.[0];
  assert.ok(bambuIntegrationContract && exists(bambuIntegrationContract), 'Bambu A1 script must run an existing integration contract');
  assert.ok(pkg.scripts['test:bambu-a1-integration']?.includes('bambu-active-print-association-v2.0.655.test.cjs'));
  assert.ok(pkg.scripts['test:bambu-active-print-association']?.includes('bambu-active-print-association-v2.0.655.test.cjs'));
  assert.ok(pkg.scripts['test:bambu-no-modal-guidance']?.includes('bambu-no-modal-gcode-guidance-v2.0.655.cjs'));
  assert.ok(pkg.scripts['test:bambu-ftps-gcode']?.includes('bambu-ftps-gcode.test.cjs'));
  assert.match(read('desktop/electron/main.cjs'), /downloadActiveBambuGcode/);
  assert.match(read('desktop/electron/bambu-ftps-client.cjs'), /async function downloadActiveBambuGcode/);
  assert.match(read('js/monitor-u1-interfaz.js'), /activeGcodePath=String\(v\.file_path\|\|p\.filename\|\|''\)/, 'The U1 monitor must prefer Moonraker virtual_sdcard.file_path and retain the filename fallback.');
  assert.match(read('js/monitor-u1-interfaz.js'), /u1LoadPrinterGcode\(activeGcodePath/);
  assert.doesNotMatch(read('js/monitor-u1-interfaz.js'), /u1OpenBambuGcodeImport|u1TryAttachBambuImportedGcode/);
  assert.ok(pkg.scripts['test:monitor-live-filament-i18n']?.includes('monitor-live-filament-i18n-v2.0.610.test.cjs'));
  assert.ok(pkg.scripts['test:monitor-cfs-assignment']?.includes('monitor-live-filament-i18n-v2.0.610.test.cjs'));
  assert.doesNotMatch(read('js/monitor-u1-interfaz.js').match(/function u1RenderLiveFilaments\(channels\)\{[\s\S]*?\n async function poll/)?.[0] || '', /remainLabel=.*\btr\s*\(/);
  assert.ok(pkg.build.files.includes('desktop/electron/bambu-lan-client.cjs'));
  console.log(`PASS PCP ${version} / MoldLab Core ${expectedCore}: versions, cache resources, GPL licence parity, new mesh/project/preview validation APIs, public Core exports and migration tests are synchronised.`);
})().catch((error) => { console.error(error); process.exitCode = 1; });


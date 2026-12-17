'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const pkg = JSON.parse(read('package.json'));
const lock = JSON.parse(read('package-lock.json'));
const version = pkg.version;
const core = JSON.parse(read('moldlab-core/package.json'));
const html = read('Print_Cost_Profit.html');
const main = read('desktop/electron/main.cjs');
const workspaceHtml = read('moldlab-workspace/index.html');
const workspace = read('moldlab-workspace/workspace.mjs');
const thermoform = read('moldlab-workspace/thermoform-workspace.mjs');
const ps = read('COMPILAR_RAPIDO_WINDOWS.ps1');
const fullPs = read('VALIDAR_VERSION_COMPLETA_WINDOWS.ps1');

assert.match(version, /^\d+\.\d+\.\d+$/);
assert.equal(lock.version, version, 'package-lock root version must match package.json');
assert.equal(lock.packages[''].version, version, 'package-lock package entry must match package.json');
assert.deepEqual(lock.packages[''].scripts, pkg.scripts, 'package-lock scripts must match package.json so build commands cannot retain stale test paths');
assert.equal(read('VERSION').trim(), version, 'VERSION must match package.json');
assert.equal(read('BUILD_ID').trim(), version, 'BUILD_ID must match package.json');
assert.ok(main.includes(`const PUBLIC_VERSION = '${version}'`), 'Electron must advertise the package version');
assert.ok(html.includes(`id="pcpHeaderVersion">v${version}</small>`), 'topbar must advertise the package version');
assert.ok(html.includes(`id="pcpInstalledVersion">${version}</strong>`), 'settings must advertise the package version');
assert.ok(html.includes(`Versión</span> ${version}</footer>`), 'footer must advertise the package version');
assert.ok(html.includes(`index.html?pcpEmbed=1&build=${version}`), 'PCP host must load the same MoldLab cache key');
const buildSuffix = version.split('.').at(-1);
assert.match(html, new RegExp(`desktop-api\\.js\\?b=\\d{8}-${buildSuffix}`), 'desktop-api.js must use the current build cache key');
assert.match(html, new RegExp(`storage-client\\.js\\?b=\\d{8}-${buildSuffix}`), 'storage-client.js must use the current build cache key');
assert.doesNotMatch(html, /\?b=20261209-555/, 'No main-page script or stylesheet may retain the stale 2.0.555 cache key');
assert.doesNotMatch(html, /\?b=20261213-634/, 'No main-page resource may retain the previous release cache key');
assert.ok(workspaceHtml.includes(`workspace.mjs?build=${version}`), 'workspace entry must use the current build key');
assert.ok(workspace.includes(`PCP ${version}`), 'Workspace footer must advertise the package version');
assert.ok(thermoform.includes(`?build=${version}`), 'thermoform modules must use the current build key');
assert.match(ps, /ConvertFrom-Json/, 'quick-build version must be read from package.json');
assert.match(ps, /PRINT COST & PROFIT \$PcpVersion - COMPILACION RAPIDA WINDOWS x64/, 'quick-build banner must display the package version dynamically');
assert.match(ps, /INSTALADOR WINDOWS \$PcpVersion GENERADO/, 'installer success banner must display the package version dynamically');
assert.match(fullPs, /PRINT COST & PROFIT \$PcpVersion - VALIDACION COMPLETA WINDOWS/, 'full validation banner must display the package version dynamically');
const scriptPath = (command) => command?.match(/([A-Za-z0-9_./-]+\.cjs)/)?.[1];
const desktopAssetTest = scriptPath(pkg.scripts['test:desktop-runtime-assets']);
const bambuIntegrationTest = pkg.scripts['test:bambu-a1-integration']?.match(/tests\/bambu-a1-integration-v[0-9.]+\.cjs/)?.[0];
assert.ok(desktopAssetTest && fs.existsSync(path.join(root, desktopAssetTest)), 'Desktop runtime asset contract must point to an existing test');
assert.ok(bambuIntegrationTest && fs.existsSync(path.join(root, bambuIntegrationTest)), 'Bambu A1 integration contract must point to an existing test');
assert.ok(ps.includes(bambuIntegrationTest.replaceAll('/', '\\')), 'Quick build must run the same Bambu A1 integration contract as package.json');
assert.ok(pkg.scripts['test:monitor-u1-spool-index-null-guard'], 'Monitor must expose the null-slot/index regression test');
assert.match(ps, /test:monitor-u1-spool-index-null-guard/, 'quick build must exercise the Monitor spool-index regression test');
assert.match(fullPs, /test:monitor-u1-spool-index-null-guard/, 'full validation must exercise the Monitor spool-index regression test');
assert.ok(pkg.scripts['test:monitor-unpriced-spool-expense'], 'Monitor must expose the manual personal-expense regression test');
assert.match(ps, /test:monitor-unpriced-spool-expense/, 'quick build must exercise manual personal expenses with unpriced spools');
assert.match(fullPs, /test:monitor-unpriced-spool-expense/, 'full validation must exercise manual personal expenses with unpriced spools');
assert.ok(pkg.scripts['test:bambu-ftps-gcode'], 'Bambu must expose the selective FTPS G-code regression suite');
assert.match(ps, /test:bambu-ftps-gcode/, 'quick build must validate selective Bambu FTPS G-code reading');
assert.match(ps, /test:bambu-camera/, 'quick build must exercise the current Bambu camera transport tests');
assert.match(fullPs, /test:bambu-camera/, 'full validation must exercise the current Bambu camera transport tests');
assert.match(ps, /& \$npm run test:monitor-background-printer-event-identity\r?\nif \(\$LASTEXITCODE -ne 0\)/, 'quick build must stop if background printer identity tests fail');
assert.match(fullPs, /& \$npm run test:monitor-background-printer-event-identity\r?\nif \(\$LASTEXITCODE -ne 0\)/, 'full validation must stop if background printer identity tests fail');
assert.match(ps, /& \$npm run test:printer-speech-completion\r?\nif \(\$LASTEXITCODE -ne 0\)/, 'quick build must stop if printer speech tests fail');
assert.match(fullPs, /& \$npm run test:printer-speech-completion\r?\nif \(\$LASTEXITCODE -ne 0\)/, 'full validation must stop if printer speech tests fail');
assert.equal(lock.packages['moldlab-core'].version, core.version, 'MoldLab Core lock version must match its package manifest');
assert.ok(pkg.scripts['test:moldlab-foldable'], 'foldable migration regression script must be defined');
assert.match(ps, /test:moldlab-foldable/, 'quick Windows build must validate the foldable migration');
assert.match(fullPs, /test:moldlab-foldable/, 'full Windows validation must validate the foldable migration');

// Catch stale test paths before PowerShell invokes npm test scripts.
const refs = new Set();
for (const command of Object.values(pkg.scripts || {})) {
  for (const match of command.matchAll(/(?:[A-Za-z0-9_.-]+\/)*(?:moldlab-core\/tests|moldlab-workspace\/tests|tests)\/[A-Za-z0-9_./-]+\.c?m?js/g)) {
    refs.add(match[0]);
  }
}
const missing = [...refs].filter((file) => !fs.existsSync(path.join(root, file)));
assert.deepEqual(missing, [], `package.json references missing test files: ${missing.join(', ')}`);
for (const scriptPath of ['COMPILAR_RAPIDO_WINDOWS.ps1', 'VALIDAR_VERSION_COMPLETA_WINDOWS.ps1']) {
  const scriptText = fs.readFileSync(path.join(root, scriptPath), 'utf8');
  const nsisTest = scriptText.match(/tests\\installer-nsis-resource-v[0-9.]+\.cjs/)?.[0]?.replaceAll('\\', '/');
  assert.ok(nsisTest && fs.existsSync(path.join(root, nsisTest)), `${scriptPath} must run an existing NSIS resource test`);
}


const packagedLicenseTest = ps.match(/tests\\packaged-third-party-licenses-v([0-9.]+)\.cjs/)?.[0]?.replaceAll('\\', '/');
const installedLicenseTest = ps.match(/tests\\installed-third-party-licenses-v([0-9.]+)\.cjs/)?.[0]?.replaceAll('\\', '/');
assert.ok(packagedLicenseTest && fs.existsSync(path.join(root, packagedLicenseTest)), 'Quick build must run an existing packaged-license test');
assert.ok(installedLicenseTest && fs.existsSync(path.join(root, installedLicenseTest)), 'Quick build must run an existing installed-license test');
assert.match(fs.readFileSync(path.join(root, 'scripts/check-build-dependencies.cjs'), 'utf8'), /threeLicense/, 'Build dependency preflight must check the Three.js licence source');
assert.ok(/packaged-third-party-licenses-v[0-9.]+\.cjs/.test(ps));
assert.ok(/packaged-third-party-licenses-v[0-9.]+\.cjs/.test(fullPs));
assert.ok(/installed-third-party-licenses-v[0-9.]+\.cjs/.test(ps));

const productionRoots = ['moldlab-core/src', 'moldlab-workspace', 'js', 'desktop'];
const staleCacheKeys = [];
for (const rootPath of productionRoots) {
  const absoluteRoot = path.join(root, rootPath);
  if (!fs.existsSync(absoluteRoot)) continue;
  const walk = (directory) => {
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      const absolute = path.join(directory, entry.name);
      if (entry.isDirectory()) walk(absolute);
      else if (/\.(?:mjs|js|cjs|html)$/.test(entry.name)) {
        const content = fs.readFileSync(absolute, 'utf8');
        for (const match of content.matchAll(/\?build=(2\.0\.\d+)/g)) {
          if (match[1] !== version) staleCacheKeys.push(`${path.relative(root, absolute)}: ${match[1]}`);
        }
      }
    }
  };
  walk(absoluteRoot);
}
assert.deepEqual(staleCacheKeys, [], `Stale runtime cache keys found: ${staleCacheKeys.join(', ')}`);

assert.match(ps, /prepare-three-runtime-resource\.cjs/);
assert.match(fullPs, /prepare-three-runtime-resource\.cjs/);
assert.ok(read('package.json').includes('build/three-runtime/three'), 'Package must copy physical staged Three.js resources.');
console.log(`PASS PCP ${version}: package, lock, Electron, main-page cache keys, iframe, Workspace, PowerShell build resources and ${refs.size} test paths are synchronized.`);

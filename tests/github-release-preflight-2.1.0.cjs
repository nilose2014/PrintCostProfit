const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const exists = (file) => fs.existsSync(path.join(root, file));
const pkg = JSON.parse(read('package.json'));
const lock = JSON.parse(read('package-lock.json'));
const core = JSON.parse(read('moldlab-core/package.json'));
const version = '2.1.0';

assert.equal(pkg.version, version);
assert.equal(lock.version, version);
assert.equal(lock.packages[''].version, version);
assert.equal(core.version, version);
assert.equal(lock.packages['moldlab-core'].version, version);
assert.equal(read('VERSION').trim(), version);
assert.equal(read('BUILD_ID').trim(), version);
assert.equal(pkg.license, 'GPL-3.0-only');
assert.equal(core.license, 'GPL-3.0-only');
assert.deepEqual(lock.packages[''].scripts, pkg.scripts, 'package-lock root scripts must match package.json');
assert.deepEqual(lock.scripts, pkg.scripts, 'package-lock script metadata must match package.json');
assert.ok(pkg.scripts['dist:win'] && pkg.scripts['dist:linux']);
assert.match(pkg.scripts['dist:win'], /electron-builder --win nsis/);
assert.match(pkg.scripts['dist:linux'], /electron-builder --linux AppImage deb tar\.gz --x64/);

const readmes = [
  'README.md', 'README_AR.md', 'README_DE.md', 'README_DESKTOP_EN.md', 'README_EN.md',
  'README_ES.md', 'README_ESCRITORIO.md', 'README_FR.md', 'README_IT.md', 'README_PL.md',
  'README_ZH.md', 'README_ZH_CN.md',
];
for (const file of readmes) {
  const body = read(file);
  assert.ok(body.includes(version), `${file} must document version ${version}`);
  assert.ok(body.includes('github.com/nilose2014/PrintCostProfit/releases'), `${file} must direct downloads to GitHub Releases`);
  assert.doesNotMatch(body, /github\.com\/nilose2014\/PrintCostProfit\/releases\/(?:download|tag)\//, `${file} must not contain stale direct asset or tag URLs`);
  for (const match of body.matchAll(/!\[[^\]]*\]\(([^)]+)\)/g)) {
    const source = match[1];
    if (/^(?:https?:|data:|#)/i.test(source)) continue;
    assert.ok(exists(path.posix.normalize(path.posix.join(path.posix.dirname(file), source))), `${file} has missing image ${source}`);
  }
}

for (const file of [
  'LICENSE', 'THIRD_PARTY_NOTICES.md', 'CHANGELOG.md', 'GITHUB_RELEASE_2.1.0.md',
  'RELEASE_AUDIT_2.1.0.md', 'MOLDLAB_I18N_AUDIT_2.1.0.md', 'BAMBU_A1_SETUP_2.1.0.md',
  'MONITOR_GCODE_PATHS_2.1.0.md', '.gitignore', '.gitattributes',
  'documentacion/documentacion-es.html', 'documentacion/documentacion-en.html',
  'moldlab-core/README_ENGINE.md', 'moldlab-core/pcp-bridge.mjs',
  'moldlab-core/src/export/browser-3mf.mjs', 'moldlab-workspace/index.html',
]) assert.ok(exists(file), `Required GitHub source/release file missing: ${file}`);

const testScripts = Object.values(pkg.scripts).join('\n');
const paths = new Set(testScripts.match(/(?:tests|moldlab-core\/tests|moldlab-workspace\/tests|desktop\/electron\/tests)\/[A-Za-z0-9_./-]+/g) || []);
for (const file of paths) assert.ok(exists(file), `package.json references missing test file: ${file}`);

const screenshots = fs.readdirSync(path.join(root, 'docs/screenshots')).filter((name) => /\.(png|jpe?g|webp)$/i.test(name));
assert.ok(screenshots.length >= 30, 'The release must include the supplied application screenshots.');
const release = read('GITHUB_RELEASE_2.1.0.md');
assert.ok(release.includes('Windows') && release.includes('Linux') && release.includes(version));
console.log(`PASS GitHub release preflight: PCP/MoldLab ${version}, ${readmes.length} README files, ${screenshots.length} screenshots, Windows/Linux build targets, GPL notices and ${paths.size} active test references.`);

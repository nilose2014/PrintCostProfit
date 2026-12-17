// Run each test file in a fresh Node process to prevent WASM/Manifold state accumulation.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const testsDir = __dirname;
const projectRoot = path.resolve(testsDir, '../..');
const includeAdvanced = process.argv.includes('--all');
const productionFile = 'thermoform-production-bridge.integration.test.mjs';
const automaticFile = 'automatic-thermoform.integration.test.mjs';
const limitArg = process.argv.find((argument) => argument.startsWith('--limit='));
const fromArg = process.argv.find((argument) => argument.startsWith('--from='));
const requestedLimit = limitArg ? Number(limitArg.slice('--limit='.length)) : Infinity;
const requestedFrom = fromArg ? Number(fromArg.slice('--from='.length)) : 0;

function run(label, args, timeout = 180000) {
  console.log(`\n[MoldLab] ${label}`);
  const result = spawnSync(process.execPath, args, {
    cwd: projectRoot,
    encoding: 'utf8',
    timeout,
    maxBuffer: 16 * 1024 * 1024,
  });
  if (result.stdout) process.stdout.write(result.stdout);
  if (result.stderr) process.stderr.write(result.stderr);
  if (result.error) throw result.error;
  if (result.status !== 0) {
    if (result.signal) console.error(`[MoldLab] ${label} terminated by ${result.signal}`);
    process.exit(result.status ?? 1);
  }
}

const allFiles = fs.readdirSync(testsDir)
  .filter((name) => name.endsWith('.test.mjs') && name !== productionFile && name !== automaticFile)
  .sort();
const files = Number.isFinite(requestedLimit)
  ? allFiles.slice(requestedFrom, requestedFrom + Math.max(0, requestedLimit))
  : allFiles.slice(requestedFrom);
for (let index = 0; index < files.length; index += 1) {
  const name = files[index];
  run(`suite principal ${requestedFrom + index + 1}/${allFiles.length}: ${name}`,
    ['--test', '--test-concurrency=1', path.join(testsDir, name)], 180000);
}

if (Number.isFinite(requestedLimit)) {
  console.log(`\nPASS: ${files.length} selected principal test files completed.`);
  process.exit(0);
}

const automaticPatterns = [
  'raster project bounds scan|automatic mesh-margin setting|automatic raster workflow creates preview-ready|automatic image moulds do not|automatic raster keeps Base separated|automatic contour is a true|96-region four-colour raster builds 97|automatic workflow honours configured depth|automatic raster project reduces|automatic raster palette never|automatic workflow honours a selected pull axis|automatic workflow rebuilds self-touching|automatic raster image unions overlapping|four-colour raster fuses|raster workflow passes all configured hardware',
  '96-region raster with threaded neck and hinge',
  'the actual Conector roscado add action builds both connector halves without forcing a hinge|hinge knuckles are present on front and rear faces while the threaded neck stays at the tip|native Bambu laminate export carries the exact clone zone recipe, a normal contour profile and single-nozzle AMS mapping|incremental hardware refresh reuses the already-built formed solids and rebuilds only accessory preview meshes|deferred hardware preview includes front fittings, loose pins and rear hardware for live interaction|deferred hardware preview survives final tooling completion with accessory meshes on both faces|automatic tooling resolves pin flange and base dependencies without widening the user mould margin',
];
for (let index = 0; index < automaticPatterns.length; index += 1) {
  run(`automatic thermoform isolated batch ${index + 1}/${automaticPatterns.length}`,
    ['--test', '--test-concurrency=1', `--test-name-pattern=${automaticPatterns[index]}`, path.join(testsDir, automaticFile)], 240000);
}
console.log(`\nPASS: ${files.length} principal test files and ${automaticPatterns.length} isolated automatic-thermoform batches completed.`);
if (includeAdvanced) {
  const advancedDir = path.join(testsDir, 'advanced');
  const advanced = fs.readdirSync(advancedDir).filter((name) => name.endsWith('.test.mjs')).sort();
  for (let index = 0; index < advanced.length; index += 1) {
    run(`suite avanzada ${index + 1}/${advanced.length}: ${advanced[index]}`,
      ['--test', '--test-concurrency=1', path.join(advancedDir, advanced[index])], 180000);
  }
  console.log(`PASS: ${advanced.length} advanced test files completed.`);
}

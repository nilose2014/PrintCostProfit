'use strict';
const { spawnSync } = require('node:child_process');
const path = require('node:path');
const testsDir = __dirname;
const file = path.join(testsDir, 'thermoform-production-bridge.integration.test.mjs');
const groups = [
  'professional pressed-part route|professional printed-sheet route|native MoldLab height field|native rear pressed part|two-sided vector project|inward relief remains native',
  'image expansion and the former grid|guided automatic mode|self-crossing raster hole|overlapping raster holes|outward border is included',
  'curved raster outside border|inward uniform border|still rejects real region overflow|real MoldLab raster editor outside border',
  'automatic grid option builds native',
  'native grid tooling cuts clearance-aware female seats',
  'native height-field tooling honours all four',
  'native grid tooling generates matching rear',
  'native flat and rounded rear grids cut real negative seats',
  'native grid reports when its automatic sampling',
];
for (let index = 0; index < groups.length; index += 1) {
  process.stdout.write(`\n[Production bridge] Grupo ${index + 1}/${groups.length}\n`);
  const result = spawnSync(process.execPath, ['--test', `--test-name-pattern=${groups[index]}`, file], {
    cwd: path.resolve(testsDir, '../..'), stdio: 'inherit',
  });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}
console.log('\nPASS: los 21 escenarios de producción MoldLab se ejecutaron en grupos aislados.');

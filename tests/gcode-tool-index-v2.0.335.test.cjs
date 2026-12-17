// PCP 2.0.335 — Creality single-nozzle CFS: logical Tn is not a physical extruder.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { extractUsedGcodeTools, parseGcodeFilamentMap } = require('../desktop/electron/gcode-tool-index.cjs');
const mainSource = fs.readFileSync(require.resolve('../desktop/electron/main.cjs'), 'utf8');

test('filament_map repetido mantiene un único extrusor físico para todos los materiales Creality', () => {
  const header = [
    '; filament_map = 1,1,1,1,1,1,1',
    '; single_extruder_multi_material = 1'
  ].join('\n');
  const result = parseGcodeFilamentMap(header, 7);
  assert.deepEqual(result.extruders, [1,1,1,1,1,1,1]);
  assert.equal(result.hasExplicitMap, true);
  assert.equal(result.singleExtruderMultiMaterial, true);
});

test('varios índices lógicos pueden compartir extrusor físico y otros usar otro cabezal', () => {
  const result = parseGcodeFilamentMap('; filament_map = 1,2,2,3', 4);
  assert.deepEqual(result.extruders, [1,2,2,3]);
  assert.equal(result.singleExtruderMultiMaterial, false);
});

test('single_extruder_multi_material fuerza extrusor 1 aunque falte filament_map', () => {
  const result = parseGcodeFilamentMap('; single_extruder_multi_material = 1', 5);
  assert.deepEqual(result.extruders, [1,1,1,1,1]);
});

test('T0/T1/T2/T4 se conservan como herramientas lógicas separadas de filament_map', () => {
  const source = [
    '; filament_map = 1,1,1,1,1,1,1',
    '; single_extruder_multi_material = 1',
    'T1', 'T2', 'T0', 'T4'
  ].join('\n');
  assert.deepEqual([...extractUsedGcodeTools(source)].sort((a,b)=>a-b), [0,1,2,4]);
  assert.deepEqual(parseGcodeFilamentMap(source, 7).extruders, [1,1,1,1,1,1,1]);
  assert.match(mainSource, /parseGcodeFilamentMap\(text,grams\.length\)/);
  assert.match(mainSource, /extruder:filamentExtruderMap\.extruders\[i\]/);
});

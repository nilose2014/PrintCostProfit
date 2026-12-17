import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  resolveThermoformHingePlacementEnvelope as coreResolve,
  cutThermoformStructuralSeatsFromContext,
} from '../src/hardware/thermoform-structural-seats.mjs?build=2.0.664';
import { resolveThermoformHingePlacementEnvelope as bridgeResolve } from '../src/integration/thermoform-production-bridge.mjs?build=2.0.664';

const here = path.dirname(fileURLToPath(import.meta.url));
const bridgeSource = fs.readFileSync(path.resolve(here, '../src/integration/thermoform-production-bridge.mjs'), 'utf8');
const coreSource = fs.readFileSync(path.resolve(here, '../src/hardware/thermoform-structural-seats.mjs'), 'utf8');

test('structural hinge envelope is Core-owned and bridge re-export remains compatible', () => {
  const design = { opciones: { grosor: 1.2, pared: { alto: 0.8 } } };
  const context = { wallBand: {}, frameBand: {}, designBorderBand: {} };
  const fromCore = coreResolve(context, design, 1.2, { mode: 'printed-sheet', bedPlaneZ: 0 });
  const fromBridge = bridgeResolve(context, design, 1.2, { mode: 'printed-sheet', bedPlaneZ: 0 });
  assert.deepEqual(fromBridge, fromCore);
  assert.equal(fromCore.mode, 'printed-sheet');
  assert.ok(fromCore.contourHeightMm > 0);
});

test('structural seat boolean dimensions and operations live in MoldLab Core, not in PCP bridge', () => {
  assert.match(coreSource, /export function cutThermoformStructuralSeatsFromContext/);
  assert.match(coreSource, /section\.offset\(clearance, 'Round', 2, 24\)/);
  assert.match(coreSource, /section\.extrude\(/);
  assert.match(coreSource, /current\.subtract\(cutter\)/);
  assert.match(bridgeSource, /cutThermoformStructuralSeatsFromContext\(/);
  const wrapper = bridgeSource.slice(bridgeSource.indexOf('export function cutThermoformStructuralSeats('), bridgeSource.indexOf('/** Build the actual legacy-style sampled-grid male/female tooling'));
  assert.doesNotMatch(wrapper, /\.offset\(|\.extrude\(|\.subtract\(/, 'PCP bridge must not retain the structural geometry algorithm');
  assert.match(wrapper, /finally \{ ctx\.dispose\(\); \}/, 'bridge remains responsible for context/WASM lifetime');
});

test('Core operation explicitly requires the caller-owned Manifold arena', () => {
  assert.match(coreSource, /typeof arena\.keep !== 'function'/);
  assert.match(coreSource, /arena\.keep\(section\.extrude/);
  assert.equal(typeof cutThermoformStructuralSeatsFromContext, 'function');
});

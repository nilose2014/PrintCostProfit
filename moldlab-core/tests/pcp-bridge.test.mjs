import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('PCP bridge exposes independent core, mould geometry and diagnostic API', async (t) => {
  let bridge;
  try {
    bridge = await import('../pcp-bridge.mjs');
  } catch (error) {
    if (error?.code === 'ERR_MODULE_NOT_FOUND' && String(error.message).includes("Cannot find package 'three'")) {
      const manifest = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8'));
      assert.equal(manifest.dependencies?.three, '0.180.0', 'Three.js must be declared as a runtime dependency');
      t.skip('Three.js is not installed in this source-only environment; run npm ci to execute the real viewer bridge test.');
      return;
    }
    throw error;
  }
  assert.equal(bridge.PCP_MOLDLAB_CORE_VERSION, '2.1.0');
  assert.equal(bridge.PCP_MOLDLAB_INTEGRATION_VERSION, '2.1.0');
  for (const name of ['createProject', 'validateProject', 'loadManifoldRuntime', 'buildMouldSet', 'exportBinaryStl', 'inspectManufacturingReadiness', 'splitAndRegisterSolid', 'createMoldHandoff', 'analyzeRasterImage', 'analyzeToolRelease', 'rankToolPullDirections', 'buildToolReleaseReport', 'inspectManufacturingIntegrity', 'buildSmartToolingPlan', 'validateThermoformAccessoryExport']) {
    assert.equal(typeof bridge[name], 'function', `missing bridge export ${name}`);
  }
  const status = bridge.getMoldLabCoreStatus();
  assert.equal(status.engine, 'MoldLab Independent Core');
  assert.equal(status.geometryBackend, 'Manifold');
  assert.ok(status.capabilities.includes('real positive/negative mould geometry'));
  assert.ok(status.capabilities.includes('native professional Thermoform two-sided tooling: mirrored, flat and rounded rear modes'));
  assert.ok(status.capabilities.includes('native professional Thermoform pressed-part generation from closed vector regions'));
  assert.ok(status.capabilities.includes('native professional Thermoform printable laminate with height, thickness and colour field'));
  assert.ok(status.capabilities.includes('native professional Thermoform flat and rounded rear-face generation'));
  assert.ok(status.capabilities.includes('worker integration with explicit compatibility fallbacks and visible engine attribution'));
  assert.ok(status.capabilities.includes('parametric external helical neck and internally threaded cap for Thermoform'));
  assert.ok(status.capabilities.includes('parametric two-leaf hinge with pin and mounting plates'));
  assert.ok(status.capabilities.includes('native parametric meshes for all eight original catalogue hardware types included in professional STL and 3MF delivery'));
  assert.ok(status.capabilities.includes('catalogue-aware export that keeps integral hardware attached and separates only removable fittings'));
  assert.ok(status.capabilities.includes('export preflight blocks missing configured catalogue families, invalid removable meshes, missing ids and duplicate ids instead of silently omitting parts'));
  assert.ok(status.capabilities.includes('four native registration-pin modes with separate STL and 3MF delivery'));
  assert.ok(status.capabilities.includes('native image protection expander and laminate ramp'));
  assert.ok(status.capabilities.includes('native parametric grid-mode tooling conversion'));
});

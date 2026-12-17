import test from 'node:test';
import assert from 'node:assert/strict';
import { recommendAutomaticThermoformSettings, getAutomaticMaterialProfiles } from '../src/automatic/thermoform-planner.mjs';

const analysis = {
  width: 100, height: 60,
  palette: [
    { index: 0, color: '#101010', rgb: [16, 16, 16], percent: 45, pixels: 2700 },
    { index: 1, color: '#F0F0F0', rgb: [240, 240, 240], percent: 55, pixels: 3300 },
  ],
  regions: [
    { id: 'dark', color: '#101010', paletteIndex: 0, areaPixels: 2000, bounds: { width: 50, height: 40 } },
    { id: 'light', color: '#F0F0F0', paletteIndex: 1, areaPixels: 2500, bounds: { width: 60, height: 45 } },
    { id: 'tiny', color: '#F0F0F0', paletteIndex: 1, areaPixels: 4, bounds: { width: 2, height: 2 } },
  ],
  summary: { coveredPercent: 91.2, discardedRegions: 1 },
};

test('automatic plan creates deterministic luminance relief heights and material settings', () => {
  const plan = recommendAutomaticThermoformSettings(analysis, { maxDimensionMm: 100, materialProfile: 'PETG', nozzleWidthMm: 0.4, heightMode: 'color-steps' });
  assert.equal(plan.engineVersion, '2.63.0');
  assert.equal(plan.settings.materialProfile, 'PETG');
  assert.equal(plan.settings.densityGcm3, 1.27);
  assert.equal(plan.settings.clearanceMm, 0.32);
  assert.equal(plan.settings.heightMode, 'color-steps');
  assert.ok(plan.settings.regionHeightMm.dark < plan.settings.regionHeightMm.light);
  assert.ok(plan.settings.regionHeightMm.tiny > 0);
  assert.ok(plan.summary.mmPerPixel > 0);
});

test('automatic plan defaults to one uniform height even when the source image has multiple colours', () => {
  const plan = recommendAutomaticThermoformSettings(analysis, { maxDimensionMm: 100 });
  assert.equal(plan.settings.heightMode, 'uniform');
  assert.equal(Object.hasOwn(plan.settings, 'regionHeightMm'), false);
  assert.ok(plan.settings.maxColorChannels <= 4);
});

test('automatic plan caps the printable channel count at four', () => {
  const plan = recommendAutomaticThermoformSettings(analysis, { maxColorChannels: 8 });
  assert.equal(plan.settings.maxColorChannels, 4);
  assert.equal(plan.summary.maxColorChannels, 4);
});

test('automatic plan warns about micro details, palette/toolhead mismatch and discarded components', () => {
  const plan = recommendAutomaticThermoformSettings(analysis, { maxColorChannels: 1, nozzleWidthMm: 0.9 });
  const codes = new Set(plan.warnings.map((warning) => warning.code));
  assert.ok(codes.has('DETAILS_BELOW_NOZZLE_TARGET'));
  assert.ok(codes.has('PALETTE_WILL_BE_REDUCED_TO_CHANNELS'));
  assert.ok(codes.has('SMALL_COMPONENTS_DISCARDED'));
});

test('material profiles expose calibrated starting density and clearance values', () => {
  const profiles = getAutomaticMaterialProfiles();
  assert.deepEqual(profiles.map((profile) => profile.id), ['PLA', 'PETG', 'ABS', 'ASA', 'TPU', 'PC']);
  assert.ok(profiles.every((profile) => profile.densityGcm3 > 0 && profile.clearanceMm > 0));
});

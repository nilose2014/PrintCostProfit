import test from 'node:test';
import assert from 'node:assert/strict';
import { getMoldStudioProfile, MOLD_STUDIO_PARAMETRIC_PROFILES } from '../mold-studio-workspace.mjs?build=2.1.0';

test('mould studio provides twenty-four bounded parametric box and tray designs', () => {
  assert.equal(Object.keys(MOLD_STUDIO_PARAMETRIC_PROFILES).length, 24);
  for (const [id, profile] of Object.entries(MOLD_STUDIO_PARAMETRIC_PROFILES)) {
    assert.ok(profile.widthMm >= 20 && profile.widthMm <= 600, `${id} width`);
    assert.ok(profile.depthMm >= 20 && profile.depthMm <= 600, `${id} depth`);
    assert.ok(profile.heightMm >= 5 && profile.heightMm <= 300, `${id} height`);
    assert.ok(profile.wallMm >= 1 && profile.baseMm >= 1, `${id} wall/base`);
    assert.ok(['tray', 'silicone-box'].includes(profile.kind), `${id} kind`);
    assert.ok(['friction', 'snap-fit', 'screws', 'hinged', 'sliding'].includes(profile.closureStyle || 'friction'), `${id} closure style`);
  }
});

test('tray profiles set cell dividers; silicone profiles remain undivided', () => {
  for (const id of ['chocolate-tray', 'ice-tray', 'resin-organizer', 'candle-tray', 'miniature-organizer', 'hardware-sorter', 'jewelry-tray', 'candy-tray', 'muffin-tray', 'modular-snap-organizer', 'pill-organizer-weekly', 'nozzle-storage-tray']) {
    const profile = getMoldStudioProfile(id);
    assert.equal(profile.kind, 'tray');
    assert.ok(profile.dividersX + profile.dividersY > 0);
  }
  for (const id of ['silicone-compact', 'silicone-medium', 'silicone-large', 'soap-mould', 'two-part-soap', 'electronics-case', 'silicone-casting-wide', 'battery-snap-case', 'compact-screw-case', 'tool-sliding-case', 'jewelry-hinged-box', 'camera-electronics-case']) {
    const profile = getMoldStudioProfile(id);
    assert.equal(profile.kind, 'silicone-box');
    assert.equal(profile.dividersX, 0);
    assert.equal(profile.dividersY, 0);
  }
});

test('profile lookups are detached from frozen catalogue values', () => {
  const profile = getMoldStudioProfile('silicone-compact');
  profile.widthMm = 1;
  assert.equal(getMoldStudioProfile('silicone-compact').widthMm, 100);
  assert.equal(getMoldStudioProfile('missing'), null);
});

test('new box presets cover all five lid closure mechanisms', () => {
  const expected = { 'battery-snap-case': 'snap-fit', 'compact-screw-case': 'screws', 'tool-sliding-case': 'sliding', 'jewelry-hinged-box': 'hinged', 'modular-snap-organizer': 'snap-fit', 'camera-electronics-case': 'screws', 'pill-organizer-weekly': 'friction', 'nozzle-storage-tray': 'sliding' };
  for (const [id, closure] of Object.entries(expected)) assert.equal(getMoldStudioProfile(id)?.closureStyle, closure, id);
});

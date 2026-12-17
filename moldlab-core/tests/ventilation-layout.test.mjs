import test from 'node:test';
import assert from 'node:assert/strict';
import { generateGridVents, filterVentsByExclusion, validateVentLayout } from '../src/geometry/ventilation-layout.mjs';
const bounds = { minX: 0, minY: 0, maxX: 40, maxY: 30 };
test('grid vents are generated inside margins and capped', () => {
  const { vents, stats } = generateGridVents(bounds, { spacing: 10, edgeOffset: 5, diameter: 1.2, maxCount: 100 });
  assert.equal(stats.count, 12); assert.equal(vents[0].x, 5); assert.equal(vents[0].y, 5); assert.equal(vents.at(-1).x, 35); assert.equal(vents.at(-1).y, 25);
  assert.equal(validateVentLayout(vents, bounds).ok, true);
  const capped = generateGridVents(bounds, { spacing: 1, edgeOffset: 0, maxCount: 5 }); assert.equal(capped.vents.length, 5); assert.equal(capped.stats.truncated, true);
});
test('exclusion zones filter vents and validation catches bounds', () => {
  const vents = generateGridVents(bounds, { spacing: 10, edgeOffset: 0 }).vents;
  const filtered = filterVentsByExclusion(vents, [{ minX: 0, minY: 0, maxX: 10, maxY: 10 }]);
  assert.ok(filtered.removed > 0); assert.equal(filtered.vents.some(v => v.x <= 10 && v.y <= 10), false);
  const invalid = validateVentLayout([{ id: 'bad', x: 100, y: 2, diameter: 0 }], bounds);
  assert.equal(invalid.ok, false); assert.ok(invalid.errors.length >= 2);
});
test('vent spacing warning is generated for nearby vents', () => {
  const result = validateVentLayout([{ id: 'a', x: 1, y: 1, diameter: 1 }, { id: 'b', x: 1.2, y: 1.2, diameter: 1 }], bounds, 2);
  assert.ok(result.warnings.some(w => w.code === 'VENT_SPACING_LOW'));
});

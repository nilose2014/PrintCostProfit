import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { squaredRgbDistance } from '../src/color/rgb-distance.mjs';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
test('squared RGB distance returns zero for equal channels', () => { assert.equal(squaredRgbDistance([12, 34, 56], [12, 34, 56]), 0); });
test('squared RGB distance is symmetric and preserves nearest-colour ordering', () => {
  assert.equal(squaredRgbDistance([0, 0, 0], [3, 4, 0]), 25);
  assert.equal(squaredRgbDistance([3, 4, 0], [0, 0, 0]), 25);
  assert.ok(squaredRgbDistance([10, 10, 10], [11, 10, 10]) < squaredRgbDistance([10, 10, 10], [20, 10, 10]));
});
test('raster workflows delegate RGB comparison to the Core-owned metric', () => {
  const files = ['moldlab-core/src/automatic/image-analysis.mjs','moldlab-core/src/automatic/raster-mould.mjs','moldlab-core/src/vector/raster-vectorizer.mjs','moldlab-core/src/integration/thermoform-raster-editor-bridge.mjs'];
  for (const file of files) { const source = fs.readFileSync(path.join(root,file),'utf8'); assert.match(source,/squaredRgbDistance/); assert.doesNotMatch(source,/\(a\[0\] - b\[0\]\) \*\* 2 \+ \(a\[1\] - b\[1\]\) \*\* 2 \+ \(a\[2\] - b\[2\]\) \*\* 2/); }
});

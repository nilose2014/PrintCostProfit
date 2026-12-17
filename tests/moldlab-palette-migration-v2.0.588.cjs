'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const exists = (file) => fs.existsSync(path.join(root, file));
const controller = read('moldlab-core/src/editor/color-palette-controller.mjs');
const index = read('moldlab-core/src/index.mjs');
const pkg = JSON.parse(read('package.json'));
const core = JSON.parse(read('moldlab-core/package.json'));
const version = pkg.version;
const coreVersion = core.version;
for (const [file, importName] of [
  ['moldlab-core/src/editor/palette-history.mjs', 'recordPaletteHistory'],
  ['moldlab-core/src/editor/palette-background.mjs', 'removeBackgroundPixels'],
  ['moldlab-core/src/editor/palette-renderer.mjs', 'renderPalettePanel'],
  ['moldlab-core/src/editor/palette-events.mjs', 'installPaletteEvents'],
]) assert.ok(exists(file), `missing controller subsystem: ${file}`);
assert.ok(controller.includes(`palette-history.mjs?build=${version}`));
assert.ok(controller.includes(`palette-background.mjs?build=${version}`));
assert.ok(controller.includes(`palette-renderer.mjs?build=${version}`));
assert.ok(controller.includes(`palette-events.mjs?build=${version}`));
assert.match(controller, /recordPaletteHistory\(this\.historial, this\.futuro/);
assert.match(controller, /takePaletteUndo\(this\.historial, this\.futuro/);
assert.match(controller, /takePaletteRedo\(this\.historial, this\.futuro/);
assert.match(controller, /removeBackgroundPixels\(this\.e\.over/);
assert.match(controller, /restoreBackgroundPixels\(this\.e\.over/);
assert.match(controller, /renderPalettePanel\(this\)/);
assert.match(controller, /installPaletteEvents\(this\)/);
assert.doesNotMatch(controller, /new ResizeObserver\(/, 'listener and resize observer lifecycle must live in the event adapter');
assert.ok(index.includes(`color-palette-controller.mjs?build=${version}`));
assert.ok(index.includes(`palette-image.mjs?build=${version}`));
assert.ok(index.includes(`color-regions.mjs?build=${version}`));
for (const rel of [
  'moldlab-core/tests/palette-history.test.mjs',
  'moldlab-core/tests/palette-background.test.mjs',
  'moldlab-core/tests/palette-renderer.test.mjs',
  'moldlab-core/tests/palette-events.test.mjs',
]) assert.ok(exists(rel), `missing focused regression: ${rel}`);
assert.ok(pkg.scripts['test:palette-reimplementation'].includes('palette-events.test.mjs'));
assert.ok(pkg.scripts['test:moldlab-palette-migration'].includes('moldlab-palette-migration-v2.0.588.cjs'));
assert.equal(pkg.license, 'GPL-3.0-only');
assert.equal(core.license, 'GPL-3.0-only');
console.log(`PASS palette-controller migration ${version}: history, background state, renderer, event lifecycle and existing Core contract.`);

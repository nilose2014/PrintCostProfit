import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { panThermoformViewTarget } from '../thermoform-view-pan.mjs';

const viewer = await readFile(new URL('../thermoform-webgl-viewer.mjs', import.meta.url), 'utf8');

test('right-drag pan changes the XY bed framing while preserving model height', () => {
  const target = [10, 20, 3];
  const moved = panThermoformViewTarget({ target, yaw: 0, distance: 100, canvasHeight: 500, deltaX: 20, deltaY: 30 });
  assert.notDeepEqual(moved.slice(0, 2), target.slice(0, 2));
  assert.equal(moved[2], 3);
  assert.deepEqual(target, [10, 20, 3], 'the camera helper does not mutate the supplied target');
});

test('pan scale follows zoom and viewport size', () => {
  const close = panThermoformViewTarget({ target: [0, 0, 0], yaw: 0, distance: 50, canvasHeight: 500, deltaX: 0, deltaY: 20 });
  const far = panThermoformViewTarget({ target: [0, 0, 0], yaw: 0, distance: 100, canvasHeight: 500, deltaX: 0, deltaY: 20 });
  assert.ok(Math.abs(far[0]) > Math.abs(close[0]));
});

test('WebGL canvas supports right-button drag pan and suppresses the browser context menu', () => {
  assert.match(viewer, /canvas\.addEventListener\('contextmenu', \(event\) => event\.preventDefault\(\)\)/);
  assert.match(viewer, /if \(event\.button !== 0 && event\.button !== 2\) return/);
  assert.match(viewer, /if \(this\.drag\.button === 2\)[\s\S]*?panThermoformViewTarget/);
  assert.match(viewer, /classList\.toggle\('is-panning', event\.button === 2\)/);
});

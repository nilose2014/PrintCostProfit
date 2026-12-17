import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { moldStudioCameraDirection, moldStudioFaceLighting, moldStudioPartPreviewOffset } from '../mold-studio-workspace.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const source = await readFile(path.join(root, 'moldlab-workspace/mold-studio-workspace.mjs'), 'utf8');
const dot = (a, b) => a.reduce((sum, value, index) => sum + value * b[index], 0);

test('camera direction matches the custom viewer depth projection at varied yaw and pitch', () => {
  for (const yaw of [-2.4, -0.65, 0, 0.9, 2.7]) {
    for (const pitch of [-1.2, -0.4, 0, 0.48, 1.2]) {
      const direction = moldStudioCameraDirection(yaw, pitch);
      const projectedDepthDirection = [Math.sin(yaw) * Math.cos(pitch), Math.cos(yaw) * Math.cos(pitch), -Math.sin(pitch)];
      assert.ok(Math.abs(dot(direction, projectedDepthDirection) - 1) < 1e-10, `camera mismatch at yaw=${yaw}, pitch=${pitch}`);
    }
  }
});

test('front-facing surface is retained and back-facing surface is culled', () => {
  const camera = moldStudioCameraDirection(0, 0);
  const front = moldStudioFaceLighting([0, 0, 0], [0, 0, 1], [1, 0, 0], camera);
  const back = moldStudioFaceLighting([0, 0, 0], [1, 0, 0], [0, 0, 1], camera);
  assert.ok(front, 'front-facing triangle should be visible');
  assert.equal(back, null, 'back-facing triangle should be culled');
});

test('rigid mould halves are separated only in the preview', () => {
  assert.deepEqual(moldStudioPartPreviewOffset({ id: 'male-former' }, true, 12), [-12, 0, 0]);
  assert.deepEqual(moldStudioPartPreviewOffset({ id: 'female-vacuum-cavity' }, true, 12), [12, 0, 0]);
  assert.deepEqual(moldStudioPartPreviewOffset({ id: 'male-former' }, false, 12), [0, 0, 0]);
});

test('Mold Studio uses the shared depth-tested WebGL2 renderer instead of painter-sorted triangles', async () => {
  const webgl = await readFile(path.join(root, 'moldlab-workspace/thermoform-webgl-viewer.mjs'), 'utf8');
  assert.match(source, /new ThermoformWebGLViewer\(canvas, caption, translate, \{ preserveDrawingBuffer: true \}\)/);
  assert.match(webgl, /gl\.enable\(gl\.DEPTH_TEST\)/);
  assert.match(webgl, /gl\.depthFunc\(gl\.LEQUAL\)/);
  assert.doesNotMatch(source, /faces\.sort\(\(a, b\) => a\.depth - b\.depth\)/);
});

test('preview pair bounds are calculated without spreading large vertex arrays', () => {
  assert.match(source, /sourceMinX\s*=\s*Math\.min\(sourceMinX, vertices\[index\]\)/);
  assert.doesNotMatch(source, /Math\.max\(\.\.\.sourceX\)|Math\.min\(\.\.\.sourceX\)/);
});

test('mechanically connected hinged and sliding lids stay in their real assembly positions in the preview', () => {
  const options = { explodeContainerLid: true, containerOffsetMm: 128 };
  assert.deepEqual(moldStudioPartPreviewOffset({ id: 'container-lid', name: 'Caja · Tapa abatible' }, false, 0, options), [0, 0, 0]);
  assert.deepEqual(moldStudioPartPreviewOffset({ id: 'container-lid', name: 'Caja · Tapa deslizante' }, false, 0, options), [0, 0, 0]);
  assert.deepEqual(moldStudioPartPreviewOffset({ id: 'container-lid', name: 'Caja · Tapa de encaje' }, false, 0, options), [128, 0, 0]);
});

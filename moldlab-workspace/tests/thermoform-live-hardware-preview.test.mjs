import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { transformHardwarePreviewMeshData } from '../hardware-anchor-preview.mjs';

const workspace = await readFile(new URL('../thermoform-workspace.mjs', import.meta.url), 'utf8');
const viewer = await readFile(new URL('../thermoform-webgl-viewer.mjs', import.meta.url), 'utf8');
const preview = await readFile(new URL('../thermoform-preview.mjs', import.meta.url), 'utf8');
const hardware = await readFile(new URL('../../moldlab-core/src/automatic/automatic-thermoform-hardware.mjs', import.meta.url), 'utf8');

test('accessory preview vertex buffers translate and rotate without changing their source', () => {
  const vertices = new Float32Array([2, 0, 0, 2, 1, 0, 2, 0, 1]);
  const normals = new Float32Array([1, 0, 0, 1, 0, 0, 1, 0, 0]);
  const result = transformHardwarePreviewMeshData(vertices, normals, {
    pivot: [2, 0, 0], translation: [3, 4, 5], axis: [0, 0, 1], angle: Math.PI / 2,
  });
  assert.deepEqual([...result.vertices.slice(0, 3)], [5, 4, 5]);
  assert.ok(Math.abs(result.vertices[3] - 4) < 1e-6 && Math.abs(result.vertices[4] - 4) < 1e-6);
  assert.deepEqual([...vertices.slice(0, 3)], [2, 0, 0], 'base manufacturing preview buffers are not mutated');
  assert.ok(Math.abs(result.normals[0]) < 1e-6 && Math.abs(result.normals[1] - 1) < 1e-6);
  const reset = transformHardwarePreviewMeshData(vertices, normals, { pivot: [2, 0, 0], axis: [0, 0, 1] });
  assert.deepEqual([...reset.vertices], [...vertices], 'zero transform restores the original position');
});

test('drag interaction updates only accessory GPU buffers during pointer movement', () => {
  assert.match(workspace, /hardwareViewer\.setAccessoryPreviewTransform\(placementDrag\.index/);
  assert.match(workspace, /createInteractiveTwoSidedThermoformPreviewObjects\(frontPieces, rearPieces, colours\)/);
  assert.match(workspace, /startWorld: \[\.\.\.origin\]/);
  assert.match(viewer, /setAccessoryPreviewTransform\(accessoryIndex, transform = \{\}\)/);
  assert.match(viewer, /gl\.bufferSubData\(gl\.ARRAY_BUFFER, 0, result\.vertices\)/);
  assert.match(preview, /hardwarePreview: true/);
  assert.match(workspace, /workflow\?\.preview\?\.hardwareAccessories\?\.front/);
  assert.match(workspace, /workflow\?\.preview\?\.hardwareAccessories\?\.rear/);
  assert.match(hardware, /normal: \[Number\(item\.frame\?\.n/);
});

test('committed hardware preview changes become the baseline for the next live drag', () => {
  const webgl = viewer;
  const fallback = workspace;
  assert.match(webgl, /commitAccessoryPreviewTransform\(accessoryIndex\)/);
  assert.match(webgl, /item\.baseVertices = item\.previewVertices\.slice\(\)/);
  assert.match(fallback, /item\._accessoryBaseVertices = item\._accessoryPreviewVertices\.slice\(\)/);
  assert.match(fallback, /El herraje se ha movido en la vista previa/);
  assert.match(fallback, /accessoryPanel\?\.render\(\);\s*queueHardwareRegeneration\(\)/);
  assert.match(fallback, /function scheduleQueuedHardwareRefresh\(delay = 120\)/);
  assert.match(fallback, /workerRequest\('update-hardware-preview'/);
});

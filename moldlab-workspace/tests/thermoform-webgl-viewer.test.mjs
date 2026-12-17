import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { THERMOFORM_WEBGL_VIEWER_CONTRACT } from '../thermoform-webgl-viewer.mjs';

const read = (path) => readFile(new URL(path, import.meta.url), 'utf8');

test('thermoform preview uses an offline WebGL2 renderer and draws complete indexed meshes', async () => {
  const viewer = await read('../thermoform-webgl-viewer.mjs');
  const workspace = await read('../thermoform-workspace.mjs');
  const translations = await read('../../js/traducciones.js');
  assert.deepEqual(THERMOFORM_WEBGL_VIEWER_CONTRACT, {
    backend: 'WebGL2', drawsAllTriangles: true, networkDependencies: false, supportsUint32Indices: true,
  });
  assert.match(viewer, /getContext\('webgl2'/);
  assert.match(viewer, /gl\.drawElements\(gl\.TRIANGLES, item\.indexCount, gl\.UNSIGNED_INT, 0\)/);
  assert.match(viewer, /gl\.bufferData\(gl\.ARRAY_BUFFER, vertices, gl\.STATIC_DRAW\)/);
  assert.doesNotMatch(viewer, /cdn\.jsdelivr|unpkg\.com|https:\/\//i);
  assert.match(workspace, /new ThermoformWebGLViewer\(canvas, caption, translate\)/);
  assert.match(workspace, /new TriangleCanvasViewer\(fallbackCanvas, caption, translate\)/);
  assert.ok(translations.includes('La aceleración 3D no está disponible; se utiliza la vista compatible.'));
  assert.ok(translations.includes('La aceleración 3D se ha interrumpido; vuelve a abrir el visor.')); 
});

test('fabrication blockers and advisory warnings render in separate groups', async () => {
  const workspace = await read('../thermoform-workspace.mjs');
  assert.match(workspace, /appendIssueGroup\(errors, 'Hay errores que bloquean la fabricación\.', 'blocking', false\)/);
  assert.match(workspace, /appendIssueGroup\(warnings, 'Avisos de fabricación: pulsa para ver las explicaciones\.', 'review', true\)/);
  assert.match(workspace, /details\.className = `thermoform-warning-group is-\$\{level\} is-collapsible`/);
  assert.doesNotMatch(workspace, /errors\.map\(\(item\).*warnings\.map\(\(item\)/s);
});


test('hardware step renders the clone-style 3D move/rotation gizmo and can focus/reset the selected anchor', async () => {
  const viewer = await read('../thermoform-webgl-viewer.mjs');
  const workspace = await read('../thermoform-workspace.mjs');
  const markup = await read('../index.html');
  const styles = await read('../workspace.css');
  const translations = await read('../../js/traducciones.js');
  assert.match(viewer, /focusPoint\(point, zoomFactor = 2\.15\)/);
  assert.match(viewer, /resetFocus\(\)/);
  assert.match(workspace, /thermoform-hardware-gizmo-svg/);
  assert.match(workspace, /thermoform-gizmo-rotation/);
  assert.match(workspace, /getHardwareGizmoScreenPosition\(projected, outerProjected, 36\)/);
  assert.match(workspace, /hardwareViewer\?\.focusPoint\?\.\(focusPoint, 2\.35\)/);
  assert.match(workspace, /hardwareViewer\?\.resetFocus\?\.\(\)/);
  assert.match(workspace, /if \(focusedAnchor\) hardwareViewer\.focusPoint\?\.\(anchorWorldPoint\(focusedAnchor\), 2\.35\)/);
  assert.match(markup, /id="thermoform-hardware-view-reset"/);
  assert.match(styles, /\.thermoform-hardware-anchor-handle\{[^}]*width:96px/);
  assert.match(styles, /\.thermoform-gizmo-rotation/);
  assert.ok(translations.includes('Vista completa'));
  assert.ok(translations.includes('Haz clic en el control para acercar la zona del herraje; arrástralo para moverlo.'));
  assert.doesNotMatch(workspace, /button\.textContent = \(\{ cuello: 'R'/);
});

test('viewer can fit camera to transformed MoldLab assembly bounds without changing interactive motion framing', async () => {
  const viewer = await read('../thermoform-webgl-viewer.mjs');
  const workspace = await read('../foldable-workspace.mjs');
  assert.match(viewer, /setPartTransforms\(transforms = \{\}, \{ fitCamera = false \} = \{\}\)/);
  assert.match(viewer, /if \(fitCamera\)[\s\S]*this\.bounds = \{ min, max, centre, radius \}/);
  assert.match(viewer, /this\.homeDistance = this\.distance/);
  assert.match(workspace, /\{ fitCamera: true \}/);
});

// PCP 2.0.419 — clone-style hardware move/rotation gizmos over the 3D project mesh.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'moldlab-workspace/index.html'), 'utf8');
const controller = fs.readFileSync(path.join(root, 'moldlab-workspace/thermoform-workspace.mjs'), 'utf8');
const workspaceModule = fs.readFileSync(path.join(root, 'moldlab-workspace/workspace.mjs'), 'utf8');
const placementFacade = fs.readFileSync(path.join(root, 'moldlab-core/src/hardware/thermoform-accessory-placement.mjs'), 'utf8');
const pointerProjection = fs.readFileSync(path.join(root, 'moldlab-core/src/hardware/accessory-pointer-projection.mjs'), 'utf8');
const axisResolution = fs.readFileSync(path.join(root, 'moldlab-core/src/hardware/accessory-axis-resolution.mjs'), 'utf8');
const rasterMould = fs.readFileSync(path.join(root, 'moldlab-core/src/automatic/raster-mould.mjs'), 'utf8');
const translations = fs.readFileSync(path.join(root, 'js/traducciones.js'), 'utf8');
const packageJson = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const lock = JSON.parse(fs.readFileSync(path.join(root, 'package-lock.json'), 'utf8'));
const corePackage = JSON.parse(fs.readFileSync(path.join(root, 'moldlab-core/package.json'), 'utf8'));

const designIndex = html.indexOf('id="workspace-thermoform"');
const machineIndex = html.indexOf('id="workspace-thermoform-machine"');
const hardwareIndex = html.indexOf('id="workspace-thermoform-hardware"');
const resultIndex = html.indexOf('id="workspace-thermoform-result"');
assert.ok(designIndex >= 0 && designIndex < machineIndex && machineIndex < hardwareIndex && hardwareIndex < resultIndex,
  'wizard order must be design → machine/form → hardware → final designs/downloads');

const machineStage = html.slice(machineIndex, hardwareIndex);
const hardwareStage = html.slice(hardwareIndex, resultIndex);
const resultStage = html.slice(resultIndex);
assert.match(machineStage, /Paso 2 · Máquina y color/);
assert.match(machineStage, /data-machine-mode-choice="monocolor"[^>]*aria-pressed="true"/);
assert.match(machineStage, /data-machine-mode-choice="multicolor"/);
assert.match(machineStage, /<select id="thermoform-machine-mode"[^>]*><option value="monocolor" selected>/);
assert.match(machineStage, /id="thermoform-machine-multicolor-options"[^>]*hidden/);
assert.match(controller, /machineModeTouched = settings\.machineModeExplicit === true/, 'only a user-explicit saved mode overrides palette inference');
assert.match(controller, /inferMachineModeFromPalette\(analysis\.palette\)/, 'new multicolour designs infer the starting mode from the detected palette');
assert.match(controller, /machineModeTouched \|\| !analysis/, 'an explicitly selected mode is preserved after analysis');
assert.match(controller, /const mode = button\.dataset\.machineModeChoice === 'multicolor' \? 'multicolor' : 'monocolor'/, 'the user can still explicitly select either print mode');
assert.match(machineStage, /data-form-mode-choice="plane"[^>]*aria-pressed="true"/);
assert.match(machineStage, /id="thermoform-form-mode"[^>]*value="plane"/);
assert.match(machineStage, /data-form-mode-choice="classic"/);
assert.match(machineStage, /data-form-mode-choice="even"/);
assert.match(hardwareStage, /Paso 3 · Herrajes/);
assert.match(hardwareStage, /id="thermoform-hardware-viewer"/);
assert.match(hardwareStage, /id="thermoform-hardware-anchor-layer"/);
assert.match(hardwareStage, /id="thermoform-hardware-view-reset"/);
assert.doesNotMatch(hardwareStage, /thermoform-placement-canvas|Colocación sobre el contorno/,
  'there must not be a separate contour placement map');
assert.doesNotMatch(hardwareStage, /data-export="kit"/, 'the manufacturing ZIP belongs only to the final step');
assert.match(resultStage, /Paso 4 · Diseños y descargas/);
assert.match(resultStage, /data-export="kit"/);

assert.match(controller, /hardwareStage\.addEventListener\('pointerdown',[\s\S]*?\}, true\)/, 'anchor dragging is captured at the 3D stage before canvas orbit');
assert.match(controller, /hardwareStage\.addEventListener\('pointermove'/);
assert.match(controller, /hardwareViewer\.projectPoint\(world\)/);
assert.match(controller, /hardwareStage\.setPointerCapture\?\.\(event\.pointerId\)/);
assert.match(controller, /findHardwareAnchorHit\(event\.clientX, event\.clientY, candidates, 9\)/);
assert.match(controller, /hardwareViewer\.unprojectToPlane\(event\.clientX, event\.clientY, placementDrag\.plane\)/);
assert.match(controller, /projectThermoformPointerToBoundary\(placement\.contour,\s*\[local\[0\], local\[1\]\]\)/);
assert.match(controller, /offsetOutMm:\s*Number\(mapped\.offsetOutMm\.toFixed\(2\)\)/);
assert.match(controller, /manualPlacement:\s*true/);
assert.match(controller, /hardwareViewer\.addFrameListener\(syncHardwareAnchorOverlay\)/);
assert.match(controller, /HARDWARE_GIZMO_SVG/);
assert.match(controller, /getHardwareGizmoScreenPosition\(projected, outerProjected, 36\)/);
assert.match(controller, /hardwareViewer\?\.focusPoint\?\.\(focusPoint, 2\.35\)/);
assert.match(controller, /hardwareViewer\?\.resetFocus\?\.\(\)/);
assert.doesNotMatch(controller, /button\.textContent = \(\{ cuello: 'R'/, 'hardware controls must be visible move/rotation gizmos, not floating R/B letter badges');
assert.match(controller, /maxColors:\s*8/);
assert.match(controller, /formMode:\s*\['classic', 'plane', 'even'\]/);
assert.match(controller, /!!workflow && !workflowStale/,
  'machine/form stage must permit regeneration after settings invalidate the existing workflow');
assert.match(controller, /settings:\s*\{ \.\.\.currentSettings\(\), accessories:/);
assert.match(workspaceModule, /name !== 'thermoform-machine'/);
assert.match(placementFacade, /export \{ projectThermoformPointerToBoundary \} from '\.\/accessory-pointer-projection\.mjs\?build=/, 'the public placement facade must re-export pointer projection');
assert.match(placementFacade, /export \{ resolveThermoformAccessoriesAndAxis \} from '\.\/accessory-axis-resolution\.mjs\?build=/, 'the public placement facade must re-export manufacturing-axis resolution');
assert.match(pointerProjection, /offsetOutMm:\s*clamp\(delta\[0\] \* normal\[0\] \+ delta\[1\] \* normal\[1\]/, 'pointer offset is calculated in the dedicated projection module');
assert.match(axisResolution, /const offsetOutMm = clamp\(finite\(placementItem\.offsetOutMm, 0\)/, 'manufacturing-axis resolution consumes the projected outward offset');
assert.match(rasterMould, /const formMode = \['classic', 'plane', 'even'\]\.includes\(options\.formMode\) \? options\.formMode : 'plane'/);
assert.match(rasterMould, /rankedPalette\.map/);
assert.match(rasterMould, /formMode === 'even' \? 'soft-crown'/);
const currentPcpVersion = fs.readFileSync(path.join(root, 'VERSION'), 'utf8').trim();
assert.equal(packageJson.version, currentPcpVersion);
assert.equal(lock.version, currentPcpVersion);
assert.equal(lock.packages[''].version, currentPcpVersion);
assert.match(corePackage.version, /^\d+\.\d+\.\d+$/, 'MoldLab Core version must be a semantic version');
assert.equal(lock.packages['moldlab-core'].version, corePackage.version, 'MoldLab Core manifest and lockfile must agree');

for (const phrase of [
  'Paso 2 · Máquina y color', 'Paso 3 · Herrajes', 'Paso 4 · Diseños y descargas',
  'Monocolor', 'Multicolor', 'Clásico', 'Plano', 'Parejo', 'Predeterminado',
  'Haz clic en el control para acercar la zona del herraje; arrástralo para moverlo.',
  'Arrastra fuera de los controles para girar la vista.', 'Vista completa',
  'Arrastra para recolocar el herraje sobre la malla 3D.',
]) assert.ok(translations.includes(`"${phrase}"`), `missing eight-language translation: ${phrase}`);
console.log('PASS current PCP build: machine/mode selection, Plane default, clone-style visible hardware move/rotation gizmos, click-to-focus, full-view reset and 4-stage navigation.');

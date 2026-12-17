import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fraccionMasCercana, puntoEnBorde } from '../src/viewer/accessory-placement.mjs';

const rectangle = [[0, 0], [100, 0], [100, 60], [0, 60]];
const rotate = (ring, start) => [...ring.slice(start), ...ring.slice(0, start)];
const near = (actual, expected, tolerance = 1e-8) => {
  assert.ok(Math.hypot(actual[0] - expected[0], actual[1] - expected[1]) <= tolerance,
    `expected [${expected}], received [${actual}]`);
};

test('3D accessory drag projects continuously onto a segment without 400-step quantization', () => {
  const target = [23.456789, 60];
  const fraction = fraccionMasCercana(rectangle, target);
  const point = puntoEnBorde(rectangle, fraction);
  near(point.p, target, 1e-7);
});

test('pointer positions outside the outline snap to the mathematically nearest edge point', () => {
  const target = [23.456789, 62.75];
  const fraction = fraccionMasCercana(rectangle, target);
  const point = puntoEnBorde(rectangle, fraction);
  near(point.p, [23.456789, 60], 1e-7);
});

test('perimeter origin remains at the top-left corner for rotated and reversed rings', () => {
  const variants = [rectangle, rotate(rectangle, 2), [...rectangle].reverse(), rotate([...rectangle].reverse(), 1)];
  for (const ring of variants) near(puntoEnBorde(ring, 0).p, [0, 60]);
});

test('exact projection handles repeated closing and consecutive vertices', () => {
  const ring = [[0, 0], [100, 0], [100, 0], [100, 60], [0, 60], [0, 0]];
  const target = [42.123456, 60];
  const fraction = fraccionMasCercana(ring, target);
  near(puntoEnBorde(ring, fraction).p, target, 1e-7);
});

test('invalid cursor or degenerate outline returns a safe fraction', () => {
  assert.equal(fraccionMasCercana(rectangle, [NaN, 1]), 0);
  assert.equal(fraccionMasCercana([[2, 2], [2, 2]], [5, 5]), 0);
  near(puntoEnBorde([[2, 2], [2, 2]], 0).p, [0, 0]);
});

test('the active MoldLab 3D workspace captures hardware drags and commits placement to the saved accessory record', async () => {
  const workspace = await readFile(new URL('../../moldlab-workspace/thermoform-workspace.mjs', import.meta.url), 'utf8');
  const viewer = await readFile(new URL('../../moldlab-workspace/thermoform-webgl-viewer.mjs', import.meta.url), 'utf8');
  const accessoryPanel = await readFile(new URL('../src/hardware/accessory-panel-controller.mjs', import.meta.url), 'utf8');
  for (const token of ['pointerdown', 'pointermove', 'pointerup', 'setPointerCapture', 'findHardwareAnchorHit', 'projectThermoformPointerToBoundary']) {
    assert.ok(workspace.includes(token), `active workspace must retain ${token}`);
  }
  assert.match(workspace, /pos: Number\(mapped\.pos\.toFixed\(6\)\)/);
  assert.match(workspace, /offsetOutMm: Number\(mapped\.offsetOutMm\.toFixed\(2\)\)/);
  assert.match(workspace, /manualPlacement: true/);
  assert.match(workspace, /queueHardwareRegeneration\(\)/);
  assert.match(viewer, /setAccessoryPreviewTransform/);
  assert.match(accessoryPanel, /tf\.e\.altura-accesorio-ayuda/);
});

test('hardware interaction guidance is registered in the central eight-language dictionary', async () => {
  const translations = await readFile(new URL('../../js/traducciones.js', import.meta.url), 'utf8');
  const phrase = 'Arrastra la bolita naranja por el borde para mover el herraje; usa la flecha horizontal para ajustar su salida, la flecha vertical para subirlo o bajarlo y el arco para girarlo. Mantén Alt para ajustar el giro de 1° en 1°.';
  assert.ok(translations.includes(phrase));
  for (const phrase of [
    'Hold Alt for 1° rotation steps', 'Hardware height', 'Raise or lower the hardware',
    'Maintenez Alt pour un pas de rotation de 1°', 'Halten Sie Alt für 1°-Drehschritte',
    'Tieni premuto Alt per incrementi di rotazione di 1°', 'Przytrzymaj Alt, aby obracać co 1°',
    'اضغط باستمرار على Alt', '按住 Alt 可按 1° 步进旋转',
  ]) assert.ok(translations.includes(phrase), `missing translated hardware guidance: ${phrase}`);
  const borderTooltip = 'Lámina aparte: la lámina (de la cama a su grosor) lleva su propio ajuste (panal al 30 %, 0 paredes); el borde estructural lleva 4 capas superiores, 4 inferiores y relleno de panal al 40 %. Los ajustes de cada color empiezan encima de la lámina. Clásica: cada color va de la cama a la cima, como antes.';
  assert.ok(translations.includes(borderTooltip));
  for (const phrase of ['4 top layers, 4 bottom layers and 40% honeycomb', '4 couches supérieures, 4 couches inférieures', '4 obere Schichten, 4 untere Schichten', '4 strati superiori, 4 inferiori', '4 warstwy górne, 4 dolne', '4 طبقات علوية و4 سفلية', '4 层顶壳、4 层底壳']) assert.ok(translations.includes(phrase), `missing translated structural-border settings: ${phrase}`);
});

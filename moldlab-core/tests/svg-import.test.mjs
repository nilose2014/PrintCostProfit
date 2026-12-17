import test from 'node:test';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { readThermoformSvg } from '../src/vector/svg-import.mjs';

test('MoldLab Core SVG importer reads multicolour primitives in millimetres and Y-up coordinates', () => {
  const source = `<svg xmlns="http://www.w3.org/2000/svg" width="20mm" height="10mm" viewBox="0 0 20 10"><rect x="0" y="0" width="10" height="10" fill="#ff0000"/><rect x="10" y="0" width="10" height="10" fill="#0000ff"/></svg>`;
  const result = readThermoformSvg(source);
  assert.deepEqual(result.formas.map((shape) => shape.color), ['#ff0000', '#0000ff']);
  assert.deepEqual(result.caja, { min: [0, -10], max: [20, 0] });
  assert.deepEqual(result.formas[0].contornos[0], [[0, 0], [10, 0], [10, -10], [0, -10]]);
  assert.equal(result.avisos.length, 0);
});

test('MoldLab Core SVG importer applies nested transforms and class/style fill inheritance', () => {
  const source = `<svg width="100mm" height="50mm" viewBox="0 0 100 50"><style>.cut{fill:#0f0}</style><g transform="translate(5 2)" fill="#f00"><path class="cut" d="M0 0 H10 V10 H0 Z"/><rect x="20" y="0" width="5" height="5" style="fill:rgb(0,0,255)"/></g></svg>`;
  const result = readThermoformSvg(source);
  assert.deepEqual(result.formas.map((shape) => shape.color), ['#00ff00', '#0000ff']);
  assert.deepEqual(result.formas[0].contornos[0], [[5, -2], [15, -2], [15, -12], [5, -12]]);
  assert.deepEqual(result.formas[1].contornos[0], [[25, -2], [30, -2], [30, -7], [25, -7]]);
});

test('MoldLab Core SVG importer flattens cubic, quadratic and elliptical arc commands', () => {
  const source = `<svg width="100mm" height="100mm" viewBox="0 0 100 100"><path fill="#123456" d="M5 5 C10 0 20 0 25 5 S40 10 45 5 Q50 0 55 5 T65 5 A5 5 0 0 1 75 5 L75 20 L5 20 Z"/></svg>`;
  const result = readThermoformSvg(source, { tolerance: 0.1 });
  const contour = result.formas[0].contornos[0];
  assert.ok(contour.length > 20, 'curves should be flattened to enough points');
  assert.deepEqual(contour[0], [5, -5]);
  assert.ok(contour.some(([x, y]) => x > 74 && y < -4));
  assert.ok(Math.abs(result.caja.max[0] - 75) < 1e-6);
});

test('MoldLab Core SVG importer preserves fill rules and reports unsupported SVG content', () => {
  const source = `<svg width="40mm" height="20mm" viewBox="0 0 40 20"><g fill="#f00"><path fill-rule="evenodd" d="M0 0H20V20H0Z M5 5H15V15H5Z"/><text x="1" y="1">No convertir</text><image href="image.png"/><use href="#shape"/></g><path d="M25 0L35 0L35 10" fill="none" stroke="#000"/></svg>`;
  const result = readThermoformSvg(source);
  assert.equal(result.formas.length, 1);
  assert.equal(result.formas[0].regla, 'evenodd');
  assert.equal(result.avisos.length, 4);
  assert.ok(result.avisos.some((warning) => warning.includes('texto')));
  assert.ok(result.avisos.some((warning) => warning.includes('imágenes')));
  assert.ok(result.avisos.some((warning) => warning.includes('<use>')));
  assert.ok(result.avisos.some((warning) => warning.includes('trazos')));
});

test('MoldLab Core SVG importer rejects invalid and unbounded input', () => {
  assert.throws(() => readThermoformSvg('<html/>'), /no es SVG/i);
  assert.throws(() => readThermoformSvg('<svg><rect>'), /falta cerrar/i);
  assert.throws(() => readThermoformSvg('<svg/>'), /no contiene formas/i);
  assert.throws(() => readThermoformSvg('<svg/>', { tolerance: 0 }), /tolerancia/i);
});

test('MoldLab SVG length registry converts every supported absolute unit to millimetres', () => {
  const cases = [
    ['px', 96, 25.4],
    ['pt', 72, 25.4],
    ['pc', 6, 25.4],
    ['mm', 25.4, 25.4],
    ['cm', 2.54, 25.4],
    ['in', 1, 25.4],
    ['q', 101.6, 25.4],
  ];
  for (const [unit, width, expectedMm] of cases) {
    const svg = `<svg width="${width}${unit}" height="${width}${unit}" viewBox="0 0 ${width} ${width}"><rect x="0" y="0" width="${width}" height="${width}" fill="#123456"/></svg>`;
    const result = readThermoformSvg(svg);
    assert.ok(Math.abs((result.caja.max[0] - result.caja.min[0]) - expectedMm) < 1e-8, `${unit} must convert to ${expectedMm} mm`);
  }
});

test('MoldLab SVG length registry uses CSS pixels for unknown absolute units', () => {
  const result = readThermoformSvg('<svg width="96unknown" height="96unknown" viewBox="0 0 96 96"><rect width="96" height="96" fill="#123456"/></svg>');
  assert.ok(Math.abs((result.caja.max[0] - result.caja.min[0]) - 25.4) < 1e-8);
});


test('MoldLab SVG importer excludes non-drawable definitions, masks, gradients and foreign content', () => {
  const source = `<svg width="40mm" height="20mm" viewBox="0 0 40 20">
    <defs><rect x="1" y="1" width="4" height="4" fill="#ff0000"/></defs>
    <clipPath id="clip"><rect x="5" y="1" width="4" height="4" fill="#00ff00"/></clipPath>
    <mask id="mask"><rect x="10" y="1" width="4" height="4" fill="#0000ff"/></mask>
    <linearGradient id="linear"><stop offset="0" stop-color="#ff0000"/></linearGradient>
    <radialGradient id="radial"><stop offset="0" stop-color="#00ff00"/></radialGradient>
    <foreignObject><div><rect x="15" y="1" width="4" height="4" fill="#ffffff"/></div></foreignObject>
    <rect x="25" y="2" width="5" height="5" fill="#123456"/>
  </svg>`;
  const result = readThermoformSvg(source);
  assert.equal(result.formas.length, 1);
  assert.equal(result.formas[0].color, '#123456');
  assert.deepEqual(result.caja, { min: [25, -7], max: [30, -2] });
});


test('MoldLab SVG importer resolves CSS colour keywords through the declared Three.js colour API', () => {
  const source = '<svg width="20mm" height="10mm" viewBox="0 0 20 10"><rect width="10" height="10" fill="tomato"/><rect x="10" width="10" height="10" fill="rebeccapurple"/></svg>';
  const result = readThermoformSvg(source);
  assert.deepEqual(result.formas.map((shape) => shape.color), ['#ff6347', '#663399']);
});


test('MoldLab SVG import keeps named colours upstream and curve flattening independently implemented', () => {
  const implementation = readFileSync(new URL('../src/vector/svg-import.mjs', import.meta.url), 'utf8');
  assert.match(implementation, /Color\.NAMES/);
  assert.doesNotMatch(implementation, /COLOR_NAMES|controlLength/);
  assert.match(implementation, /const flatEnough =/);
  assert.match(implementation, /const pending = \[\{/);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { buildThermoformHeightField } from '../src/fabrication/thermoform-height-field.mjs';

const square = (x0, y0, x1, y1) => [[x0,y0],[x1,y0],[x1,y1],[x0,y1]];
const shape = (...rings) => ({ toPolygons: () => rings });

function context({ expander = null, frame = null, wall = null, baseColorIndex = 3, region = square(0, 0, 4, 4), holes = [square(1.5, 1.5, 2.5, 2.5)] } = {}) {
  const outline = square(0, 0, 4, 4);
  return {
    bounds: { min: [0, 0], max: [4, 4] },
    project: { regions: [{ sourceColorIndex: 0, contour: region, holes }] },
    wallOuter: shape(outline),
    expanderBand: expander ? shape(expander) : null,
    frameBand: frame ? shape(frame) : null,
    wallBand: wall ? shape(wall) : null,
    converted: { baseColorIndex, scaling: { scaleMmPerSourceUnit: 1.25 } },
  };
}

function sample(field, x, y) {
  const ix = Math.round((x - field.x0) / field.paso);
  const iy = Math.round((y - field.y0) / field.paso);
  return iy * field.nx + ix;
}

test('height field preserves signed relief, excluded holes and base labels', () => {
  const result = buildThermoformHeightField(context(), {
    colores: [{ formado: 2.5, sentido: 'afuera', impresion: 0 }],
    opciones: { grosor: 1, resolucion: 0.5, modo: 'forma', molde: { motor: 'plano' } },
  });
  const field = result.campo;
  assert.equal(field.nx, 9);
  assert.equal(field.ny, 9);
  assert.equal(field.paso, 0.5);
  assert.equal(field.H[sample(field, 0.5, 0.5)], 2.5);
  assert.equal(field.H[sample(field, 2, 2)], 0, 'interior hole remains unformed');
  assert.equal(field.etiqueta[sample(field, 2, 2)], 3, 'hole retains structural base colour');
  assert.equal(field.etiqueta[sample(field, 0, 0)], 0, 'region boundary is included');
  assert.equal(result.medidas.escala, 1.25);
});

test('height field keeps inward relief negative and applies frame and wall thickness', () => {
  const ctx = context({ frame: square(0, 0, 1.5, 4), wall: square(0, 0, 0.75, 4),
    region: square(1.75, 0.5, 3.75, 3.5), holes: [square(2.25, 1.5, 3.25, 2.5)] });
  const result = buildThermoformHeightField(ctx, {
    colores: [{ formado: 1.75, sentido: 'adentro', impresion: 0 }],
    opciones: { grosor: 1, resolucion: 0.5, marco: { grosor: 2.5 }, pared: { alto: 3 } },
  });
  const field = result.campo;
  assert.equal(field.H[sample(field, 2, 1)], -1.75);
  assert.equal(field.T[sample(field, 0.5, 2)], 3);
  assert.equal(field.T[sample(field, 1.25, 2)], 1, 'mesh margin stays flush with the artwork when no raised mesh detail exists');
  assert.equal(field.T[sample(field, 2, 2)], 1);
});

test('mesh margin stays flush with the artwork while the outer wall rises with sheet thickness', () => {
  const ctx = context({ frame: square(0, 0, 1.5, 4), wall: square(0, 0, 0.75, 4),
    region: square(1.75, 0.5, 3.75, 3.5), holes: [] });
  const at = (thickness) => buildThermoformHeightField(ctx, {
    colores: [{ formado: 1, sentido: 'afuera', impresion: 0 }],
    opciones: { grosor: thickness, resolucion: 0.5, marco: { grosor: thickness }, pared: { alto: 3 } },
  }).campo;
  const thin = at(1.6), thick = at(4);
  const thinFrame = thin.T[sample(thin, 1.25, 2)];
  const thickFrame = thick.T[sample(thick, 1.25, 2)];
  const thinWall = thin.T[sample(thin, 0.25, 2)];
  const thickWall = thick.T[sample(thick, 0.25, 2)];
  assert.ok(Math.abs(thinFrame - 1.6) < 1e-5, 'mesh margin is flush with the flat artwork surface');
  assert.ok(Math.abs(thickFrame - 4) < 1e-5, 'mesh margin follows the thicker flat artwork surface');
  assert.ok(thinWall > 1.6 && thickWall > 4, 'outer wall height is always above sheet thickness');
  assert.ok(Math.abs((thickFrame - thinFrame) - 2.4) < 1e-6, 'mesh margin follows the sheet height without extra raised lip');
  assert.ok(thickWall > thinWall + 1.5, 'outer wall grows when sheet thickness grows');
});

test('grid mode preserves pin clearance margin and follows the structural flange registration offset', () => {
  const ctx = context({ expander: square(0, 0, 1, 4) });
  ctx.frameWidth = 4;
  ctx.wallWidth = 0.85;
  const result = buildThermoformHeightField(ctx, {
    colores: [{ formado: 3, sentido: 'afuera', impresion: 0 }],
    opciones: { grosor: 1, resolucion: 1, marco: { ancho: 4 }, pared: { ancho: 0.85 }, molde: { motor: 'rejilla', pines: 'impresos', diametroPin: 4, margen: 5, holgura: 1 } },
  });
  const field = result.campo;
  assert.equal(field.x0, -11);
  assert.equal(field.y0, -11);
  assert.equal(field.margenRejillaMm, 11, 'pin diameter and radial clearance both expand the grid sampling halo');
  assert.equal(field.pinFlangeWidthMm, 4.85);
  assert.ok(Math.abs(field.pinGridInsetMm - (11 + 4.85 * 0.45)) < 1e-8, 'pin centres match registrationPoints() used by the production mould builder');
  assert.equal(field.modoRejilla, true);
  assert.equal(field.resolucionSolicitada, 1);
  assert.equal(field.H[sample(field, 0.5, 2)], 0, 'expander band is reserved for its own tooling');
  assert.equal(field.H[sample(field, 2, 2)], 0, 'region holes remain excluded');
  assert.ok(field.H[sample(field, 2, 1)] > 0);
});

test('height field limits oversized grids to the established 422-cell bound', () => {
  const outline = square(0, 0, 1000, 800);
  const ctx = {
    bounds: { min: [0, 0], max: [1000, 800] },
    project: { regions: [{ sourceColorIndex: 0, contour: outline, holes: [] }] },
    wallOuter: shape(outline), expanderBand: null, frameBand: null, wallBand: null,
    converted: { baseColorIndex: 0, scaling: { scaleMmPerSourceUnit: 1 } },
  };
  const result = buildThermoformHeightField(ctx, {
    colores: [{ formado: 1, sentido: 'afuera' }],
    opciones: { grosor: 1, resolucion: 0.25 },
  });
  assert.equal(result.campo.nx, 422);
  assert.ok(result.campo.ny <= 422);
  assert.equal(result.campo.resolucionSolicitada, 0.25);
  assert.equal(result.campo.resolucionLimitada, true);
  assert.ok(result.campo.paso > 0.25);
});

test('mesh margin height follows the highest printed artwork height and never rises above it', () => {
  const ctx = context({ frame: square(0, 0, 1.5, 4), region: square(1.75, 0.5, 3.75, 3.5), holes: [] });
  const design = {
    opciones: { modo: 'altura', grosor: 1.6, resolucion: 0.5, marco: { grosor: 9 }, pared: { alto: 4 } },
    regiones: [{}, {}],
    colores: [{ incluir: true, impresion: 0.4, formado: 1 }, { incluir: true, impresion: 1.2, formado: 2 }],
  };
  const field = buildThermoformHeightField(ctx, design).campo;
  const marginValue = field.T[sample(field, 1.25, 2)];
  assert.ok(Math.abs(marginValue - 2.8) < 1e-5, 'the frame/margin height matches 1.6 mm sheet plus the 1.2 mm highest printed mesh step');
  assert.ok(marginValue < 4, 'the frame/margin never inherits the taller external wall setting');
});

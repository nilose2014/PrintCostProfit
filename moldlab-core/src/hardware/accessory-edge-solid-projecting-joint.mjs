/** PCP-authored projecting tab and removable C clip. */
import { GROSOR_LAMINA } from './accessory-edge-geometry.mjs';
import { resolveSalienteClipFit } from './accessory-edge-fit.mjs?build=2.1.0';
import { cajaN, cilX } from './accessory-edge-solids-primitives.mjs?build=2.1.0';

export function pestanaSaliente(wasm, keep, protrusion, thickness, insertion = 0.01, UNION) {
  const { ANCHO_SAL: width, EJE } = UNION;
  const halfRound = keep(cilX(wasm, keep, EJE, width, protrusion, 0).intersect(cajaN(wasm, keep, -5, 0, 0, 5, 10, 5)));
  return keep(cajaN(wasm, keep, -width / 2, -Math.max(0.01, insertion), 0, width / 2, protrusion, thickness).add(halfRound));
}

export function pinzaSaliente(wasm, keep, protrusion, UNION, options = {}) {
  const { EJE, JUEGO: play, ANCHO_SAL: width } = UNION;
  const sheetThickness = Number.isFinite(Number(options.sheetThicknessMm)) ? Number(options.sheetThicknessMm) : GROSOR_LAMINA;
  const fit = resolveSalienteClipFit(sheetThickness, options);
  const innerRadius = EJE + play;
  const outerRadius = innerRadius + 1.1;
  const opening = fit.openingMm;
  const ring = keep(cilX(wasm, keep, outerRadius, width - 1, protrusion, 0).subtract(cilX(wasm, keep, innerRadius, width, protrusion, 0)));
  return keep(ring.subtract(cajaN(wasm, keep,
    -width / 2 - 1, protrusion - outerRadius - 1, -opening / 2,
    width / 2 + 1, protrusion, opening / 2)));
}

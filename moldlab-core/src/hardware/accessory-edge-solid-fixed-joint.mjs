/** PCP-authored fixed-joint retaining lip and thickness-adaptive U clip. */
import { GROSOR_LAMINA } from './accessory-edge-geometry.mjs';
import { resolveGrapaUFit } from './accessory-edge-fit.mjs?build=2.1.0';
import { cajaN, cilX } from './accessory-edge-solids-primitives.mjs?build=2.1.0';

/** Legacy geometry retained for project-file compatibility; new grapas are detachable. */
export function cejaGrapa(wasm, keep, thickness, UNION) {
  const { LADO, REC, LARGO, CEJA, CORTE } = UNION;
  const ledge = keep(cilX(wasm, keep, CEJA, 2 * CORTE - 2 * LADO - 1, -REC - LARGO / 2, thickness));
  return keep(ledge.intersect(cajaN(wasm, keep, -10, -10, thickness, 10, 0, thickness + 1)));
}

/** Printable U clip whose opening, walls, arms and lips scale from the measured base. */
export function grapaU(wasm, keep, baseThicknessMm, UNION, options = {}) {
  const fit = resolveGrapaUFit(baseThicknessMm, options);
  const { CORTE, LADO, REC, LARGO, JUEGO } = UNION;
  const width = (Number(CORTE) * 2 - Number(LADO) * 2) * fit.scale;
  const recess = Math.max(0.1 * fit.scale, Number(REC) * fit.scale);
  const length = Math.max(0.5 * fit.scale, Number(LARGO) * fit.scale);
  const jointPlay = Math.max(0, Number(JUEGO) || 0) * fit.scale;
  if (![width, recess, length].every(Number.isFinite) || width <= 0) {
    throw new RangeError('The U-clip needs positive width, recess and length dimensions.');
  }
  const halfOpening = fit.halfOpeningMm;
  const outerHalf = halfOpening + fit.wallMm;
  const y0 = -recess - length;
  const yBack = -recess + jointPlay;
  let clip = keep(cajaN(wasm, keep, -width / 2, y0, -outerHalf, width / 2, 0, outerHalf));
  const opening = keep(cajaN(wasm, keep,
    -width / 2 - 0.1, y0 - 0.2, -halfOpening,
    width / 2 + 0.1, yBack, halfOpening));
  clip = keep(clip.subtract(opening));

  const lip = fit.retainingLipMm;
  const lipDepth = Math.min(length * 0.55, fit.retainingLipDepthMm);
  const lipY = y0 + Math.min(length * 0.18, fit.retainingLipDepthMm * 0.35);
  const lipInset = fit.wallMm * 0.22;
  const lipWidth = Math.max(0.5 * fit.scale, width - 2 * Math.min(0.35 * fit.scale, fit.wallMm * 0.35));
  const upper = keep(cajaN(wasm, keep, -lipWidth / 2, lipY, halfOpening - lip + lipInset,
    lipWidth / 2, lipY + lipDepth, halfOpening + lipInset));
  const lower = keep(cajaN(wasm, keep, -lipWidth / 2, lipY, -halfOpening - lipInset,
    lipWidth / 2, lipY + lipDepth, -halfOpening + lip - lipInset));
  clip = keep(clip.add(upper));
  clip = keep(clip.add(lower));
  if (clip.status() !== 'NoError' || clip.volume() <= 0) {
    throw new Error('The adaptive U-clip did not produce a valid printable solid.');
  }
  return clip;
}

export const DEFAULT_EDGE_SHEET_THICKNESS_MM = GROSOR_LAMINA;

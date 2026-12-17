/** PCP / MoldLab Core — boundary feet, reinforcement walls and cut composition. */
import {
  EDGE_ATTACHMENT_FILLET_MM,
  EDGE_ATTACHMENT_UNDERLAP_MM,
  EDGE_REINFORCEMENT_INSIDE_MM,
  buildThermoformEdgeFrameBox,
} from './accessory-edge-frame.mjs';

export { EDGE_REINFORCEMENT_INSIDE_MM } from './accessory-edge-frame.mjs';
const keep = (register, value) => (typeof register === 'function' ? register(value) : value);
const numberOr = (value, fallback = 0) => Number.isFinite(Number(value)) ? Number(value) : fallback;

/** Rounded attachment foot that follows a curved sheet boundary. */
export function buildThermoformAccessoryEdgeFoot(wasm, register, {
  edge, filledSilhouette, xMin, xMax, outerY, insertionDepthMm = 2,
  trimmedInterior = null, filletMm = EDGE_ATTACHMENT_FILLET_MM,
  underlapMm = EDGE_ATTACHMENT_UNDERLAP_MM,
} = {}) {
  if (!wasm?.CrossSection || !edge || !filledSilhouette) throw new TypeError('A Manifold runtime, edge and filled silhouette are required.');
  const values = [xMin, xMax, outerY].map(Number);
  if (!values.every(Number.isFinite) || !(values[1] > values[0])) throw new RangeError('The accessory foot requires finite, increasing X bounds.');
  const insertion = Math.max(0, numberOr(insertionDepthMm, 2));
  const fillet = Math.max(0, numberOr(filletMm, EDGE_ATTACHMENT_FILLET_MM));
  const underlap = Math.max(0, numberOr(underlapMm, EDGE_ATTACHMENT_UNDERLAP_MM));
  const box = (xa, ya, xb, yb) => buildThermoformEdgeFrameBox(wasm, register, edge, xa, ya, xb, yb);
  const localSheet = keep(register, filledSilhouette.intersect(box(values[0] - 3 * fillet, -insertion - 4 * fillet, values[1] + 3 * fillet, values[2] + 3 * fillet)));
  const attachment = keep(register, box(values[0], -insertion, values[1], values[2]));
  const joined = keep(register, localSheet.add(attachment));
  const expanded = keep(register, joined.offset(fillet, 'Round', 2, 32));
  const closed = keep(register, expanded.offset(-fillet, 'Round', 2, 32));
  const outsideJoined = keep(register, closed.subtract(filledSilhouette));
  const outsideWindow = keep(register, outsideJoined.intersect(box(values[0] - 2 * fillet, -insertion - 3 * fillet, values[1] + 2 * fillet, fillet)));
  const outside = keep(register, outsideWindow.subtract(box(values[0], underlap, values[1], values[2])));
  const base = keep(register, outside.add(box(values[0], -insertion, values[1], 0)));
  return trimmedInterior ? keep(register, base.subtract(trimmedInterior)) : base;
}

/** Flat fill joining a rotated accessory foot to a trimmed sheet edge. */
export function buildRotatedThermoformEdgeFill(wasm, register, {
  edge, trimmedInterior, halfWidthMm, depthMm, underlapMm = EDGE_ATTACHMENT_UNDERLAP_MM,
} = {}) {
  if (!wasm?.CrossSection || !edge || !trimmedInterior) throw new TypeError('A Manifold runtime, edge and trimmed interior are required.');
  const halfWidth = Math.max(0, numberOr(halfWidthMm));
  const depth = Math.max(0, numberOr(depthMm));
  if (halfWidth <= 0 || depth <= 0) throw new RangeError('Rotated edge fill width and depth must be positive.');
  const underlap = Math.max(0, numberOr(underlapMm, EDGE_ATTACHMENT_UNDERLAP_MM));
  const keepValue = (value) => keep(register, value);
  const box = keepValue(new wasm.CrossSection([[[-halfWidth, -depth], [halfWidth, -depth], [halfWidth, underlap], [-halfWidth, underlap]]], 'NonZero'));
  const rotated = keepValue(box.rotate((awaitlessRotation(edge))));
  const placed = keepValue(rotated.translate(edge.p));
  return keepValue(placed.subtract(trimmedInterior));
}

function awaitlessRotation(edge) {
  const tangent = edge?.tangent ?? edge?.tg;
  if (!Array.isArray(tangent) || tangent.length < 2 || !Number.isFinite(Number(tangent[0])) || !Number.isFinite(Number(tangent[1]))) {
    throw new TypeError('A finite edge tangent is required.');
  }
  const length = Math.hypot(Number(tangent[0]), Number(tangent[1]));
  if (length <= 1e-9) throw new RangeError('The edge tangent cannot be zero.');
  return Math.atan2(-Number(tangent[1]) / length, -Number(tangent[0]) / length) * 180 / Math.PI;
}

/** Reinforcement band around the outside boundary and optionally large holes. */
export function buildThermoformReinforcementWall(wasm, register, {
  filledSilhouette, largeHoles = null, widthMm = 0,
  insideMm = EDGE_REINFORCEMENT_INSIDE_MM, includeHoleWalls = true, enabled = true,
} = {}) {
  const width = Math.max(0, numberOr(widthMm));
  const inside = Math.min(Math.max(0, numberOr(insideMm, EDGE_REINFORCEMENT_INSIDE_MM)), width);
  const outside = Math.max(0, width - inside);
  if (!enabled || width <= 0) return { wall: null, insideMm: inside, outsideMm: outside };
  if (!wasm?.CrossSection || !filledSilhouette) throw new TypeError('A CrossSection runtime and filled silhouette are required for reinforcement geometry.');
  const outerBoundary = outside > 0 ? keep(register, filledSilhouette.offset(outside, 'Miter')) : filledSilhouette;
  const innerBoundary = keep(register, filledSilhouette.offset(-inside, 'Miter'));
  let wall = keep(register, outerBoundary.subtract(innerBoundary));
  if (includeHoleWalls && largeHoles) {
    const holeInner = keep(register, largeHoles.offset(inside, 'Miter'));
    const holeOuter = outside > 0 ? keep(register, largeHoles.offset(-outside, 'Miter')) : largeHoles;
    const holeBand = keep(register, keep(register, holeInner.subtract(holeOuter)).intersect(filledSilhouette));
    if (!holeBand.isEmpty()) wall = keep(register, wall.add(holeBand));
  }
  if (wall.isEmpty()) wall = null;
  return { wall, insideMm: inside, outsideMm: outside };
}

/** Subtract attachment cut-outs from the reinforcement wall. */
export function subtractThermoformReinforcementCuts(register, wall, cuts) {
  if (!wall || !cuts) return wall || null;
  const result = keep(register, wall.subtract(cuts));
  return result.isEmpty() ? null : result;
}

/** Union all accumulated clip cut-outs before subtracting them from host regions. */
export function applyThermoformEdgeAttachmentCuts(register, {
  reinforcementWall = null, reinforcementCuts = [], colorSections = null, sheetCuts = [], frameBand = null,
} = {}) {
  const unionSections = (sections) => {
    let combined = null;
    for (const section of sections || []) {
      if (!section || (typeof section.isEmpty === 'function' && section.isEmpty())) continue;
      combined = combined ? keep(register, combined.add(section)) : section;
    }
    return combined;
  };
  const wallCut = unionSections(reinforcementCuts);
  const sheetCut = unionSections(sheetCuts);
  let wall = reinforcementWall || null;
  let band = frameBand || null;
  if (wall && wallCut) {
    wall = keep(register, wall.subtract(wallCut));
    if (wall.isEmpty()) wall = null;
  }
  if (sheetCut) {
    if (colorSections && typeof colorSections[Symbol.iterator] === 'function' && typeof colorSections.set === 'function') {
      for (const [key, section] of colorSections) {
        if (!section) continue;
        const cut = keep(register, section.subtract(sheetCut));
        colorSections.set(key, cut);
      }
    }
    if (band) {
      band = keep(register, band.subtract(sheetCut));
      if (band.isEmpty()) band = null;
    }
  }
  return { reinforcementWall: wall, frameBand: band, colorSections };
}

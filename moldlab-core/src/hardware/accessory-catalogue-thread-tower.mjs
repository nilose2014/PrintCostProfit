import { CATALOGUE, finite, clamp, keep, box, emit } from './accessory-catalogue-shared.mjs?build=2.1.0';

/** Tapered M3 tower with a true inward female-thread crest and an integral edge bridge. */
export function buildThreadTower(runtime, accessory) {
  const def = CATALOGUE.rosca, height = clamp(finite(accessory.alto, def.height), 3, 16);
  const outerRadius = clamp(finite(accessory.diametroExterior, def.radius * 2) / 2, 2.5, 8);
  const outside = clamp(finite(accessory.afuera, 0), 0, 10);
  const centerY = outerRadius + 0.5 + outside;
  const floorMm = clamp(finite(accessory.fondo, 0.8), 0.6, Math.min(1.5, height * 0.35));
  const nominalDiameter = clamp(finite(accessory.diametroRosca, 3), 1.5, 6);
  const pitch = clamp(finite(accessory.paso, 0.5), 0.2, 1.2);
  const radialClearance = clamp(Math.abs(finite(accessory.juego, 0.15)), 0.08, 0.4);
  const majorDiameter = nominalDiameter + 2 * radialClearance;
  const availableRadius = outerRadius * 0.8;
  if (availableRadius - majorDiameter / 2 < 0.6) {
    throw new RangeError('La torre M3 no tiene pared suficiente para alojar la rosca hembra. Aumenta el diámetro exterior.');
  }
  const rootDiameter = clamp(finite(accessory.agujero, def.inner * 2), 1.5, majorDiameter - 0.2);
  const rootRadius = rootDiameter / 2;
  const majorRadius = majorDiameter / 2;
  const threadDepth = majorRadius - rootRadius;
  if (threadDepth < 0.12) throw new RangeError('El diámetro del agujero no deja profundidad suficiente para formar la rosca hembra M3.');
  const outsideThreadLength = Math.max(1, height - floorMm);
  const handles = [];
  let tower, profile, helicalRidge, bore, clip, clippedRidge, femaleThreadTool, threadedTower, bridge, merged, solid;
  try {
    tower = keep(handles, runtime.Manifold.cylinder(height, outerRadius, outerRadius * 0.8, 64).translate([0, centerY, 0]));

    // Match the proven legacy female-thread construction used by the loose
    // STL/3MF exports: make a full major-diameter bore, then REMOVE the
    // helical crest from the cutter. Subtracting that cutter from the boss
    // retains the helical ridge of material pointing inward into the hole.
    // The previous native implementation subtracted a threaded stud from a
    // minor-diameter pilot bore; that left the opposite polarity (a groove
    // opening outward) and the viewer showed an almost smooth cylindrical hole.
    const halfWidth = pitch * 0.32;
    profile = keep(handles, runtime.CrossSection.ofPolygons([[
      [rootRadius, -halfWidth],
      [majorRadius, -halfWidth * 0.48],
      [majorRadius, halfWidth * 0.48],
      [rootRadius, halfWidth],
    ]], 'NonZero'));
    const extendedLength = outsideThreadLength + 2 * pitch;
    const divisions = Math.max(48, Math.ceil((extendedLength / pitch) * 48));
    helicalRidge = keep(handles, profile.extrude(extendedLength, divisions, 360 * extendedLength / pitch)
      .translate([0, centerY, floorMm - pitch]));
    bore = keep(handles, runtime.Manifold.cylinder(outsideThreadLength, majorRadius, majorRadius, 96)
      .translate([0, centerY, floorMm]));
    clip = keep(handles, runtime.Manifold.cube([majorRadius * 2 + 4, majorRadius * 2 + 4, outsideThreadLength], true)
      .translate([0, centerY, floorMm + outsideThreadLength / 2]));
    clippedRidge = keep(handles, helicalRidge.intersect(clip));
    femaleThreadTool = keep(handles, bore.subtract(clippedRidge));
    threadedTower = keep(handles, tower.subtract(femaleThreadTool));

    bridge = keep(handles, box(runtime, [Math.max(6, outerRadius * 1.55), centerY - outerRadius + 2.5, 2.4], [0, (centerY - outerRadius - 2.5) / 2, 1.2]));
    merged = keep(handles, runtime.Manifold.union([threadedTower, bridge]));
    solid = merged;
    if (solid.status() !== 'NoError' || solid.volume() <= 0) throw new Error('La torre M3 con rosca hembra no ha generado un sólido Manifold válido.');
    const output = emit(runtime, accessory, accessory.frame, [{ solid, suffix: 'rosca', role: 'rosca', name: 'Torre con rosca hembra M3' }], {
      outerDiameterMm: outerRadius * 2, pilotDiameterMm: rootDiameter, heightMm: height,
      topDiameterMm: outerRadius * 1.6, blindFloorMm: floorMm, outsideOffsetMm: outside,
      bridgeWidthMm: Math.max(6, outerRadius * 1.55), edgeContactOffsetMm: -0.30, bridgeThicknessMm: 2.4,
      threadType: 'helical-trapezoid-female', threadStandard: 'M3x0.5', threadNominalDiameterMm: nominalDiameter,
      threadMajorDiameterMm: majorDiameter, threadMinorDiameterMm: rootDiameter,
      threadPitchMm: pitch, threadDepthMm: threadDepth, threadRadialClearanceMm: radialClearance,
      threadLengthMm: outsideThreadLength, threadTurns: Number((outsideThreadLength / pitch).toFixed(3)),
      threadSegmentsPerTurn: 48, threadAxisLocalMm: [0, centerY],
      threadGeometryPolarity: 'female-inward-crest',
      threadConstruction: 'major-bore-minus-helical-crest',
      femaleThreadIncludedInPrintableMesh: true,
    }, { edgeAttachmentOverlapMm: 0.30 });
    solid = null;
    return output;
  } finally {
    for (const h of handles.reverse()) { try { h?.delete?.(); } catch { /* consumed by Manifold boolean operations */ } }
    try { solid?.delete?.(); } catch { /* best effort */ }
  }
}

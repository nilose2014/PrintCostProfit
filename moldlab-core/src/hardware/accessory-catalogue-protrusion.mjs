import { UNION, finite, clamp, keep, box, cylinderX, emit, EDGE_ATTACHMENT_OVERLAP_MM } from './accessory-catalogue-shared.mjs?build=2.1.0';

export function buildSalienteTab(runtime, accessory, sheetThicknessMm = 0.6) {
  const thickness = clamp(finite(sheetThicknessMm, 0.6), 0.4, 2.5);
  const sale = clamp(finite(accessory.sale, UNION.protrusion), 0, 10);
  const entra = clamp(finite(accessory.entra, 2), 0.01, 8);
  const width = UNION.tabWidth, radius = UNION.axleRadius;
  const handles = [];
  let strap, axle, halfSpace, halfAxle, tab, outer, inner, cRing, mouth, clip;
  try {
    strap = keep(handles, box(runtime, [width, sale + entra, thickness], [0, (sale - entra) / 2, thickness / 2]));
    axle = keep(handles, cylinderX(runtime, width, radius, [0, sale, 0], 48));
    halfSpace = keep(handles, box(runtime, [width + 2, radius * 2 + 2, radius * 2 + 2], [0, sale + radius + 1, radius + 1]));
    halfAxle = keep(handles, axle.intersect(halfSpace));
    tab = keep(handles, strap.add(halfAxle));
    // C clip with a controlled mouth sized for two laminate tabs.
    const innerRadius = radius + UNION.play;
    const outerRadius = innerRadius + 1.1;
    outer = keep(handles, cylinderX(runtime, width - 1, outerRadius, [0, sale, 0], 64));
    inner = keep(handles, cylinderX(runtime, width + 0.2, innerRadius, [0, sale, 0], 64));
    cRing = keep(handles, outer.subtract(inner));
    const mouthHeight = 2 * thickness + 0.8;
    mouth = keep(handles, box(runtime, [width + 2, outerRadius * 2 + 2, mouthHeight], [0, sale - outerRadius, 0]));
    clip = keep(handles, cRing.subtract(mouth));
    const giroCorrection = width / 2 * Math.tan(Math.abs(clamp(finite(accessory.giro, 0), -45, 45)) * Math.PI / 180);
    const output = emit(runtime, accessory, accessory.frame, [
      { solid: tab, suffix: 'saliente-pestana', role: 'saliente-tab', name: 'Pestaña con eje redondeado', color: '#d5aa72', outwardOffset: giroCorrection },
      { solid: clip, suffix: 'saliente-pinza', role: 'saliente-clip', name: 'Pinza en C desmontable', color: '#8198ab', outwardOffset: giroCorrection },
    ], {
      sheetThicknessMm: thickness, tabWidthMm: width, protrusionMm: sale, edgeContactOffsetMm: -EDGE_ATTACHMENT_OVERLAP_MM, requestedLegacyInsetMm: entra,
      axleDiameterMm: radius * 2, clipInnerRadiusMm: radius + UNION.play,
      clipOuterRadiusMm: radius + UNION.play + 1.1, clipMouthMm: mouthHeight,
      separatePrintablePart: true,
    });
    tab = null; clip = null;
    return output;
  } finally {
    for (const h of handles.reverse()) { try { h?.delete?.(); } catch { /* consumed */ } }
  }
}

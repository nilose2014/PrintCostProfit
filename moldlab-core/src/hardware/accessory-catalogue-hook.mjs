import { CATALOGUE, SIZE, finite, clamp, keep, sectionRectangle, emit, EDGE_ATTACHMENT_OVERLAP_MM } from './accessory-catalogue-shared.mjs?build=2.1.0';

/** Open question-mark hook; its throat and tip are real geometry, not a block proxy. */
export function buildHook(runtime, accessory) {
  const def = CATALOGUE.gancho, scale = SIZE[accessory.tamano] ?? 1;
  const manual = accessory.tamano === 'mano' && finite(accessory.diametro, 0) > 0;
  const inner = Math.max(0.5, manual ? finite(accessory.diametro, 0) / 2 : def.inner * scale);
  const width = Math.max(0.8, finite(accessory.cuerpo, 0) > 0 ? finite(accessory.cuerpo, 0) : def.width * (inner / def.inner));
  const mid = inner + width / 2, outer = inner + width;
  const outside = clamp(finite(accessory.afuera, 0), 0, 10);
  const centerY = mid + 0.6 * inner + 0.5 + outside;
  const stemDepth = Math.max(2.5, finite(accessory.entra, 2));
  const tipAngle = -35 * Math.PI / 180;
  const points = [];
  const reflected = !!accessory.reves;
  const project = (x, y) => [reflected ? -x : x, y];
  // Outer arc runs over the crown and down to the open, downward-facing tip.
  for (let degree = -35; degree <= 180; degree += 5) {
    const a = degree * Math.PI / 180;
    points.push(project(mid + outer * Math.cos(a), centerY + outer * Math.sin(a)));
  }
  for (let degree = 180; degree >= -35; degree -= 5) {
    const a = degree * Math.PI / 180;
    points.push(project(mid + inner * Math.cos(a), centerY + inner * Math.sin(a)));
  }
  const end = project(mid + mid * Math.cos(tipAngle), centerY + mid * Math.sin(tipAngle));
  // Include the rounded hook nose in the profile. The stem overlaps the left end of the curved band.
  const handles = [];
  let hookSection, stem, nose, joined, solid;
  try {
    hookSection = keep(handles, runtime.CrossSection.ofPolygons([points], 'Positive'));
    stem = keep(handles, sectionRectangle(runtime, width, centerY + stemDepth, (centerY - stemDepth) / 2));
    nose = keep(handles, runtime.CrossSection.circle(width / 2, 32).translate(end));
    joined = keep(handles, runtime.CrossSection.union([hookSection, stem, nose]));
    solid = keep(handles, joined.extrude(2.4));
    const giroCorrection = width / 2 * Math.tan(Math.abs(clamp(finite(accessory.giro, 0), -45, 45)) * Math.PI / 180);
    const output = emit(runtime, accessory, accessory.frame, [{ solid, suffix: 'gancho', role: 'gancho', name: 'Gancho abierto de seguridad', outwardOffset: giroCorrection }], {
      innerDiameterMm: 2 * inner, bodyWidthMm: width, outsideOffsetMm: outside,
      reversed: reflected, tipAngleDeg: -35, edgeContactOffsetMm: -EDGE_ATTACHMENT_OVERLAP_MM, thicknessMm: 2.4,
    });
    solid = null;
    return output;
  } finally {
    for (const h of handles.reverse()) { try { h?.delete?.(); } catch { /* consumed */ } }
    try { solid?.delete?.(); } catch { /* best effort */ }
  }
}

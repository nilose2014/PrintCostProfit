import { CATALOGUE, SIZE, finite, clamp, keep, box, emit, EDGE_ATTACHMENT_OVERLAP_MM } from './accessory-catalogue-shared.mjs?build=2.1.0';

function ringMeasures(accessory, type) {
  const def = CATALOGUE[type], scale = SIZE[accessory.tamano] ?? 1;
  const manual = accessory.tamano === 'mano' && finite(accessory.diametro, 0) > 0
    ? finite(accessory.diametro, 0) / 2 : null;
  const radius = Math.max(1.5, manual ?? def.radius * scale);
  const inner = Math.max(0.3, Math.min(radius - 0.8,
    finite(accessory.agujero, 0) > 0 ? finite(accessory.agujero, 0) / 2 : def.inner * radius / def.radius));
  return { radius, inner, width: radius - inner, outside: clamp(finite(accessory.afuera, 0), 0, 10) };
}

/** Flat ring/eyelet connected to the sheet by a continuous integral neck. */
export function buildEyelet(runtime, accessory, type, sheetThicknessMm = 0.6) {
  const m = ringMeasures(accessory, type);
  const rounded = type === 'argolla' && accessory.forma !== 'plana';
  const thickness = rounded
    ? clamp(finite(accessory.grosor, 2), 0.6, 5)
    : clamp(finite(sheetThicknessMm, 0.6), 0.4, 2.5);
  const centerY = m.radius + 0.5 + m.outside;
  const bridgeWidth = clamp(m.width * 0.9, 1.2, 4.2);
  const bridgeEnd = centerY - m.radius + Math.max(0.8, bridgeWidth * 0.35);
  const handles = [];
  let outer, inner, ring, bridge, section, solid;
  try {
    if (rounded) {
      // Port of the original rounded argolla: a revolved radial profile with vertical walls and a semicircular crown.
      const crownRadius = Math.min(m.width / 2, thickness);
      const crownBase = Math.max(0, thickness - crownRadius);
      const middleRadius = (m.radius + m.inner) / 2;
      const profilePoints = [[m.inner, 0], [m.radius, 0], [m.radius, crownBase]];
      for (let step = 0; step <= 24; step += 1) {
        const angle = Math.PI * step / 24;
        profilePoints.push([middleRadius + crownRadius * Math.cos(angle), crownBase + crownRadius * Math.sin(angle)]);
      }
      const profile = keep(handles, runtime.CrossSection.ofPolygons([profilePoints], 'Positive'));
      ring = keep(handles, profile.revolve(64).translate([0, centerY, 0]));
    } else {
      outer = keep(handles, runtime.CrossSection.circle(m.radius, 64).translate([0, centerY]));
      inner = keep(handles, runtime.CrossSection.circle(m.inner, 64).translate([0, centerY]));
      ring = keep(handles, outer.subtract(inner));
      ring = keep(handles, ring.extrude(thickness));
      ring = keep(handles, ring.translate([0, 0, 0]));
    }
    bridge = keep(handles, box(runtime, [bridgeWidth, Math.max(2, bridgeEnd + 2), thickness], [0, (bridgeEnd - 2) / 2, thickness / 2]));
    solid = keep(handles, runtime.Manifold.union([ring, bridge]));
    if (solid.status() !== 'NoError') throw new Error(`The native ${type} ring and bridge do not form a valid solid.`);
    const output = emit(runtime, accessory, accessory.frame, [{ solid, suffix: type, role: type, name: type === 'argolla' ? 'Argolla paramétrica' : 'Arito de unión' }], {
      outerDiameterMm: 2 * m.radius, holeDiameterMm: 2 * m.inner, sectionWidthMm: m.width,
      thicknessMm: thickness, outsideOffsetMm: m.outside, bridgeWidthMm: bridgeWidth, edgeContactOffsetMm: -EDGE_ATTACHMENT_OVERLAP_MM,
      profile: rounded ? 'rounded-revolved' : 'flat',
      requestedThicknessMm: rounded ? clamp(finite(accessory.grosor, 2), 0.6, 5) : thickness,
    });
    solid = null;
    return output;
  } finally {
    for (const h of handles.reverse()) { try { h?.delete?.(); } catch { /* consumed by downstream Manifold operation */ } }
    try { solid?.delete?.(); } catch { /* best effort */ }
  }
}

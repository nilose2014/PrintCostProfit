/**
 * Native MoldLab implementation of the original PCP split threaded neck and cap.
 * All geometry is built with MoldLab Manifold; no legacy motor is imported.
 * Coordinates follow the original edge-local frame: X across the edge, +Y out,
 * +Z above the sheet. Dimensions are millimetres.
 */
import { inspectThermoformNeckFit } from '../analysis/hardware-fit-analysis.mjs?build=2.1.0';

// The threaded barrel overlaps the exterior rim slightly. The continuation foot
// stays inboard and has a longitudinal relief so it cannot bridge across the male thread.
const EDGE_ATTACHMENT_OVERLAP_MM = 0.30;
const FOOT_INBOARD_OVERLAP_MM = 0.15;
const THREAD_FOOT_CLEARANCE_MM = 0.35;
const NECK_FAMILY_OUTWARD_CORRECTION_MM = 1.25;
// Dimensional baseline for the PCP printable neck assembly. The values are
// declared as manufacturing fields, then mapped to the geometry API's Spanish
// property names; no legacy implementation is loaded at runtime.
const NECK_MANUFACTURING_FIELDS = Object.freeze([
  ['nominalDiameter', 'diametro', 10], ['threadPitch', 'paso', 2],
  ['threadDepth', 'hondo', 1], ['crestFlat', 'cresta', 0.4], ['rootFlat', 'raiz', 0.4],
  ['engagementLength', 'largo', 6], ['leadChamfer', 'chaflan', 0.3],
  ['entryRelief', 'entrada', 0.6], ['radialClearance', 'juego', 0.3],
  ['wallThickness', 'pared', 1.7], ['deeperEngagement', 'masHonda', 1], ['roofThickness', 'techo', 0.8],
]);
const DEFAULTS = Object.freeze(Object.fromEntries(
  NECK_MANUFACTURING_FIELDS.map(([, geometryKey, value]) => [geometryKey, value]),
));
const ASA_TYPES = new Set(['reforzado', 'aro', 'oreja', 'cabeza', 'no']);
const finite = (v, d) => Number.isFinite(Number(v)) ? Number(v) : d;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const keep = (list, value) => { if (value) list.push(value); return value; };

function profileRadius(o, u) {
  const radius = o.diametro / 2, root = radius - o.hondo;
  const flank = (o.paso - o.cresta - o.raiz) / 2;
  if (!(flank > 0)) throw new RangeError('The neck thread pitch must exceed crest and root flats.');
  u = ((u % o.paso) + o.paso) % o.paso;
  if (u > o.paso / 2) u = o.paso - u;
  if (u <= o.cresta / 2) return radius;
  if (u <= o.cresta / 2 + flank) return radius - ((u - o.cresta / 2) / flank) * o.hondo;
  return root;
}
function makeThreadSection(runtime, o, extra = 0) {
  const points = [];
  for (let i = 0; i < 72; i += 1) {
    const angle = 2 * Math.PI * i / 72;
    const r = profileRadius(o, (-angle / (2 * Math.PI)) * o.paso) + extra;
    points.push([r * Math.cos(angle), r * Math.sin(angle)]);
  }
  return runtime.CrossSection.ofPolygons([points], 'NonZero');
}
function meshFrom(solid) {
  const source = solid.getMesh(), count = source.vertProperties.length / source.numProp;
  const vert = new Float32Array(count * 3);
  for (let i = 0; i < count; i += 1) {
    vert[i * 3] = source.vertProperties[i * source.numProp];
    vert[i * 3 + 1] = source.vertProperties[i * source.numProp + 1];
    vert[i * 3 + 2] = source.vertProperties[i * source.numProp + 2];
  }
  return { vert, tri: Uint32Array.from(source.triVerts) };
}
function placedAtEdge(solid, frame, giro = 0, outward = 0) {
  const t = frame.t || [1, 0], n = frame.n || [t[1], -t[0]];
  // Use the outward normal rather than tangent winding. Local +Y is the
  // edge-local outward axis; this keeps split-neck halves, foot and cap on the
  // same side for clockwise and counter-clockwise contour rings.
  const angle = Math.atan2(-n[0], n[1]) * 180 / Math.PI + giro;
  return solid.rotate([0, 0, angle]).translate([frame.p[0] + n[0] * outward, frame.p[1] + n[1] * outward, 0]);
}
function emit(accessory, frame, role, name, solid, metadata, color, { giro = 0, outward = 0 } = {}) {
  const placed = placedAtEdge(solid, frame, giro, outward);
  try {
    const malla = meshFrom(placed), bounds = placed.boundingBox();
    if (!malla.vert.length || !malla.tri.length) throw new Error(`Native neck part ${role} is empty.`);
    return {
      id: `${accessory.id}-${role}`, role, nombre: name, tipo: 'cuello', color,
      malla, mallaImpresion: malla,
      metadata: {
        nativeParametric: true, originalCatalogue: 'PCP split threaded neck', component: role,
        ...metadata, volumeMm3: Number(placed.volume().toFixed(4)), triangleCount: malla.tri.length / 3,
        boundsMm: { min: [...bounds.min], max: [...bounds.max] },
      },
    };
  } finally { placed.delete(); }
}
function buildFullNeck(runtime, o, m, handles) {
  const section = keep(handles, makeThreadSection(runtime, o));
  const extended = o.largo + o.paso * 2;
  const turns = extended / o.paso;
  const twisted = keep(handles, section.extrude(extended, Math.ceil(turns * 72), 360 * extended / o.paso).translate([0, 0, -o.paso]));
  const straight = keep(handles, runtime.Manifold.cylinder(o.largo - o.entrada, m.radius + 1, m.radius + 1, 72));
  const cone = keep(handles, runtime.Manifold.cylinder(o.entrada, m.radius, m.rootRadius, 72).translate([0, 0, o.largo - o.entrada]));
  const limiter = keep(handles, straight.add(cone));
  const trimmed = keep(handles, twisted.intersect(limiter));
  if (trimmed.status() !== 'NoError') throw new Error('The native split neck thread is not a valid Manifold solid.');
  // The original neck axis lies along +Y, with its split plane on the build plate.
  return keep(handles, trimmed.rotate([-90, 0, 0]).translate([0, -0.01, 0]));
}
function makeHalf(runtime, full, o, m, upper, handles) {
  const box = keep(handles, runtime.Manifold.cube([o.diametro + 4, o.largo + 4, o.diametro + 4], true)
    .translate([0, o.largo / 2, (upper ? 1 : -1) * (m.radius + 2) / 2]));
  let half = keep(handles, full.intersect(box));
  if (!upper) half = keep(handles, half.rotate([0, 180, 0]));
  if (o.chaflan > 0) {
    // Tiny lead-in chamfer at the split face avoids a sharp first-layer ridge.
    const c = Math.min(o.chaflan, m.radius * 0.18);
    const wedge = keep(handles, runtime.CrossSection.ofPolygons([[[-(m.radius - c), 0], [m.radius - c, 0], [m.radius - c + 2 * m.radius, 2 * m.radius], [-(m.radius - c) - 2 * m.radius, 2 * m.radius]]], 'NonZero')
      .extrude(o.largo + 2).rotate([90, 0, 0]).translate([0, o.largo + 1, 0]));
    const chamfered = keep(handles, half.intersect(wedge));
    half = chamfered;
  }
  if (half.status() !== 'NoError' || half.volume() <= 0) throw new Error(`The native ${upper ? 'front' : 'rear'} neck half is invalid.`);
  return half;
}

/**
 * Female-thread generator scoped only to the detachable thermoform neck cap.
 * Keep the shared buildThreadedBoss() unchanged: the mould-set screw bosses
 * use that generic cutter and must not inherit this cap-specific polarity.
 */
function buildFemaleThreadedCapBoss(runtime, options = {}) {
  const read = (name, value, min, max) => {
    const n = Number(value);
    if (!Number.isFinite(n) || n < min || n > max) {
      throw new RangeError(`${name} must be between ${min} and ${max} mm.`);
    }
    return n;
  };
  const outerDiameter = read('outerDiameter', options.outerDiameter ?? 14, 4, 30);
  const height = read('height', options.height ?? 8, 2, 30);
  const nominalDiameter = read('nominalDiameter', options.nominalDiameter ?? 10, 1.5, outerDiameter - 1);
  const pitch = read('pitch', options.pitch ?? 2, 0.2, 4);
  const clearance = read('clearance', options.clearance ?? 0.3, 0, 0.5);
  const threadDepth = read('threadDepth', options.threadDepth ?? 1, 0.08, Math.min(1.5, nominalDiameter * 0.25));
  const femaleMajorDiameter = nominalDiameter + 2 * clearance;
  const majorRadius = femaleMajorDiameter / 2;
  const minorRadius = majorRadius - threadDepth;
  if (femaleMajorDiameter >= outerDiameter - 0.2) {
    throw new RangeError('The female thread leaves insufficient cap wall thickness.');
  }
  if (minorRadius <= 0.45) throw new RangeError('The female thread core diameter is too small.');

  const halfWidth = pitch * 0.32;
  const extendedLength = height + pitch * 2;
  const segmentsPerTurn = Math.max(16, Math.min(64, Math.round(options.segmentsPerTurn ?? 48)));
  const divisions = Math.max(16, Math.ceil((extendedLength / pitch) * segmentsPerTurn));
  const profile = runtime.CrossSection.ofPolygons([[
    [minorRadius, -halfWidth],
    [majorRadius, -halfWidth * 0.48],
    [majorRadius, halfWidth * 0.48],
    [minorRadius, halfWidth],
  ]]);
  const outer = runtime.Manifold.cylinder(height, outerDiameter / 2, outerDiameter / 2, 64);
  const bore = runtime.Manifold.cylinder(height + 0.2, majorRadius, majorRadius, 96).translate([0, 0, -0.1]);
  let ridge;
  let boreWithFemaleCrest;
  try {
    ridge = profile.extrude(extendedLength, divisions, 360 * extendedLength / pitch, [1, 1])
      .translate([0, 0, -pitch]);
    // Remove the helix from the bore volume. That preserves it as material
    // projecting into the cap bore: the female-thread crest faces inward.
    boreWithFemaleCrest = bore.subtract(ridge);
    if (boreWithFemaleCrest.status() !== 'NoError') {
      throw new Error('The cap female-thread bore profile is invalid.');
    }
    const solid = outer.subtract(boreWithFemaleCrest);
    if (solid.status() !== 'NoError' || solid.volume() <= 0) {
      solid.delete();
      throw new Error('The cap did not produce valid female-thread geometry.');
    }
    return {
      solid,
      metadata: {
        outerDiameterMm: outerDiameter, heightMm: height, nominalDiameterMm: nominalDiameter,
        pitchMm: pitch, clearanceMm: clearance, threadDepthMm: threadDepth,
        femaleMajorDiameterMm: femaleMajorDiameter, femaleMinorDiameterMm: minorRadius * 2,
        threadPolarity: 'female-inward-crest', threadTurns: height / pitch,
      },
    };
  } finally {
    try { profile.delete(); } catch { /* best effort */ }
    try { outer.delete(); } catch { /* best effort */ }
    try { bore.delete(); } catch { /* best effort */ }
    try { ridge?.delete(); } catch { /* best effort */ }
    try { boreWithFemaleCrest?.delete(); } catch { /* best effort */ }
  }
}

function buildCapBody(runtime, o, m, handles) {
  const height = m.capThreadDepth + o.techo;
  const boss = buildFemaleThreadedCapBoss(runtime, {
    outerDiameter: 2 * m.outerRadius, height,
    nominalDiameter: o.diametro, pitch: o.paso,
    clearance: o.juego, threadDepth: o.hondo,
    segmentsPerTurn: 48,
  });
  keep(handles, boss.solid);
  // The generic female threaded boss is a through-bored tube. A closure cap
  // must have a blind end, so add a roof disk that overlaps the outer wall and
  // closes the helical bore at the top before opening only the inlet at z=0.
  const roofThickness = Math.max(0.8, o.techo);
  const roof = keep(handles, runtime.Manifold.cylinder(roofThickness + 0.2,
    m.outerRadius + 0.08, m.outerRadius + 0.08, 64)
    .translate([0, 0, height - roofThickness - 0.1]));
  const capped = keep(handles, boss.solid.add(roof));
  const mouth = keep(handles, runtime.Manifold.cylinder(o.hondo + 0.4,
    m.radius + o.juego + 0.4, m.rootRadius + o.juego - 0.01, 64));
  const bored = keep(handles, capped.subtract(mouth));
  if (bored.status() !== 'NoError') throw new Error('The native threaded cap inlet is invalid.');
  return { solid: bored, height, thread: boss.metadata };
}
function buildLoopHandle(runtime, type, zTop, handles) {
  const reinforced = type === 'reforzado';
  const outer = reinforced ? 5 : 4, inner = 2, thickness = reinforced ? 3.5 : 2.5;
  const sectionOuter = keep(handles, runtime.CrossSection.circle(outer, 64).translate([0, outer]));
  const sectionInner = keep(handles, runtime.CrossSection.circle(inner, 64).translate([0, outer]));
  const annulus = keep(handles, sectionOuter.subtract(sectionInner));
  const loop = keep(handles, annulus.extrude(thickness).rotate([90, 0, 0]).translate([0, thickness / 2, zTop + outer - 0.6]));
  const base = keep(handles, runtime.Manifold.cylinder(reinforced ? 1.8 : 1.3, reinforced ? 4 : 2.4, reinforced ? 2.2 : 1.5, 48)
    .translate([0, 0, zTop - 0.4]));
  // The former loop handle had a base boss but no upright web between that
  // boss and the lower arc of the ring. The ring therefore became a third,
  // floating shell above the cap (an empty Z interval in Orca preview).
  // This slim web overlaps both the boss and the lower ring arc, preserving a
  // printable single-solid handle instead of hiding the detached shell.
  const bridgeHeight = outer + 0.4;
  const bridge = keep(handles, runtime.Manifold.cube([3.2, thickness + 0.6, bridgeHeight], true)
    .translate([0, 0, zTop + outer / 2 - 0.4]));
  return keep(handles, runtime.Manifold.union([loop, base, bridge]));
}
function buildEarHandle(runtime, zTop, handles) {
  const width = 10, radius = 5, hole = 2, height = 9, thick = 4;
  const profile = keep(handles, runtime.CrossSection.ofPolygons([[[-radius, 0], [radius, 0], [radius, height - radius], [-radius, height - radius]]], 'NonZero'));
  const round = keep(handles, runtime.CrossSection.circle(radius, 64).translate([0, height - radius]));
  const bodySection = keep(handles, profile.add(round));
  const holeSection = keep(handles, runtime.CrossSection.circle(hole, 48).translate([0, height - radius]));
  const cutSection = keep(handles, bodySection.subtract(holeSection));
  return keep(handles, cutSection.extrude(thick).rotate([90, 0, 0]).translate([0, thick / 2, zTop - 0.4]));
}
function buildHeadHandle(runtime, zTop, radius, handles) {
  const layers = [];
  const steps = 12, height = 6;
  for (let i = 0; i < steps; i += 1) {
    const z0 = zTop - 0.2 + height * i / steps, z1 = zTop - 0.2 + height * (i + 1) / steps;
    const r0 = radius * Math.sqrt(Math.max(0.06, 1 - ((i / steps) ** 2)));
    const r1 = radius * Math.sqrt(Math.max(0.01, 1 - (((i + 1) / steps) ** 2)));
    layers.push(keep(handles, runtime.Manifold.cylinder(z1 - z0, r0, Math.max(0.15, r1), 48).translate([0, 0, z0])));
  }
  const dome = keep(handles, runtime.Manifold.union(layers));
  const tunnel = keep(handles, runtime.Manifold.cylinder(2 * radius + 2, 1.5, 1.5, 48).rotate([0, 90, 0]).translate([-radius - 1, 0, zTop + 2]));
  return keep(handles, dome.subtract(tunnel));
}
function buildCap(runtime, o, m, handles, asa) {
  const cap = buildCapBody(runtime, o, m, handles);
  let solid = cap.solid;
  if (asa === 'reforzado' || asa === 'aro') {
    const handle = buildLoopHandle(runtime, asa, cap.height, handles);
    solid = keep(handles, solid.add(handle));
  } else if (asa === 'oreja') {
    const handle = buildEarHandle(runtime, cap.height, handles);
    solid = keep(handles, solid.add(handle));
  } else if (asa === 'cabeza') {
    const handle = buildHeadHandle(runtime, cap.height, m.outerRadius - 1.5, handles);
    solid = keep(handles, solid.add(handle));
  }
  return { solid, height: cap.height, asa, thread: cap.thread };
}

/** Build original front/rear half-necks and their separate threaded closure cap. */
export function buildThermoformNeck(runtime, accessory, { includeRear = false, sheetThicknessMm = 1 } = {}) {
  if (!runtime?.Manifold || !runtime?.CrossSection) throw new TypeError('A MoldLab Manifold runtime is required.');
  if (!accessory?.frame?.p) throw new TypeError('A positioned neck accessory is required.');
  const o = {
    ...DEFAULTS,
    diametro: clamp(finite(accessory.diametro, DEFAULTS.diametro), 6, 14),
    paso: clamp(finite(accessory.paso, DEFAULTS.paso), 0.8, 2.5),
    hondo: clamp(finite(accessory.hondo, DEFAULTS.hondo), 0.3, 1.5),
    largo: clamp(finite(accessory.largoRosca ?? accessory.largo, DEFAULTS.largo), 3, 18),
    chaflan: clamp(finite(accessory.chaflan, DEFAULTS.chaflan), 0, 0.8),
    entrada: clamp(finite(accessory.entrada, DEFAULTS.entrada), 0.2, 1.2),
    juego: clamp(Math.abs(finite(accessory.juego, DEFAULTS.juego)), 0.16, 0.5),
    pared: clamp(finite(accessory.pared, DEFAULTS.pared), 1.0, 3),
    masHonda: clamp(finite(accessory.masHonda, DEFAULTS.masHonda), 0.3, 2),
    techo: Math.max(0.8, clamp(finite(accessory.techo, DEFAULTS.techo), 0.5, 2)),
  };
  o.entrada = Math.min(o.entrada, o.largo * 0.45);
  const requestedCrest = Math.max(0, finite(accessory.cresta, DEFAULTS.cresta));
  const requestedRoot = Math.max(0, finite(accessory.raiz, DEFAULTS.raiz));
  if (requestedCrest + requestedRoot >= o.paso) throw new RangeError('The neck thread pitch must exceed crest and root flats.');
  const minimumThreadFlat = 0.2;
  o.cresta = Math.max(minimumThreadFlat, Math.min(requestedCrest, o.paso * 0.3));
  o.raiz = Math.max(minimumThreadFlat, Math.min(requestedRoot, o.paso * 0.3));
  o.hondo = Math.min(o.hondo, o.diametro / 2 - 1.2);
  const radius = o.diametro / 2, rootRadius = radius - o.hondo;
  const m = { radius, rootRadius, outerRadius: radius + o.juego + o.pared,
    capThreadDepth: o.largo + o.masHonda, capHeight: o.largo + o.masHonda + o.techo };
  const asa = ASA_TYPES.has(accessory.asa) ? accessory.asa : 'reforzado';
  const giro = clamp(finite(accessory.giro, 0), -45, 45);
  const requestedOutsideOffset = clamp(finite(accessory.afuera, 0), 0, 10);
  const outside = requestedOutsideOffset + NECK_FAMILY_OUTWARD_CORRECTION_MM;
  const handles = [];
  let full, front, rear, cap, foot;
  try {
    full = buildFullNeck(runtime, o, m, handles);
    front = makeHalf(runtime, full, o, m, true, handles);
    if (includeRear) rear = makeHalf(runtime, full, o, m, false, handles);
    cap = buildCap(runtime, o, m, handles, asa);
    const fitAssessment = inspectThermoformNeckFit({
      nozzleWidthMm: clamp(finite(accessory.nozzleWidthMm, 0.4), 0.2, 1.2),
      capWallMm: o.pared, capRoofMm: o.techo, radialClearanceMm: o.juego,
      threadCrestMm: o.cresta, threadRootFlatMm: o.raiz,
    });
    const metadata = {
      fitAssessment, requestedRadialClearanceMm: clamp(Math.abs(finite(accessory.juego, 0.3)), 0.05, 0.5),
      requestedCapWallMm: clamp(finite(accessory.pared, DEFAULTS.pared), 0, 3),
      requestedCapRoofMm: clamp(finite(accessory.techo, DEFAULTS.techo), 0.5, 2),
      requestedThreadCrestMm: requestedCrest, requestedThreadRootFlatMm: requestedRoot,
      thread: 'helical-trapezoid-right-hand', majorDiameterMm: o.diametro,
      rootDiameterMm: rootRadius * 2, pitchMm: o.paso, threadDepthMm: o.hondo,
      crestMm: o.cresta, rootFlatMm: o.raiz, lengthMm: o.largo,
      leadInChamferMm: o.chaflan, conicalEntryMm: o.entrada,
      radialClearanceMm: o.juego, capWallMm: o.pared,
      capExtraDepthMm: o.masHonda, capRoofMm: o.techo, capOuterDiameterMm: m.outerRadius * 2,
      handle: asa, outwardOffsetMm: requestedOutsideOffset, appliedOutwardOffsetMm: outside, edgeAttachment: 'outside-rim-overlap',
      outsideCorrectionMm: NECK_FAMILY_OUTWARD_CORRECTION_MM, minimumOutsideOverlapMm: EDGE_ATTACHMENT_OVERLAP_MM,
    };
    const output = [
      emit(accessory, accessory.frame, 'neck-front', 'Conector roscado · media rosca delantera', front, { ...metadata, half: 'front' }, '#8795a5', { giro, outward: outside }),
    ];
    // The original PCP neck has a continuation foot that keys the threaded
    // socket into the laminate edge. Without it the neck floats against the
    // silhouette and appears as a detached accessory in the preview.
    const sheet = clamp(finite(sheetThicknessMm, 1), 0.4, 3);
    const footWidth = Math.max(o.diametro + 2 * o.pared, 10);
    const footDepth = Math.max(4, Math.min(8, o.largo * 0.7));
    // The original full-width plate crossed underneath the male threaded barrel.
    // In Orca this was sliced as solid material inside the female-thread entry,
    // so the cap could no longer start threading. Keep the continuation foot
    // on the inboard side of the rim and cut a true axial relief around the
    // complete threaded shaft. The two side rails still fuse into the sheet.
    const footMaxLocalY = FOOT_INBOARD_OVERLAP_MM;
    const footCenterY = footMaxLocalY - footDepth / 2;
    const footBlank = keep(handles, runtime.Manifold.cube([footWidth, footDepth, sheet], true)
      .translate([0, footCenterY, sheet / 2]));
    const reliefLength = footDepth + 0.8;
    const reliefRadius = radius + THREAD_FOOT_CLEARANCE_MM;
    const relief = keep(handles, runtime.Manifold.cylinder(reliefLength, reliefRadius, reliefRadius, 96)
      .rotate([90, 0, 0]).translate([0, footCenterY, sheet / 2]));
    foot = keep(handles, footBlank.subtract(relief));
    if (foot.status() !== 'NoError' || foot.volume() <= 0) {
      throw new Error('The threaded-neck continuation foot could not preserve the axial thread clearance.');
    }
    output.push(emit(accessory, accessory.frame, 'neck-foot', 'Cuello · pie interior con alivio de rosca', foot,
      { ...metadata, component: 'inboard-thread-relieved-foot', footWidthMm: footWidth, footDepthMm: footDepth,
        footMaxLocalYmm: footMaxLocalY, threadClearanceRadiusMm: Number(reliefRadius.toFixed(3)),
        threadClearanceDiameterMm: Number((2 * reliefRadius).toFixed(3)), footInboardOverlapMm: FOOT_INBOARD_OVERLAP_MM,
        edgeContactOverlapMm: EDGE_ATTACHMENT_OVERLAP_MM, sheetThicknessMm: sheet }, '#8795a5', { giro, outward: outside }));
    foot = null;
    if (rear) {
      const rearPart = emit(accessory, accessory.frame, 'neck-rear', 'Conector roscado · media rosca posterior', rear, { ...metadata, half: 'rear', rotatedAboutAxisDeg: 180 }, '#9eabb8', { giro, outward: outside });
      rearPart.side = 'rear'; output.push(rearPart);
    }
    const capLocal = cap.solid.translate([0, o.largo + 3 + m.outerRadius, 0]);
    handles.push(capLocal);
    const capFrameNormal = accessory.frame.n || [accessory.frame.t?.[1] ?? 0, -(accessory.frame.t?.[0] ?? 1)];
    const capFrameAngle = Math.atan2(-capFrameNormal[0], capFrameNormal[1]) + giro * Math.PI / 180;
    const capAxisOffset = o.largo + 3 + m.outerRadius;
    const capAxisCenterMm = [
      accessory.frame.p[0] + capFrameNormal[0] * outside - Math.sin(capFrameAngle) * capAxisOffset,
      accessory.frame.p[1] + capFrameNormal[1] * outside + Math.cos(capFrameAngle) * capAxisOffset,
    ];
    const capRoofThickness = Math.max(0.8, o.techo);
    output.push(emit(accessory, accessory.frame, 'neck-cap', `Tapa roscada · asa ${asa}`, capLocal, {
      ...metadata, component: 'threaded-cap', printableSeparately: true, capHeightMm: m.capHeight,
      threadType: 'helical-trapezoid-female', femaleThreadIncludedInPrintableMesh: true,
      threadPolarity: cap.thread?.threadPolarity || 'female-inward-crest',
      femaleThreadMajorDiameterMm: cap.thread?.femaleMajorDiameterMm,
      femaleThreadMinorDiameterMm: cap.thread?.femaleMinorDiameterMm,
      threadAxisCenterMm: capAxisCenterMm,
      femaleThreadStartZMm: o.hondo + 0.4,
      femaleThreadEndZMm: m.capHeight - capRoofThickness - 0.1,
    }, '#a9b5c1', { giro, outward: outside }));
    cap = null;

    // Derive the alignment from the actual threaded barrel only. The inboard
    // continuation rails and the separately printed cap must not pull the male
    // thread out of the rim when the family is aligned.
    const frameNormal = accessory.frame.n || [accessory.frame.t?.[1] ?? 0, -(accessory.frame.t?.[0] ?? 1)];
    const normalLength = Math.hypot(frameNormal[0], frameNormal[1]) || 1;
    const baseNormal = [frameNormal[0] / normalLength, frameNormal[1] / normalLength];
    const giroRad = clamp(finite(accessory.giro, 0), -45, 45) * Math.PI / 180;
    const normal = [baseNormal[0] * Math.cos(giroRad) - baseNormal[1] * Math.sin(giroRad), baseNormal[0] * Math.sin(giroRad) + baseNormal[1] * Math.cos(giroRad)];
    const barrelParts = output.filter((part) => part.role === 'neck-front' || part.role === 'neck-rear');
    let minimumProjection = Infinity;
    for (const part of barrelParts) {
      const vertices = part.malla?.vert || [];
      for (let index = 0; index < vertices.length; index += 3) {
        const dx = vertices[index] - accessory.frame.p[0];
        const dy = vertices[index + 1] - accessory.frame.p[1];
        minimumProjection = Math.min(minimumProjection, dx * normal[0] + dy * normal[1]);
      }
    }
    if (!Number.isFinite(minimumProjection)) throw new Error('Could not measure the outside edge of the native threaded neck.');
    const outwardCorrectionMm = -EDGE_ATTACHMENT_OVERLAP_MM - minimumProjection;
    for (const part of output) {
      const vertices = part.malla.vert;
      if (Math.abs(outwardCorrectionMm) > 1e-7) {
        for (let index = 0; index < vertices.length; index += 3) {
          vertices[index] += normal[0] * outwardCorrectionMm;
          vertices[index + 1] += normal[1] * outwardCorrectionMm;
        }
      }
      // Keep the cap's diagnostic sampling axis aligned with the final mesh.
      // This metadata is consumed by the native thread-polarity regression and
      // by the production/export checks; it must follow the same XY correction.
      if (part.role === 'neck-cap' && Array.isArray(part.metadata.threadAxisCenterMm)) {
        part.metadata.threadAxisCenterMm = [
          part.metadata.threadAxisCenterMm[0] + normal[0] * outwardCorrectionMm,
          part.metadata.threadAxisCenterMm[1] + normal[1] * outwardCorrectionMm,
        ];
      }
      const bounds = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
      for (let index = 0; index < vertices.length; index += 3) for (let axis = 0; axis < 3; axis += 1) {
        bounds.min[axis] = Math.min(bounds.min[axis], vertices[index + axis]);
        bounds.max[axis] = Math.max(bounds.max[axis], vertices[index + axis]);
      }
      let partMinProjection = Infinity, partMaxProjection = -Infinity;
      for (let index = 0; index < vertices.length; index += 3) {
        const projection = (vertices[index] - accessory.frame.p[0]) * normal[0]
          + (vertices[index + 1] - accessory.frame.p[1]) * normal[1];
        partMinProjection = Math.min(partMinProjection, projection);
        partMaxProjection = Math.max(partMaxProjection, projection);
      }
      part.metadata = { ...part.metadata,
        edgeAttachmentCorrectionMm: Number(outwardCorrectionMm.toFixed(4)),
        outwardCorrectionMm: Number(outwardCorrectionMm.toFixed(4)),
        ...(part.role === 'neck-foot'
          ? { footMinimumMeasuredInsideProjectionMm: Number(partMinProjection.toFixed(4)),
              footMaximumMeasuredOutsideProjectionMm: Number(partMaxProjection.toFixed(4)),
              threadClearanceVerified: partMaxProjection <= -0.05 }
          : { minimumMeasuredOutsideProjectionMm: Number(partMinProjection.toFixed(4)) }),
        boundsMm: bounds,
      };
    }
    return output;
  } finally {
    try { foot?.delete?.(); } catch { /* best effort */ }
    for (let i = handles.length - 1; i >= 0; i -= 1) { try { handles[i]?.delete?.(); } catch { /* best effort */ } }
  }
}

export const THERMOFORM_NECK_DEFAULTS = DEFAULTS;
export const THERMOFORM_NECK_HANDLE_TYPES = Object.freeze([...ASA_TYPES]);

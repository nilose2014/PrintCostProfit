/**
 * Native PCP thermoform hinge, ported to MoldLab Manifold from the documented
 * edge-frame construction: attached D-profile knuckle, twin-pin U pass-through,
 * and pressure-lock coupler. All dimensions are millimetres.
 */
import { inspectThermoformHingeFit } from '../analysis/hardware-fit-analysis.mjs?build=2.1.0';

const finite = (v, d) => Number.isFinite(Number(v)) ? Number(v) : d;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const keep = (list, value) => { if (value) list.push(value); return value; };

function rectangle(runtime, x0, y0, x1, y1) {
  return runtime.CrossSection.ofPolygons([[[x0, y0], [x1, y0], [x1, y1], [x0, y1]]], 'NonZero');
}
function circle(runtime, x, y, radius) {
  return runtime.CrossSection.circle(radius, 48).translate([x, y]);
}
function prismX(runtime, section, x0, x1) {
  return section.extrude(x1 - x0).rotate([90, 0, 90]).translate([x0, 0, 0]);
}
function toMesh(solid) {
  const source = solid.getMesh(), count = source.vertProperties.length / source.numProp;
  const vert = new Float32Array(count * 3);
  for (let i = 0; i < count; i += 1) {
    vert[3 * i] = source.vertProperties[i * source.numProp];
    vert[3 * i + 1] = source.vertProperties[i * source.numProp + 1];
    vert[3 * i + 2] = source.vertProperties[i * source.numProp + 2];
  }
  return { vert, tri: Uint32Array.from(source.triVerts) };
}
function edgePlace(solid, frame, outwardOffsetMm = 0) {
  const t = frame.t || [1, 0];
  // The sampled outward normal is authoritative: contour winding and tangent
  // direction may change after raster/vector normalization. Local +Y must
  // always point away from the artwork, otherwise the hinge foot can land on
  // the wrong side of the sheet when the ring is reversed.
  const n = frame.n || [t[1], -t[0]];
  const angle = Math.atan2(-n[0], n[1]) * 180 / Math.PI;
  return solid.rotate([0, 0, angle]).translate([frame.p[0] + n[0] * outwardOffsetMm, frame.p[1] + n[1] * outwardOffsetMm, 0]);
}
function layFlat(solid, y0) {
  const bounds = solid.boundingBox();
  return solid.translate([-(bounds.min[0] + bounds.max[0]) / 2, y0 - bounds.min[1], -bounds.min[2]]);
}
// Small hidden overlap into the WHITE BORDER is intentional: it fuses the fitting to the rim
// while keeping the visible barrel/tab fully outside the artwork. A positive gap made it a
// disconnected island in the slicer.
const EDGE_ATTACHMENT_OVERLAP_MM = 0.12;
function meshBounds(mesh) {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (let index = 0; index < mesh.vert.length; index += 3) {
    for (let axis = 0; axis < 3; axis += 1) {
      min[axis] = Math.min(min[axis], mesh.vert[index + axis]);
      max[axis] = Math.max(max[axis], mesh.vert[index + axis]);
    }
  }
  return { min, max };
}
function emitFamily(accessory, frame, components, metadata) {
  const rawNormal = frame.n || [1, 0];
  const normalLength = Math.hypot(rawNormal[0], rawNormal[1]) || 1;
  const normal = [rawNormal[0] / normalLength, rawNormal[1] / normalLength];
  const placed = [];
  try {
    // IMPORTANT: the hinge solids are modelled around local (0,0). Transform every
    // component into the physical edge frame BEFORE measuring its projection. The
    // old code compared local vertices with the world-space frame.p and never
    // called edgePlace(), leaving the hinge family at the origin / inside the part.
    for (const item of components) {
      const solid = edgePlace(item.solid, frame, item.outwardOffsetMm ?? 0);
      const mesh = toMesh(solid);
      if (!mesh.vert.length || !mesh.tri.length) throw new Error(`Empty positioned native hinge mesh (${item.role}).`);
      placed.push({ item, solid, mesh });
    }
    let minimumProjection = Infinity;
    for (const record of placed) {
      for (let index = 0; index < record.mesh.vert.length; index += 3) {
        const dx = record.mesh.vert[index] - frame.p[0];
        const dy = record.mesh.vert[index + 1] - frame.p[1];
        minimumProjection = Math.min(minimumProjection, dx * normal[0] + dy * normal[1]);
      }
    }
    if (!Number.isFinite(minimumProjection)) throw new Error('Could not measure the placed hinge against its contour edge.');
    // The fitting body remains outside the white border; only its narrow foot
    // overlaps the rim by 0.12 mm so Orca sees a joined, printable solid rather
    // than a near-touching disconnected island.
    const outwardCorrectionMm = -EDGE_ATTACHMENT_OVERLAP_MM - minimumProjection;
    return placed.map(({ item, solid, mesh }) => {
      if (Math.abs(outwardCorrectionMm) > 1e-7) {
        for (let index = 0; index < mesh.vert.length; index += 3) {
          mesh.vert[index] += normal[0] * outwardCorrectionMm;
          mesh.vert[index + 1] += normal[1] * outwardCorrectionMm;
        }
      }
      return {
        id: `${accessory.id}-${item.role}`, role: item.role, nombre: item.name, tipo: 'bisagra', color: item.color,
        malla: mesh, mallaImpresion: mesh,
        metadata: {
          nativeParametric: true, originalCatalogue: 'PCP Thermoform hinge', component: item.role,
          ...metadata, edgeAttachment: 'outside-rim-overlap', minimumOutsideOverlapMm: EDGE_ATTACHMENT_OVERLAP_MM,
          edgeAttachmentCorrectionMm: Number(outwardCorrectionMm.toFixed(4)),
          outwardCorrectionMm: Number(outwardCorrectionMm.toFixed(4)),
          minimumMeasuredOutsideProjectionMm: Number((minimumProjection + outwardCorrectionMm).toFixed(4)),
          volumeMm3: Number(solid.volume().toFixed(4)), triangleCount: mesh.tri.length / 3,
          boundsMm: meshBounds(mesh),
        },
      };
    });
  } finally {
    for (const record of placed) { try { record.solid.delete(); } catch { /* best effort */ } }
  }
}

/** Build the original PCP hinge parts in a single MoldLab-native operation. */
export function buildThermoformHinge(runtime, accessory) {
  if (!runtime?.Manifold || !runtime?.CrossSection) throw new TypeError('A MoldLab Manifold runtime is required.');
  if (!accessory?.frame?.p) throw new TypeError('A positioned hinge accessory is required.');

  const requestedPin = clamp(finite(accessory.pasador, 2), 1, 3);
  let pin = requestedPin;
  const length = clamp(finite(accessory.largo, 10), 8, 40);
  let separation = clamp(finite(accessory.separacion, 0), 0, 8);
  const requestedBetween = clamp(finite(accessory.entre, 0.25), 0, 4);
  const between = Math.max(0.25, requestedBetween);
  const requestedPlay = clamp(finite(accessory.radialPlayMm, 0.3), 0.16, 0.6);
  let play = requestedPlay;
  const requestedPinClearance = clamp(finite(accessory.pinClearanceMm, 0.2), 0, 0.6);
  let pinClearance = Math.max(0.16, requestedPinClearance);
  const requestedWall = clamp(finite(accessory.knuckleWallMm, 1.2), 0.6, 3);
  let wall = requestedWall;
  // Keep the barrel's top inside the measured contour envelope. The design
  // height is never modified to accommodate hardware: retain printable wall,
  // clearance and pin dimensions, then let the placement bridge lower the
  // attached barrel as needed so its top cannot cross the contour height.
  const contourHeightMm = Math.max(0, finite(accessory.contourHeightMm, 0));
  const requestedSeparation = separation;
  const requestedProfileHeight = 2 * (pin / 2 + play + wall);
  if (contourHeightMm > 0 && requestedProfileHeight > contourHeightMm + 1e-5) {
    // Compact the complete hinge profile for low white rims. The regular
    // catalogue dimensions are retained whenever they fit; only when they do
    // not, the wall is reduced only to the slicer's verified 0.80 mm minimum,
    // radial play remains 0.16 mm, and the pin is reduced to 1.0 mm. A 3.0 mm
    // rim can therefore carry a low-profile hinge without raising it above the rim.
    const minimumSupportedPinMm = 1.0;
    const minimumWallMm = 0.8;
    pinClearance = 0.16;
    play = 0.16;
    const maximumWallForEnvelope = (contourHeightMm - minimumSupportedPinMm - 2 * play) / 2;
    wall = Math.min(requestedWall, 0.8, maximumWallForEnvelope);
    if (wall >= minimumWallMm - 1e-5) {
      const minimumBarrelHeight = minimumSupportedPinMm + 2 * (wall + play);
      const maximumPin = contourHeightMm - 2 * (wall + play);
      if (maximumPin >= minimumSupportedPinMm - 1e-5) {
        pin = Math.max(minimumSupportedPinMm, Math.min(requestedPin, maximumPin));
      } else {
        const error = new RangeError('La bisagra no cabe entre la cama y la altura real del contorno blanco.');
        error.code = 'HINGE_CONTOUR_HEIGHT_INSUFFICIENT';
        error.details = { contourHeightMm, minimumRequiredHeightMm: minimumBarrelHeight, minimumPinDiameterMm: minimumSupportedPinMm, wallMm: wall, radialPlayMm: play };
        throw error;
      }
    } else {
      const error = new RangeError('La altura del contorno es insuficiente para una bisagra imprimible sin sobresalir.');
      error.code = 'HINGE_CONTOUR_HEIGHT_INSUFFICIENT';
      error.details = { contourHeightMm, minimumRequiredHeightMm: minimumSupportedPinMm + 2 * (minimumWallMm + play), minimumPinDiameterMm: minimumSupportedPinMm, minimumWallMm, radialPlayMm: play };
      throw error;
    }
  }
  const rPin = pin / 2, rPass = rPin + pinClearance, rKnuckle = rPin + play + wall;
  const fittedProfileHeightMm = 2 * rKnuckle;
  if (contourHeightMm > 0 && fittedProfileHeightMm > contourHeightMm + 1e-4) {
    const error = new RangeError('La bisagra no cabe entre la cama y la altura real del contorno blanco. Reduce el pasador o aumenta la altura estructural del borde.');
    error.code = 'HINGE_CONTOUR_HEIGHT_INSUFFICIENT';
    error.details = { contourHeightMm, minimumRequiredHeightMm: fittedProfileHeightMm, pinDiameterMm: pin, wallMm: wall, radialPlayMm: play };
    throw error;
  }
  const rNeck = Math.max(0.36, rPin - 0.4), zCentre = rPin - 0.3;
  if (rNeck <= 0.35) throw new RangeError('The selected hinge pin is too small for the original neck profile.');
  const axisGap = 2 * rKnuckle + between;
  const axisDistance = rKnuckle + separation;
  const giro = clamp(finite(accessory.giro, 0), -45, 45);
  const giroOffset = (length / 2) * Math.tan(Math.abs(giro) * Math.PI / 180);
  const baseFrame = accessory.frame;
  const angle = giro * Math.PI / 180;
  const rotate2 = ([x, y]) => [x * Math.cos(angle) - y * Math.sin(angle), x * Math.sin(angle) + y * Math.cos(angle)];
  const rotatedNormal = rotate2(baseFrame.n || [0, 1]);
  const hingeFrame = giro ? {
    ...baseFrame,
    p: [baseFrame.p[0] + rotatedNormal[0] * giroOffset, baseFrame.p[1] + rotatedNormal[1] * giroOffset],
    t: rotate2(baseFrame.t || [1, 0]), n: rotatedNormal,
  } : baseFrame;
  const couplerX = 2 * play + length;
  const slot = [couplerX - 0.15, couplerX + 1.2 + 0.15];
  const pinLength = slot[1] + 1.2;
  const slide = rPin + rNeck + 0.4;
  const dripTip = rPass * Math.SQRT2;
  const list = [];
  let knuckle, through, coupler, placedThrough, placedCoupler;
  const t = (value) => keep(list, value);
  const rect = (x0, y0, x1, y1) => t(rectangle(runtime, x0, y0, x1, y1));
  const circ = (x, y, r) => t(circle(runtime, x, y, r));
  const hull = (...sections) => t(runtime.CrossSection.hull(sections));
  const D = (x) => t(circ(x, zCentre, rPin).intersect(rect(x - rPin - 1, 0, x + rPin + 1, zCentre + rPin + 1)));
  const C = (x) => t(circ(x, zCentre, rNeck).add(rect(x - rNeck, 0, x + rNeck, zCentre)));

  try {
    // Attached knuckle and its narrow edge foot (the original D/keyhole profile).
    const drop = t(hull(
      circ(axisDistance, rKnuckle, rPass),
      circ(axisDistance, rKnuckle + dripTip - 0.01, 0.01),
    ).intersect(rect(axisDistance - rKnuckle, 0, axisDistance + rKnuckle, rKnuckle + dripTip)));
    const outer = circ(axisDistance, rKnuckle, rKnuckle);
    const ring = t(outer.subtract(drop));
    // The mounting foot begins on the build plate (Z=0). A negative drop made
    // the fitting penetrate below the bed and gave the appearance of a floating
    // hinge in the assembled preview. Keep the foot entirely above the plate.
    const mountingDrop = 0;
    const foot = t(rect(0.05, 0, axisDistance, rKnuckle).subtract(drop));
    const knuckleSection = t(ring.add(foot));
    knuckle = t(prismX(runtime, knuckleSection, -length / 2, length / 2));
    if (knuckle.status() !== 'NoError') throw new Error('The native PCP hinge knuckle is not a valid solid.');

    // Twin-pin U pass-through. Both pins are shaped D profiles with reduced necks for the coupler.
    const pins = [D(0), D(axisGap)];
    const barSection = hull(pins[0], pins[1]);
    let pass = prismX(runtime, barSection, -2, 0.01);
    for (const [index, x] of [0, axisGap].entries()) {
      const sections = [
        prismX(runtime, pins[index], 0, slot[0] + 0.01),
        prismX(runtime, C(x), slot[0], slot[1]),
        prismX(runtime, pins[index], slot[1] - 0.01, pinLength),
      ];
      for (const segment of sections) {
        const next = pass.add(segment);
        pass.delete(); segment.delete(); pass = next;
      }
    }
    through = t(pass);
    if (through.status() !== 'NoError') throw new Error('The native PCP hinge pass-through is not a valid solid.');

    // Original pressure coupler: two D-neck seats with V-entry mouths and retaining arms.
    const couplerSections = [];
    for (const x of [0, axisGap]) {
      const neck = t(C(x).translate([0, -zCentre]));
      couplerSections.push(t(neck.offset(pinClearance, 'Round', 2, 48)));
    }
    const outerRadius = rNeck + pinClearance + 1.2;
    const halfMouth = rNeck - 0.1;
    let profile = t(rect(0 - outerRadius + 0.8, -outerRadius + 0.8, axisGap + outerRadius - 0.8, outerRadius - 0.8).offset(0.8, 'Round', 2, 48));
    for (const x of [0, axisGap]) {
      const seat = t(C(x).translate([0, -zCentre]).offset(pinClearance, 'Round', 2, 48));
      const mouth = rect(x - halfMouth, 0, x + halfMouth, outerRadius + 1);
      const entry = t(runtime.CrossSection.ofPolygons([[[x - halfMouth, outerRadius - 0.6], [x + halfMouth, outerRadius - 0.6], [x + halfMouth + 0.4, outerRadius + 0.01], [x - halfMouth - 0.4, outerRadius + 0.01]]], 'NonZero'));
      let next = profile.subtract(seat); profile.delete(); profile = next;
      next = profile.subtract(mouth); profile.delete(); profile = next;
      next = profile.subtract(entry); profile.delete(); entry.delete(); mouth.delete(); profile = next;
    }
    // Keep the reference between-nudillo gap and the chosen pin dimensions in the generated metadata.
    coupler = t(prismX(runtime, profile, couplerX, couplerX + 1.2));
    profile.delete();
    for (const section of couplerSections) { try { section.delete(); } catch { /* best effort */ } }
    if (coupler.status() !== 'NoError') throw new Error('The native PCP hinge pressure coupler is not a valid solid.');

    // Export loose printable pieces with the same spacing convention as the original catalogue.
    const looseStart = axisDistance + rKnuckle + 3;
    placedThrough = layFlat(through, looseStart);
    const throughBounds = placedThrough.boundingBox();
    placedCoupler = layFlat(coupler, throughBounds.max[1] + 3);

    const fitAssessment = inspectThermoformHingeFit({
      nozzleWidthMm: clamp(finite(accessory.nozzleWidthMm, 0.4), 0.2, 1.2),
      pinDiameterMm: pin, pinRadiusMm: rPin, radialClearanceMm: pinClearance,
      knuckleOuterRadiusMm: rKnuckle, axialGapMm: between,
    });
    if (!fitAssessment.ok) throw new Error(`The native PCP hinge does not meet the minimum printable wall or knuckle gap: ${fitAssessment.issues.map((issue) => issue.code).join(', ')}.`);
    const baseMetadata = {
      pinDiameterMm: pin, requestedPinDiameterMm: requestedPin, pinClearanceMm: pinClearance, requestedPinClearanceMm: requestedPinClearance,
      knuckleWallMm: wall, requestedKnuckleWallMm: requestedWall, radialPlayMm: play, requestedRadialPlayMm: requestedPlay,
      contourHeightMm: contourHeightMm || null, fittedProfileHeightMm: Number(fittedProfileHeightMm.toFixed(4)), profileCompactedForContour: pin !== requestedPin || wall !== requestedWall || play !== requestedPlay || separation !== requestedSeparation,
      contourHeightConstrained: contourHeightMm > 0, finalHingeHeightMm: Number(fittedProfileHeightMm.toFixed(4)), topMustNotExceedContour: true,
      verticalFitDeferredToContour: Boolean(contourHeightMm > 0 && 2 * rKnuckle > contourHeightMm + 1e-4),
      minimumMeasuredBarrelWallMm: fitAssessment.measurements.measuredBarrelWallMm,
      radialPlayMm: play, couplerClearanceMm: pinClearance, fitAssessment,
      knuckleLengthMm: length, separationMm: separation, betweenKnucklesMm: between, requestedBetweenKnucklesMm: requestedBetween,
      axisDistanceFromEdgeMm: axisDistance, mountingDropBelowBaseMm: mountingDrop, bedContactRequired: true, pinAxisSpacingMm: axisGap, requestedSeparationMm: requestedSeparation,
      couplerThicknessMm: 1.2, lock: 'pressure-fit',
    };
    const components = [
      { role: 'hinge', name: 'Bisagra · nudillo con pie integrado', solid: knuckle, color: '#8495a5' },
      { role: 'hinge-pin', name: 'Bisagra · pasante doble en U', solid: placedThrough, color: '#a5b2bf' },
      { role: 'hinge-coupler', name: 'Bisagra · acople de presión', solid: placedCoupler, color: '#6f879c' },
    ].map((item) => ({ ...item, mesh: toMesh(item.solid) }));
    return emitFamily(accessory, hingeFrame, components, { ...baseMetadata, rotationDeg: giro, rotationOffsetMm: giroOffset });
  } finally {
    for (const solid of [knuckle, through, coupler, placedThrough, placedCoupler]) { try { solid?.delete?.(); } catch { /* best effort */ } }
    for (let i = list.length - 1; i >= 0; i -= 1) { try { list[i]?.delete?.(); } catch { /* best effort */ } }
  }
}

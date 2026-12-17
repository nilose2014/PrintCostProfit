import { inspectThermoformHingeFit } from '../analysis/hardware-fit-analysis.mjs?build=2.1.0';

/** Parametric mechanical features generated from generic dimensions, not vendor-specific source. */

function positive(name, value, min, max) {
  const n = Number(value);
  if (!Number.isFinite(n) || n < min || n > max) throw new RangeError(`${name} must be between ${min} and ${max} mm.`);
  return n;
}

function rotateCylinderY(runtime, length, radiusA, radiusB, segments, center) {
  const shell = runtime.Manifold.cylinder(length, radiusA, radiusB, segments)
    .rotate([90, 0, 0])
    .translate([center[0], center[1] + length / 2, center[2]]);
  return shell;
}

/** A boss with a through pilot bore and a shallow countersink. */
export function buildScrewBoss(runtime, options = {}) {
  const outerDiameter = positive('outerDiameter', options.outerDiameter ?? 8, 4, 30);
  const height = positive('height', options.height ?? 6, 2, 30);
  const screwDiameter = positive('screwDiameter', options.screwDiameter ?? 3.2, 1, outerDiameter - 1);
  const countersink = positive('countersink', options.countersink ?? 0.45, 0, 2);
  const segments = Math.max(16, Math.min(128, Math.round(options.segments ?? 48)));
  const outer = runtime.Manifold.cylinder(height, outerDiameter / 2, outerDiameter / 2, segments);
  const bore = runtime.Manifold.cylinder(height + 0.2, screwDiameter / 2, screwDiameter / 2 + countersink, segments).translate([0, 0, -0.1]);
  try {
    const result = outer.subtract(bore);
    return { solid: result, metadata: { outerDiameterMm: outerDiameter, heightMm: height, screwDiameterMm: screwDiameter, countersinkMm: countersink } };
  } finally { outer.delete(); bore.delete(); }
}

/**
 * Build an interleaved 3-knuckle (or 5-knuckle) hinge on the Y axis.
 * sideA and sideB are separate barrels; pin is a separate printable body.
 */
export function buildHingeAssembly(runtime, options = {}) {
  const axisLength = positive('axisLength', options.axisLength ?? 30, 8, 200);
  const outerDiameter = positive('outerDiameter', options.outerDiameter ?? 8, 4, 30);
  const pinDiameter = positive('pinDiameter', options.pinDiameter ?? 3, 1, outerDiameter - 1);
  const clearance = positive('clearance', options.clearance ?? 0.25, 0.05, 1.5);
  const knuckleCount = Math.round(options.knuckleCount ?? 5);
  if (![3, 5, 7].includes(knuckleCount)) throw new RangeError('Hinge knuckleCount must be 3, 5 or 7.');
  const gap = positive('gap', options.gap ?? 0.25, 0.1, 1.5);
  const totalGap = gap * (knuckleCount - 1);
  const segmentLength = (axisLength - totalGap) / knuckleCount;
  if (segmentLength <= 1) throw new RangeError('Hinge axis is too short for its knuckle count and gaps.');
  const outerRadius = outerDiameter / 2;
  const boreRadius = pinDiameter / 2 + clearance;
  const fitAssessment = inspectThermoformHingeFit({
    pinDiameterMm: pinDiameter, pinRadiusMm: pinDiameter / 2, radialClearanceMm: clearance,
    knuckleOuterRadiusMm: outerRadius, axialGapMm: gap,
  });
  if (!fitAssessment.ok) throw new RangeError(`Hinge wall around the pin or axial knuckle gap is below the printable minimum: ${fitAssessment.issues.map((issue) => issue.code).join(', ')}.`);

  const sideA = [];
  const sideB = [];
  const allHandles = [];
  try {
    for (let i = 0; i < knuckleCount; i += 1) {
      const yStart = -axisLength / 2 + i * (segmentLength + gap);
      const yCenter = yStart + segmentLength / 2;
      const outer = rotateCylinderY(runtime, segmentLength, outerRadius, outerRadius, 48, [0, yCenter, 0]);
      allHandles.push(outer);
      const bore = rotateCylinderY(runtime, segmentLength + 0.2, boreRadius, boreRadius, 48, [0, yCenter, 0]);
      allHandles.push(bore);
      const knuckle = outer.subtract(bore);
      allHandles.push(knuckle);
      (i % 2 === 0 ? sideA : sideB).push(knuckle);
    }
    const pinRadius = pinDiameter / 2;
    const pin = rotateCylinderY(runtime, axisLength, pinRadius, pinRadius, 48, [0, 0, 0]);
    const pinDescription = { axisLengthMm: axisLength, pinDiameterMm: pinDiameter, clearanceMm: clearance, knuckleCount, knuckleLengthMm: segmentLength, gapMm: gap, fitAssessment };
    const a = runtime.Manifold.union(sideA);
    const b = runtime.Manifold.union(sideB);
    for (const item of [a, b, pin]) {
      if (item.status() !== 'NoError') throw new Error('Hinge generation returned invalid geometry.');
    }
    return {
      sideA: a, sideB: b, pin,
      metadata: pinDescription,
      dispose() { for (const item of [a, b, pin]) { try { item.delete(); } catch { /* idempotent */ } } },
    };
  } finally {
    // Each knuckle was consumed into a union. Its source and bore handles can now be released.
    for (let i = allHandles.length - 1; i >= 0; i -= 1) {
      try { allHandles[i].delete(); } catch { /* union may already own a detached result */ }
    }
  }
}

/** Generate an external helical thread on a cylindrical stud using a twisted trapezoid profile. */
export function buildThreadedStud(runtime, options = {}) {
  const majorDiameter = positive('majorDiameter', options.majorDiameter ?? 3, 1.5, 20);
  const pitch = positive('pitch', options.pitch ?? 0.5, 0.2, 4);
  const length = positive('length', options.length ?? 8, 2, 100);
  const depth = positive('depth', options.depth ?? Math.min(0.32, pitch * 0.28), 0.08, Math.min(1.5, majorDiameter * 0.25));
  const majorRadius = majorDiameter / 2;
  const minorRadius = majorRadius - depth;
  if (minorRadius <= 0.45) throw new RangeError('Thread core diameter is too small.');
  const halfWidth = pitch * 0.32;
  const segmentsPerTurn = Math.max(16, Math.min(64, Math.round(options.segmentsPerTurn ?? 24)));
  const turns = length / pitch;
  const divisions = Math.max(16, Math.ceil(turns * segmentsPerTurn));
  const extendedLength = length + pitch * 2;
  const profile = runtime.CrossSection.ofPolygons([[
    [minorRadius, -halfWidth],
    [majorRadius, -halfWidth * 0.48],
    [majorRadius, halfWidth * 0.48],
    [minorRadius, halfWidth],
  ]]);
  const core = runtime.Manifold.cylinder(length, minorRadius, minorRadius, 64);
  let ridge;
  try {
    ridge = profile.extrude(extendedLength, divisions, 360 * extendedLength / pitch, [1, 1]).translate([0, 0, -pitch]);
    const solid = runtime.Manifold.union([core, ridge]);
    if (solid.status() !== 'NoError') { solid.delete(); throw new Error('Threaded stud did not produce a valid Manifold solid.'); }
    return {
      solid,
      metadata: { majorDiameterMm: majorDiameter, minorDiameterMm: minorRadius * 2, pitchMm: pitch, lengthMm: length, threadDepthMm: depth, turns },
    };
  } finally { profile.delete(); core.delete(); ridge?.delete(); }
}

/** Female threaded boss formed by subtracting a clearance-adjusted helical stud from a boss. */
export function buildThreadedBoss(runtime, options = {}) {
  const outerDiameter = positive('outerDiameter', options.outerDiameter ?? 7, 4, 30);
  const height = positive('height', options.height ?? 6, 2, 30);
  const nominalDiameter = positive('nominalDiameter', options.nominalDiameter ?? 3, 1.5, outerDiameter - 1);
  const pitch = positive('pitch', options.pitch ?? 0.5, 0.2, 4);
  const clearance = positive('clearance', options.clearance ?? 0.08, 0, 0.5);
  const threadDepth = positive('threadDepth', options.threadDepth ?? Math.min(0.32, pitch * 0.28), 0.08, Math.min(1.5, nominalDiameter * 0.25));
  const cutter = buildThreadedStud(runtime, {
    majorDiameter: nominalDiameter + 2 * clearance,
    pitch,
    length: height + 2 * pitch,
    depth: threadDepth,
    segmentsPerTurn: options.segmentsPerTurn ?? 24,
  });
  const outer = runtime.Manifold.cylinder(height, outerDiameter / 2, outerDiameter / 2, 64);
  let placedCutter;
  try {
    placedCutter = cutter.solid.translate([0, 0, -pitch]);
    const solid = outer.subtract(placedCutter);
    if (solid.status() !== 'NoError') { solid.delete(); throw new Error('Threaded boss did not produce valid Manifold geometry.'); }
    return {
      solid,
      metadata: {
        outerDiameterMm: outerDiameter,
        heightMm: height,
        nominalDiameterMm: nominalDiameter,
        pitchMm: pitch,
        clearanceMm: clearance,
        threadDepthMm: threadDepth,
        minorDiameterMm: cutter.metadata.minorDiameterMm,
        threadTurns: height / pitch,
      },
    };
  } finally {
    cutter.solid.delete(); outer.delete(); placedCutter?.delete();
  }
}

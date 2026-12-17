import { normaliseFoldableOptions, resolveFoldableDimensions, validateFoldableOptions } from './foldable-options.mjs';
import { resolveFoldableArchitectureDimensions } from './foldable-model-architectures.mjs';
import { resolveApiladoHingeDesign } from './foldable-apilado-hinge.mjs';
import { resolveApiladoCrownDesign } from './foldable-apilado-crown.mjs';
import { resolveApiladoDrawerDesign } from './foldable-apilado-drawer.mjs';
import { resolveApiladoBaseInterfaceDesign } from './foldable-apilado-base-interface.mjs';
import { resolveFoldableBayonetStopDesign } from './foldable-bayonet-stops.mjs';
import { triangleMeshBounds } from '../geometry/manifold-mesh.mjs?build=2.1.0';

const TAU = Math.PI * 2;
const toRad = (degrees) => degrees * Math.PI / 180;

function makeBuilder() {
  const vertices = [];
  const triangles = [];
  const lookup = new Map();
  const vertex = (point) => {
    const key = point.map((value) => Math.round(value * 1e5)).join(':');
    const found = lookup.get(key);
    if (found != null) return found;
    const index = vertices.length / 3;
    vertices.push(point[0], point[1], point[2]);
    lookup.set(key, index);
    return index;
  };
  const tri = (a, b, c) => triangles.push(vertex(a), vertex(b), vertex(c));
  const quad = (a, b, c, d) => { tri(a, b, c); tri(a, c, d); };
  return {
    vertex, tri, quad,
    finish() { return { vert: Float32Array.from(vertices), tri: Uint32Array.from(triangles) }; },
  };
}

function buildAnnularCylinder(outerRadius, innerRadius, z0, z1, segments = 48) {
  if (!(outerRadius > innerRadius && innerRadius >= 0 && z1 > z0)) throw new RangeError('Dimensiones de anillo no válidas.');
  const b = makeBuilder();
  const outer0 = [], outer1 = [], inner0 = [], inner1 = [];
  for (let i = 0; i < segments; i += 1) {
    const a = TAU * i / segments, c = Math.cos(a), s = Math.sin(a);
    outer0.push([outerRadius * c, outerRadius * s, z0]);
    outer1.push([outerRadius * c, outerRadius * s, z1]);
    inner0.push([innerRadius * c, innerRadius * s, z0]);
    inner1.push([innerRadius * c, innerRadius * s, z1]);
  }
  for (let i = 0; i < segments; i += 1) {
    const n = (i + 1) % segments;
    b.quad(outer0[i], outer0[n], outer1[n], outer1[i]);
    b.quad(inner0[n], inner0[i], inner1[i], inner1[n]);
    b.quad(outer1[i], outer1[n], inner1[n], inner1[i]);
    b.quad(outer0[n], outer0[i], inner0[i], inner0[n]);
  }
  return b.finish();
}

// Revolve one closed radial/height profile into a single printable annular solid.
// This is used for the lid so the roof, outer cover and tube collar are one
// continuous part rather than six loose sectors plus a separate collar.
function buildRevolvedProfile(profile, segments = 64) {
  if (!Array.isArray(profile) || profile.length < 3 || profile.some(([radius, z]) => !(Number.isFinite(radius) && radius > 0 && Number.isFinite(z)))) {
    throw new TypeError('El perfil de revolución de la tapa no es válido.');
  }
  const b = makeBuilder();
  const rings = profile.map(([radius, z]) => Array.from({ length: segments }, (_, index) => {
    const angle = TAU * index / segments;
    return [radius * Math.cos(angle), radius * Math.sin(angle), z];
  }));
  for (let edge = 0; edge < rings.length; edge += 1) {
    const nextEdge = (edge + 1) % rings.length;
    for (let index = 0; index < segments; index += 1) {
      const next = (index + 1) % segments;
      b.quad(rings[edge][index], rings[edge][next], rings[nextEdge][next], rings[nextEdge][index]);
    }
  }
  let mesh = b.finish();
  const audit = inspectFoldableMesh(mesh);
  if (audit.signedVolumeMm3 < 0) {
    const tri = Uint32Array.from(mesh.tri);
    for (let index = 0; index < tri.length; index += 3) [tri[index + 1], tri[index + 2]] = [tri[index + 2], tri[index + 1]];
    mesh = { vert: mesh.vert, tri };
  }
  return mesh;
}

function buildSolidCylinder(radius, z0, z1, segments = 32) {
  if (!(radius > 0 && z1 > z0)) throw new RangeError('Dimensiones de cilindro no válidas.');
  const b = makeBuilder();
  const bottom = [], top = [];
  for (let i = 0; i < segments; i += 1) {
    const a = TAU * i / segments;
    bottom.push([radius * Math.cos(a), radius * Math.sin(a), z0]);
    top.push([radius * Math.cos(a), radius * Math.sin(a), z1]);
  }
  const cb = [0, 0, z0], ct = [0, 0, z1];
  for (let i = 0; i < segments; i += 1) {
    const n = (i + 1) % segments;
    b.quad(bottom[i], bottom[n], top[n], top[i]);
    b.tri(cb, bottom[n], bottom[i]);
    b.tri(ct, top[i], top[n]);
  }
  return b.finish();
}

function buildSectorGrid({ innerRadius, outerRadius, startAngle, endAngle, z, radialSegments = 12, angleSegments = 20 }) {
  const rows = [];
  for (let r = 0; r <= radialSegments; r += 1) {
    const radius = innerRadius + (outerRadius - innerRadius) * r / radialSegments;
    const row = [];
    for (let a = 0; a <= angleSegments; a += 1) {
      const angle = startAngle + (endAngle - startAngle) * a / angleSegments;
      row.push([radius * Math.cos(angle), radius * Math.sin(angle), z]);
    }
    rows.push(row);
  }
  return rows;
}

function buildSectorSolid({ innerRadius, outerRadius, startAngle, endAngle, z0, z1, radialSegments = 12, angleSegments = 20 }) {
  const bottom = buildSectorGrid({ innerRadius, outerRadius, startAngle, endAngle, z: z0, radialSegments, angleSegments });
  const top = buildSectorGrid({ innerRadius, outerRadius, startAngle, endAngle, z: z1, radialSegments, angleSegments });
  const b = makeBuilder();
  // Bottom normal points down; top normal points up.
  for (let r = 0; r < radialSegments; r += 1) for (let a = 0; a < angleSegments; a += 1) {
    b.quad(bottom[r][a], bottom[r][a + 1], bottom[r + 1][a + 1], bottom[r + 1][a]);
    b.quad(top[r][a], top[r + 1][a], top[r + 1][a + 1], top[r][a + 1]);
  }
  // Outer and inner curved boundaries.
  for (let a = 0; a < angleSegments; a += 1) {
    b.quad(bottom[radialSegments][a], bottom[radialSegments][a + 1], top[radialSegments][a + 1], top[radialSegments][a]);
    b.quad(bottom[0][a + 1], bottom[0][a], top[0][a], top[0][a + 1]);
  }
  // Radial end walls.
  for (let r = 0; r < radialSegments; r += 1) {
    b.quad(bottom[r][0], bottom[r + 1][0], top[r + 1][0], top[r][0]);
    b.quad(bottom[r + 1][angleSegments], bottom[r][angleSegments], top[r][angleSegments], top[r + 1][angleSegments]);
  }
  return b.finish();
}

// Closed, open-top wedge compartment. It is composed of a solid sector floor,
// two curved wall solids and two radial wall solids. All five volumes are kept
// watertight and share a small overlap so the slicer sees one continuous bin.

function orientPositiveVolume(mesh) {
  let volume = 0;
  for (let index = 0; index < mesh.tri.length; index += 3) {
    const ia = mesh.tri[index] * 3, ib = mesh.tri[index + 1] * 3, ic = mesh.tri[index + 2] * 3;
    const ax = mesh.vert[ia], ay = mesh.vert[ia + 1], az = mesh.vert[ia + 2];
    const bx = mesh.vert[ib], by = mesh.vert[ib + 1], bz = mesh.vert[ib + 2];
    const cx = mesh.vert[ic], cy = mesh.vert[ic + 1], cz = mesh.vert[ic + 2];
    volume += (ax * (by * cz - bz * cy) + ay * (bz * cx - bx * cz) + az * (bx * cy - by * cx)) / 6;
  }
  if (volume >= 0) return mesh;
  const tri = Uint32Array.from(mesh.tri);
  for (let index = 0; index < tri.length; index += 3) [tri[index + 1], tri[index + 2]] = [tri[index + 2], tri[index + 1]];
  return { vert: mesh.vert, tri };
}

// Six-flat annular support used as the shared datum for drawer hinges and telescopic feet.
function buildHexAnnularPrism(outerApothem, innerApothem, z0, z1, sides = 6, rotationDeg = 30) {
  if (!(outerApothem > innerApothem && innerApothem > 0 && z1 > z0 && sides >= 3)) {
    throw new RangeError('Dimensiones del anillo hexagonal no válidas.');
  }
  const b = makeBuilder();
  const rotation = toRad(rotationDeg);
  const outerR = outerApothem / Math.cos(Math.PI / sides);
  const innerR = innerApothem / Math.cos(Math.PI / sides);
  const outer0 = [], outer1 = [], inner0 = [], inner1 = [];
  for (let index = 0; index < sides; index += 1) {
    const angle = rotation + TAU * index / sides;
    const c = Math.cos(angle), sn = Math.sin(angle);
    outer0.push([outerR * c, outerR * sn, z0]);
    outer1.push([outerR * c, outerR * sn, z1]);
    inner0.push([innerR * c, innerR * sn, z0]);
    inner1.push([innerR * c, innerR * sn, z1]);
  }
  for (let index = 0; index < sides; index += 1) {
    const next = (index + 1) % sides;
    b.quad(outer0[index], outer0[next], outer1[next], outer1[index]);
    b.quad(inner0[next], inner0[index], inner1[index], inner1[next]);
    b.quad(outer1[index], outer1[next], inner1[next], inner1[index]);
    b.quad(outer0[next], outer0[index], inner0[index], inner0[next]);
  }
  return orientPositiveVolume(b.finish());
}

// Hexagonal outside with a circular bore. The native Manifold tube builder
// uses this exact cross-section; keeping the non-Manifold preview identical
// avoids a 0.05 mm / polygonal-bore difference between preview and STL export.
function buildHexOuterCircularInner(outerApothem, innerRadius, z0, z1, sides = 6, segments = 96, rotationDeg = 30) {
  if (!(outerApothem > innerRadius && innerRadius > 0 && z1 > z0 && sides >= 3 && segments % sides === 0)) {
    throw new RangeError('Dimensiones del pie hexagonal con taladro circular no válidas.');
  }
  const b = makeBuilder();
  const rotation = toRad(rotationDeg);
  const normalBase = rotation - Math.PI / sides;
  const step = TAU / sides;
  const outer0 = [], outer1 = [], inner0 = [], inner1 = [];
  for (let index = 0; index < segments; index += 1) {
    const angle = TAU * index / segments;
    const local = ((angle - normalBase + step / 2) % step + step) % step - step / 2;
    const outerRadius = outerApothem / Math.cos(local);
    const c = Math.cos(angle), sn = Math.sin(angle);
    outer0.push([outerRadius * c, outerRadius * sn, z0]);
    outer1.push([outerRadius * c, outerRadius * sn, z1]);
    inner0.push([innerRadius * c, innerRadius * sn, z0]);
    inner1.push([innerRadius * c, innerRadius * sn, z1]);
  }
  for (let index = 0; index < segments; index += 1) {
    const next = (index + 1) % segments;
    b.quad(outer0[index], outer0[next], outer1[next], outer1[index]);
    b.quad(inner0[next], inner0[index], inner1[index], inner1[next]);
    b.quad(outer1[index], outer1[next], inner1[next], inner1[index]);
    b.quad(outer0[next], outer0[index], inner0[index], inner0[next]);
  }
  return orientPositiveVolume(b.finish());
}

// Tapered six-flat pedestal. The lower section spreads load into the storage bays
// and narrows around the fixed mast while preserving a circular shaft clearance.
function buildTaperedHexAnnularPedestal({ bottomApothem, topApothem, innerRadius, z0, z1, segments = 96, rotationDeg = 30 }) {
  if (!(bottomApothem > topApothem && topApothem > innerRadius && innerRadius > 0 && z1 > z0 && segments % 6 === 0)) {
    throw new RangeError('Dimensiones del pedestal hexagonal cónico no válidas.');
  }
  const b = makeBuilder();
  const rotation = toRad(rotationDeg);
  const outer0 = [], outer1 = [], inner0 = [], inner1 = [];
  const step = TAU / 6;
  const normalBase = rotation - Math.PI / 6;
  for (let index = 0; index < segments; index += 1) {
    const angle = rotation + TAU * index / segments;
    const local = ((angle - normalBase + step / 2) % step + step) % step - step / 2;
    const radialScale = 1 / Math.cos(local);
    const r0 = bottomApothem * radialScale;
    const r1 = topApothem * radialScale;
    const c = Math.cos(angle), sn = Math.sin(angle);
    outer0.push([r0 * c, r0 * sn, z0]);
    outer1.push([r1 * c, r1 * sn, z1]);
    inner0.push([innerRadius * c, innerRadius * sn, z0]);
    inner1.push([innerRadius * c, innerRadius * sn, z1]);
  }
  for (let index = 0; index < segments; index += 1) {
    const next = (index + 1) % segments;
    b.quad(outer0[index], outer0[next], outer1[next], outer1[index]);
    b.quad(inner0[next], inner0[index], inner1[index], inner1[next]);
    b.quad(outer1[index], outer1[next], inner1[next], inner1[index]);
    b.quad(outer0[next], outer0[index], inner0[index], inner0[next]);
  }
  return orientPositiveVolume(b.finish());
}

// A curved wall segment follows a radial profile, so the outside of each drawer
// can flare and roll over instead of looking like a straight-sided sector box.
function interpolateCurvedWallProfile(profile, subdivisions = 4) {
  if (!Array.isArray(profile) || profile.length < 2) throw new TypeError('Perfil curvo de pared no válido.');
  const result = [];
  const catmullRom = (p0, p1, p2, p3, t) => {
    const t2 = t * t, t3 = t2 * t;
    return 0.5 * ((2 * p1) + (-p0 + p2) * t
      + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2
      + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
  };
  for (let index = 0; index < profile.length - 1; index += 1) {
    const p0 = profile[Math.max(0, index - 1)];
    const p1 = profile[index];
    const p2 = profile[index + 1];
    const p3 = profile[Math.min(profile.length - 1, index + 2)];
    for (let step = 0; step < subdivisions; step += 1) {
      const t = step / subdivisions;
      const z = catmullRom(p0.z, p1.z, p2.z, p3.z, t);
      const interpolatedRadius = catmullRom(p0.outerRadius, p1.outerRadius, p2.outerRadius, p3.outerRadius, t);
      // Keep the spline inside the interval's radial envelope: no wall bulges
      // beyond the neighbouring design stations, which would alter fit.
      const low = Math.min(p1.outerRadius, p2.outerRadius);
      const high = Math.max(p1.outerRadius, p2.outerRadius);
      result.push({ z, outerRadius: Math.max(low, Math.min(high, interpolatedRadius)) });
    }
  }
  result.push({ ...profile[profile.length - 1] });
  return result;
}

function buildCurvedWallSegment({ startAngle, endAngle, profile, wallThickness, segments = 36 }) {
  if (!Array.isArray(profile) || profile.length < 2) throw new TypeError('Perfil curvo de pared no válido.');
  const smoothProfile = interpolateCurvedWallProfile(profile, 4);
  const b = makeBuilder();
  const outerRows = [], innerRows = [];
  for (const section of smoothProfile) {
    if (!(Number.isFinite(section.z) && Number.isFinite(section.outerRadius) && section.outerRadius > wallThickness)) {
      throw new RangeError('El perfil de pared curva contiene medidas no válidas.');
    }
    const outerRow = [], innerRow = [];
    for (let index = 0; index <= segments; index += 1) {
      const angle = startAngle + (endAngle - startAngle) * index / segments;
      const c = Math.cos(angle), sn = Math.sin(angle);
      outerRow.push([section.outerRadius * c, section.outerRadius * sn, section.z]);
      const innerRadius = section.outerRadius - wallThickness;
      innerRow.push([innerRadius * c, innerRadius * sn, section.z]);
    }
    outerRows.push(outerRow); innerRows.push(innerRow);
  }
  // The interpolation expands the source profile into a denser set of rows.
  // Mesh every generated row; iterating over the input profile count leaves
  // the upper part of the curved wall missing even though the side cheeks reach
  // the nominal drawer height.
  for (let row = 0; row < smoothProfile.length - 1; row += 1) {
    for (let index = 0; index < segments; index += 1) {
      b.quad(outerRows[row][index], outerRows[row + 1][index], outerRows[row + 1][index + 1], outerRows[row][index + 1]);
      b.quad(innerRows[row][index + 1], innerRows[row + 1][index + 1], innerRows[row + 1][index], innerRows[row][index]);
    }
  }
  const last = smoothProfile.length - 1;
  for (let index = 0; index < segments; index += 1) {
    b.quad(outerRows[last][index], outerRows[last][index + 1], innerRows[last][index + 1], innerRows[last][index]);
    b.quad(innerRows[0][index], innerRows[0][index + 1], outerRows[0][index + 1], outerRows[0][index]);
  }
  for (let row = 0; row < smoothProfile.length - 1; row += 1) {
    b.quad(outerRows[row][0], innerRows[row][0], innerRows[row + 1][0], outerRows[row + 1][0]);
    b.quad(innerRows[row][segments], outerRows[row][segments], outerRows[row + 1][segments], innerRows[row + 1][segments]);
  }
  return orientPositiveVolume(b.finish());
}

// A side wall is a tapered radial profile extruded along the local tangent.
// This creates the bevelled side cheeks used to keep neighbouring drawers clear.
function buildRadialWallPrism(angle, radialProfile, halfThickness) {
  if (!Array.isArray(radialProfile) || radialProfile.length < 3 || !(halfThickness > 0)) {
    throw new TypeError('Perfil lateral de cajón no válido.');
  }
  const frame = radialFrame(angle);
  const b = makeBuilder();
  const front = radialProfile.map(([radius, z]) => [
    radius * frame.radial[0] - halfThickness * frame.tangent[0],
    radius * frame.radial[1] - halfThickness * frame.tangent[1], z,
  ]);
  const back = radialProfile.map(([radius, z]) => [
    radius * frame.radial[0] + halfThickness * frame.tangent[0],
    radius * frame.radial[1] + halfThickness * frame.tangent[1], z,
  ]);
  for (let index = 1; index < front.length - 1; index += 1) {
    b.tri(front[0], front[index], front[index + 1]);
    b.tri(back[0], back[index + 1], back[index]);
  }
  for (let index = 0; index < front.length; index += 1) {
    const next = (index + 1) % front.length;
    b.quad(front[index], front[next], back[next], back[index]);
  }
  return orientPositiveVolume(b.finish());
}

function buildApiladoDrawer(input) {
  const design = resolveApiladoDrawerDesign(input);
  const {
    startAngleRad: startAngle,
    angleWidthRad: angleWidth,
    z0Mm: z0,
    heightMm: height,
    innerRadiusMm: innerRadius,
    outerRadiusMm: outerRadius,
    wallThicknessMm: thickness,
    outerWallThicknessMm: outerThickness,
    floorThicknessMm: floor,
    wallBaseOverlapMm,
    outerWallProfile,
    innerWallHeightMm,
    innerWallProfile,
    innerWallRootRadiusMm,
    sideInnerOffsetMm,
    sideOuterOffsetMm,
    sideTopOuterOffsetMm,
    sideTopInnerOffsetMm,
    sideTopInsetMm,
    sideWallAngleInsetRad,
    ledgeStartRadiusMm,
    ledgeEndRadiusMm,
    supportLedgeElevationMm,
    supportLedgeThicknessMm,
    supportLedgeHalfThicknessMm,
    supportLedgeAngleInsetRad,
    heelRadialWidthMm,
    heelTangentialWidthMm,
    heelHeightMm,
  } = design;
  const zBase = z0;
  const zWall = z0 + floor - wallBaseOverlapMm;
  const zTop = z0 + height;
  const endAngle = startAngle + angleWidth;
  const floorMesh = buildSectorSolid({
    startAngle, endAngle, innerRadius: innerRadius - Math.min(0.6, thickness * 0.375), outerRadius: outerRadius + Math.min(0.25, outerThickness * 0.125),
    z0: zBase, z1: zBase + floor, radialSegments: 20, angleSegments: 28,
  });
  const outerWall = buildCurvedWallSegment({
    startAngle, endAngle, wallThickness: outerThickness,
    profile: outerWallProfile.map((station) => ({
      z: zWall + (zTop - zWall) * station.zFraction,
      outerRadius: outerRadius + station.radialOffsetMm,
    })),
    segments: 40,
  });
  const innerWall = buildCurvedWallSegment({
    startAngle, endAngle, wallThickness: thickness,
    profile: innerWallProfile.map((station) => ({
      z: zWall + innerWallHeightMm * station.zFraction,
      outerRadius: innerWallRootRadiusMm + station.radialOffsetMm,
    })),
    segments: 32,
  });
  const sideProfile = [
    [innerRadius + sideInnerOffsetMm, zWall - Math.min(0.05, wallBaseOverlapMm * 0.625)],
    [outerRadius + sideOuterOffsetMm, zWall - Math.min(0.05, wallBaseOverlapMm * 0.625)],
    [outerRadius + sideTopOuterOffsetMm, zTop],
    [innerRadius + sideTopInnerOffsetMm, zTop - sideTopInsetMm],
  ];
  const sideA = buildRadialWallPrism(startAngle + sideWallAngleInsetRad, sideProfile, thickness / 2);
  const sideB = buildRadialWallPrism(endAngle - sideWallAngleInsetRad, sideProfile, thickness / 2);
  const ledgeProfile = [
    [ledgeStartRadiusMm, zWall + supportLedgeElevationMm],
    [ledgeEndRadiusMm, zWall + supportLedgeElevationMm],
    [ledgeEndRadiusMm, zWall + supportLedgeElevationMm + supportLedgeThicknessMm],
    [ledgeStartRadiusMm, zWall + supportLedgeElevationMm + supportLedgeThicknessMm],
  ];
  const ledgeA = buildRadialWallPrism(startAngle + supportLedgeAngleInsetRad, ledgeProfile, supportLedgeHalfThicknessMm);
  const ledgeB = buildRadialWallPrism(endAngle - supportLedgeAngleInsetRad, ledgeProfile, supportLedgeHalfThicknessMm);
  const frame = radialFrame((startAngle + endAngle) / 2);
  const heel = buildOrientedBox(
    radialPoint(innerRadius + thickness * 0.65, (startAngle + endAngle) / 2, zBase + heelHeightMm),
    [frame.radial, frame.tangent, frame.vertical],
    [heelRadialWidthMm, heelTangentialWidthMm, heelHeightMm],
  );
  return { mesh: combineMeshes([floorMesh, outerWall, innerWall, sideA, sideB, ledgeA, ledgeB, heel]), design };
}

function buildSharedBaseHousing({ innerRadius, dividerInnerRadius, outerRadius, wall, z0, floorThickness, wallHeight, cells, tubeOuterRadius, centralRodDiameterMm, manifoldRuntime, rearWallHeightMm, dividerTaperDeg, rimTaperDeg, shelfWidthMm, baseInterface }) {
  const thickness = Math.max(1.6, wall);
  const floorTop = z0 + floorThickness;
  const wallTop = floorTop + wallHeight;
  const rearWallHeight = Math.max(0, Math.min(wallHeight, Number(rearWallHeightMm) || 0));
  const dividerTaper = Math.max(0, Math.min(45, Number(dividerTaperDeg) || 0));
  const rimTaper = Math.max(0, Math.min(45, Number(rimTaperDeg) || 0));
  const shelfWidth = Math.max(0, Math.min(20, Number(shelfWidthMm) || 0));
  const rodRadius = Math.max(0, Number(centralRodDiameterMm) || 0) / 2;
  const rodHeadRadius = rodRadius * 1.78;
  const pocketRadius = rodHeadRadius > 0 ? rodHeadRadius + 0.3 : innerRadius;
  const rodBottomZ = z0 + 1;
  const pocketTopZ = rodBottomZ + 2.4 + 0.3;
  const floorPlain = buildAnnularCylinder(outerRadius + thickness, innerRadius, z0, floorTop, 96);
  if (!manifoldRuntime?.Manifold) throw new TypeError('El motor geométrico Manifold todavía no está inicializado. Vuelve a abrir Diseños plegables.');
  const floor = rodRadius > 0
    ? makeNativeCentralRodDSeat(manifoldRuntime, floorPlain, { rodRadius, pocketRadius, rodBottomZ, z0, pocketTopZ })
    : floorPlain;
  const outerRadiusAtTop = outerRadius + thickness;
  const innerRadiusAtBottom = outerRadius;
  const innerRadiusAtTop = Math.min(
    outerRadiusAtTop - 0.4,
    innerRadiusAtBottom + wallHeight * Math.tan(toRad(rimTaper)),
  );
  const outerWall = buildRevolvedProfile([
    [outerRadiusAtTop, floorTop - 0.08],
    [outerRadiusAtTop, wallTop],
    [innerRadiusAtTop, wallTop],
    [innerRadiusAtBottom, floorTop - 0.08],
  ], 96);
  const innerWall = rearWallHeight > 0
    ? buildAnnularCylinder(dividerInnerRadius + thickness, dividerInnerRadius, floorTop - 0.08, floorTop + rearWallHeight, 72)
    : null;
  const separators = [];
  const supportShelves = [];
  const step = TAU / cells;
  const radialStart = dividerInnerRadius - thickness * 0.4;
  const radialEnd = outerRadius + thickness * 0.4;
  const radialLength = radialEnd - radialStart;
  const taperRun = Math.min(radialLength * 0.28, wallHeight * Math.tan(toRad(dividerTaper)));
  const dividerBottomZ = floorTop - 0.08;
  const dividerTopZ = wallTop;
  for (let index = 0; index < cells; index += 1) {
    // Compartments are centred on the radial axes; each divider sits between two cells.
    const angle = (index + 0.5) * step;
    const dividerProfile = [
      [radialStart, dividerBottomZ],
      [radialEnd, dividerBottomZ],
      [radialEnd - taperRun, dividerTopZ],
      [radialStart + taperRun, dividerTopZ],
    ];
    separators.push(buildRadialWallPrism(angle, dividerProfile, thickness / 2));

    // Low retaining ledges sit on both sides of each divider. Their width and
    // height are independent parameters so the base can be tuned to the drawer feet.
    if (shelfWidth > 0) {
      const shelfZ = floorTop + Math.min(wallHeight * 0.42, 5.5);
      const shelfHeight = Math.max(0.8, Math.min(1.6, thickness * 0.8));
      const shelfRadialStart = dividerInnerRadius + Math.max(2, thickness);
      const shelfRadialEnd = Math.max(shelfRadialStart + 2, outerRadius - Math.max(3, thickness * 2));
      const shelfProfile = [
        [shelfRadialStart, shelfZ], [shelfRadialEnd, shelfZ],
        [shelfRadialEnd, shelfZ + shelfHeight], [shelfRadialStart, shelfZ + shelfHeight],
      ];
      const offset = thickness / 2 + shelfWidth / 2;
      for (const sign of [-1, 1]) {
        const shelfAngle = angle + sign * (offset / Math.max(1, (shelfRadialStart + shelfRadialEnd) / 2));
        supportShelves.push(buildRadialWallPrism(shelfAngle, shelfProfile, shelfWidth / 2));
      }
    }
  }
  // This base is not a hollow ring with an unsupported centre. It has
  // a central collar/pedestal joined to six radial webs which carry the fixed
  // tube and divide the inner side of the six storage cells.
  if (!baseInterface) throw new TypeError('Falta el contrato dimensional de la unión base-tubo de Apilado.');
  const hubInner = baseInterface.hubInnerRadiusMm;
  const hubOuter = baseInterface.hubOuterRadiusMm;
  const pedestalBottomApothem = baseInterface.pedestalBottomApothemMm;
  const pedestalTopApothem = baseInterface.pedestalTopApothemMm;
  const pedestalZ0 = Math.max(z0 + floorThickness * 0.48, pocketTopZ);
  const pedestalZ1 = Number(baseInterface.pedestalTopZMm ?? (wallTop + 0.35));
  const pedestal = buildTaperedHexAnnularPedestal({
    bottomApothem: pedestalBottomApothem,
    topApothem: pedestalTopApothem,
    innerRadius: hubInner,
    z0: pedestalZ0,
    z1: pedestalZ1,
    segments: 96,
    rotationDeg: 30,
  });
  const supportWebs = [];
  const webHalfThickness = Math.max(1.8, thickness * 1.2);
  const pedestalWebRootRadius = baseInterface.webRootRadiusMm;
  for (let index = 0; index < cells; index += 1) {
    // Base walls sit between drawer centre-lines (the first drawer is centred on +X).
    const angle = (index + 0.5) * step;
    supportWebs.push(buildRadialWallPrism(angle, [
      [pedestalWebRootRadius, z0 + floorThickness * 0.55],
      [dividerInnerRadius + 0.8, z0 + floorThickness * 0.55],
      [dividerInnerRadius + 0.8, wallTop],
      [pedestalWebRootRadius, floorTop + Math.min(7.5, wallHeight * 0.58)],
    ], webHalfThickness));
  }
  return combineMeshes([floor, outerWall, ...(innerWall ? [innerWall] : []), ...separators, ...supportShelves, pedestal, ...supportWebs]);
}


function manifoldMeshToFoldableMesh(solid) {
  const source = solid.getMesh();
  const stride = Number(source.numProp || 3);
  const vertices = new Float32Array((source.vertProperties?.length || 0) / stride * 3);
  if (!source.vertProperties?.length || stride < 3 || source.vertProperties.length % stride) {
    throw new Error('Manifold devolvió una malla sin propiedades de vértice válidas.');
  }
  for (let i = 0, j = 0; i < source.vertProperties.length; i += stride, j += 3) {
    vertices[j] = source.vertProperties[i];
    vertices[j + 1] = source.vertProperties[i + 1];
    vertices[j + 2] = source.vertProperties[i + 2];
  }
  const triangles = Uint32Array.from(source.triVerts || []);
  if (!triangles.length || triangles.length % 3) throw new Error('Manifold devolvió una malla sin triángulos válidos.');
  return { vert: vertices, tri: triangles };
}

function makeNativeCentralRodDSeat(runtime, floorMesh, { rodRadius, pocketRadius, rodBottomZ, z0, pocketTopZ }) {
  return withOwnedManifolds((own) => {
    const M = runtime.Manifold;
    const floor = own(M.ofMesh({ numProp: 3, vertProperties: floorMesh.vert, triVerts: floorMesh.tri }));
    if (floor.status() !== 'NoError') throw new Error(`El suelo de la base no admite el corte D del eje central: ${floor.status()}.`);
    const cutZ0 = z0 - 0.1;
    const cutHeight = pocketTopZ - cutZ0;
    const cylinder = own(M.cylinder(cutHeight, pocketRadius, pocketRadius, 96).translate([0, 0, cutZ0]));
    // The rod head has the same flat as its shaft. The D-shaped cutter keeps
    // 0.3 mm clearance on the flat and on the circular perimeter.
    const flatX = -rodRadius + 0.6 - 0.3;
    const clip = own(M.cube([pocketRadius * 3, pocketRadius * 2 + 2, cutHeight + 0.2], false)
      .translate([flatX, -pocketRadius - 1, cutZ0 - 0.1]));
    const dPocket = own(cylinder.intersect(clip));
    const cut = own(floor.subtract(dPocket));
    if (cut.status() !== 'NoError') throw new Error(`El alojamiento D de la varilla central quedó inválido: ${cut.status()}.`);
    return manifoldMeshToFoldableMesh(cut);
  });
}

function withOwnedManifolds(callback) {
  const owned = [];
  const own = (solid) => { if (solid && typeof solid.delete === 'function') owned.push(solid); return solid; };
  try { return callback(own); }
  finally { for (let i = owned.length - 1; i >= 0; i -= 1) { try { owned[i].delete(); } catch { /* dispose remaining WASM handles */ } } }
}

function makeAnnularSectorCutter(runtime, r0, r1, a0, a1, z0, z1) {
  if (!(r1 > r0 && r0 > 0 && a1 > a0 && z1 > z0)) throw new RangeError('El tramo de ranura bayoneta no es válido.');
  const n = Math.max(2, Math.ceil((a1 - a0) / 4));
  const outer = [], inner = [];
  for (let k = 0; k <= n; k += 1) {
    const angle = toRad(a0 + ((a1 - a0) * k) / n);
    outer.push([r1 * Math.cos(angle), r1 * Math.sin(angle)]);
    inner.push([r0 * Math.cos(angle), r0 * Math.sin(angle)]);
  }
  return runtime.Manifold.extrude([[...outer, ...inner.reverse()]], z1 - z0).translate([0, 0, z0]);
}

function makeBayonetGrooveCut(runtime, { lowerOuterRadiusMm, lowerBodyBaseZMm, jointIndex, dimensions, options, travelOverrideMm = null }) {
  const pin = options.tubeLockPinDiameterMm;
  const radialClearance = Number(options.slotClearanceMm ?? 0.6);
  const stopDesign = resolveFoldableBayonetStopDesign({
    wallMm: options.tubeWallMm,
    requestedGrooveDepthMm: options.channelDepthMm ?? 1.2,
    pinDiameterMm: pin,
    lockRotationDeg: options.tubeLockRotationDeg,
    radialClearanceMm: radialClearance,
    seatDropMm: options.tubeLockSeatDropMm ?? (2 * radialClearance + Number(options.tubeSeatDropExtraMm ?? 1.2)),
    direction: 'outward',
  });
  const depth = stopDesign.effectiveGrooveDepthMm;
  const requestedTravel = Number(travelOverrideMm);
  const travel = Number.isFinite(requestedTravel) && requestedTravel > 0
    ? requestedTravel
    : jointIndex === 1 ? options.firstFloorTravelMm : options.tubeTravelMm;
  const relativeStart = dimensions.floorBaseZsMm[jointIndex - 1] - (jointIndex === 1 ? 0 : dimensions.floorBaseZsMm[jointIndex - 2]) + 4;
  const relativeEnd = relativeStart + travel;
  const halfAngle = ((pin / 2 + radialClearance) / lowerOuterRadiusMm) * 180 / Math.PI;
  const start = relativeStart - pin / 2 - radialClearance;
  const upper = relativeEnd + pin / 2;
  const lower = relativeEnd - pin / 2 - 2 * radialClearance;
  // tubeLockSeatDropMm is derived from the two-sided running clearance plus the configured retaining-seat offset.
  const actualDrop = Number(options.tubeLockSeatDropMm ?? 2.4);
  const r0 = lowerOuterRadiusMm - depth;
  const r1 = lowerOuterRadiusMm + 1;
  const sectors = [];
  for (const baseAngle of [0, 180]) {
    sectors.push(
      makeAnnularSectorCutter(runtime, r0, r1, baseAngle - halfAngle, baseAngle + halfAngle, lowerBodyBaseZMm + start, lowerBodyBaseZMm + upper),
      makeAnnularSectorCutter(runtime, r0, r1, baseAngle - options.tubeLockRotationDeg - halfAngle, baseAngle + halfAngle, lowerBodyBaseZMm + lower, lowerBodyBaseZMm + upper),
      makeAnnularSectorCutter(runtime, r0, r1, baseAngle - options.tubeLockRotationDeg - halfAngle, baseAngle - options.tubeLockRotationDeg + halfAngle, lowerBodyBaseZMm + lower - actualDrop, lowerBodyBaseZMm + upper),
    );
  }
  return { sectors, metadata: {
    jointIndex, lowerOuterRadiusMm, channelDepthMm: depth, requestedChannelDepthMm: stopDesign.requestedGrooveDepthMm,
    remainingStopWallMm: stopDesign.stopBackingWallMm, nominalStopBearingAreaMm2: stopDesign.nominalStopBearingAreaMm2,
    minimumStopBearingAreaMm2: stopDesign.minimumStopBearingAreaMm2,
    radialClearanceMm: radialClearance, axialStartMm: start, axialEndMm: upper,
    lockRotationDeg: options.tubeLockRotationDeg, seatDropMm: actualDrop,
    slotHalfAngleDeg: halfAngle, radialSlotRangeMm: [r0, r1],
    mechanicalStops: {
      entryAngleDeg: stopDesign.entryStopAngleDeg,
      lockingAngleDeg: stopDesign.lockingStopAngleDeg,
      angularTravelDeg: stopDesign.angularTravelDeg,
      entryStop: 'closed-end-wall', lockStop: 'reinforced-closed-end-wall',
      backingWallMm: stopDesign.stopBackingWallMm,
      physical: true,
    },
    stopDesign,
  } };
}

function makeNativeHollowTube(runtime, section, options, dimensions, { jointBelow = null, cutPinHoles = true, coverPinHoleZMm = null, coverPinHoleDiameterMm = 4.2 } = {}) {
  return withOwnedManifolds((own) => {
    const M = runtime.Manifold;
    const bodyBase = section.baseZMm;
    const footBase = section.footBaseZMm ?? bodyBase;
    const top = section.topZMm;
    const footHeight = section.footHeightMm || 8;
    const outerRadius = section.outerRadiusMm;
    const innerRadius = section.innerRadiusMm;
    const apothem = section.footApothemMm;
    const hexRadius = apothem / Math.cos(Math.PI / 6);
    const flangeRadius = (apothem + 1.6) / Math.cos(Math.PI / 6);
    const body = own(M.cylinder(top - bodyBase, outerRadius, outerRadius, 96).translate([0, 0, bodyBase]));
    const foot = own(M.cylinder(footHeight, hexRadius, hexRadius, 6).rotate([0, 0, 30]).translate([0, 0, footBase]));
    const flange = own(M.cylinder(1.2, flangeRadius, flangeRadius, 6).rotate([0, 0, 30]).translate([0, 0, footBase + 0.8]));
    const outside = own(M.union([body, foot, flange]));
    const bore = own(M.cylinder(top - Math.min(bodyBase, footBase) + 2, innerRadius, innerRadius, 96).translate([0, 0, Math.min(bodyBase, footBase) - 1]));
    let tube = own(outside.subtract(bore));
    let grooveMetadata = null;
    if (jointBelow) {
      const built = makeBayonetGrooveCut(runtime, jointBelow);
      try {
        const cutterUnion = own(M.union(built.sectors));
        const cut = own(tube.subtract(cutterUnion));
        tube.delete(); tube = cut;
        grooveMetadata = built.metadata;
      } finally { for (const cutter of built.sectors) try { cutter.delete(); } catch {} }
    }
    let pinHoleZ = null;
    if (cutPinHoles) {
      const floorIndex = Number(section.floor) - 1;
      pinHoleZ = dimensions.floorBaseZsMm[floorIndex] + 4;
      const holeRadius = (options.tubeLockPinDiameterMm + 0.2) / 2;
      const holeLength = 2 * (apothem + 3);
      const hole = own(M.cylinder(holeLength, holeRadius, holeRadius, 48).translate([0, 0, -holeLength / 2]).rotate([0, 90, 0]).translate([0, 0, pinHoleZ]));
      const cut = own(tube.subtract(hole));
      tube.delete(); tube = cut;
    }
    if (coverPinHoleZMm !== null && Number.isFinite(Number(coverPinHoleZMm))) {
      const holeRadius = Number(coverPinHoleDiameterMm) / 2;
      const holeLength = 2 * (outerRadius + 3);
      const cutter = own(M.cylinder(holeLength, holeRadius, holeRadius, 48)
        .translate([0, 0, -holeLength / 2]).rotate([0, 90, 0]).translate([0, 0, Number(coverPinHoleZMm)]));
      const cut = own(tube.subtract(cutter));
      tube.delete(); tube = cut;
    }
    if (tube.status() !== 'NoError') throw new Error(`Tubo ${section.floor} inválido tras los cortes bayoneta: ${tube.status()}.`);
    return { mesh: manifoldMeshToFoldableMesh(tube), grooveMetadata, pinHoleZ, solidStatus: tube.status(), volumeMm3: tube.volume() };
  });
}

function makeNativeFixedMast(runtime, outerRadius, innerRadius, z0, z1, options, dimensions) {
  return withOwnedManifolds((own) => {
    const M = runtime.Manifold;
    const outer = own(M.cylinder(z1 - z0, outerRadius, outerRadius, 96).translate([0, 0, z0]));
    const inner = own(M.cylinder(z1 - z0 + 2, innerRadius, innerRadius, 96).translate([0, 0, z0 - 1]));
    let mast = own(outer.subtract(inner));
    const joint = makeBayonetGrooveCut(runtime, {
      lowerOuterRadiusMm: outerRadius, lowerBodyBaseZMm: z0, jointIndex: 1, dimensions, options,
    });
    try {
      const cutter = own(M.union(joint.sectors));
      const cut = own(mast.subtract(cutter));
      mast.delete(); mast = cut;
      if (mast.status() !== 'NoError') throw new Error(`El mástil fijo tiene ranuras bayoneta inválidas: ${mast.status()}.`);
      return { mesh: manifoldMeshToFoldableMesh(mast), grooveMetadata: joint.metadata, solidStatus: mast.status(), volumeMm3: mast.volume() };
    } finally { for (const cutter of joint.sectors) try { cutter.delete(); } catch {} }
  });
}


function makeNativeCentralRod(runtime, options, dimensions) {
  return withOwnedManifolds((own) => {
    const M = runtime.Manifold;
    const radius = options.centralRodDiameterMm / 2;
    const zBottom = dimensions.baseOriginZMm + 1;
    const zTop = dimensions.centralRodTipZMm ?? 122.5;
    const head = own(M.cylinder(2.4, radius * 1.78, radius * 1.78, 64).translate([0, 0, zBottom]));
    const shaft = own(M.cylinder(zTop - zBottom, radius, radius, 64).translate([0, 0, zBottom]));
    const raw = own(M.union([head, shaft]));
    // The rod is placed on a stable planar face for bed contact; preserve that flat and
    // drill the real transverse retaining hole rather than adding a fake fork.
    const flat = own(M.cube([40, 40, zTop - zBottom + 4], false).translate([-radius + 0.6, -20, zBottom - 2]));
    let rod = own(raw.intersect(flat));
    const boreZ = dimensions.centralRodHoleZMm ?? 118.5;
    const boreRadius = (options.hingePinDiameterMm + 0.2) / 2;
    const bore = own(M.cylinder(options.centralRodDiameterMm + 6, boreRadius, boreRadius, 48)
      .translate([0, 0, -(options.centralRodDiameterMm + 6) / 2]).rotate([0, 90, 0]).translate([0, 0, boreZ]));
    const drilled = own(rod.subtract(bore)); rod.delete(); rod = drilled;
    if (rod.status() !== 'NoError') throw new Error(`La varilla central quedó inválida después del taladro de cierre: ${rod.status()}.`);
    return { mesh: manifoldMeshToFoldableMesh(rod), status: rod.status(), boreZ, tipZ: zTop, boreDiameterMm: boreRadius * 2 };
  });
}

function makeNativeLid(runtime, options, dimensions) {
  return withOwnedManifolds((own) => {
    const M = runtime.Manifold;
    const topTube = dimensions.tubeSections[dimensions.tubeSections.length - 1];
    const r3 = topTube.outerRadiusMm;
    const rIn3 = r3 - options.tubeWallMm;
    const lidZ = dimensions.lidSeatZMm;
    const discTop = lidZ + 2.4;
    const tubeTop = topTube.topZMm;
    const roofTop = dimensions.lidRoofTopZMm;
    const collarInner = r3 + options.tubeClearanceMm;
    const collarOuter = collarInner + 2.4;
    const rodHoleRadius = options.centralRodDiameterMm / 2 + 0.5;
    const pinAxisZ = (discTop + tubeTop) / 2;
    const pivotZ = discTop + 8;
    const earHoleRadius = 1.9;
    const handlePinRadius = 2.15; // Ø4.3 eye bore around the specified Ø4 press-fit pin.
    const handleBarRadius = 3;
    const handleY0 = collarOuter + 3 + options.tubeClearanceMm;
    const handleLegWidth = 4.5;
    const handleY1 = handleY0 + handleLegWidth;
    const meshes = [];
    const cyl = (r, z0, z1, seg = 96) => own(M.cylinder(z1 - z0, r, r, seg).translate([0, 0, z0]));
    const annulus = (ro, ri, z0, z1) => {
      const outer = cyl(ro, z0, z1), inner = cyl(ri, z0 - 0.2, z1 + 0.2);
      const solid = own(outer.subtract(inner));
      outer.delete(); inner.delete(); return solid;
    };
    const box = (x0, x1, y0, y1, z0, z1) => {
      const span = [x1 - x0, y1 - y0, z1 - z0];
      const lowerCorner = [x0, y0, z0];
      const stock = M.cube(span, false);
      const positionedStock = stock.translate(lowerCorner);
      return own(positionedStock);
    };
    const disk = annulus(dimensions.radiusMm + 1, collarInner, lidZ, discTop);
    const collar = annulus(collarOuter, collarInner, lidZ, tubeTop);
    const roof = annulus(collarOuter, rodHoleRadius, tubeTop, roofTop);
    meshes.push(disk, collar, roof);

    // Two rectangular pivot ears and their rear webs, exactly one hinge ear
    // on each side of the neck (not the former three-knuckle carrier).
    const earZ0 = discTop - 0.1;
    const yInner = collarOuter - 1;
    const yOuter = collarOuter + 3;
    const ribX0 = -3 - 0.6 - 4;
    const ribX1 = -3 - 0.6;
    for (const sign of [-1, 1]) {
      const y0 = sign > 0 ? yInner : -yOuter;
      const y1 = sign > 0 ? yOuter : -yInner;
      meshes.push(box(-4.5, 4.5, y0, y1, earZ0, pivotZ));
      const ry0 = sign > 0 ? yInner : -handleY1;
      const ry1 = sign > 0 ? handleY1 : -yInner;
      meshes.push(box(ribX0, ribX1, ry0, ry1, earZ0, pivotZ + 3));
    }
    let lid = own(M.union(meshes));

    // Through bores for the two lid-to-tube pins (press-fit in the collar).
    const radialHoleLength = 2 * (collarOuter + 2);
    const radialCutters = [];
    for (const sign of [-1, 1]) {
      radialCutters.push(own(M.cylinder(radialHoleLength, Math.max(0.5, options.hingePinDiameterMm / 2 - 0.1), Math.max(0.5, options.hingePinDiameterMm / 2 - 0.1), 40)
        .translate([0, 0, -radialHoleLength/2]).rotate([0,90,0]).translate([0,0,pinAxisZ]).rotate([0,0,sign > 0 ? 0 : 180])));
    }
    const earHoleLength = (handleY1 - yInner) + 2 * (options.tubeClearanceMm + 1);
    for (const sign of [-1, 1]) {
      const earHoleCentreY = sign * ((yInner + handleY1) / 2);
      radialCutters.push(own(M.cylinder(earHoleLength, earHoleRadius, earHoleRadius, 48)
        .translate([0,0,-earHoleLength/2]).rotate([-90,0,0]).translate([0,earHoleCentreY,pivotZ])));
    }
    const radialUnion = own(M.union(radialCutters));
    const drilled = own(lid.subtract(radialUnion)); lid.delete(); lid = drilled;
    if (lid.status() !== 'NoError') throw new Error(`La tapa integral quedó inválida: ${lid.status()}.`);

    const pins = [];
    const pinLength = collarOuter - (rIn3 + 0.15);
    for (const sign of [-1, 1]) {
      const shaft = own(M.cylinder(pinLength, options.hingePinDiameterMm / 2, options.hingePinDiameterMm / 2, 32).translate([0,0,-pinLength/2]).rotate([0,90,0]).translate([sign * (collarOuter - pinLength/2), 0, pinAxisZ]));
      const head = own(M.cylinder(1.2, options.hingePinDiameterMm / 2 + 1, options.hingePinDiameterMm / 2 + 1, 32).translate([0,0,-0.6]).rotate([0,90,0]).translate([sign * (collarOuter + 0.6),0,pinAxisZ]));
      const pinRaw = own(M.union([shaft, head]));
      const pin = own(pinRaw.trimByPlane([0, 0, 1], -0.7 * options.hingePinDiameterMm / 2));
      pins.push({ mesh: manifoldMeshToFoldableMesh(pin), status: pin.status(), axis: [sign,0,0], z: pinAxisZ, shaftDiameterMm:options.hingePinDiameterMm, holeDiameterMm:options.hingePinDiameterMm - 0.2, tubeHoleDiameterMm:options.hingePinDiameterMm + 0.2, lengthMm:pinLength });
    }

    // U handle: two side arms and transverse hand grip, with one eye per arm.
    // The pivot axis is at z=107.2, not down at the lid disc surface.
    const verticalThickness = 6, legWidth = handleLegWidth, armY = (handleY0 + handleY1) / 2;
    // MoldLab handle envelope: configured inner reach plus a 7 mm transverse grip allowance.
    const armLength = Math.max(6, Number(options.handleHeightMm) || 35) + 7, z0 = pivotZ - verticalThickness/2, z1 = pivotZ + verticalThickness/2;
    const uParts = [
      box(0, armLength - 3.5, -armY - legWidth/2, -armY + legWidth/2, z0, z1),
      box(0, armLength - 3.5, armY - legWidth/2, armY + legWidth/2, z0, z1),
      box(armLength - 7, armLength, -armY - legWidth/2, armY + legWidth/2, z0, z1),
    ];
    // Rounded leg ends and one transverse eye per side, matching this handle profile.
    for (const sign of [-1,1]) {
      uParts.push(own(M.cylinder(verticalThickness, legWidth/2, legWidth/2, 48).translate([0, sign*armY, z0])));
      uParts.push(own(M.cylinder(legWidth, 3, 3, 48).translate([0,0,-legWidth/2]).rotate([-90,0,0]).translate([0, sign*armY, pivotZ])));
    }
    let handle = own(M.union(uParts));
    const handleBores = [];
    for (const sign of [-1,1]) handleBores.push(own(M.cylinder(legWidth+1, handlePinRadius, handlePinRadius, 48)
      .translate([0,0,-(legWidth+1)/2]).rotate([-90,0,0]).translate([0, sign*armY, pivotZ])));
    const handleBoreUnion = own(M.union(handleBores));
    const handleDrilled = own(handle.subtract(handleBoreUnion)); handle.delete(); handle=handleDrilled;

    // The two Ø4 mm hinge pins pass through the U eyes and the fixed ears.
    const hingePins=[];
    const pinLong=handleLegWidth+3+options.tubeClearanceMm+1;
    for (const sign of [-1,1]) {
      const yMid = sign * ((yInner + handleY1) / 2);
      const shaft = own(M.cylinder(pinLong, 2, 2, 32).translate([0,0,-pinLong/2]).rotate([-90,0,0]).translate([0,yMid,pivotZ]));
      const head = own(M.cylinder(1.2, 3, 3, 32).translate([0,0,-0.6]).rotate([-90,0,0]).translate([0, sign*(handleY1+0.6), pivotZ]));
      const pin = own(M.union([shaft,head]));
      hingePins.push({mesh:manifoldMeshToFoldableMesh(pin),status:pin.status(),axis:[0,sign,0],diameterMm:4,lengthMm:pinLong});
    }
    return {
      lidMesh: manifoldMeshToFoldableMesh(lid), lidStatus:lid.status(),
      handleMesh: manifoldMeshToFoldableMesh(handle), handleStatus:handle.status(),
      pins, hingePins,
      metadata:{ lidZMm:lidZ, discTopZMm:discTop, collarInnerDiameterMm:collarInner*2, collarOuterDiameterMm:collarOuter*2,
        roofTopZMm:roofTop, tubePinAxisZMm:pinAxisZ, handlePivotZMm:pivotZ,
        handleHingeLayout:'two-fixed-perforated-ears-two-through-pins', lidTubePinDiameterMm:options.hingePinDiameterMm,
        lidTubePinHoleDiameterMm:options.hingePinDiameterMm - 0.2, lidTubePinTubeHoleDiameterMm:options.hingePinDiameterMm + 0.2,
        handlePinDiameterMm:options.hingePinDiameterMm, handlePinEyeBoreDiameterMm:4.3, handlePinEyeCount:2,
        handleReachMm:armLength - 7, handleOuterLengthMm:armLength + 3, handleSpanMm:2 * handleY1, handleEnvelopeMm:[armLength + 3, 2 * handleY1, 6], handlePivotZMm:pivotZ, boreDiameterMm:rodHoleRadius*2, integratedTubeSleeve:true, integratedRaisedRoof:true }
    };
  });
}

function makeNativeMoldLabClosureCap(runtime, options, dimensions) {
  return withOwnedManifolds((own) => {
    const M = runtime.Manifold;
    const z0 = Number(dimensions.centralRodHoleZMm ?? dimensions.lidLockPinAxisZMm - 1.4);
    const z1 = Number(dimensions.lidClosureCapTopZMm ?? dimensions.lidLockPinAxisZMm + 5.5);
    const channelTopZ = Number(dimensions.lidClosureCapSlotTopZMm ?? dimensions.centralRodNominalTipZMm + 0.3);
    const latchAxisZ = Number(dimensions.lidLockPinAxisZMm ?? z0 + 1.4);
    const rodRadius = options.centralRodDiameterMm / 2;
    const rodClearance = Math.max(0.15, Number(options.tubeClearanceMm) || 0.3);
    const collarOuter = dimensions.tubeSections.at(-1).outerRadiusMm + rodClearance + 2.4;
    const capRadius = Math.min(collarOuter, Math.max(2, Number(options.handleHeightMm || 35) - 1));
    const bevelHeight = Math.min(1, (z1 - z0) * 0.2);
    const bodyHeight = z1 - z0;
    if (!(bodyHeight > bevelHeight + 1.5 && capRadius > rodRadius + 1.5)) {
      throw new RangeError('Las dimensiones de la tapa desmontable no dejan pared suficiente alrededor de la varilla.');
    }

    const lower = own(M.cylinder(bodyHeight - bevelHeight, capRadius, capRadius, 96).translate([0, 0, z0]));
    const bevel = own(M.cylinder(bevelHeight, capRadius, capRadius - bevelHeight, 96).translate([0, 0, z1 - bevelHeight]));
    let body = own(M.union([lower, bevel]));

    // MoldLab's own open-side keyway clears the fixed mast while retaining a
    // continuous roof above the mast tip. Its section is sized from the rod,
    // not from a fixed-size source prototype.
    const channelRadius = rodRadius + rodClearance;
    const channelHeight = channelTopZ - z0 + 1;
    if (!(channelHeight > 0 && channelTopZ < z1)) {
      throw new RangeError('El canal lateral debe dejar un techo resistente sobre la varilla central.');
    }
    const axialRelief = own(M.cylinder(channelHeight, channelRadius, channelRadius, 72).translate([0, 0, z0 - 1]));
    const sideRelief = own(M.cube([capRadius + 2, 2 * channelRadius, channelHeight], false)
      .translate([0, -channelRadius, z0 - 1]));
    const relief = own(M.union([axialRelief, sideRelief]));
    const relieved = own(body.subtract(relief));
    body.delete(); body = relieved;

    // A flat-backed half-round latch enters the transverse rod bore from the
    // side. The ramped shoulder provides a tactile detent; the tapered nose
    // guides insertion. This is a new MoldLab profile, not the old E-tongue.
    const pinRadius = Math.max(1.2, options.hingePinDiameterMm / 2 - 0.08);
    const shoulderRadius = Math.min(pinRadius + 0.18, (options.hingePinDiameterMm + 0.2) / 2 + 0.08);
    const beamStartX = -capRadius + 0.55;
    const beamEndX = rodRadius + 0.55;
    const shoulderEndX = rodRadius + 1.35;
    const noseEndX = rodRadius + 2.55;
    const flatBaseZ = z0;
    const axialSegment = (r0, r1, xa, xb) => {
      const length = xb - xa;
      if (!(length > 0)) throw new RangeError('El perfil del pestillo lateral tiene un tramo axial inválido.');
      const raw = own(M.cylinder(length, r0, r1, 48)
        .translate([0, 0, -length / 2])
        .rotate([0, 90, 0])
        .translate([(xa + xb) / 2, 0, latchAxisZ]));
      return own(raw.trimByPlane([0, 0, 1], flatBaseZ));
    };
    const stem = axialSegment(pinRadius, pinRadius, beamStartX, beamEndX);
    const shoulder = axialSegment(pinRadius, shoulderRadius, beamEndX - 0.08, shoulderEndX);
    const nose = axialSegment(shoulderRadius, 0.45, shoulderEndX - 0.05, noseEndX);
    const latch = own(M.union([stem, shoulder, nose]));
    const latchedBody = own(M.union([body, latch]));
    body.delete(); body = latchedBody;

    // Raised eye on the cap crown. It gives the removable component a lanyard
    // attachment without adding a bulky rear ring-and-bridge to the latch cap.
    const eyeOuterRadius = Math.min(3.0, Math.max(2.2, capRadius * 0.18));
    const eyeInnerRadius = Math.max(1.2, eyeOuterRadius * 0.52);
    const eyeHeight = 2.4;
    const eyeX = -capRadius + eyeOuterRadius * 1.15;
    const eyeOuter = own(M.cylinder(eyeHeight, eyeOuterRadius, eyeOuterRadius, 48)
      .translate([eyeX, 0, z1 - 0.2]));
    const eyeInner = own(M.cylinder(eyeHeight + 0.4, eyeInnerRadius, eyeInnerRadius, 40)
      .translate([eyeX, 0, z1 - 0.3]));
    const eye = own(eyeOuter.subtract(eyeInner));
    const reinforced = own(M.union([body, eye]));
    body.delete(); body = reinforced;

    if (body.status() !== 'NoError') throw new Error(`La tapa desmontable con pestillo lateral quedó inválida: ${body.status()}.`);
    const rodHoleDiameterMm = options.hingePinDiameterMm + 0.2;
    return {
      mesh: manifoldMeshToFoldableMesh(body),
      status: body.status(),
      metadata: {
        removable: true,
        slotGeometry: 'moldlab-open-side-keyway',
        retentionMechanism: 'integrated-half-round-latch-with-cam-shoulder',
        capRadiusMm: capRadius,
        bottomZMm: z0,
        topZMm: z1,
        channelTopZMm: channelTopZ,
        roofOverRodMm: z1 - channelTopZ,
        latchAxisZMm: latchAxisZ,
        latchFlatBaseZMm: flatBaseZ,
        latchStemDiameterMm: pinRadius * 2,
        latchShoulderDiameterMm: shoulderRadius * 2,
        latchEngagementMm: shoulderEndX - rodRadius,
        rodHoleDiameterMm,
        retainsThrough: 'radial-through-hole-in-fixed-central-rod',
        mustBeWithdrawnBeforeOpening: true,
        releaseTravelMm: capRadius + rodRadius + 1,
        tetherEyeHoleDiameterMm: eyeInnerRadius * 2,
        tetherEyeStyle: 'raised-crown-loop',
        previewOnly: false,
      },
    };
  });
}

function buildStorageCompartment({ startAngle, angleWidth, z0, height, innerRadius, outerRadius, wall, floorThickness }) {
  const thickness = Math.max(0.9, wall);
  const floor = Math.max(1.6, floorThickness);
  const radialLength = outerRadius - innerRadius;
  if (!(radialLength > thickness * 3 && angleWidth > 0.1 && height > floor + thickness)) {
    throw new RangeError('El cajón no tiene espacio suficiente para sus paredes y fondo.');
  }
  const overlap = 0.08;
  const wallZ0 = z0 + floor - overlap;
  const zTop = z0 + height;
  const sectorOptions = { startAngle, endAngle: startAngle + angleWidth, radialSegments: 16, angleSegments: 24 };
  const bottom = buildSectorSolid({ ...sectorOptions, innerRadius, outerRadius, z0, z1: z0 + floor });
  const outerWall = buildSectorSolid({ ...sectorOptions, innerRadius: outerRadius - thickness, outerRadius, z0: wallZ0, z1: zTop, radialSegments: 3, angleSegments: 24 });
  const innerWall = buildSectorSolid({ ...sectorOptions, innerRadius, outerRadius: innerRadius + thickness, z0: wallZ0, z1: zTop, radialSegments: 3, angleSegments: 24 });
  const frame = radialFrame((startAngle + (startAngle + angleWidth)) / 2);
  const radialCentre = (innerRadius + outerRadius) / 2;
  const sideCentreZ = (wallZ0 + zTop) / 2;
  const sideHalfZ = (zTop - wallZ0) / 2;
  const sideHalfRadial = radialLength / 2 + thickness * 0.35;
  const sideHalfTangential = thickness / 2;
  const sideMeshes = [startAngle, startAngle + angleWidth].map((angle) => {
    const sideFrame = radialFrame(angle);
    const centre = [radialCentre * sideFrame.radial[0], radialCentre * sideFrame.radial[1], sideCentreZ];
    return buildOrientedBox(centre, [sideFrame.radial, sideFrame.tangent, sideFrame.vertical], [sideHalfRadial, sideHalfTangential, sideHalfZ]);
  });
  return combineMeshes([bottom, outerWall, innerWall, ...sideMeshes]);
}

function buildTorus(R, r, zCentre, segments = 48, tubeSegments = 10) {
  const b = makeBuilder();
  const grid = [];
  for (let i = 0; i < segments; i += 1) {
    const u = TAU * i / segments, row = [];
    for (let j = 0; j < tubeSegments; j += 1) {
      const v = TAU * j / tubeSegments;
      const radius = R + r * Math.cos(v);
      row.push([radius * Math.cos(u), radius * Math.sin(u), zCentre + r * Math.sin(v)]);
    }
    grid.push(row);
  }
  for (let i = 0; i < segments; i += 1) for (let j = 0; j < tubeSegments; j += 1) {
    const ni = (i + 1) % segments, nj = (j + 1) % tubeSegments;
    b.quad(grid[i][j], grid[ni][j], grid[ni][nj], grid[i][nj]);
  }
  return b.finish();
}

function translateMesh(mesh, dx, dy, dz) {
  const vert = Float32Array.from(mesh.vert);
  for (let i = 0; i < vert.length; i += 3) { vert[i] += dx; vert[i + 1] += dy; vert[i + 2] += dz; }
  return { vert, tri: mesh.tri };
}

function rotateMeshAroundY(mesh, angleDegrees) {
  const angle = toRad(Number(angleDegrees) || 0);
  const cosine = Math.cos(angle), sine = Math.sin(angle);
  const vert = new Float32Array(mesh.vert.length);
  for (let i = 0; i < mesh.vert.length; i += 3) {
    const x = mesh.vert[i], y = mesh.vert[i + 1], z = mesh.vert[i + 2];
    vert[i] = x * cosine + z * sine;
    vert[i + 1] = y;
    vert[i + 2] = -x * sine + z * cosine;
  }
  // A proper rigid rotation (determinant +1) preserves triangle winding and volume sign.
  return { vert, tri: mesh.tri };
}

function rotateMeshAroundZ(mesh, angleDegrees) {
  const angle = toRad(Number(angleDegrees) || 0);
  const cosine = Math.cos(angle), sine = Math.sin(angle);
  const vert = new Float32Array(mesh.vert.length);
  for (let i = 0; i < mesh.vert.length; i += 3) {
    const x = mesh.vert[i], y = mesh.vert[i + 1];
    vert[i] = x * cosine - y * sine;
    vert[i + 1] = x * sine + y * cosine;
    vert[i + 2] = mesh.vert[i + 2];
  }
  // A proper rigid rotation keeps winding and signed volume unchanged.
  return { vert, tri: mesh.tri };
}

/**
 * Prepare one assembled component in its manufacturing orientation.
 * MoldLab print preparation lays the central rod on its side by
 * rotating it around Y by -90 degrees; all other current Apilado parts are
 * already designed to rest on their intended print face. The result is
 * centered in XY and rests on Z=0, following the MoldLab print-preparation contract.
 */
function rotateMeshAroundX(mesh, angleDegrees) {
  const angle = toRad(Number(angleDegrees) || 0);
  const cosine = Math.cos(angle), sine = Math.sin(angle);
  const vert = new Float32Array(mesh.vert.length);
  for (let i = 0; i < mesh.vert.length; i += 3) {
    const x = mesh.vert[i], y = mesh.vert[i + 1], z = mesh.vert[i + 2];
    vert[i] = x;
    vert[i + 1] = y * cosine - z * sine;
    vert[i + 2] = y * sine + z * cosine;
  }
  return { vert, tri: mesh.tri };
}

export function prepareFoldablePartForPrint(part) {
  if (!part?.mesh?.vert?.length || !part?.mesh?.tri?.length) {
    throw new TypeError(`La pieza ${part?.name || part?.id || ''} no contiene una malla imprimible.`);
  }
  const isAntennaInverted = part.metadata?.architecture === 'antena'
    && ['tube', 'knob'].includes(part.group);
  const orientation = part.id === 'central-rod' ? 'rotate-y-minus-90-horizontal'
    : isAntennaInverted ? 'rotate-x-180-hex-head-on-bed' : 'as-designed';
  const rotated = part.id === 'central-rod' ? rotateMeshAroundY(part.mesh, -90)
    : isAntennaInverted ? rotateMeshAroundX(part.mesh, 180) : part.mesh;
  const rawBounds = boundsOfMesh(rotated);
  const mesh = translateMesh(
    rotated,
    -(rawBounds.min[0] + rawBounds.max[0]) / 2,
    -(rawBounds.min[1] + rawBounds.max[1]) / 2,
    -rawBounds.min[2],
  );
  return {
    ...part,
    mesh,
    bounds: boundsOfMesh(mesh),
    metadata: { ...(part.metadata || {}), printOrientation: orientation, printOrigin: 'xy-centred-z-zero' },
  };
}


function orientMeshZToAxis(mesh, direction, centre) {
  const targetLength = Math.hypot(direction[0], direction[1], direction[2]) || 1;
  const target = direction.map((value) => value / targetLength);
  const source = [0, 0, 1];
  const axis = [source[1] * target[2] - source[2] * target[1], source[2] * target[0] - source[0] * target[2], source[0] * target[1] - source[1] * target[0]];
  const axisLength = Math.hypot(...axis);
  const cosine = Math.max(-1, Math.min(1, source[0] * target[0] + source[1] * target[1] + source[2] * target[2]));
  const angle = Math.acos(cosine);
  const vert = new Float32Array(mesh.vert.length);
  if (axisLength < 1e-8) {
    for (let i = 0; i < mesh.vert.length; i += 3) {
      const point = cosine < 0 ? [mesh.vert[i], -mesh.vert[i + 1], -mesh.vert[i + 2]] : [mesh.vert[i], mesh.vert[i + 1], mesh.vert[i + 2]];
      vert[i] = point[0] + centre[0]; vert[i + 1] = point[1] + centre[1]; vert[i + 2] = point[2] + centre[2];
    }
    return { vert, tri: mesh.tri };
  }
  const unit = axis.map((value) => value / axisLength);
  const sin = Math.sin(angle), cos = Math.cos(angle);
  for (let i = 0; i < mesh.vert.length; i += 3) {
    const x = mesh.vert[i], y = mesh.vert[i + 1], z = mesh.vert[i + 2];
    const dot = unit[0] * x + unit[1] * y + unit[2] * z;
    const cross = [unit[1] * z - unit[2] * y, unit[2] * x - unit[0] * z, unit[0] * y - unit[1] * x];
    vert[i] = x * cos + cross[0] * sin + unit[0] * dot * (1 - cos) + centre[0];
    vert[i + 1] = y * cos + cross[1] * sin + unit[1] * dot * (1 - cos) + centre[1];
    vert[i + 2] = z * cos + cross[2] * sin + unit[2] * dot * (1 - cos) + centre[2];
  }
  return { vert, tri: mesh.tri };
}

function combineMeshes(meshes) {
  const valid = meshes.filter((mesh) => mesh?.vert?.length && mesh?.tri?.length);
  const vertexCount = valid.reduce((sum, mesh) => sum + mesh.vert.length / 3, 0);
  const triangleCount = valid.reduce((sum, mesh) => sum + mesh.tri.length, 0);
  const vert = new Float32Array(vertexCount * 3);
  const tri = new Uint32Array(triangleCount);
  let vertexOffset = 0, triangleOffset = 0;
  for (const mesh of valid) {
    vert.set(mesh.vert, vertexOffset * 3);
    for (let index = 0; index < mesh.tri.length; index += 1) tri[triangleOffset + index] = mesh.tri[index] + vertexOffset;
    vertexOffset += mesh.vert.length / 3;
    triangleOffset += mesh.tri.length;
  }
  return { vert, tri };
}

function buildOrientedBox(center, axes, halfSize) {
  const [a, b, c] = axes;
  const [hx, hy, hz] = halfSize;
  const local = [
    [-hx, -hy, -hz], [hx, -hy, -hz], [hx, hy, -hz], [-hx, hy, -hz],
    [-hx, -hy, hz], [hx, -hy, hz], [hx, hy, hz], [-hx, hy, hz],
  ];
  const points = local.map(([x, y, z]) => [
    center[0] + a[0] * x + b[0] * y + c[0] * z,
    center[1] + a[1] * x + b[1] * y + c[1] * z,
    center[2] + a[2] * x + b[2] * y + c[2] * z,
  ]);
  const builder = makeBuilder();
  for (const face of [
    [0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4],
    [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7],
  ]) builder.quad(points[face[0]], points[face[1]], points[face[2]], points[face[3]]);
  return builder.finish();
}

function buildHingeBarrel({ innerRadius, outerRadius, length, axis, centre }) {
  const local = buildAnnularCylinder(outerRadius, innerRadius, -length / 2, length / 2, 32);
  return orientMeshZToAxis(local, axis, centre);
}


function buildRadialPin({ radius, length, centreRadius, angle, z }) {
  const local = buildSolidCylinder(radius, -length / 2, length / 2, 24);
  return orientMeshZToAxis(local, [Math.cos(angle), Math.sin(angle), 0], radialPoint(centreRadius, angle, z));
}

/**
 * Build short, printable dimensional coupons from the same L-groove, sleeve,
 * and radial-pin definitions used by the production Apilado tower.
 * Each stage is reduced to an 18 mm lower sleeve and a 14 mm upper sleeve;
 * the axial lift is deliberately shortened to 6 mm for a quick fit test.
 */
export function buildFoldableBayonetCalibrationMeshes(input = {}, {
  manifoldRuntime = null,
  clearancesMm = [0.1, 0.2, 0.3, 0.4, 0.5],
  sampleLiftMm = 6,
} = {}) {
  const validation = validateFoldableOptions(input);
  if (!validation.valid) throw new RangeError(validation.errors.map((error) => error.message).join(' '));
  const op = normaliseFoldableOptions(validation.options);
  if (op.model !== 'apilado') throw new RangeError('La probeta de bayoneta solo está disponible para el modelo Apilado.');
  if (!manifoldRuntime?.Manifold) throw new TypeError('Se necesita el motor Manifold de MoldLab para fabricar la probeta de bayoneta.');
  if (!Number.isFinite(sampleLiftMm) || sampleLiftMm < 4 || sampleLiftMm > 10) throw new RangeError('La carrera de la probeta debe estar entre 4 y 10 mm.');
  if (!Array.isArray(clearancesMm) || clearancesMm.length < 1 || clearancesMm.some((value) => !Number.isFinite(Number(value)) || Number(value) < 0.1 || Number(value) > 1.5)) {
    throw new RangeError('Se debe indicar al menos una holgura de prueba, entre 0,1 y 1,5 mm.');
  }
  const dimensions = resolveFoldableDimensions(op);
  const runtime = manifoldRuntime;
  const M = runtime.Manifold;
  const testOptions = { ...op, firstFloorTravelMm: sampleLiftMm, tubeTravelMm: sampleLiftMm };
  const testDimensions = { floorBaseZsMm: [3] };
  const jointResults = [];
  const normaliseForPrint = (mesh) => {
    const audit = inspectFoldableMesh(mesh);
    const { min } = audit.bounds;
    const vert = Float32Array.from(mesh.vert);
    for (let index = 0; index < vert.length; index += 3) {
      vert[index] -= min[0]; vert[index + 1] -= min[1]; vert[index + 2] -= min[2];
    }
    return { vert, tri: mesh.tri };
  };

  for (let stageIndex = 0; stageIndex < dimensions.tubeSections.length; stageIndex += 1) {
    const jointIndex = stageIndex + 1;
    const lowerOuterRadiusMm = stageIndex === 0
      ? dimensions.tubeOuterRadiusMm
      : dimensions.tubeSections[stageIndex - 1].outerRadiusMm;
    const lowerInnerRadiusMm = lowerOuterRadiusMm - op.tubeWallMm;
    if (!(lowerInnerRadiusMm > 0)) throw new RangeError(`El tubo inferior del piso ${jointIndex} no conserva pared suficiente.`);

    const lowerBuilt = withOwnedManifolds((own) => {
      const lowerOuter = own(M.cylinder(18, lowerOuterRadiusMm, lowerOuterRadiusMm, 96));
      const lowerBore = own(M.cylinder(20, lowerInnerRadiusMm, lowerInnerRadiusMm, 96).translate([0, 0, -1]));
      let lowerTube = own(lowerOuter.subtract(lowerBore));
      const groove = makeBayonetGrooveCut(runtime, {
        lowerOuterRadiusMm,
        lowerBodyBaseZMm: 0,
        jointIndex: 1,
        dimensions: testDimensions,
        options: testOptions,
        travelOverrideMm: sampleLiftMm,
      });
      const cutters = groove.sectors.map((solid) => own(solid));
      try {
        const cutterUnion = own(M.union(cutters));
        const grooved = own(lowerTube.subtract(cutterUnion));
        if (grooved.status() !== 'NoError') throw new Error(`La ranura de prueba del piso ${jointIndex} no es válida: ${grooved.status()}.`);
        const mesh = normaliseForPrint(manifoldMeshToFoldableMesh(grooved));
        const audit = inspectFoldableMesh(mesh);
        if (!audit.closed || audit.boundaryEdges || audit.nonManifoldEdges || !(audit.signedVolumeMm3 > 0)) {
          throw new Error(`El casquillo inferior de prueba del piso ${jointIndex} no forma un sólido cerrado.`);
        }
        return { mesh, audit, grooveMetadata: { ...groove.metadata, jointIndex } };
      } finally {
        // The owner disposes the cutters and all boolean intermediates.
      }
    });

    const samples = [];
    for (const [sampleIndex, clearanceMmValue] of clearancesMm.entries()) {
      const clearanceMm = Number(clearanceMmValue);
      const upperInnerRadiusMm = lowerOuterRadiusMm + clearanceMm;
      const upperOuterRadiusMm = upperInnerRadiusMm + op.tubeWallMm;
      const footApothemMm = upperOuterRadiusMm + clearanceMm + op.tubeWallMm;
      const stopDesign = resolveFoldableBayonetStopDesign({
        wallMm: op.tubeWallMm, requestedGrooveDepthMm: op.channelDepthMm,
        pinDiameterMm: op.tubeLockPinDiameterMm, lockRotationDeg: op.tubeLockRotationDeg,
        radialClearanceMm: op.slotClearanceMm, seatDropMm: op.tubeLockSeatDropMm, direction: 'outward',
      });
      const pinStartRadiusMm = lowerOuterRadiusMm - stopDesign.effectiveGrooveDepthMm + 0.15;
      const pinEndRadiusMm = footApothemMm;
      const pinLengthMm = pinEndRadiusMm - pinStartRadiusMm;
      const pinCentreZMm = 7;
      if (!(pinLengthMm > op.tubeLockPinDiameterMm)) throw new RangeError(`La muestra ${sampleIndex + 1} del piso ${jointIndex} no deja longitud suficiente para los pasadores.`);

      const upperBuilt = withOwnedManifolds((own) => {
        const outer = own(M.cylinder(14, upperOuterRadiusMm, upperOuterRadiusMm, 96));
        const bore = own(M.cylinder(16, upperInnerRadiusMm, upperInnerRadiusMm, 96).translate([0, 0, -1]));
        const hollow = own(outer.subtract(bore));
        const holeRadius = (op.tubeLockPinDiameterMm + 0.2) / 2;
        const holeLength = 2 * (footApothemMm + 3);
        const radialPinHole = own(M.cylinder(holeLength, holeRadius, holeRadius, 48)
          .translate([0, 0, -holeLength / 2])
          .rotate([0, 90, 0])
          .translate([0, 0, pinCentreZMm]));
        const drilled = own(hollow.subtract(radialPinHole));
        if (drilled.status() !== 'NoError') throw new Error(`Los taladros de los pasadores de la muestra ${sampleIndex + 1}, piso ${jointIndex}, no son válidos: ${drilled.status()}.`);
        const mesh = normaliseForPrint(manifoldMeshToFoldableMesh(drilled));
        const audit = inspectFoldableMesh(mesh);
        if (!audit.closed || audit.boundaryEdges || audit.nonManifoldEdges || !(audit.signedVolumeMm3 > 0)) {
          throw new Error(`La camisa superior de la muestra ${sampleIndex + 1}, piso ${jointIndex}, no forma un sólido cerrado.`);
        }
        return { mesh, audit, pinHoleDiameterMm: holeRadius * 2 };
      });

      const pinPair = combineMeshes([
        buildRadialPin({ radius: op.tubeLockPinDiameterMm / 2, length: pinLengthMm, centreRadius: (pinStartRadiusMm + pinEndRadiusMm) / 2, angle: 0, z: pinCentreZMm }),
        buildRadialPin({ radius: op.tubeLockPinDiameterMm / 2, length: pinLengthMm, centreRadius: (pinStartRadiusMm + pinEndRadiusMm) / 2, angle: Math.PI, z: pinCentreZMm }),
      ]);
      const pinMesh = normaliseForPrint(pinPair);
      const pinAudit = inspectFoldableMesh(pinMesh);
      if (!pinAudit.closed || pinAudit.boundaryEdges || pinAudit.nonManifoldEdges || !(pinAudit.signedVolumeMm3 > 0)) {
        throw new Error(`El par de pasadores de la muestra ${sampleIndex + 1}, piso ${jointIndex}, no forma sólidos cerrados.`);
      }

      samples.push({
        index: sampleIndex + 1,
        clearanceMm,
        lowerOuterRadiusMm,
        upperInnerRadiusMm,
        upperOuterRadiusMm,
        tubeWallMm: op.tubeWallMm,
        pinDiameterMm: op.tubeLockPinDiameterMm,
        pinHoleDiameterMm: upperBuilt.pinHoleDiameterMm,
        pinStartRadiusMm,
        pinEndRadiusMm,
        pinLengthMm,
        pinCentreZMm,
        lockRotationDeg: op.tubeLockRotationDeg,
        seatDropMm: op.tubeLockSeatDropMm,
        sampleLiftMm,
        upperSleeveMesh: upperBuilt.mesh,
        upperSleeveAudit: upperBuilt.audit,
        pinPairMesh: pinMesh,
        pinAudit,
        recommended: Math.abs(clearanceMm - op.tubeClearanceMm) < 1e-8,
      });
    }

    jointResults.push({
      stage: jointIndex,
      lowerOuterRadiusMm,
      lowerInnerRadiusMm,
      lowerSleeveMesh: lowerBuilt.mesh,
      lowerSleeveAudit: lowerBuilt.audit,
      groove: lowerBuilt.grooveMetadata,
      samples,
    });
  }

  return {
    model: op.model,
    tubeWallMm: op.tubeWallMm,
    configuredClearanceMm: op.tubeClearanceMm,
    pinDiameterMm: op.tubeLockPinDiameterMm,
    pinHoleDiameterMm: op.tubeLockPinDiameterMm + 0.2,
    grooveRadialClearanceMm: 0.6,
    grooveDepthMm: 1.2,
    lockRotationDeg: op.tubeLockRotationDeg,
    seatDropMm: op.tubeLockSeatDropMm,
    sampleLiftMm,
    joints: jointResults,
  };
}

// A real, separately printable bayonet guide: two axial rails, two curved
// quarter-turn rails and a retaining drop/stop at the end of the L path.
// The two opposed guides receive the radial pins fitted to the next telescopic
// tube. They are separate parts so their clearance can be inspected in the 3D view.
function buildUHandle({ length, width, thickness, zBottom, pivotRadius }) {
  const bar = Math.max(3.6, thickness);
  const zHeight = 5.7;
  const xStart = -3;
  const xEnd = length;
  const yHalf = width / 2;
  const armY = yHalf - bar / 2;
  const centre = zBottom + zHeight / 2;
  const bridgeX = xEnd - bar / 2;
  const meshes = [
    buildOrientedBox([(xStart + bridgeX) / 2, -armY, centre], [[1,0,0],[0,1,0],[0,0,1]], [(bridgeX - xStart) / 2, bar / 2, zHeight / 2]),
    buildOrientedBox([(xStart + bridgeX) / 2, armY, centre], [[1,0,0],[0,1,0],[0,0,1]], [(bridgeX - xStart) / 2, bar / 2, zHeight / 2]),
    buildOrientedBox([bridgeX, 0, centre], [[1,0,0],[0,1,0],[0,0,1]], [bar / 2, armY, zHeight / 2]),
  ];
  // The two bridge corners are rounded and tangent to both legs of the U.
  for (const y of [-armY, armY]) {
    const cap = buildSolidCylinder(bar / 2, zBottom, zBottom + zHeight, 32);
    const moved = new Float32Array(cap.vert.length);
    for (let i = 0; i < cap.vert.length; i += 3) {
      moved[i] = cap.vert[i] + bridgeX;
      moved[i + 1] = cap.vert[i + 1] + y;
      moved[i + 2] = cap.vert[i + 2];
    }
    meshes.push({ vert: moved, tri: cap.tri });
    meshes.push(buildHingeBarrel({
      innerRadius: Math.max(1.7, pivotRadius * 0.72), outerRadius: pivotRadius,
      length: bar + 1.4, axis: [0,1,0], centre: [0, y, centre],
    }));
  }
  return combineMeshes(meshes);
}

function radialFrame(angle) {
  return {
    radial: [Math.cos(angle), Math.sin(angle), 0],
    tangent: [-Math.sin(angle), Math.cos(angle), 0],
    vertical: [0, 0, 1],
  };
}

function radialPoint(radius, angle, z) {
  return [radius * Math.cos(angle), radius * Math.sin(angle), z];
}

function buildHingeCarrierMeshes({ options, hingeDesign, crownDesign, floor, z0, bottomRadius, tubeOuterRadius, pinRadius, barrelInnerRadius, barrelOuterRadius, pinLength, anchorLength, floorPetalAngles }) {
  const frameThickness = hingeDesign.frameThicknessMm;
  const carrierInnerRadius = crownDesign.innerApothemMm;
  const carrierOuterRadius = crownDesign.outerApothemMm;
  const crownBottomZ = z0 + crownDesign.bottomOffsetMm;
  const crownTopZ = z0 + crownDesign.topOffsetMm;
  const carrierCentreRadius = (carrierInnerRadius + carrierOuterRadius) / 2;
  const ring = buildHexAnnularPrism(carrierOuterRadius, carrierInnerRadius, crownBottomZ, crownTopZ, crownDesign.sides, 30);
  const carrierPieces = [ring];
  const anchorMeshes = [];
  const pinMeshes = [];
  const retainerMeshes = [];
  const anchorGap = hingeDesign.anchorGapMm;
  const leafLength = hingeDesign.leafLengthMm;
  const leafOffset = hingeDesign.leafOffsetMm;
  const pivotZOffset = barrelOuterRadius + 0.2;
  const hingeAxisRadius = bottomRadius + barrelOuterRadius;
  const clipTopThickness = hingeDesign.clipTopThicknessMm;
  const clipLegThickness = hingeDesign.clipLegThicknessMm;
  const clipClearance = hingeDesign.clipClearanceMm;

  for (let index = 0; index < floorPetalAngles.length; index += 1) {
    const angle = floorPetalAngles[index];
    const frame = radialFrame(angle);
    const axis = frame.tangent;
    const pivot = radialPoint(hingeAxisRadius, angle, z0 + pivotZOffset);
    const spokeStart = tubeOuterRadius - 0.25;
    const spokeEnd = carrierInnerRadius + 0.35;
    const spokeLength = Math.max(1, spokeEnd - spokeStart);
    const spokeHalfHeight = Math.min(frameThickness / 2, Math.max(0.4, (crownTopZ - crownBottomZ) / 2));
    const spoke = buildOrientedBox(
      radialPoint((spokeStart + spokeEnd) / 2, angle, z0 + spokeHalfHeight),
      [frame.radial, frame.tangent, frame.vertical],
      [spokeLength / 2, 1.8, spokeHalfHeight],
    );
    carrierPieces.push(spoke);

    const lugStart = carrierOuterRadius - 0.1;
    const lugEnd = hingeAxisRadius - barrelOuterRadius * 0.42;
    const lugLength = Math.max(1, lugEnd - lugStart);
    const lugTop = pivot[2] + barrelOuterRadius * 0.12;
    const lugBottom = crownBottomZ - 0.05;
    const lug = buildOrientedBox(
      radialPoint((lugStart + lugEnd) / 2, angle, (lugTop + lugBottom) / 2),
      [frame.radial, frame.tangent, frame.vertical],
      [lugLength / 2, Math.max(2.0, anchorLength * 0.42), Math.max(0.4, (lugTop - lugBottom) / 2)],
    );

    // Separate anchor shoe clips over the carrier ring. Its top bridge and side lips
    // retain the radial bracket without forcing a large all-in-one part on the bed.
    const clipTangentialHalf = Math.max(2.4, anchorLength * 0.46);
    const clipRadialHalf = (carrierOuterRadius - carrierInnerRadius + clipClearance * 2) / 2;
    const clipTop = buildOrientedBox(
      radialPoint(carrierCentreRadius, angle, crownTopZ + clipTopThickness / 2 - clipClearance),
      [frame.radial, frame.tangent, frame.vertical],
      [clipRadialHalf, clipTangentialHalf, clipTopThickness / 2],
    );
    const clipInnerLip = buildOrientedBox(
      radialPoint(carrierInnerRadius - clipLegThickness / 2 + clipClearance, angle, (crownBottomZ + crownTopZ) / 2),
      [frame.radial, frame.tangent, frame.vertical],
      [clipLegThickness / 2, clipTangentialHalf, (crownTopZ - crownBottomZ) / 2 + 0.08],
    );
    const clipOuterLip = buildOrientedBox(
      radialPoint(carrierOuterRadius + clipLegThickness / 2 - clipClearance, angle, (crownBottomZ + crownTopZ) / 2),
      [frame.radial, frame.tangent, frame.vertical],
      [clipLegThickness / 2, clipTangentialHalf, (crownTopZ - crownBottomZ) / 2 + 0.08],
    );
    const anchorBarrel = buildHingeBarrel({
      innerRadius: barrelInnerRadius, outerRadius: barrelOuterRadius,
      length: anchorLength, axis, centre: pivot,
    });
    anchorMeshes.push({ angle, pivot, axis, mesh: combineMeshes([lug, clipTop, clipInnerLip, clipOuterLip, anchorBarrel]), metadata: {
      floor: floor + 1, petal: index + 1, hingePivot: pivot, hingeAxis: axis,
      hingeCarrierInnerRadiusMm: carrierInnerRadius, hingeCarrierOuterRadiusMm: carrierOuterRadius,
      hingeCarrierShape: 'hexagonal-six-flat', hingeCarrierHeightMm: crownDesign.heightMm,
      hingeCarrierBottomOffsetMm: crownDesign.bottomOffsetMm, hingeCarrierTopOffsetMm: crownDesign.topOffsetMm,
      hingeClipClearanceMm: clipClearance, clipRetentionOverlapMm: hingeDesign.clipRetentionOverlapMm, boreDiameterMm: barrelInnerRadius * 2,
      barrelOuterDiameterMm: barrelOuterRadius * 2, knuckleLayout: 'leaf-anchor-leaf',
    } });

    const pinBody = orientMeshZToAxis(buildSolidCylinder(pinRadius, -pinLength / 2, pinLength / 2, 32), axis, pivot);
    const pinHead = orientMeshZToAxis(
      buildSolidCylinder(pinRadius + Math.max(0.55, options.wallMm * 0.42), -pinLength / 2 - 0.9, -pinLength / 2 + 0.12, 32),
      axis, pivot,
    );
    pinMeshes.push({ angle, pivot, axis, mesh: combineMeshes([pinBody, pinHead]), metadata: {
      floor: floor + 1, petal: index + 1, hingePivot: pivot, hingeAxis: axis,
      pinDiameterMm: pinRadius * 2, boreDiameterMm: barrelInnerRadius * 2,
      radialClearanceMm: options.hingeClearanceMm, knuckleLayout: 'leaf-anchor-leaf', retainedBy: 'press-fit-washer',
    } });
    const retainerOuter = hingeDesign.retainerOuterRadiusMm;
    const retainerBore = hingeDesign.retainerBoreRadiusMm;
    const retainer = orientMeshZToAxis(
      buildAnnularCylinder(retainerOuter, retainerBore, pinLength / 2 - 0.35, pinLength / 2 + 0.65, 32),
      axis, pivot,
    );
    retainerMeshes.push({ angle, pivot, axis, mesh: retainer, metadata: {
      floor: floor + 1, petal: index + 1, hingePivot: pivot, hingeAxis: axis,
      pressFitInterferenceMm: hingeDesign.retainerInterferenceMm, pinDiameterMm: pinRadius * 2, retainerBoreDiameterMm: retainerBore * 2, retainerWallMm: hingeDesign.retainerWallMm, knuckleLayout: 'leaf-anchor-leaf',
    } });
  }

  return {
    carrierMesh: combineMeshes(carrierPieces),
    anchorMeshes,
    pinMeshes,
    retainerMeshes,
    carrier: { innerRadiusMm: carrierInnerRadius, outerRadiusMm: carrierOuterRadius, thicknessMm: crownDesign.heightMm, bottomOffsetMm: crownDesign.bottomOffsetMm, topOffsetMm: crownDesign.topOffsetMm, shape: 'hexagonal-six-flat' },
    crownDesign,
    leafLengthMm: leafLength,
    leafOffsetMm: leafOffset,
    pivotZOffsetMm: pivotZOffset,
  };
}

function buildPetalHingeLeaf({ panelMesh, angle, bottomRadius, z0, pivot, axis, pinRadius, barrelInnerRadius, barrelOuterRadius, leafLength, leafOffset, wallMm }) {
  const frame = radialFrame(angle);
  const leafMeshes = [panelMesh];
  for (const sign of [-1, 1]) {
    const centre = [pivot[0] + axis[0] * leafOffset * sign, pivot[1] + axis[1] * leafOffset * sign, pivot[2]];
    leafMeshes.push(buildHingeBarrel({
      innerRadius: barrelInnerRadius, outerRadius: barrelOuterRadius,
      length: leafLength, axis, centre,
    }));
    const radialHalf = (wallMm + barrelOuterRadius) / 2;
    const radialCentre = bottomRadius - wallMm / 2 + barrelOuterRadius / 2;
    const lower = z0 + 0.08;
    const upper = pivot[2] + 0.22;
    const tab = buildOrientedBox(
      [radialCentre * frame.radial[0] + axis[0] * leafOffset * sign,
        radialCentre * frame.radial[1] + axis[1] * leafOffset * sign,
        (lower + upper) / 2],
      [frame.radial, frame.tangent, frame.vertical],
      [radialHalf, leafLength * 0.48, (upper - lower) / 2],
    );
    leafMeshes.push(tab);
  }
  return combineMeshes(leafMeshes);
}

function boundsOfMesh(mesh) {
  const { min, max } = triangleMeshBounds(mesh);
  return {
    min,
    max,
    width: max[0] - min[0],
    depth: max[1] - min[1],
    height: max[2] - min[2],
  };
}

function addPart(parts, id, name, color, mesh, group, metadata = {}) {
  if (!mesh?.vert?.length || !mesh?.tri?.length) throw new Error(`La pieza ${name} no contiene geometría.`);
  const audit = inspectFoldableMesh(mesh);
  parts.push({ id, name, color, mesh, group, bounds: boundsOfMesh(mesh), metadata, audit });
}

export function buildFoldableAssembly(input = {}, { manifoldRuntime = null } = {}) {
  if (!manifoldRuntime?.Manifold) {
    throw new TypeError('El motor geométrico Manifold todavía no está inicializado. Vuelve a abrir Diseños plegables.');
  }
  const validation = validateFoldableOptions(input);
  if (!validation.valid) throw new RangeError(validation.errors.map((error) => error.message).join(' '));
  const op = normaliseFoldableOptions(validation.options);
  const d = resolveFoldableDimensions(op);
  const parts = [];
  const baseZ = d.baseOriginZMm;
  const floorPitch = d.floorPitchMm;
  const petalHeight = op.floorHeightMm;
  const innerTube = d.tubeInnerRadiusMm;
  const outerTube = d.tubeOuterRadiusMm;
  const rodRadius = op.centralRodDiameterMm / 2;
  const baseInterface = resolveApiladoBaseInterfaceDesign({
    tubeOuterRadiusMm: d.tubeOuterRadiusMm,
    firstTubeInnerRadiusMm: d.tubeSections[0].innerRadiusMm,
    baseInnerRadiusMm: d.baseInnerRadiusMm,
    centralRodDiameterMm: op.centralRodDiameterMm,
    baseWallTopZMm: d.baseHousingTopZMm,
    firstTubeFootBaseZMm: d.tubeSections[0].footBaseZMm,
    firstTubeFootHeightMm: d.tubeSections[0].footHeightMm,
    firstJointPinAxisZMm: d.floorBaseZsMm[0] + 4,
    firstJointPinEnvelopeDiameterMm: op.tubeLockPinDiameterMm + 0.2,
    firstJointGrooveStartZMm: d.floorBaseZsMm[0] + 4 - (op.tubeLockPinDiameterMm / 2) - 0.6,
  });
  const palette = ['#6AA57A', '#D6A03C', '#5B8FD6', '#A877C9', '#4FB3A9', '#D67F5B'];

  // One shared base moulding carries six storage cells. The partitions are
  // radial walls inside one continuous base shell, not six detached wedge bins.
  const baseHousingMesh = buildSharedBaseHousing({
    innerRadius: d.baseInnerRadiusMm,
    dividerInnerRadius: d.baseStorageInnerRadiusMm,
    outerRadius: d.baseStorageOuterRadiusMm,
    wall: op.baseWallMm,
    z0: baseZ,
    floorThickness: op.baseThicknessMm,
    wallHeight: op.baseStorageHeightMm,
    cells: op.petalCount,
    tubeOuterRadius: d.tubeOuterRadiusMm,
    centralRodDiameterMm: op.centralRodDiameterMm,
    manifoldRuntime,
    rearWallHeightMm: op.baseRearWallHeightMm,
    dividerTaperDeg: op.baseDividerTaperDeg,
    rimTaperDeg: op.baseRimTaperDeg,
    shelfWidthMm: op.baseShelfWidthMm,
    baseInterface,
  });

  // The former base body is represented here as one native MoldLab part:
  // six fixed storage bays, tapered hex pedestal and fixed central tube.
  // Keep the tube as a touching/overlapping closed shell inside the same STL
  // part so it cannot be exported or plated as an unrelated loose component.
  const fixedShaftTopZMm = d.tubeSections[0].topZMm;
  const fixedShaftBuild = makeNativeFixedMast(manifoldRuntime, outerTube, innerTube, 0, fixedShaftTopZMm, op, d);
  const fixedShaftMesh = fixedShaftBuild.mesh;
  const integratedBaseMesh = combineMeshes([baseHousingMesh, fixedShaftMesh]);
  const lidSeatZ = d.lidSeatZMm;
  addPart(parts, 'base', 'Base integral con seis cajones fijos, pedestal hexagonal y tubo central', '#8FA3B0', integratedBaseMesh, 'base', {
    thicknessMm: op.baseThicknessMm,
    storageDepthMm: op.baseStorageHeightMm,
    rearWallHeightMm: Math.max(0, Math.min(op.baseStorageHeightMm, op.baseRearWallHeightMm)),
    dividerEntryTaperDeg: op.baseDividerTaperDeg,
    outerRimOpeningAngleDeg: op.baseRimTaperDeg,
    supportShelfWidthMm: op.baseShelfWidthMm,
    fixedStorageCompartmentCount: op.petalCount,
    integratedFixedStorage: true,
    radialDividerCount: op.petalCount,
    dividerCentreAnglesDeg: Array.from({ length: op.petalCount }, (_, index) => (index + 0.5) * 360 / op.petalCount),
    outerWallThicknessMm: op.baseWallMm,
    innerHubWall: true,
    taperedHexPedestal: true,
    pedestalBottomApothemMm: baseInterface.pedestalBottomApothemMm,
    pedestalTopApothemMm: baseInterface.pedestalTopApothemMm,
    pedestalTopCircumradiusMm: baseInterface.pedestalTopCircumradiusMm,
    pedestalMinimumRadialClearanceMm: baseInterface.actualRadialClearanceMm,
    pedestalFootEngagementMm: baseInterface.pedestalFootEngagementMm,
    pedestalTopToBayonetGrooveClearanceMm: baseInterface.pedestalTopToGrooveClearanceMm,
    pedestalMaximumSafeTopZMm: baseInterface.maximumSafePedestalTopZMm,
    pedestalSupportWallAtFlatMm: baseInterface.supportWallAtFlatMm,
    pedestalInnerRadiusMm: baseInterface.hubInnerRadiusMm,
    pedestalStartZMm: Math.max(baseZ + op.baseThicknessMm * 0.48, baseZ + 1 + 2.4 + 0.3),
    centralRodHeadSeat: { shape: 'D-pocket', headDiameterMm: rodRadius * 3.56, pocketRadiusMm: rodRadius * 1.78 + 0.3, bottomZMm: baseZ + 1, headTopZMm: baseZ + 3.4, pocketTopZMm: baseZ + 3.7, depthMm: 3.7, flatClearanceMm: 0.3, booleanCut: true },
    pedestalTopZMm: baseInterface.pedestalTopZMm,
    pedestalWebRootRadiusMm: baseInterface.webRootRadiusMm,
    fixedTubeIntegrated: true,
    fixedTubeInnerRadiusMm: innerTube,
    fixedTubeOuterRadiusMm: outerTube,
    fixedTubeStartZMm: 0,
    fixedTubeTopZMm: fixedShaftTopZMm,
    fixedTubeNestsInsideFirstTelescopicStage: true,
    fixedTubeBayonetGroove: fixedShaftBuild.grooveMetadata,
    onePieceHousing: true,
  });

  const rodBuild = makeNativeCentralRod(manifoldRuntime, op, d);
  addPart(parts, 'central-rod', 'Varilla central fija con taladro transversal de cierre', '#B66F61', rodBuild.mesh, 'mechanism', {
    diameterMm: op.centralRodDiameterMm, fixedStage: true, passesThroughTelescopicTubes: true,
    lowerHeadDiameterMm: rodRadius * 3.56, lowerHeadThicknessMm: 2.4,
    rodTopMm: rodBuild.tipZ ?? d.centralRodTipZMm, followsDeployedTower: false,
    upperRetainerSeat: op.includeLid ? 'radial-through-hole-in-fixed-rod' : null,
    retainerPinCentreZMm: d.lidLockPinAxisZMm,
    retainerHoleCentreZMm: rodBuild.boreZ ?? d.centralRodHoleZMm,
    retainerHoleDiameterMm: rodBuild.boreDiameterMm ?? (op.tubeLockPinDiameterMm + 0.2),
    solidValidation: rodBuild.status,
  });

  // Each nested sleeve starts at its own drawer tier and terminates at the
  // staggered stop derived from the tier-index and clearance constraints. The overlap is
  // deliberately retained through the full stroke of the next stage.
  for (let floor = 0; floor < op.floors; floor += 1) {
    const z0 = d.floorBaseZsMm[floor];
    const tubeSection = d.tubeSections[floor];
    const tubeHeight = tubeSection.lengthMm;
    const tubeBaseZ = tubeSection.baseZMm;
    const floorOuterRadius = tubeSection.footApothemMm + op.wallMm;
    const angleWidth = toRad(d.petalCoverageDeg);
    const step = TAU / op.petalCount;
    // MoldLab defines the first drawer on +X and derives each following centre from the configured angular pitch.
    // Base dividers are half a pitch away, not under each drawer.
    const floorPetalAngles = Array.from({ length: op.petalCount }, (_, petal) => petal * step);
    const hingeDesign = resolveApiladoHingeDesign(op, { petalHeightMm: petalHeight });
    const pinRadius = hingeDesign.pinRadiusMm;
    const barrelInnerRadius = hingeDesign.boreRadiusMm;
    const barrelOuterRadius = hingeDesign.barrelOuterRadiusMm;
    const bottomRadius = tubeSection.footApothemMm + barrelOuterRadius + 0.8;
    const crownDesign = resolveApiladoCrownDesign(op, hingeDesign, {
      footApothemMm: tubeSection.footApothemMm,
      footHeightMm: tubeSection.footHeightMm,
      drawerInnerRadiusMm: bottomRadius,
    });
    const hingeAxisRadius = bottomRadius + barrelOuterRadius;
    const pinLength = hingeDesign.pinLengthMm;
    const anchorLength = hingeDesign.anchorLengthMm;
    const carrier = buildHingeCarrierMeshes({
      options: op, hingeDesign, crownDesign, floor, z0, bottomRadius,
      tubeOuterRadius: tubeSection.outerRadiusMm,
      pinRadius, barrelInnerRadius, barrelOuterRadius, pinLength, anchorLength,
      floorPetalAngles,
    });

    // These are the resolved upper stops of the MoldLab telescopic tower. Each
    // tube has its own real start and stop datum; the long overlap is retained
    // so the telescopic stages remain guided throughout their full travel.
    const stageTopZ = tubeSection.topZMm;
    const nativeJoint = floor < op.floors - 1 ? {
      lowerOuterRadiusMm: tubeSection.outerRadiusMm,
      lowerBodyBaseZMm: tubeSection.baseZMm,
      jointIndex: floor + 2,
      dimensions: d,
      options: op,
    } : null;
    let nativeTubeBuild = null;
    const tubeMesh = (nativeTubeBuild = makeNativeHollowTube(manifoldRuntime, tubeSection, op, d, {
      jointBelow: nativeJoint,
      cutPinHoles: true,
      coverPinHoleZMm: op.includeLid && floor === op.floors - 1 ? d.lidTubePinAxisZMm : null,
      coverPinHoleDiameterMm: op.tubeLockPinDiameterMm + 0.2,
    })).mesh;
    addPart(parts, `tube-${floor + 1}`, `Tubo telescópico hexagonal ${floor + 1}`, ['#D6A03C', '#5B8FD6', '#A877C9', '#8FA3B0', '#8FA3B0', '#8FA3B0'][floor], tubeMesh, 'tube', {
      floor: floor + 1, ...tubeSection, lengthMm: tubeHeight,
      baseZMm: tubeBaseZ, footBaseZMm: tubeSection.footBaseZMm, topZMm: tubeSection.topZMm,
      clearanceMm: op.tubeClearanceMm,
      footInnerRadiusMm: tubeSection.innerRadiusMm,
      footOuterApothemMm: tubeSection.footApothemMm,
      footHeightMm: tubeSection.footHeightMm,
      guideRadialHeightMm: d.tubeGuideRadialHeightMm,
      bayonetGroove: nativeTubeBuild?.grooveMetadata || null,
      pinHoleZMm: nativeTubeBuild?.pinHoleZ ?? null,
      solidValidation: nativeTubeBuild?.solidStatus || null,
      motionType: 'telescopic-stage',
      crossSection: 'round-sleeve-with-hexagonal-foot',
      nestedUpperStops: true, visibleMastAboveLidMm: Math.max(0, stageTopZ - (lidSeatZ + 21.4)),
      nestsOutsidePreviousTube: true,
    });
    addPart(parts, `crown-${floor + 1}`, `Corona hexagonal y soporte de bisagras ${floor + 1}`, '#8B9DAE', carrier.carrierMesh, 'crown', {
      floor: floor + 1, motionType: 'telescopic-stage',
      carrierShape: carrier.carrier.shape,
      carrierInnerRadiusMm: carrier.carrier.innerRadiusMm,
      carrierOuterRadiusMm: carrier.carrier.outerRadiusMm,
      carrierThicknessMm: carrier.carrier.thicknessMm,
      crownBottomOffsetMm: carrier.carrier.bottomOffsetMm,
      crownTopOffsetMm: carrier.carrier.topOffsetMm,
      hingeCount: op.petalCount,
      hexagonalLockingInterface: true,
    });

    // L-guides are fitted to the lower sleeve. The first joint uses the longer
    // extraction travel needed to clear the integrated base storage.
    const lowerTubeRadius = floor === 0 ? d.tubeOuterRadiusMm : d.tubeSections[floor - 1].outerRadiusMm;
    const upperTubeRadius = tubeSection.outerRadiusMm;
    const seamZ = tubeBaseZ;
    const guideRadialHeight = d.tubeGuideRadialHeightMm;
    const guideOuterRadius = lowerTubeRadius + guideRadialHeight;
    const upperSleeveInnerRadius = tubeSection.innerRadiusMm;
    const guideRunningClearance = upperSleeveInnerRadius - guideOuterRadius;
    if (guideRunningClearance < op.tubeClearanceMm - 1e-6) {
      throw new RangeError(`La guía telescópica ${floor + 1} invade la camisa superior: holgura ${guideRunningClearance.toFixed(2)} mm.`);
    }
    // The real L-track is cut into the Manifold sleeve and paired with its
    // opposed pins. A separate visualization rail is never exported as a manufacturing part.
    {
      const jointIndex = floor + 1;
      const previousOuter = floor === 0 ? d.tubeOuterRadiusMm : d.tubeSections[floor - 1].outerRadiusMm;
      const stopDesign = resolveFoldableBayonetStopDesign({
        wallMm: op.tubeWallMm, requestedGrooveDepthMm: op.channelDepthMm,
        pinDiameterMm: op.tubeLockPinDiameterMm, lockRotationDeg: op.tubeLockRotationDeg,
        radialClearanceMm: op.slotClearanceMm, seatDropMm: op.tubeLockSeatDropMm, direction: 'outward',
      });
      const grooveDepthMm = stopDesign.effectiveGrooveDepthMm;
      const pinStartRadiusMm = previousOuter - grooveDepthMm + 0.15;
      const pinEndRadiusMm = tubeSection.footApothemMm;
      const pinLengthMm = pinEndRadiusMm - pinStartRadiusMm;
      const pinZMm = d.floorBaseZsMm[floor] + 4;
      for (const [pinIndex, angle] of [0, Math.PI].entries()) {
        const pin = buildRadialPin({ radius: op.tubeLockPinDiameterMm / 2, length: pinLengthMm, centreRadius: (pinStartRadiusMm + pinEndRadiusMm) / 2, angle, z: pinZMm });
        addPart(parts, `tube-lock-pin-${jointIndex}-${pinIndex + 1}`, `Pasador radial bayoneta ${jointIndex}.${pinIndex + 1}`, '#D9B66D', pin, 'tube-lock-pin', {
          floor: jointIndex, upperStage: jointIndex, lowerStage: floor,
          diameterMm: op.tubeLockPinDiameterMm, radialLengthMm: pinLengthMm,
          pinStartRadiusMm, pinEndRadiusMm, pinCentreZMm: pinZMm,
          lowerSleeveOuterRadiusMm: previousOuter,
          grooveDepthMm, grooveSeatDropMm: op.tubeLockSeatDropMm,
          stopBackingWallMm: stopDesign.stopBackingWallMm,
          nominalStopBearingAreaMm2: stopDesign.nominalStopBearingAreaMm2,
          mechanicalStop: 'reinforced-terminal-wall',
          retention: 'opposed-radial-pins-in-native-L-grooves', opposedPair: true,
          printable: true,
        });
      }
    }

    for (let drawer = 0; drawer < op.petalCount; drawer += 1) {
      const midAngle = floorPetalAngles[drawer];
      const start = midAngle - angleWidth / 2;
      const hingeAxis = [-Math.sin(midAngle), Math.cos(midAngle), 0];
      const hingePivot = radialPoint(hingeAxisRadius, midAngle, z0 + carrier.pivotZOffsetMm);
      const drawerBuild = buildApiladoDrawer({
        startAngle: start,
        angleWidth,
        z0,
        height: petalHeight,
        innerRadius: bottomRadius,
        outerRadius: d.compartmentOuterRadiusMm,
        hingeBarrelOuterRadius: barrelOuterRadius,
        wall: op.wallMm,
        outerWallThickness: op.drawerOuterWallMm,
        floorThickness: op.drawerFloorMm,
      });
      const drawerDesign = drawerBuild.design;
      const drawerMesh = buildPetalHingeLeaf({
        panelMesh: drawerBuild.mesh, angle: midAngle, bottomRadius, z0, pivot: hingePivot, axis: hingeAxis,
        pinRadius, barrelInnerRadius, barrelOuterRadius,
        leafLength: carrier.leafLengthMm, leafOffset: carrier.leafOffsetMm, wallMm: op.wallMm,
      });
      const anchor = carrier.anchorMeshes[drawer];
      addPart(parts, `hinge-anchor-${floor + 1}-${drawer + 1}`, `Soporte de bisagra ${drawer + 1} · piso ${floor + 1}`, '#8B9DAE', anchor.mesh, 'hinge-anchor', anchor.metadata);
      addPart(parts, `petal-${floor + 1}-${drawer + 1}`, `Cajón ${drawer + 1} · piso ${floor + 1}`, palette[drawer % palette.length], drawerMesh, 'petal', {
        floor: floor + 1, petal: drawer + 1, drawerIndex: drawer + 1,
        drawerCentreAngleDeg: drawer * (360 / op.petalCount),
        storageCompartment: true, openTop: true, hasFloor: true, sideWallCount: 2,
        innerWall: true, outerWall: true,
        innerRadiusMm: bottomRadius, outerRadiusMm: d.compartmentOuterRadiusMm,
        innerWallRootRadiusMm: drawerDesign.innerWallRootRadiusMm,
        hingeAxisRadiusMm: hingeAxisRadius, hingeAxisOutboardOfDrawerInnerEdge: true,
        crownInnerApothemMm: crownDesign.innerApothemMm, crownOuterApothemMm: crownDesign.outerApothemMm, crownHeightMm: crownDesign.heightMm,
        floorThicknessMm: op.drawerFloorMm, wallThicknessMm: op.wallMm,
        outerWallThicknessMm: op.drawerOuterWallMm,
        openingAngleDeg: op.openingAngleDeg, openingProgress: op.openingProgress,
        drawerProfile: 'apilado-flared-curved-sector', hasInternalSupportLedges: true,
        drawerSupportLedgeCount: 2,
        drawerSupportLedgeElevationMm: drawerDesign.supportLedgeElevationMm,
        drawerSupportLedgeThicknessMm: drawerDesign.supportLedgeThicknessMm,
        drawerSupportLedgeRadialLengthMm: drawerDesign.ledgeRadialLengthMm,
        drawerSupportLedgeTangentialThicknessMm: drawerDesign.supportLedgeHalfThicknessMm * 2,
        drawerSideWallInnerOffsetMm: drawerDesign.sideInnerOffsetMm,
        drawerSideWallOuterOffsetMm: drawerDesign.sideOuterOffsetMm,
        drawerOuterWallExpansionMm: drawerDesign.outerWallProfile.at(-1).radialOffsetMm,
        outerWallProfileStations: 5, outerWallSplineSubdivisions: 4, outerWallSmoothSamples: 17,
        hingePivot, hingeAxis, hingePivotRadiusMm: hingeAxisRadius, hingeClearanceMm: op.hingeClearanceMm, hingePinDiameterMm: op.hingePinDiameterMm,
        hingeClipClearanceMm: hingeDesign.clipClearanceMm, hingeRetainerInterferenceMm: hingeDesign.retainerInterferenceMm,
        hingeBoreDiameterMm: barrelInnerRadius * 2, hingeBarrelOuterDiameterMm: barrelOuterRadius * 2,
        hingeKnuckleLayout: 'leaf-anchor-leaf', knuckleLayout: 'leaf-anchor-leaf', motionType: 'revolute',
      });
      const pin = carrier.pinMeshes[drawer];
      addPart(parts, `hinge-${floor + 1}-${drawer + 1}`, `Pasador articulado ${drawer + 1} · piso ${floor + 1}`, '#D9B66D', pin.mesh, 'hinge', pin.metadata);
      const retainer = carrier.retainerMeshes[drawer];
      addPart(parts, `hinge-retainer-${floor + 1}-${drawer + 1}`, `Arandela retenedora ${drawer + 1} · piso ${floor + 1}`, '#C69B52', retainer.mesh, 'hinge-retainer', retainer.metadata);
    }
  }

  if (op.includeLid) {
    const nativeLidBuild = makeNativeLid(manifoldRuntime, op, d);
    const lidRadius = d.radiusMm + 1;
    const lidZ = d.lidSeatZMm;
    const lidThickness = 2.4;
    const pivotZ = d.lidSeatZMm + lidThickness + 8;
    const lidMesh = nativeLidBuild.lidMesh;
    const handleMesh = nativeLidBuild.handleMesh;
    addPart(parts, 'lid', 'Tapa integral con disco anular, cuello, techo y dos orejetas perforadas', '#7FC4E0', lidMesh, 'lid', {
      floor: op.floors, continuous: true, assembledCover: true,
      printableSegment: false, segmentCount: 1, joint: 'annular-disc-raised-collar-roof',
      assembledDiameterMm: lidRadius * 2, thicknessMm: lidThickness,
      collarHeightMm: d.lidRoofTopZMm - lidZ, roofTopZMm: d.lidRoofTopZMm,
      tubeFitDiameterMm: 2 * (d.tubeSections.at(-1).outerRadiusMm + op.tubeClearanceMm),
      centralClearanceDiameterMm: op.centralRodDiameterMm + 1,
      handleMountCount: 2, handleMountAxis: [0, 1, 0], handleMountPivotZMm: pivotZ,
      handleHingeLayout: nativeLidBuild?.metadata.handleHingeLayout || 'two-fixed-perforated-ears-two-through-pins',
      integratedTubeSleeve: true, integratedRaisedRoof: true,
      lidTubePinCount: 2, lidTubePinAxisZMm: d.lidTubePinAxisZMm,
      lidTubePinDiameterMm: op.hingePinDiameterMm, lidTubePinHoleDiameterMm: op.hingePinDiameterMm - 0.2, lidTubePinTubeHoleDiameterMm: op.hingePinDiameterMm + 0.2,
      nativeSolidValidation: nativeLidBuild?.lidStatus || null,
      motionType: 'top-stage',
    });

    {
      for (const [index, pin] of nativeLidBuild.pins.entries()) {
        addPart(parts, `lid-tube-pin-${index + 1}`, `Pasador lateral de fijación de tapa ${index + 1}`, '#D9B66D', pin.mesh, 'lid-retainer', {
          floor: op.floors, motionType: 'top-stage', axis: pin.axis, centreZMm: pin.z,
          shaftDiameterMm: pin.shaftDiameterMm, holeDiameterMm: pin.holeDiameterMm,
          insertionLengthMm: pin.lengthMm, solidValidation: pin.status,
        });
      }
      for (const [index, pin] of nativeLidBuild.hingePins.entries()) {
        addPart(parts, `handle-pivot-pin-${index + 1}`, `Pasador de bisagra del asa ${index + 1}`, '#2F6F8F', pin.mesh, 'lid-retainer', {
          floor: op.floors, motionType: 'top-stage', axis: pin.axis, diameterMm: pin.diameterMm,
          lengthMm: pin.lengthMm, solidValidation: pin.status,
        });
      }
    }

    if (op.handleHeightMm > 0) {
      addPart(parts, 'handle', 'Asa abatible en U con dos ojos pasantes', '#2F6F8F', handleMesh, 'lid', {
        floor: op.floors, heightMm: 6, spanMm: nativeLidBuild?.metadata.handleSpanMm ?? 2 * (d.tubeSections.at(-1).outerRadiusMm + 9.9 + 2 * op.tubeClearanceMm),
        envelopeMm: nativeLidBuild?.metadata.handleEnvelopeMm ?? [Math.max(6, op.handleHeightMm) + 10, 2 * (d.tubeSections.at(-1).outerRadiusMm + 9.9 + 2 * op.tubeClearanceMm), 6], mountedToNeck: true,
        hingePivot: [0, 0, pivotZ], hingeAxis: [0, 1, 0],
        foldAngleDeg: -90, motionType: 'hinged-handle',
        hingeEyeLayout: nativeLidBuild?.metadata.handleHingeLayout || 'two-through-eyes',
        hingeEyeCount: 2, hingeEyeBoreDiameterMm: 4.3, hingePinDiameterMm: op.hingePinDiameterMm, nativeSolidValidation: nativeLidBuild?.handleStatus || null,
      });
    }

    const cap = makeNativeMoldLabClosureCap(manifoldRuntime, op, d);
    addPart(parts, 'lid-closure-cap', 'Tapa desmontable con pestillo lateral', '#76A95D', cap.mesh, 'lid-retainer', {
      floor: op.floors, ...cap.metadata, releaseTravelMm: cap.metadata.capRadiusMm + rodRadius + 1,
      motionType: 'removable-retainer', solidValidation: cap.status,
    });
  }

  const warnings = [];
  if (d.estimatedOuterDiameterMm > op.bedWidthMm) warnings.push(`El diámetro desplegado estimado (${d.estimatedOuterDiameterMm.toFixed(1)} mm) supera el ancho útil de cama (${op.bedWidthMm} mm).`);
  if (op.wallMm < 1) warnings.push('Las paredes de los cajones tienen menos de 1 mm; revisa el material y el número de perímetros.');
  if (2 * d.radiusMm > Math.min(op.bedWidthMm, op.bedDepthMm)) warnings.push('La base y la tapa integradas superan la cama configurada y requieren una impresora de mayor formato o un rediseño con uniones mecánicas.');
  return Object.freeze({
    schema: 'moldlab.foldable-assembly',
    schemaVersion: 2,
    options: op,
    dimensions: d,
    parts,
    warnings,
    summary: Object.freeze({
      partCount: parts.length,
      drawerCount: op.floors * op.petalCount,
      petalCount: op.floors * op.petalCount,
      compartmentCount: op.floors * op.petalCount + op.petalCount,
      movingCompartmentCount: op.floors * op.petalCount,
      baseCompartmentCount: op.petalCount,
      fixedStorageHousingCount: 1,
      floorCount: op.floors,
      hingeCount: op.floors * op.petalCount,
      hingePinCount: op.floors * op.petalCount,
      telescopicGuideCount: op.floors,
      telescopicLockPinCount: op.floors * 2,
      lidCount: op.includeLid ? 1 : 0,
      lidSegmentCount: op.includeLid ? 1 : 0,
      centralRodCount: 1,
      totalHeightMm: d.totalHeightMm,
      maxDeployedHeightMm: d.maxDeployedHeightMm,
      maxOuterDiameterMm: d.estimatedOuterDiameterMm,
      triangleCount: parts.reduce((sum, part) => sum + part.mesh.tri.length / 3, 0),
    }),
  });
}

export function layoutFoldablePartsForPrint(assembly, bedWidthMm = assembly?.options?.bedWidthMm ?? 256, gapMm = 10, bedDepthMm = assembly?.options?.bedDepthMm ?? bedWidthMm) {
  if (!Array.isArray(assembly?.parts) || !assembly.parts.length) throw new TypeError('Genera primero la geometría plegable.');
  const bedWidth = Number(bedWidthMm), bedDepth = Number(bedDepthMm), gap = Number(gapMm);
  if (!Number.isFinite(bedWidth) || bedWidth < 30 || bedWidth > 400) throw new RangeError('El ancho útil de cama debe estar entre 30 y 400 mm.');
  if (!Number.isFinite(bedDepth) || bedDepth < 30 || bedDepth > 400) throw new RangeError('La profundidad útil de cama debe estar entre 30 y 400 mm.');
  if (!Number.isFinite(gap) || gap < 0 || gap > 30) throw new RangeError('La separación entre piezas debe estar entre 0 y 30 mm.');

  const prepared = assembly.parts.map((part, partIndex) => ({ part: prepareFoldablePartForPrint(part), partIndex }));
  const ordered = prepared.sort((a, b) => Math.max(b.part.bounds.width, b.part.bounds.depth) - Math.max(a.part.bounds.width, a.part.bounds.depth)
    || (b.part.bounds.width * b.part.bounds.depth) - (a.part.bounds.width * a.part.bounds.depth));
  const plates = [];
  const placements = [];
  const originMesh = (part) => translateMesh(part.mesh, -part.bounds.min[0], -part.bounds.min[1], -part.bounds.min[2]);

  const rotatedCandidate = (part, rotationDeg) => {
    const mesh = rotationDeg ? rotateMeshAroundZ(part.mesh, rotationDeg) : part.mesh;
    const bounds = boundsOfMesh(mesh);
    const dx = -(bounds.min[0] + bounds.max[0]) / 2;
    const dy = -(bounds.min[1] + bounds.max[1]) / 2;
    const dz = -bounds.min[2];
    const centred = translateMesh(mesh, dx, dy, dz);
    const centredBounds = boundsOfMesh(centred);
    return {
      ...part,
      mesh: centred,
      bounds: centredBounds,
      metadata: { ...(part.metadata || {}), bedRotationDeg: rotationDeg },
    };
  };

  const tryPlace = (plate, part, partIndex, rotationDeg) => {
    const width = Math.max(part.bounds.width, 0.1), depth = Math.max(part.bounds.depth, 0.1);
    if (width > bedWidth + 1e-7 || depth > bedDepth + 1e-7) return null;
    let x = plate.x, y = plate.y, rowDepth = plate.rowDepth;
    if (x > 1e-7 && x + width > bedWidth + 1e-7) {
      x = 0;
      y += rowDepth + gap;
      rowDepth = 0;
    }
    if (y + depth > bedDepth + 1e-7) return null;
    const mesh = translateMesh(part.mesh, x - part.bounds.min[0], y - part.bounds.min[1], -part.bounds.min[2]);
    return {
      nextState: { index: plate.index, x: x + width + gap, y, rowDepth: Math.max(rowDepth, depth), usedWidth: Math.max(plate.usedWidth, x + width), usedDepth: Math.max(plate.usedDepth, y + depth) },
      placement: {
        part, partIndex, mesh, fits: true, oversize: false,
        plateIndex: plate.index, x, y, rotationDeg,
        orientation: part.metadata?.printOrientation || 'as-designed',
      },
    };
  };

  for (const { part: basePart, partIndex } of ordered) {
    let selected = null;
    // Reuse an existing plate first. Keep the designed orientation whenever it fits;
    // rotate 90 degrees only when that is what makes the object fit the current plate.
    for (const plate of plates) {
      selected = tryPlace(plate.state, basePart, partIndex, 0);
      if (selected) break;
      const rotated = rotatedCandidate(basePart, 90);
      selected = tryPlace(plate.state, rotated, partIndex, 90);
      if (selected) break;
    }
    if (!selected) {
      const empty = { index: plates.length, x: 0, y: 0, rowDepth: 0, usedWidth: 0, usedDepth: 0 };
      selected = tryPlace(empty, basePart, partIndex, 0);
      if (!selected) {
        const rotated = rotatedCandidate(basePart, 90);
        selected = tryPlace(empty, rotated, partIndex, 90);
      }
      if (selected) plates.push({ index: empty.index, state: selected.nextState, placements: [] });
    }
    if (selected) {
      const plate = plates[selected.placement.plateIndex];
      if (plate) {
        plate.state = selected.nextState;
        plate.placements.push(selected.placement);
      }
      placements.push(selected.placement);
      continue;
    }

    const minSide = Math.min(basePart.bounds.width, basePart.bounds.depth);
    const maxSide = Math.max(basePart.bounds.width, basePart.bounds.depth);
    const rotatedCanFit = (basePart.bounds.width <= bedWidth + 1e-7 && basePart.bounds.depth <= bedDepth + 1e-7)
      || (basePart.bounds.depth <= bedWidth + 1e-7 && basePart.bounds.width <= bedDepth + 1e-7);
    const note = rotatedCanFit
      ? 'La pieza no pudo asignarse a una placa por un error de distribución; vuelve a generar la distribución.'
      : 'La pieza supera las dimensiones útiles de la cama incluso girada 90°.';
    placements.push({
      part: basePart,
      partIndex,
      mesh: originMesh(basePart),
      fits: false,
      oversize: !rotatedCanFit,
      plateIndex: null,
      x: null,
      y: null,
      rotationDeg: 0,
      orientation: basePart.metadata?.printOrientation || 'as-designed',
      note,
    });
  }

  const byPartIndex = new Map(placements.map((item) => [item.partIndex, item]));
  const stablePlacements = assembly.parts.map((_, partIndex) => byPartIndex.get(partIndex));
  const finalPlates = plates.map((plate) => ({
    index: plate.index,
    name: `Placa ${plate.index + 1}`,
    usedWidthMm: plate.state.usedWidth,
    usedDepthMm: plate.state.usedDepth,
    placements: plate.placements,
  }));
  const warnings = stablePlacements.filter((item) => !item.fits).map((item) => `${item.part.name}: ${item.note}`);
  return {
    placements: stablePlacements,
    plates: finalPlates,
    warnings,
    bedWidthMm: bedWidth,
    bedDepthMm: bedDepth,
    gapMm: gap,
    usedWidthMm: finalPlates.reduce((max, plate) => Math.max(max, plate.usedWidthMm), 0),
    usedDepthMm: finalPlates.reduce((max, plate) => Math.max(max, plate.usedDepthMm), 0),
    plateCount: finalPlates.length,
  };
}

export function inspectFoldableMesh(mesh, { requireClosed = true, requirePositiveVolume = true } = {}) {
  const vertices = mesh?.vert, triangles = mesh?.tri;
  if (!vertices || !triangles || vertices.length < 9 || vertices.length % 3 || triangles.length < 3 || triangles.length % 3) {
    throw new TypeError('La malla plegable no contiene vértices o triángulos válidos.');
  }
  const { min, max } = triangleMeshBounds(mesh, { strict: true });
  const count = vertices.length / 3;
  const edgeUse = new Map();
  let signedVolume = 0;
  for (let i = 0; i < triangles.length; i += 3) {
    const ia = Number(triangles[i]), ib = Number(triangles[i + 1]), ic = Number(triangles[i + 2]);
    for (const index of [ia, ib, ic]) {
      if (!Number.isInteger(index) || index < 0 || index >= count) throw new RangeError('La malla contiene índices de triángulo fuera de rango.');
    }
    if (ia === ib || ib === ic || ic === ia) throw new TypeError('La malla contiene triángulos degenerados.');
    const ax = vertices[ia * 3], ay = vertices[ia * 3 + 1], az = vertices[ia * 3 + 2];
    const bx = vertices[ib * 3], by = vertices[ib * 3 + 1], bz = vertices[ib * 3 + 2];
    const cx = vertices[ic * 3], cy = vertices[ic * 3 + 1], cz = vertices[ic * 3 + 2];
    signedVolume += (ax * (by * cz - bz * cy) + ay * (bz * cx - bx * cz) + az * (bx * cy - by * cx)) / 6;
    for (const [from, to] of [[ia, ib], [ib, ic], [ic, ia]]) {
      const key = from < to ? `${from}:${to}` : `${to}:${from}`;
      edgeUse.set(key, (edgeUse.get(key) || 0) + 1);
    }
  }
  const edgeHistogram = {};
  for (const uses of edgeUse.values()) edgeHistogram[uses] = (edgeHistogram[uses] || 0) + 1;
  const boundaryEdges = edgeHistogram[1] || 0;
  const nonManifoldEdges = Object.entries(edgeHistogram).filter(([uses]) => Number(uses) > 2).reduce((sum, [, edges]) => sum + edges, 0);
  const closed = boundaryEdges === 0 && nonManifoldEdges === 0;
  if (requireClosed && !closed) throw new TypeError(`La malla no está cerrada: ${boundaryEdges} bordes abiertos y ${nonManifoldEdges} aristas no manifold.`);
  if (requirePositiveVolume && !(signedVolume > 1e-8)) throw new TypeError('La malla no tiene volumen positivo; revisa la orientación de sus caras.');
  return {
    vertices: count,
    triangles: triangles.length / 3,
    edges: edgeUse.size,
    edgeHistogram,
    boundaryEdges,
    nonManifoldEdges,
    closed,
    signedVolumeMm3: signedVolume,
    bounds: { min, max, width: max[0] - min[0], depth: max[1] - min[1], height: max[2] - min[2] },
  };
}

/**
 * Construct the Compacto telescopic core from MoldLab's dimensional contract.
 * All manufactured solids are generated natively through the Manifold runtime.
 */
export function buildFoldableCompactTower(input = {}, { manifoldRuntime = null } = {}) {
  if (!manifoldRuntime?.Manifold) {
    throw new TypeError('Compacto necesita el motor Manifold para cortar las ranuras y los taladros reales.');
  }
  const dimensions = resolveFoldableArchitectureDimensions('compacto', input);
  const op = dimensions.options;
  const M = manifoldRuntime.Manifold;
  const parts = [];
  const N = dimensions.floors;
  const tubeStages = dimensions.tubeStages;
  const joints = dimensions.joints;
  const baseThickness = op.baseThicknessMm;
  const hexHeight = op.hexHeightMm;
  const wall = op.wallMm;
  const clearance = op.tubeClearanceMm;
  const pinDiameter = op.pinDiameterMm;
  const boreDiameter = op.holeDiameterMm;
  const channelDepth = op.channelDepthMm;

  const meshFromSolid = (solid) => manifoldMeshToFoldableMesh(solid);
  const makeHorizontalBore = (own, diameter, z, angleDeg = 0) => {
    const axisLength = 120;
    const bore = M.cylinder(axisLength, diameter * 0.5, diameter * 0.5, 24);
    const centered = bore.translate([0, 0, -axisLength * 0.5]);
    const radialAxis = centered.rotate([0, 90, 0]);
    const azimuth = radialAxis.rotate([0, 0, angleDeg]);
    return own(azimuth.translate([0, 0, z]));
  };
  const makeHexFoot = (own, acrossFlats, z0, z1) => {
    const apothem = acrossFlats / 2;
    const circumradius = apothem / Math.cos(Math.PI / 6);
    return own(M.cylinder(z1 - z0, circumradius, circumradius, 6).rotate([0, 0, 30]).translate([0, 0, z0]));
  };
  const makeGrooveCutter = (own, joint, lowerOuterRadiusMm) => {
    const halfAngle = joint.grooveHalfAngleDeg;
    const r0 = lowerOuterRadiusMm - channelDepth;
    const r1 = lowerOuterRadiusMm + 1;
    const upper = joint.liftEndZMm + pinDiameter / 2;
    const lower = joint.slotReturnStartZMm;
    const sectors = [];
    for (const baseAngle of [0, 180]) {
      sectors.push(
        own(makeAnnularSectorCutter(manifoldRuntime, r0, r1, baseAngle - halfAngle, baseAngle + halfAngle, joint.slotStartZMm, upper)),
        own(makeAnnularSectorCutter(manifoldRuntime, r0, r1, baseAngle - op.lockRotationDeg - halfAngle, baseAngle + halfAngle, lower, upper)),
        own(makeAnnularSectorCutter(manifoldRuntime, r0, r1, baseAngle - op.lockRotationDeg - halfAngle, baseAngle - op.lockRotationDeg + halfAngle, lower - joint.seatDropMm, upper)),
      );
    }
    const union = own(M.union(sectors));
    return {
      cutter: union,
      metadata: {
        jointIndex: joint.jointIndex, lowerOuterRadiusMm, channelDepthMm: channelDepth,
        radialClearanceMm: op.slotClearanceMm, axialStartMm: joint.slotStartZMm, axialEndMm: upper,
        lockRotationDeg: op.lockRotationDeg, seatDropMm: joint.seatDropMm,
        slotHalfAngleDeg: halfAngle, radialSlotRangeMm: [r0, r1], path: 'vertical-lift-quarter-turn-down-seat',
        remainingStopWallMm: joint.bayonetStopDesign?.stopBackingWallMm ?? (op.tubeWallMm - channelDepth),
        nominalStopBearingAreaMm2: joint.bayonetStopDesign?.nominalStopBearingAreaMm2 ?? (op.pinDiameterMm * (op.tubeWallMm - channelDepth)),
        mechanicalStops: { entryAngleDeg: 0, lockingAngleDeg: -op.lockRotationDeg, angularTravelDeg: op.lockRotationDeg, entryStop: 'closed-end-wall', lockStop: 'reinforced-closed-end-wall', backingWallMm: joint.bayonetStopDesign?.stopBackingWallMm ?? (op.tubeWallMm - channelDepth), physical: true },
        stopDesign: joint.bayonetStopDesign ?? null,
      },
    };
  };
  const makeHollowStage = ({ stageIndex, section, grooveJoint = null, terminalPinZMm = null }) => withOwnedManifolds((own) => {
    const body = own(M.cylinder(section.lengthMm, section.outerRadiusMm, section.outerRadiusMm, 96));
    const solids = [body];
    if (section.hexFootHeightMm > 0) {
      solids.push(makeHexFoot(own, section.hexFootAcrossFlatsMm, 0, section.hexFootHeightMm));
    }
    const outer = own(M.union(solids));
    const boreStart = stageIndex === 0 ? op.fixedTubeClosedFloorMm : -1;
    const bore = own(M.cylinder(section.lengthMm + 2 - boreStart, section.innerRadiusMm, section.innerRadiusMm, 96).translate([0, 0, boreStart]));
    let tube = own(outer.subtract(bore));
    const holes = [];
    if (stageIndex > 0) {
      holes.push(makeHorizontalBore(own, boreDiameter, op.pinEdgeMarginMm));
      if (stageIndex < N) holes.push(makeHorizontalBore(own, boreDiameter, hexHeight + op.pinEdgeMarginMm));
      else holes.push(makeHorizontalBore(own, boreDiameter, section.lengthMm - op.topOverhangMm / 2, 90));
    }
    if (holes.length) {
      const holeUnion = own(M.union(holes));
      tube = own(tube.subtract(holeUnion));
    }
    let grooveMetadata = null;
    if (grooveJoint) {
      const groove = makeGrooveCutter(own, grooveJoint, section.outerRadiusMm);
      tube = own(tube.subtract(groove.cutter));
      grooveMetadata = groove.metadata;
    }
    if (tube.status() !== 'NoError') throw new Error(`Tubo Compacto ${stageIndex} inválido: ${tube.status()}.`);
    return { mesh: meshFromSolid(tube), status: tube.status(), volumeMm3: tube.volume(), grooveMetadata };
  });

  // The fixed sleeve and mounting plate are one manufactured component.
  const fixed = tubeStages[0];
  const fixedBuild = makeHollowStage({ stageIndex: 0, section: fixed, grooveJoint: joints[0] });
  const baseMesh = withOwnedManifolds((own) => {
    const plate = own(M.cube([op.baseSideMm, op.baseSideMm, baseThickness], false)
      .translate([-op.baseSideMm / 2, -op.baseSideMm / 2, -baseThickness]));
    const tubeSolid = own(M.ofMesh({ numProp: 3, vertProperties: fixedBuild.mesh.vert, triVerts: fixedBuild.mesh.tri }));
    const union = own(M.union([plate, tubeSolid]));
    if (union.status() !== 'NoError') throw new Error(`La base de Compacto no es un sólido válido: ${union.status()}.`);
    return meshFromSolid(union);
  });
  addPart(parts, 'compact-base-fixed-tube', 'Base cuadrada con tubo fijo y ranuras de bayoneta', '#8FA3B0', baseMesh, 'base', {
    architecture: 'compacto', baseSideMm: op.baseSideMm,
    baseThicknessMm: baseThickness, fixedTubeIntegrated: true,
    fixedTubeInnerRadiusMm: fixed.innerRadiusMm, fixedTubeOuterRadiusMm: fixed.outerRadiusMm,
    fixedTubeHeightMm: fixed.lengthMm, fixedTubeClosedBottomMm: op.fixedTubeClosedFloorMm, bayonetGroove: fixedBuild.grooveMetadata,
    solidValidation: 'NoError', printable: true,
  });

  // Each moving sleeve receives a lower hexagonal support and the next locking track.
  for (let floor = 1; floor <= N; floor += 1) {
    const section = tubeStages[floor];
    const grooveJoint = floor < N ? joints[floor] : null;
    const built = makeHollowStage({ stageIndex: floor, section, grooveJoint });
    const placed = translateMesh(built.mesh, 0, 0, section.baseZMm);
    addPart(parts, `compact-tube-${floor}`, `Tubo exterior telescópico Compacto ${floor}`, ['#D6A03C', '#5B8FD6', '#A877C9', '#8FA3B0', '#8FA3B0', '#8FA3B0'][floor - 1], placed, 'tube', {
      architecture: 'compacto', floor,
      innerRadiusMm: section.innerRadiusMm, outerRadiusMm: section.outerRadiusMm,
      baseZMm: section.baseZMm, topZMm: section.topZMm, lengthMm: section.lengthMm,
      hexFootAcrossFlatsMm: section.hexFootAcrossFlatsMm,
      hexFootApothemMm: section.hexFootApothemMm, hexFootHeightMm: section.hexFootHeightMm,
      nestsOutsidePreviousTube: true, bayonetGroove: built.grooveMetadata,
      pinHoleZLocalMm: op.pinEdgeMarginMm,
      nextJointPinHoleZLocalMm: floor < N ? hexHeight + op.pinEdgeMarginMm : null,
      topKnobPinHoleZLocalMm: floor === N ? section.lengthMm - op.topOverhangMm / 2 : null,
      topKnobPinHoleAxis: floor === N ? 'Y' : null,
      solidValidation: built.status, printable: true,
    });
  }

  // Two opposed radial pins per telescopic joint, located in the lower hex-foot datum.
  for (let floor = 1; floor <= N; floor += 1) {
    const joint = joints[floor - 1];
    const section = tubeStages[floor];
    const lowerRadius = joint.engagementRadiusMm;
    const pinStartRadius = joint.pinTipRadiusMm;
    const pinEndRadius = section.hexFootAcrossFlatsMm / 2;
    const pinLength = pinEndRadius - pinStartRadius;
    if (!(pinLength > pinDiameter)) {
      throw new RangeError(`El pasador Compacto ${floor} no alcanza el pie hexagonal: ${pinLength.toFixed(2)} mm.`);
    }
    for (const [index, angle] of [0, Math.PI].entries()) {
      const mesh = buildRadialPin({
        radius: pinDiameter / 2, length: pinLength,
        centreRadius: (pinStartRadius + pinEndRadius) / 2,
        angle, z: section.baseZMm + op.pinEdgeMarginMm,
      });
      addPart(parts, `compact-lock-pin-${floor}-${index + 1}`, `Pasador radial Compacto ${floor}.${index + 1}`, '#D9B66D', mesh, 'tube-lock-pin', {
        architecture: 'compacto', joint: floor, floor, opposedPair: true,
        diameterMm: pinDiameter, startRadiusMm: pinStartRadius, endRadiusMm: pinEndRadius,
        lengthMm: pinLength, centreZMm: section.baseZMm + op.pinEdgeMarginMm,
        stopBackingWallMm: joint.bayonetStopDesign?.stopBackingWallMm ?? (op.wallMm - op.channelDepthMm),
        mechanicalStop: 'reinforced-terminal-wall',
        retention: 'opposed-pins-in-recessed-L-grooves', printable: true,
      });
    }
  }

  // The top control combines a disc with a sleeve around the final moving tube.
  const last = tubeStages[N];
  const knobTopDatum = last.topZMm;
  const knobBoreRadius = last.outerRadiusMm + clearance;
  const knobSleeveOuterRadius = knobBoreRadius + wall;
  const knobDiskRadius = Math.max(op.knobDiameterMm / 2, knobSleeveOuterRadius + 3);
  const knobPinZ = knobTopDatum - op.topOverhangMm / 2;
  const knobMesh = withOwnedManifolds((own) => {
    const disc = own(M.cylinder(op.knobThicknessMm, knobDiskRadius, knobDiskRadius, 96).translate([0, 0, knobTopDatum]));
    const sleeve = own(M.cylinder(op.knobStemMm + 0.01, knobSleeveOuterRadius, knobSleeveOuterRadius, 96).translate([0, 0, knobTopDatum - op.knobStemMm]));
    const outer = own(M.union([disc, sleeve]));
    const bore = own(M.cylinder(op.knobStemMm + 1, knobBoreRadius, knobBoreRadius, 96).translate([0, 0, knobTopDatum - op.knobStemMm - 1]));
    const crossHole = makeHorizontalBore(own, boreDiameter, knobPinZ, 90);
    const holes = own(M.union([bore, crossHole]));
    const result = own(outer.subtract(holes));
    if (result.status() !== 'NoError') throw new Error(`La perilla de Compacto no es válida: ${result.status()}.`);
    return meshFromSolid(result);
  });
  addPart(parts, 'compact-knob', 'Perilla superior con casquillo exterior y taladro pasante', '#A5AFB8', knobMesh, 'knob', {
    architecture: 'compacto', floor: N, outerDiameterMm: knobDiskRadius * 2,
    thicknessMm: op.knobThicknessMm, stemLengthMm: op.knobStemMm,
    boreDiameterMm: knobBoreRadius * 2, pinHoleDiameterMm: boreDiameter,
    pinHoleZMm: knobPinZ, pinHoleAxis: 'Y', solidValidation: 'NoError', printable: true,
  });
  const knobPin = buildRadialPin({ radius: pinDiameter / 2, length: knobSleeveOuterRadius * 2, centreRadius: 0, angle: Math.PI / 2, z: knobPinZ });
  addPart(parts, 'compact-knob-pin', 'Pasador transversal de la perilla', '#D9B66D', knobPin, 'knob-pin', {
    architecture: 'compacto', floor: N, diameterMm: pinDiameter, axis: 'Y',
    lengthMm: knobSleeveOuterRadius * 2, centreZMm: knobPinZ,
    retention: 'transverse-through-pin', printable: true,
  });

  return Object.freeze({
    schema: 'moldlab.foldable-tower-assembly', schemaVersion: 1,
    engine: 'MoldLab Core', model: 'compacto', designFamily: dimensions.designFamily,
    options: op, dimensions, parts: Object.freeze(parts), warnings: Object.freeze([]),
    summary: Object.freeze({
      partCount: parts.length, fixedBaseCount: 1, telescopicTubeCount: N,
      floorCount: N, opposedLockPinCount: N * 2, knobCount: 1, knobPinCount: 1,
      drawerPetalsIncluded: false, crownHingesIncluded: false, crownCount: 0, petalCount: 0,
      migrationScope: 'native-inverted-telescopic-tower-only',
    }),
  });
}


/**
 * Build the Antena telescopic core as a native MoldLab assembly.
 * Stage 0 is the widest fixed sleeve; stages 1..N nest progressively inward.
 * Each moving sleeve carries an upper hexagonal support head and a recessed
 * external L-track. The paired radial pins are mounted in the enclosing sleeve.
 */
export function buildFoldableAntennaTower(input = {}, { manifoldRuntime = null } = {}) {
  if (!manifoldRuntime?.Manifold) {
    throw new TypeError('Antena necesita el motor Manifold para fabricar los tubos y sus ranuras de bayoneta.');
  }
  const antennaOptions = normaliseFoldableOptions({ ...input, model: 'antena' });
  const dimensions = resolveFoldableArchitectureDimensions('antena', { ...antennaOptions, model: 'antena' });
  const op = { ...antennaOptions, ...dimensions.options, model: 'antena' };
  const M = manifoldRuntime.Manifold;
  const N = dimensions.floors;
  const stages = dimensions.tubeStages;
  const joints = dimensions.joints;
  const parts = [];
  const wall = op.wallMm;
  const pinDiameter = op.pinDiameterMm;
  const pinBoreDiameter = op.holeDiameterMm;
  const clearance = op.tubeClearanceMm;
  const grooveDepth = op.channelDepthMm;
  const grooveClearance = op.slotClearanceMm;

  const meshFromSolid = (solid) => manifoldMeshToFoldableMesh(solid);
  const makeHorizontalBore = (own, diameter, z, angleDeg = 0) => {
    const radius = diameter * 0.5;
    const bore = M.cylinder(120, radius, radius, 24);
    const axialOrigin = bore.translate([0, 0, -60]);
    const horizontalAxis = axialOrigin.rotate([0, 90, 0]);
    const orientedAxis = horizontalAxis.rotate([0, 0, angleDeg]);
    const positioned = orientedAxis.translate([0, 0, z]);
    return own(positioned);
  };
  const makeHexHead = (own, acrossFlats, z0, z1) => {
    const apothem = acrossFlats / 2;
    const circumradius = apothem / Math.cos(Math.PI / 6);
    return own(M.cylinder(z1 - z0, circumradius, circumradius, 6)
      .rotate([0, 0, 30]).translate([0, 0, z0]));
  };
  const makeInwardGroove = (own, joint, movingStage) => {
    const radius = movingStage.outerRadiusMm;
    const r0 = radius - grooveDepth;
    const r1 = radius + 1;
    const halfAngle = joint.grooveHalfAngleDeg;
    const lower = joint.liftEndZMm - pinDiameter / 2;
    const verticalUpper = joint.liftStartZMm + pinDiameter / 2 + grooveClearance;
    const turnBandUpper = joint.liftEndZMm + pinDiameter / 2 + 2 * grooveClearance;
    const seatUpper = turnBandUpper + joint.seatDropMm;
    const cutters = [];
    for (const baseAngle of [0, 180]) {
      cutters.push(
        own(makeAnnularSectorCutter(manifoldRuntime, r0, r1,
          baseAngle - halfAngle, baseAngle + halfAngle, lower, verticalUpper)),
        own(makeAnnularSectorCutter(manifoldRuntime, r0, r1,
          baseAngle - halfAngle, baseAngle + op.lockRotationDeg + halfAngle, lower, turnBandUpper)),
        own(makeAnnularSectorCutter(manifoldRuntime, r0, r1,
          baseAngle + op.lockRotationDeg - halfAngle, baseAngle + op.lockRotationDeg + halfAngle, lower, seatUpper)),
      );
    }
    return {
      cutter: own(M.union(cutters)),
      metadata: {
        jointIndex: joint.jointIndex,
        trackRadiusMm: radius,
        channelDepthMm: grooveDepth,
        radialClearanceMm: grooveClearance,
        axialStartMm: lower,
        axialEndMm: verticalUpper,
        lockRotationDeg: op.lockRotationDeg,
        seatDropMm: joint.seatDropMm,
        slotHalfAngleDeg: halfAngle,
        radialSlotRangeMm: [r0, r1],
        path: 'inner-sleeve-vertical-lift-quarter-turn-retaining-seat',
        remainingStopWallMm: joint.bayonetStopDesign?.stopBackingWallMm ?? (op.tubeWallMm - grooveDepth),
        nominalStopBearingAreaMm2: joint.bayonetStopDesign?.nominalStopBearingAreaMm2 ?? (pinDiameter * (op.tubeWallMm - grooveDepth)),
        mechanicalStops: { entryAngleDeg: 0, lockingAngleDeg: op.lockRotationDeg, angularTravelDeg: op.lockRotationDeg, entryStop: 'closed-end-wall', lockStop: 'reinforced-closed-end-wall', backingWallMm: joint.bayonetStopDesign?.stopBackingWallMm ?? (op.tubeWallMm - grooveDepth), physical: true },
        stopDesign: joint.bayonetStopDesign ?? null,
      },
    };
  };

  const buildStage = (stageIndex) => withOwnedManifolds((own) => {
    const section = stages[stageIndex];
    const solids = [own(M.cylinder(section.lengthMm, section.outerRadiusMm, section.outerRadiusMm, 96))];
    if (section.hexHeadHeightMm > 0) {
      solids.push(makeHexHead(own, section.hexHeadAcrossFlatsMm,
        section.lengthMm - section.hexHeadHeightMm, section.lengthMm));
    }
    let tube = own(M.union(solids));
    const boreStart = stageIndex === 0 ? op.fixedTubeClosedFloorMm : -1;
    const bore = own(M.cylinder(section.lengthMm + 2 - boreStart,
      section.innerRadiusMm, section.innerRadiusMm, 96).translate([0, 0, boreStart]));
    tube = own(tube.subtract(bore));

    const holes = [];
    if (stageIndex < N) {
      const outgoingJoint = joints[stageIndex];
      holes.push(makeHorizontalBore(own, pinBoreDiameter, outgoingJoint.pinAxisZMm, 0));
    } else {
      const knobPinZ = section.lengthMm - op.knobStemMm / 2;
      holes.push(makeHorizontalBore(own, pinBoreDiameter, knobPinZ, 90));
    }
    tube = own(tube.subtract(own(M.union(holes))));

    let grooveMetadata = null;
    if (stageIndex > 0) {
      const groove = makeInwardGroove(own, joints[stageIndex - 1], section);
      tube = own(tube.subtract(groove.cutter));
      grooveMetadata = groove.metadata;
    }
    if (tube.status() !== 'NoError') {
      throw new Error(`Tubo Antena ${stageIndex} inválido: ${tube.status()}.`);
    }
    return { mesh: meshFromSolid(tube), status: tube.status(), volumeMm3: tube.volume(), grooveMetadata };
  });

  // Fixed widest sleeve and its square foundation form one printed component.
  const fixedBuild = buildStage(0);
  const baseMesh = withOwnedManifolds((own) => {
    const plate = own(M.cube([op.baseSideMm, op.baseSideMm, op.baseThicknessMm], false)
      .translate([-op.baseSideMm / 2, -op.baseSideMm / 2, -op.baseThicknessMm]));
    const fixedTube = own(M.ofMesh({ numProp: 3, vertProperties: fixedBuild.mesh.vert, triVerts: fixedBuild.mesh.tri }));
    const union = own(M.union([plate, fixedTube]));
    if (union.status() !== 'NoError') throw new Error(`La base de Antena no es un sólido válido: ${union.status()}.`);
    return meshFromSolid(union);
  });
  addPart(parts, 'antenna-base-fixed-sleeve', 'Base cuadrada con tubo fijo exterior', '#8FA3B0', baseMesh, 'base', {
    architecture: 'antena', fixedStage: true, stage: 0,
    baseSideMm: op.baseSideMm, baseThicknessMm: op.baseThicknessMm,
    fixedTubeIntegrated: true,
    fixedTubeInnerRadiusMm: stages[0].innerRadiusMm,
    fixedTubeOuterRadiusMm: stages[0].outerRadiusMm,
    fixedTubeHeightMm: stages[0].lengthMm,
    fixedTubeClosedBottomMm: op.fixedTubeClosedFloorMm,
    outgoingPinHoleZMm: joints[0]?.pinAxisZMm ?? null,
    solidValidation: 'NoError', printable: true,
    printOrientation: 'as-designed',
  });

  // Each nested sleeve has its own hexagonal head at the top and the next bayonet track.
  for (let stageIndex = 1; stageIndex <= N; stageIndex += 1) {
    const section = stages[stageIndex];
    const built = buildStage(stageIndex);
    addPart(parts, `antenna-tube-${stageIndex}`, `Tubo interior telescópico Antena ${stageIndex}`,
      ['#D6A03C', '#5B8FD6', '#A877C9', '#8FA3B0', '#8FA3B0', '#8FA3B0'][stageIndex - 1],
      built.mesh, 'tube', {
        architecture: 'antena', floor: stageIndex, fixedStage: false,
        innerRadiusMm: section.innerRadiusMm, outerRadiusMm: section.outerRadiusMm,
        baseZMm: 0, topZMm: section.topZMm, lengthMm: section.lengthMm,
        hexHeadAcrossFlatsMm: section.hexHeadAcrossFlatsMm,
        hexHeadApothemMm: section.hexHeadApothemMm,
        hexHeadHeightMm: section.hexHeadHeightMm,
        nestsInsidePreviousTube: true,
        bayonetGroove: built.grooveMetadata,
        outgoingPinHoleZLocalMm: stageIndex < N ? joints[stageIndex]?.pinAxisZMm : null,
        knobPinHoleZLocalMm: stageIndex === N ? section.lengthMm - op.knobStemMm / 2 : null,
        knobPinHoleAxis: stageIndex === N ? 'Y' : null,
        solidValidation: built.status,
        printable: true,
        printOrientation: 'inverted-on-hex-head',
      });
  }

  // Two opposed pins are carried by the enclosing sleeve and enter the recessed
  // L-track on the next, narrower sleeve.
  for (const joint of joints) {
    const outerStage = stages[joint.fixedStageIndex];
    const innerStage = stages[joint.movingStageIndex];
    const pinStartRadius = joint.pinTipRadiusMm;
    const pinEndRadius = outerStage.outerRadiusMm;
    const pinLength = pinEndRadius - pinStartRadius;
    if (!(pinLength > 0.3)) {
      throw new RangeError(`El pasador Antena ${joint.jointIndex} no alcanza la ranura del tubo interior: ${pinLength.toFixed(2)} mm.`);
    }
    for (const [index, angle] of [0, Math.PI].entries()) {
      const mesh = buildRadialPin({
        radius: pinDiameter / 2,
        length: pinLength,
        centreRadius: (pinStartRadius + pinEndRadius) / 2,
        angle,
        z: joint.pinAxisZMm,
      });
      const fixedOnBase = joint.fixedStageIndex === 0;
      addPart(parts, `antenna-lock-pin-${joint.jointIndex}-${index + 1}`,
        `Pasador Antena ${joint.jointIndex}.${index + 1}`, '#D9B66D', mesh,
        fixedOnBase ? 'mechanism' : 'tube-lock-pin', {
          architecture: 'antena', joint: joint.jointIndex,
          floor: joint.fixedStageIndex, fixedStage: fixedOnBase,
          attachesToStage: joint.fixedStageIndex,
          guidesStage: joint.movingStageIndex,
          opposedPair: true, diameterMm: pinDiameter,
          startRadiusMm: pinStartRadius, endRadiusMm: pinEndRadius,
          lengthMm: pinLength, centreZMm: joint.pinAxisZMm,
          stopBackingWallMm: joint.bayonetStopDesign?.stopBackingWallMm ?? (op.tubeWallMm - grooveDepth),
          mechanicalStop: 'reinforced-terminal-wall',
          retention: 'opposed-pins-through-outer-sleeve-into-recessed-inner-track',
          printable: true, printOrientation: 'radial-pin-horizontal',
        });
    }
  }

  // The upper knob has a solid locating stem inserted in the narrowest sleeve.
  const last = stages[N];
  const knobTopZ = last.topZMm;
  const stemRadius = last.innerRadiusMm - clearance;
  if (!(stemRadius > pinDiameter)) throw new RangeError('El vástago de la perilla Antena queda demasiado estrecho.');
  const knobDiskRadius = Math.max(op.knobDiameterMm / 2, stemRadius + 3);
  const knobPinZ = knobTopZ - op.knobStemMm / 2;
  const knobMesh = withOwnedManifolds((own) => {
    const disk = own(M.cylinder(op.knobThicknessMm, knobDiskRadius, knobDiskRadius, 96).translate([0, 0, knobTopZ]));
    const stem = own(M.cylinder(op.knobStemMm + 0.01, stemRadius, stemRadius, 96).translate([0, 0, knobTopZ - op.knobStemMm]));
    const outer = own(M.union([disk, stem]));
    const bore = makeHorizontalBore(own, pinBoreDiameter, knobPinZ, 90);
    const result = own(outer.subtract(bore));
    if (result.status() !== 'NoError') throw new Error(`La perilla de Antena no es válida: ${result.status()}.`);
    return meshFromSolid(result);
  });
  addPart(parts, 'antenna-knob', 'Perilla superior con vástago de inserción', '#A5AFB8', knobMesh, 'knob', {
    architecture: 'antena', floor: N, fixedStage: false,
    outerDiameterMm: knobDiskRadius * 2,
    thicknessMm: op.knobThicknessMm, stemLengthMm: op.knobStemMm,
    stemOuterRadiusMm: stemRadius,
    pinHoleZMm: knobPinZ, pinHoleAxis: 'Y',
    solidValidation: 'NoError', printable: true,
    printOrientation: 'inverted-on-knob-face',
  });
  const knobPinLength = Math.max(op.knobDiameterMm * 0.55, stemRadius * 2 + 2);
  const knobPinMesh = buildRadialPin({ radius: pinDiameter / 2, length: knobPinLength,
    centreRadius: 0, angle: Math.PI / 2, z: knobPinZ });
  addPart(parts, 'antenna-knob-pin', 'Pasador transversal de la perilla Antena', '#D9B66D', knobPinMesh, 'knob-pin', {
    architecture: 'antena', floor: N, fixedStage: false,
    diameterMm: pinDiameter, axis: 'Y', lengthMm: knobPinLength,
    centreZMm: knobPinZ, retention: 'transverse-through-pin',
    printable: true, printOrientation: 'radial-pin-horizontal',
  });

  return Object.freeze({
    schema: 'moldlab.foldable-tower-assembly', schemaVersion: 1,
    engine: 'MoldLab Core', model: 'antena', designFamily: dimensions.designFamily,
    options: Object.freeze({ ...op, model: 'antena' }),
    dimensions, parts: Object.freeze(parts), warnings: Object.freeze([]),
    summary: Object.freeze({
      partCount: parts.length,
      fixedBaseCount: 1,
      telescopicTubeCount: N,
      floorCount: N,
      opposedLockPinCount: N * 2,
      knobCount: 1,
      knobPinCount: 1,
      drawerPetalsIncluded: false,
      crownHingesIncluded: false,
      crownCount: 0,
      petalCount: 0,
      migrationScope: 'native-inward-telescopic-tower-only',
    }),
  });
}

export function buildFoldableAntennaAssembly(input = {}, { manifoldRuntime = null } = {}) {
  const tower = buildFoldableAntennaTower(input, { manifoldRuntime });
  return Object.freeze({ ...tower, model: 'antena' });
}


/**
 * Compacto is a telescopic tower core. Drawer and crown solids are not part
 * of this architecture and are never synthesized by this builder.
 */
export function buildFoldableCompactAssembly(input = {}, { manifoldRuntime = null } = {}) {
  const tower = buildFoldableCompactTower(input, { manifoldRuntime });
  const summary = Object.freeze({
    ...tower.summary,
    crownCount: 0,
    petalCount: 0,
    drawerPetalsIncluded: false,
    crownHingesIncluded: false,
    migrationScope: 'native-inverted-telescopic-tower-only',
  });
  return Object.freeze({ ...tower, summary, model: 'compacto' });
}

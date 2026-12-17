/**
 * Native PCP MoldLab bridge for the professional Thermoform vector workflow.
 * Converts the editor's polygon regions into the neutral MoldLab project schema
 * and builds both tooling sides plus parametric closure hardware with Manifold.
 * No geometry implementation is imported from the legacy Thermoform motor.
 */
import { createProject, validateProject } from '../domain/project-schema.mjs';
import { buildMouldSet } from '../geometry/build-mould-set.mjs?build=2.1.0';
import { createRegionCrossSection } from '../geometry/region-shape.mjs?build=2.1.0';

import { buildThermoformAccessorySolids } from '../hardware/thermoform-accessory-builder.mjs?build=2.1.0';
import { assembleThermoformAccessoryMeshes } from '../hardware/thermoform-accessory-assembly.mjs?build=2.1.0';
import { pointInRing, signedArea, splitRingAtRepeatedVertices } from '../geometry/polygon.mjs?build=2.1.0';

import { manifoldSolidToTriangleMesh, reflectTriangleMesh, triangleMeshBounds, triangleMeshVerticalBounds } from '../geometry/manifold-mesh.mjs?build=2.1.0';
import { prepareThermoformImageExpander } from './thermoform-image-expander.mjs?build=2.1.0';
import { THERMOFORM_REAR_GRID_SEAT_ROLES } from '../hardware/thermoform-grid-seat-geometry.mjs?build=2.1.0';
import { cutThermoformRearGridHardwareSeats } from '../hardware/thermoform-grid-hardware-seat-cuts.mjs?build=2.1.0';
import { resolveThermoformToolingDimensions } from '../fabrication/thermoform-tooling-dimensions.mjs?build=2.1.0';
import { canonicalizeThermoformBoundaryRing, resolveThermoformAccessoriesAndAxis } from '../hardware/thermoform-accessory-placement.mjs?build=2.1.0';
export { canonicalizeThermoformBoundaryRing, resolveThermoformAccessoriesAndAxis };

const ENGINE_VERSION = '2.63.0';
const EPS = 1e-7;

function finite(value, fallback) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}
function clamp(value, min, max) { return Math.max(min, Math.min(max, value)); }
function validHex(value, fallback = '#808080') {
  const text = String(value ?? '').trim();
  if (/^#[0-9a-f]{6}$/i.test(text)) return text.toLowerCase();
  if (/^#[0-9a-f]{8}$/i.test(text)) return text.slice(0, 7).toLowerCase();
  return fallback;
}
function ringBounds(rings) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const ring of rings ?? []) for (const point of ring ?? []) {
    const x = Number(point?.[0]), y = Number(point?.[1]);
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    minX = Math.min(minX, x); minY = Math.min(minY, y);
    maxX = Math.max(maxX, x); maxY = Math.max(maxY, y);
  }
  if (minX === Infinity) throw new RangeError('The vector region contains no finite points.');
  return { minX, maxX, minY, maxY };
}
function cleanRing(input) {
  if (!Array.isArray(input)) return null;
  const ring = input.map((point) => [Number(point?.[0]), Number(point?.[1])])
    .filter(([x, y]) => Number.isFinite(x) && Number.isFinite(y));
  if (ring.length > 1 && Math.hypot(ring[0][0] - ring.at(-1)[0], ring[0][1] - ring.at(-1)[1]) < EPS) ring.pop();
  return ring.length >= 3 && Math.abs(signedArea(ring)) > EPS ? ring : null;
}

function regionsFromEditor(diseno, scale, cx, cy, channelForColor) {
  const output = [];
  for (let colorIndex = 0; colorIndex < (diseno.regiones || []).length; colorIndex += 1) {
    const source = diseno.regiones[colorIndex];
    const colour = diseno.colores?.[colorIndex] ?? {};
    if (colour.incluir === false || !Array.isArray(source?.poligonos) || !source.poligonos.length) continue;
    const signedRings = source.poligonos.flatMap((candidate) => {
      const ring = cleanRing(candidate);
      return ring ? splitRingAtRepeatedVertices(ring) : [];
    });
    if (!signedRings.length) continue;
    let outers = signedRings.filter((ring) => signedArea(ring) > 0);
    let holes = signedRings.filter((ring) => signedArea(ring) < 0);
    if (!outers.length) { outers = signedRings.map((ring) => [...ring].reverse()); holes = []; }
    const assignedHoles = new Map(outers.map((ring) => [ring, []]));
    const unassigned = [];
    for (const hole of holes) {
      const containers = outers.filter((outer) => hole.every((point) => pointInRing(point, outer, { includeBoundary: true })));
      if (!containers.length) { unassigned.push([...hole].reverse()); continue; }
      containers.sort((a, b) => Math.abs(signedArea(a)) - Math.abs(signedArea(b)));
      assignedHoles.get(containers[0]).push(hole);
    }
    outers.push(...unassigned);
    const layerBuild = diseno.opciones?.modo === 'altura' ? Math.max(0, finite(colour.impresion, 0)) : 0;
    const height = Math.max(0, finite(colour.formado, 0) + layerBuild);
    const channel = channelForColor.get(colorIndex) ?? 0;
    let component = 0;
    for (const outer of outers) {
      const map = (ring) => ring.map(([x, y]) => [Number(((x - cx) * scale).toFixed(6)), Number(((cy - y) * scale).toFixed(6))]);
      const contour = map(outer);
      const mappedHoles = (assignedHoles.get(outer) || []).map(map);
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      for (const [x, y] of contour) {
        minX = Math.min(minX, x); minY = Math.min(minY, y);
        maxX = Math.max(maxX, x); maxY = Math.max(maxY, y);
      }
      const minFeature = Math.max(0.1, Math.min(maxX - minX, maxY - minY));
      const smooth = diseno.opciones?.suavizado;
      const edge = Math.max(0, finite(diseno.opciones?.anchoSuavizado, 0));
      let profile = 'flat', topScale = 1;
      if (smooth === 'rampa' && height > 0 && edge > 0) {
        profile = 'draft-in'; topScale = clamp(1 - (2 * Math.min(edge, minFeature * 0.24) / minFeature), 0.52, 1);
      } else if (smooth === 'redondeado' && height > 0 && edge > 0) {
        profile = 'soft-crown'; topScale = clamp(1 - (Math.min(edge, minFeature * 0.18) / minFeature), 0.72, 1);
      }
      component += 1;
      const sourceRegionId = String(source.sourceRegionId ?? source.id ?? '').trim();
      const regionId = sourceRegionId && outers.length === 1
        ? sourceRegionId
        : `${sourceRegionId || `tf-color-${colorIndex + 1}`}-part-${component}`;
      output.push({ id: regionId, name: String(colour.nombre || `Color ${colorIndex + 1}`),
        sourceColorIndex: colorIndex, color: validHex(colour.color), channel, height, profile, topScale,
        contour, ...(mappedHoles.length ? { holes: mappedHoles } : {}) });
    }
  }
  return output;
}

function includedSourceRings(diseno) {
  const rings = [];
  for (let index = 0; index < (diseno.regiones || []).length; index += 1) {
    if (diseno.colores?.[index]?.incluir === false) continue;
    for (const value of diseno.regiones[index]?.poligonos || []) {
      const ring = cleanRing(value);
      if (ring) for (const simple of splitRingAtRepeatedVertices(ring)) rings.push({ ring: simple, index });
    }
  }
  return rings;
}
function buildFlatBackProject(runtime, frontProject, mode, baseColor, options) {
  const sections = [];
  let combined = null;
  try {
    for (const region of frontProject.regions) sections.push(createRegionCrossSection(runtime, region));
    if (!sections.length) throw new Error('No MoldLab regions available for the rear tooling.');
    combined = sections.length === 1 ? sections[0].clone() : runtime.CrossSection.union(sections);
    let rings = combined.toPolygons().map(cleanRing).filter(Boolean);
    if (!rings.length) throw new Error('The rear silhouette is empty.');
    if (!rings.some((ring) => signedArea(ring) > 0)) rings = rings.map((ring) => [...ring].reverse());
    const outers = rings.filter((ring) => signedArea(ring) > 0), holes = rings.filter((ring) => signedArea(ring) < 0);
    const assigned = new Map(outers.map((ring) => [ring, []]));
    for (const hole of holes) {
      const candidates = outers.filter((outer) => pointInRing(hole[0], outer, { includeBoundary: false })).sort((a, b) => Math.abs(signedArea(a)) - Math.abs(signedArea(b)));
      if (candidates.length) assigned.get(candidates[0]).push(hole);
    }
    const relief = mode === 'redondeada' ? Math.max(0.4, ...frontProject.regions.map((region) => Number(region.height) || 0)) : 0;
    const regions = outers.map((contour, index) => ({
      id: `tf-back-silhouette-${index + 1}`, name: mode === 'redondeada' ? 'Rounded rear shell' : 'Flat rear shell',
      color: baseColor, channel: 0, height: relief, profile: mode === 'redondeada' && relief > 0 ? 'soft-crown' : 'flat',
      topScale: mode === 'redondeada' && relief > 0 ? clamp(1 - finite(options.radioAtras, relief) / Math.max(1, contour.reduce((maximum, point) => Math.max(maximum, Math.hypot(point[0], point[1])), 0)), 0.72, 0.96) : 1,
      contour, ...(assigned.get(contour)?.length ? { holes: assigned.get(contour) } : {}),
    }));
    const project = createProject({
      name: `${frontProject.name} · rear ${mode}`, printMode: 'monocolor', channelCount: 1,
      baseColor, plate: { ...frontProject.plate }, regions, tooling: { ...frontProject.tooling },
    });
    const validation = validateProject(project);
    if (!validation.ok) { const error = new Error('The rear tooling project is invalid.'); error.details = validation.errors; throw error; }
    return project;
  } finally {
    combined?.delete?.();
    for (const section of sections) { try { section.delete(); } catch { /* best effort */ } }
  }
}


/**
 * Build the rear tooling pair for the native sampled-grid workflow.
 * Mirrored mode reflects the exact grid front solids; flat/rounded modes
 * use MoldLab's independent rear-silhouette project and mould-set builder.
 */
export function buildThermoformRearGridTooling(runtime, design, frontTools) {
  const mode = design?.opciones?.atras;
  if (!mode) return { supported: false, reason: 'rear-disabled' };
  if (!['espejo', 'lisa', 'redondeada'].includes(mode)) return { supported: false, reason: 'unsupported-rear-mode' };
  const prepared = prepareThermoformImageExpander(runtime, design);
  const effectiveDesign = prepared.design;
  const converted = buildProjectFromThermoform(effectiveDesign);
  const accessoriesAndAxis = resolveThermoformAccessoriesAndAxis(effectiveDesign, converted.scaling, runtime, converted.project);
  const axis = accessoriesAndAxis.axis;
  if (!axis) return { supported: false, reason: 'rear-axis-unavailable' };
  let rearBuilt = null;
  let rearFemaleSeatSolid = null;
  try {
    let rearMale, rearFemale, method, hardwareSeats = [], hardwareSeatReview = [];
    if (mode === 'espejo') {
      if (!frontTools?.macho?.malla || !frontTools?.hembra?.malla) return { supported: false, reason: 'front-grid-tools-required-for-mirror' };
      rearMale = reflectTriangleMesh(frontTools.macho.malla, axis);
      rearFemale = reflectTriangleMesh(frontTools.hembra.malla, axis);
      hardwareSeats = (frontTools.metadata?.hardwareSeats || []).map((seat) => ({ ...seat, side: 'rear-mirrored', status: 'mirrored', opening: 'mirrored-front-female-tool-contact-face' }));
      hardwareSeatReview = hardwareSeats.map((seat) => ({ id: seat.id, role: seat.role, type: seat.type, side: 'rear', status: 'mirrored' }));
      method = 'mirrored-native-height-field-tooling';
    } else {
      const backProject = buildFlatBackProject(runtime, converted.project, mode,
        validHex(effectiveDesign.colores?.[effectiveDesign.opciones?.colorAtras]?.color, converted.project.baseColor),
        effectiveDesign.opciones || {});
      // Build rear clips from the rear project's actual base thickness, not the laminate thickness.
      const accessories = buildThermoformAccessoryMeshes(runtime, effectiveDesign, converted.scaling, backProject);
      const rearAttachable = accessories.filter((item) => THERMOFORM_REAR_GRID_SEAT_ROLES.includes(item.role));
      const clearance = Math.max(0, finite(effectiveDesign.opciones?.molde?.holgura, converted.project.tooling.clearance));
      const maxDepth = rearAttachable.reduce((maximum, item) => {
        const z = triangleMeshVerticalBounds(item.malla);
        return Number.isFinite(z.maxZ - z.minZ) ? Math.max(maximum, z.maxZ - Math.min(0, z.minZ)) : maximum;
      }, 0);
      const configuredBase = Math.max(2, finite(backProject.tooling?.base, 6));
      const rearSeatReserve = rearAttachable.length ? maxDepth + clearance + 0.2 : 0;
      if (configuredBase + rearSeatReserve > 80) {
        const error = new Error('Rear hardware seats exceed the maximum supported MoldLab backing thickness.');
        error.code = 'REAR_GRID_HARDWARE_SEAT_BASE_LIMIT';
        error.details = { configuredBaseMm: configuredBase, requiredReserveMm: rearSeatReserve, maximumBaseMm: 80 };
        throw error;
      }
      backProject.tooling = { ...backProject.tooling, base: Number((configuredBase + rearSeatReserve).toFixed(3)) };
      rearBuilt = buildMouldSet(runtime, backProject, backProject.tooling);
      const cut = cutThermoformRearGridHardwareSeats(runtime, { female: rearBuilt.female.solid, accessories, clearance });
      rearFemaleSeatSolid = cut.solid;
      hardwareSeats = cut.seats;
      hardwareSeatReview = cut.reviewed;
      rearMale = reflectTriangleMesh(manifoldSolidToTriangleMesh(rearBuilt.male.solid), axis);
      rearFemale = reflectTriangleMesh(manifoldSolidToTriangleMesh(rearFemaleSeatSolid), axis);
      if (cut.owned) rearFemaleSeatSolid.delete?.();
      rearFemaleSeatSolid = null;
      method = 'independent-native-rear-silhouette-tooling-with-hardware-seats';
    }
    const bounds = triangleMeshBounds(rearMale);
    return {
      supported: true,
      moldes: {
        macho: { malla: rearMale },
        hembra: { malla: rearFemale },
        caja: { x0: bounds.min[0], y0: bounds.min[1], x1: bounds.max[0], y1: bounds.max[1] },
        metadata: { mode, method, axis, axisSource: accessoriesAndAxis.axisSource, nativeEngine: 'moldlab-core', hardwareSeats, hardwareSeatReview, backingBaseMm: mode === 'espejo' ? null : rearBuilt?.metadata?.baseThicknessMm },
      },
    };
  } finally {
    rearFemaleSeatSolid?.delete?.();
    rearBuilt?.dispose?.();
  }
}

/** Build the native printable neck/hinge components without generating the mould blocks. */
export function buildThermoformAccessoryMeshes(runtime, diseno, scaling, nativeProject = null, heightField = null, placement = {}) {
  // Production bridge can pass the converted project it already owns. Avoid
  // converting the full multicolour design a second time for each build stage.
  const converted = nativeProject
    ? { project: nativeProject, scaling: scaling || null }
    : buildProjectFromThermoform(diseno);
  const resolved = resolveThermoformAccessoriesAndAxis(diseno, scaling || converted.scaling, runtime, converted.project, placement);
  const parts = buildThermoformAccessorySolids(runtime, resolved.accessories, converted.project.plate.thickness, { includeRear: Boolean(diseno?.opciones?.atras), baseThicknessMm: converted.project.tooling.base });
  return assembleThermoformAccessoryMeshes(parts, resolved.accessories, heightField, converted.project.plate.thickness, placement);
}

export function buildProjectFromThermoform(diseno) {
  const op = diseno.opciones ?? {};
  const allRings = [];
  for (let index = 0; index < (diseno.regiones || []).length; index += 1) {
    if (diseno.colores?.[index]?.incluir === false) continue;
    for (const candidate of diseno.regiones[index]?.poligonos || []) {
      const ring = cleanRing(candidate);
      if (ring) allRings.push(...splitRingAtRepeatedVertices(ring));
    }
  }
  if (diseno.dibujo?.length) for (const candidate of diseno.dibujo) { const ring = cleanRing(candidate); if (ring) allRings.push(ring); }
  if (!allRings.length) throw new Error('Thermoform has no vector contours to convert to MoldLab.');
  // Keep the requested artwork size anchored to the pre-expansion drawing.
  // Expanded contours and the outside frame enlarge the manufactured plate,
  // but must not silently shrink the original artwork when "Cuidar la imagen" is on.
  const sizeRings = (diseno.expansor?.dibujo || diseno.dibujo || []).map(cleanRing).filter(Boolean);
  const bounds = ringBounds(sizeRings.length ? sizeRings : allRings);
  const spanX = bounds.maxX - bounds.minX, spanY = bounds.maxY - bounds.minY, maxSpan = Math.max(spanX, spanY);
  if (!(maxSpan > EPS)) throw new Error('Thermoform vector contours have zero size.');
  const targetMax = clamp(finite(op.ancho, 100), 10, 400), scale = targetMax / maxSpan;
  const centreX = (bounds.minX + bounds.maxX) / 2, centreY = (bounds.minY + bounds.maxY) / 2;
  const fullBounds = ringBounds(allRings);
  const borderMm = diseno.borde?.hacia === 'afuera' ? clamp(Math.max(0, finite(diseno.borde?.ancho, 0)), 0, 30) : 0;
  const singleNozzle = op.modo === 'altura' && op.apilado !== 'multicolor';
  const printMode = singleNozzle ? 'monocolor' : 'multicolor';
  const includedRoots = [], rootByColor = new Map();
  for (let index = 0; index < diseno.colores.length; index += 1) {
    const colour = diseno.colores[index]; if (colour?.incluir === false) continue;
    const root = colour?.grupo != null ? Math.max(0, Math.round(finite(colour.de, index))) : index;
    rootByColor.set(index, root); if (!includedRoots.includes(root)) includedRoots.push(root);
  }
  const channelByRoot = new Map(includedRoots.slice(0, 8).map((root, channel) => [root, singleNozzle ? 0 : channel]));
  const channelForColor = new Map([...rootByColor].map(([index, root]) => [index, channelByRoot.get(root) ?? 0]));
  const colourCount = singleNozzle ? 1 : Math.max(1, Math.min(8, includedRoots.length));
  const regions = regionsFromEditor(diseno, scale, centreX, centreY, channelForColor);
  if (!regions.length) throw new Error('Thermoform has no valid regions after vector conversion.');
  const thickness = clamp(finite(op.grosor, 1), 0.4, 20);
  // Preserve the actual requested contour height. Hardware must fit inside it;
  // never raise decorative/structural regions to make a hinge fit.
  const baseColorIndex = Number.isInteger(Number(op.marco?.color)) ? Number(op.marco.color) : 0;
  const baseColor = validHex(diseno.colores?.[baseColorIndex]?.color, '#d9dfe5');
  const plateWidth = Math.max(10, (fullBounds.maxX - fullBounds.minX) * scale + 2 * borderMm), plateDepth = Math.max(10, (fullBounds.maxY - fullBounds.minY) * scale + 2 * borderMm);
  const mould = op.molde ?? {};
  const pinMode = ({ ninguno: 'none', sueltos: 'separate', impresos: 'integrated', filamento: 'filament' })[mould.pines] || 'none';
  const fastenersEnabled = mould.tornillos === true;
  const resolvedTooling = resolveThermoformToolingDimensions({
    frameWidthMm: op.marco?.activo === false ? 0 : finite(op.marco?.ancho, 4),
    anchorWallWidthMm: op.pared?.activa === false ? 0 : finite(op.pared?.ancho, 0.85),
    wallMm: finite(mould.margen, 8),
    baseMm: finite(mould.base, 6),
    alignmentPins: pinMode !== 'none',
    alignmentPinMode: pinMode,
    pinDiameterMm: pinMode === 'filament' ? 1.75 : finite(mould.diametroPin, 4),
    pinClearanceMm: finite(mould.holguraPin, mould.juego ?? 0.3),
    pinHeightMm: finite(mould.altoPin, 6),
    fastenersEnabled,
    screwBossDiameterMm: finite(mould.diametroBoss, 6),
    screwBossHeightMm: finite(mould.altoBoss, 5),
  });
  // The actual mould wall includes the frame and the locally sized anchor
  // band. RebuildMouldSet uses this same value for its outer offset and for
  // registrationPoints(), so a larger design/frame/pin keeps all dependent
  // coordinates and minimum supports in sync.
  const structuralFlangeWidth = resolvedTooling.pinFlangeWidthMm;
  const fastenerMinimumWall = resolvedTooling.requiredScrewFlangeMm;
  const wall = clamp(Math.max(2, resolvedTooling.wallMm, structuralFlangeWidth, fastenerMinimumWall), 2, 40);
  const base = clamp(resolvedTooling.baseMm, 2, 80);
  const tooling = {
    wall, base, clearance: clamp(Math.abs(finite(mould.juego, 0.3)), 0.05, 1.5),
    alignmentPins: pinMode !== 'none', alignmentPinMode: pinMode, alignmentPinClearance: resolvedTooling.pinClearanceMm, pinDiameter: resolvedTooling.pinDiameterMm, pinHeight: resolvedTooling.pinHeightMm,
    pinFlangeWidthMm: structuralFlangeWidth || wall,
    fastenerFlangeWidthMm: Math.max(structuralFlangeWidth, fastenerMinimumWall) || wall,
    screwBossDiameter: resolvedTooling.screwBossDiameterMm,
    screwBossHeight: resolvedTooling.screwBossHeightMm,
    fastenersEnabled, ventilationEnabled: !!mould.respiraderos, vacuumChannelsEnabled: !!mould.respiraderos,
    ventDiameter: clamp(finite(mould.diametroRespiradero, 1.2), 0.25, 3), ventSpacing: 10, channelSpacing: 20,
    channelDiameter: 2.4, vacuumPortDiameter: 4, reinforcementEnabled: !!mould.refuerzo, reinforcementPattern: 'cross',
  };
  const rasterNativeSource = diseno.sourceType === 'imagen' && diseno.sourceEngine === 'moldlab-core';
  const project = createProject({ name: `Thermoform · ${diseno.nombre || 'Diseño vectorial'}`, printMode,
    channelCount: printMode === 'monocolor' ? 1 : colourCount, baseColor,
    plate: { width: Number(plateWidth.toFixed(5)), depth: Number(plateDepth.toFixed(5)), thickness }, regions,
    metadata: {
      source: rasterNativeSource ? 'thermoform-native-raster-editor' : 'thermoform-vector-editor',
      ...(rasterNativeSource ? { rasterLabelPartition: true, regionsAreAreaDisjoint: true } : {}),
    },
    tooling });
  const validation = validateProject(project);
  if (!validation.ok) { const error = new Error('MoldLab rejected the converted Thermoform project.'); error.code = 'THERMOFORM_PROJECT_INVALID'; error.details = validation.errors; throw error; }
  return { project, scaling: { scaleMmPerSourceUnit: scale, widthMm: plateWidth, depthMm: plateDepth, centre: [centreX, centreY] }, baseColorIndex, toolingDimensions: resolvedTooling };
}

/** Return a precise reason when a design still uses unsupported editor-only features. */
export function thermoformVectorBridgeSupport(diseno) {
  if (!diseno || !Array.isArray(diseno.regiones) || !Array.isArray(diseno.colores)) return { supported: false, reason: 'missing-vector-regions' };
  const op = diseno.opciones ?? {};
  if (op.atras && !['espejo', 'lisa', 'redondeada'].includes(op.atras)) return { supported: false, reason: 'unsupported-rear-mode' };
  const accessories = op.accesorios || [];
  // All eight catalogue hardware types are now routed through MoldLab's own parametric builders.
  const unknownAccessory = accessories.find((item) => !['argolla', 'arito', 'rosca', 'gancho', 'cuello', 'bisagra', 'grapa', 'saliente'].includes(item?.tipo));
  if (unknownAccessory) return { supported: false, reason: 'unknown-accessory' };
  if (diseno.colores.some((colour) => colour.incluir !== false && colour.sentido === 'adentro' && Math.abs(finite(colour.formado, 0)) > EPS)) return { supported: false, reason: 'inward-relief' };
  const included = diseno.regiones.filter((region, index) => diseno.colores[index]?.incluir !== false && region?.poligonos?.length);
  if (!included.length) return { supported: false, reason: 'no-included-regions' };
  const roots = new Set();
  diseno.colores.forEach((colour, index) => { if (colour?.incluir !== false) roots.add(colour?.grupo != null ? Math.max(0, Math.round(finite(colour.de, index))) : index); });
  if (roots.size > 8) return { supported: false, reason: 'more-than-eight-colours' };
  return { supported: true, reason: null };
}

/** Build native MoldLab tooling, optional rear matrices, and the complete native catalogue hardware set. */
export function buildThermoformVectorMoulds(runtime, diseno) {
  const support = thermoformVectorBridgeSupport(diseno);
  if (!support.supported) return { supported: false, reason: support.reason };
  const started = performance.now?.() ?? Date.now();
  const prepared = prepareThermoformImageExpander(runtime, diseno);
  const effectiveDesign = prepared.design;
  const converted = buildProjectFromThermoform(effectiveDesign);
  const accessoriesAndAxis = resolveThermoformAccessoriesAndAxis(effectiveDesign, converted.scaling, runtime, converted.project);
  const built = buildMouldSet(runtime, converted.project, converted.project.tooling);
  let rearBuilt = null;
  const temporarySolids = [];
  try {
    const accessoryParts = buildThermoformAccessorySolids(runtime, accessoriesAndAxis.accessories, converted.project.plate.thickness, { includeRear: Boolean(diseno.opciones?.atras), baseThicknessMm: converted.project.tooling.base });
    const accessories = assembleThermoformAccessoryMeshes(accessoryParts, accessoriesAndAxis.accessories, null, converted.project.plate.thickness);
    const male = manifoldSolidToTriangleMesh(built.male.solid), female = manifoldSolidToTriangleMesh(built.female.solid), box = built.male.summary.boundsMm;
    const separatePins = built.loosePinsSolid ? { malla: manifoldSolidToTriangleMesh(built.loosePinsSolid), metadata: built.metadata.loosePins } : null;
    const elapsedFront = () => Math.max(0, (performance.now?.() ?? Date.now()) - started);
    const warnings = [];
    if (converted.project.regions.some((region) => region.profile === 'soft-crown')) warnings.push({ code: 'SOFT_CROWN_APPROXIMATION' });
    if (converted.project.regions.length < diseno.regiones.reduce((total, region, index) => total + (diseno.colores[index]?.incluir === false ? 0 : (region?.poligonos?.length || 0)), 0)) warnings.push({ code: 'CONTOUR_NORMALISATION' });

    let rear = null;
    const rearMode = diseno.opciones?.atras;
    if (rearMode) {
      let rearMale, rearFemale, rearSummary;
      if (rearMode === 'espejo') {
        rearMale = reflectTriangleMesh(male, accessoriesAndAxis.axis);
        rearFemale = reflectTriangleMesh(female, accessoriesAndAxis.axis);
        rearSummary = { method: 'mirrored-native-front-tooling', mode: rearMode };
      } else {
        const backProject = buildFlatBackProject(runtime, converted.project, rearMode, validHex(diseno.colores?.[diseno.opciones?.colorAtras]?.color, converted.project.baseColor), diseno.opciones || {});
        rearBuilt = buildMouldSet(runtime, backProject, backProject.tooling);
        rearMale = reflectTriangleMesh(manifoldSolidToTriangleMesh(rearBuilt.male.solid), accessoriesAndAxis.axis);
        rearFemale = reflectTriangleMesh(manifoldSolidToTriangleMesh(rearBuilt.female.solid), accessoriesAndAxis.axis);
        rearSummary = { method: 'independent-rear-silhouette-tooling', mode: rearMode, regions: backProject.regions.length,
          profile: rearMode === 'redondeada' ? 'soft-crown-approximation' : 'flat' };
        if (rearMode === 'redondeada') warnings.push({ code: 'REAR_ROUNDED_APPROXIMATION' });
      }
      const rearBounds = triangleMeshBounds(rearMale);
      rear = { macho: { malla: rearMale }, hembra: { malla: rearFemale }, caja: { x0: rearBounds.min[0], y0: rearBounds.min[1], x1: rearBounds.max[0], y1: rearBounds.max[1] }, metadata: rearSummary };
    }

    if (rear && accessoriesAndAxis.accessories.some((item) => item.tipo === 'bisagra')) {
      const frontHinges = accessories.filter((item) => item.tipo === 'bisagra' && ['hinge', 'hinge-pin', 'hinge-coupler'].includes(item.role));
      for (const item of frontHinges) accessories.push({
        ...item, id: `${item.id}-rear`, nombre: `${item.nombre} (posterior)`,
        malla: reflectTriangleMesh(item.malla, accessoriesAndAxis.axis),
        mallaImpresion: reflectTriangleMesh(item.mallaImpresion || item.malla, accessoriesAndAxis.axis),
        role: `${item.role}-rear`, side: 'rear',
      });
    }
    if (rear && accessoriesAndAxis.accessories.some((item) => item.tipo === 'grapa')) {
      const frontClips = accessories.filter((item) => item.tipo === 'grapa' && item.role === 'grapa-clip' && item.side !== 'rear');
      for (const item of frontClips) accessories.push({
        ...item, id: `${item.id}-rear`, nombre: `${item.nombre} (posterior)`,
        malla: reflectTriangleMesh(item.malla, accessoriesAndAxis.axis),
        mallaImpresion: reflectTriangleMesh(item.mallaImpresion || item.malla, accessoriesAndAxis.axis),
        side: 'rear', metadata: { ...(item.metadata || {}), side: 'rear', mirroredFrom: item.id },
      });
    }
    const elapsedMs = elapsedFront();
    const metadata = {
      engine: 'pcp-moldlab-core', engineVersion: ENGINE_VERSION,
      input: 'professional-thermoform-vector-regions', sourceRegions: diseno.regiones.length,
      generatedRegions: converted.project.regions.length, printMode: converted.project.printMode,
      sourceMode: diseno.opciones?.modo || 'unknown', colourChannels: converted.project.channelCount,
      scaling: converted.scaling, tooling: built.metadata, imageExpander: prepared.expanded ? { widthMm: prepared.widthMm, colourIndex: prepared.colourIndex ?? effectiveDesign.expansor?.color ?? -1 } : null, warnings,
      twoSided: rear ? { enabled: true, mode: rearMode, method: rear.metadata.method, axis: accessoriesAndAxis.axis, axisSource: accessoriesAndAxis.axisSource } : { enabled: false },
      accessories: accessories.map((item) => ({ id: item.id, name: item.nombre, role: item.role, type: item.tipo, metadata: item.metadata || null })),
      hardwareFit: accessories.filter((item) => item.metadata?.fitAssessment).map((item) => ({
        id: item.id, role: item.role, kind: item.metadata.fitAssessment.kind,
        status: item.metadata.fitAssessment.status, ok: item.metadata.fitAssessment.ok,
        measurements: item.metadata.fitAssessment.measurements, issues: item.metadata.fitAssessment.issues,
      })),
      accessoryCount: accessories.length,
      nativeFeatures: ['front-male-female', ...(rear ? ['rear-male-female'] : []), ...(separatePins ? ['separate-registration-pins'] : []), ...(prepared.expanded ? ['image-expander'] : []), ...new Set(accessories.map((item) => item.role))],
    };
    return {
      supported: true,
      motor: { id: 'moldlab-core', version: ENGINE_VERSION, input: metadata.input, elapsedMs },
      moldes: {
        macho: { malla: male, resumen: built.male.summary },
        hembra: { malla: female, resumen: built.female.summary },
        ...(rear ? { atras: rear } : {}),
        accesorios: accessories,
        pines: separatePins,
        caja: { x0: box.min[0], y0: box.min[1], x1: box.max[0], y1: box.max[1] },
        separacion: converted.project.tooling.clearance, holgura: converted.project.tooling.clearance,
        forma: 'bloque-MoldLab', metadata,
      },
      comprobaciones: [
        ...(rear ? [{ id: 'moldes', estado: 'ok', code: 'MOLDLAB_TWO_SIDED_NATIVE', texto: `MoldLab generó ambas matrices para la modalidad ${rearMode}.` }, ...(accessoriesAndAxis.axisSource === 'inferred-longest-axis' ? [{ id: 'moldes', estado: 'aviso', code: 'MOLDLAB_INFERRED_REAR_AXIS', texto: 'MoldLab rear axis inferred from the centered longest design dimension. Review alignment before manufacturing.' }] : [])] : []),
        ...(accessories.length ? [{ id: 'moldes', estado: 'ok', code: 'MOLDLAB_ACCESSORIES_NATIVE', texto: `MoldLab generó ${accessories.length} componentes paramétricos del catálogo de fijaciones.` }] : []),
        ...(separatePins ? [{ id: 'moldes', estado: 'ok', code: 'MOLDLAB_SEPARATE_REGISTRATION_PINS', texto: `MoldLab generó ${separatePins.metadata.count} pines de registro independientes.` }] : []),
        ...(rearMode === 'redondeada' ? [{ id: 'moldes', estado: 'aviso', code: 'REAR_ROUNDED_APPROXIMATION', texto: 'La cara posterior redondeada utiliza un perfil soft-crown aproximado; revisa el desmoldeo antes de fabricar.' }] : []),
        { id: 'moldes', estado: 'aviso', code: 'THREAD_TOLERANCE_COUPON', texto: 'Imprime una probeta de rosca y bisagra para calibrar holguras con tu material y tu impresora antes de fabricar el conjunto definitivo.' },
      ],
      tiempos: { moldlab: elapsedMs },
    };
  } finally {
    built.dispose();
    rearBuilt?.dispose?.();
    for (const solid of temporarySolids) { try { solid.delete(); } catch { /* best effort */ } }
  }
}

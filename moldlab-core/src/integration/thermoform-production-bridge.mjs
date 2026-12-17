/**
 * PCP MoldLab production bridge for the professional Thermoform workflow.
 * Builds the pressed part and the printable laminate with Manifold solids,
 * and returns the mesh/field contract consumed by the MoldLab workspace viewer.
 * Unsupported editor-only effects are reported explicitly; no legacy geometry fallback is invoked.
 */
import { buildProjectFromThermoform, resolveThermoformAccessoriesAndAxis, buildThermoformAccessoryMeshes, buildThermoformRearGridTooling } from './thermoform-vector-bridge.mjs?build=2.1.0';
import { buildThermoformSectionLayout } from '../fabrication/thermoform-section-layout.mjs?build=2.1.0';
import { resolveThermoformPerimeterHeightMm, resolveThermoformMeshTopHeightMm } from '../fabrication/laminate-border-geometry.mjs?build=2.1.0';

import { manifoldSolidToTriangleMesh, extrudeCrossSectionToTriangleMesh, reflectTriangleMesh } from '../geometry/manifold-mesh.mjs?build=2.1.0';
import { prepareThermoformImageExpander } from './thermoform-image-expander.mjs?build=2.1.0';
import { dilateHeightFieldBall, buildClosedMaskedHeightFieldMesh } from '../geometry/height-field-grid.mjs?build=2.1.0';
import { buildThermoformHeightField } from '../fabrication/thermoform-height-field.mjs?build=2.1.0';
import { applyThermoformGridMouldDetails } from '../fabrication/grid-mould-details.mjs?build=2.1.0';
import { buildThermoformNativePrintZones } from '../fabrication/native-print-zones.mjs?build=2.1.0';
import { buildThermoformImageExpanderRamp, thermoformSignedFormedHeight } from '../fabrication/thermoform-image-expander-ramp.mjs?build=2.1.0';
import { cutThermoformFrontGridHardwareSeats } from '../hardware/thermoform-grid-hardware-seat-cuts.mjs?build=2.1.0';
import { resolveThermoformHingePlacementEnvelope, cutThermoformStructuralSeatsFromContext } from '../hardware/thermoform-structural-seats.mjs?build=2.1.0';
export { resolveThermoformHingePlacementEnvelope };

const ENGINE_VERSION = '2.65.0';
const EPS = 1e-6;

const finite = (value, fallback = 0) => Number.isFinite(Number(value)) ? Number(value) : fallback;
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

function ownArena() {
  const handles = [];
  return {
    keep(value) { if (value && typeof value.delete === 'function') handles.push(value); return value; },
    dispose() { for (let index = handles.length - 1; index >= 0; index -= 1) { try { handles[index].delete(); } catch { /* best-effort WASM cleanup */ } } handles.length = 0; },
  };
}

function supportFor(design, purpose) {
  if (!design || !Array.isArray(design.regiones) || !Array.isArray(design.colores)) return { supported: false, reason: 'missing-vector-regions' };
  const op = design.opciones || {};
  const unknownAccessory = (op.accesorios || []).find((item) => !['argolla', 'arito', 'rosca', 'gancho', 'cuello', 'bisagra', 'grapa', 'saliente'].includes(item?.tipo));
  if (unknownAccessory) return { supported: false, reason: 'unknown-accessory' };
  const included = design.regiones.filter((region, index) => design.colores[index]?.incluir !== false && region?.poligonos?.length);
  if (!included.length) return { supported: false, reason: 'no-included-regions' };
  const roots = new Set();
  design.colores.forEach((colour, index) => {
    if (colour?.incluir === false) return;
    roots.add(colour?.grupo != null ? Math.max(0, Math.round(finite(colour.de, index))) : index);
  });
  if (roots.size > 8) return { supported: false, reason: 'more-than-eight-colours' };
  if (purpose === 'rear' && !['lisa', 'redondeada'].includes(op.atras)) return { supported: false, reason: 'unsupported-rear-mode' };
  return { supported: true, reason: null };
}


function buildContext(runtime, design) {
  const arena = ownArena();
  try {
    const prepared = prepareThermoformImageExpander(runtime, design);
    const effectiveDesign = prepared.design;
    const converted = buildProjectFromThermoform(effectiveDesign);
    // Resolve the grapa perimeter anchor before section construction. MoldLab
    // uses it to cut the same D-shaped through-hole found in the reference 3MF
    // into the laminate only; the mould tooling keeps its original silhouette.
    const resolvedAccessories = resolveThermoformAccessoriesAndAxis(
      effectiveDesign, converted.scaling, runtime, converted.project,
    );
    const layout = buildThermoformSectionLayout(runtime, effectiveDesign, converted, arena, resolvedAccessories);
    if (!layout.supported) {
      arena.dispose();
      return layout;
    }
    return {
      supported: true, arena, runtime, converted, design: effectiveDesign, project: converted.project,
      ...layout,
      expanderApplied: Boolean(layout.expanderBand), expanderReason: prepared.reason,
      dispose: () => arena.dispose(),
    };
  } catch (error) {
    arena.dispose();
    throw error;
  }
}

function appendBody(out, arena, section, z0, z1, color, details = {}) {
  const malla = extrudeCrossSectionToTriangleMesh(arena, section, z0, z1, details);
  if (malla) out.push({ color, malla, solido: details.solido !== false, ...(details.role ? { accesorio: details.role } : {}),
    ...(details.sourceColorIndex == null ? {} : { sourceColorIndex: details.sourceColorIndex }),
    ...(details.regionId == null ? {} : { regionId: details.regionId }),
    ...(details.regionName == null ? {} : { regionName: details.regionName }),
    ...(details.channel == null ? {} : { channel: details.channel }),
    ...(details.heightMm == null ? {} : { heightMm: details.heightMm }) });
  return malla;
}


function sourceRoot(design, index) {
  const colour = design.colores?.[index] || {};
  return colour.grupo != null ? Math.max(0, Math.round(finite(colour.de, index))) : index;
}


function unionSections(runtime, arena, sections) {
  const valid = sections.filter((section) => section && !section.isEmpty() && section.area() > 0.001);
  if (!valid.length) return null;
  return arena.keep(valid.length === 1 ? valid[0].clone() : runtime.CrossSection.union(valid));
}


function sheetGeometryContext(ctx) {
  return {
    ...ctx,
    sections: ctx.sheetSections || ctx.sections,
    occupied: ctx.sheetOccupied || ctx.occupied,
    outline: ctx.sheetOutline || ctx.outline,
    outerFrame: ctx.sheetOuterFrame || ctx.outerFrame,
    wallOuter: ctx.sheetWallOuter || ctx.wallOuter,
    designBorderBand: ctx.sheetDesignBorderBand || ctx.designBorderBand,
    expanderBand: ctx.sheetExpanderBand || ctx.expanderBand,
    frameBand: ctx.sheetFrameBand || ctx.frameBand,
    wallBand: ctx.sheetWallBand || ctx.wallBand,
    baseSection: ctx.sheetBaseSection || ctx.baseSection,
  };
}

function resolveStructuralBorderColour(ctx, design) {
  const op = design.opciones || {};
  if (op.marco?.color !== null && Number.isInteger(Number(op.marco?.color))
    && design.colores?.[Number(op.marco.color)]?.incluir !== false) return Number(op.marco.color);
  const band = ctx.designBorderBand || ctx.frameBand || ctx.wallBand;
  let bestIndex = null, bestArea = 0;
  if (band) {
    for (let index = 0; index < ctx.project.regions.length; index += 1) {
      const colourIndex = ctx.project.regions[index].sourceColorIndex;
      if (design.colores?.[colourIndex]?.incluir === false) continue;
      const overlap = ctx.arena.keep(ctx.sections[index].intersect(band));
      const area = overlap.area();
      if (area > bestArea) { bestArea = area; bestIndex = colourIndex; }
    }
  }
  return bestIndex ?? ctx.converted.baseColorIndex;
}

function manifoldFromGridMesh(runtime, data, arena) {
  const mesh = arena.keep(new runtime.Mesh({ numProp: 3, vertProperties: data.vert, triVerts: data.tri }));
  mesh.merge();
  const solid = arena.keep(new runtime.Manifold(mesh));
  if (solid.status() !== 'NoError' || solid.isEmpty()) {
    const error = new Error('MoldLab could not close the sampled grid surface into a valid solid.');
    error.code = 'GRID_TOOLING_INVALID_SOLID';
    throw error;
  }
  return solid;
}

/** Build accessory meshes in the host context, then delegate negative-seat booleans to Core hardware geometry. */
function cutGridHardwareSeats(runtime, design, female, femaleSurface, clearance, arena, field = null) {
  const sourceAccessories = Array.isArray(design.opciones?.accesorios) && design.opciones.accesorios.length;
  if (!sourceAccessories) return { female, seats: [], reviewed: [], accessoryMeshes: [] };
  const accessories = buildThermoformAccessoryMeshes(runtime, design, null, null, field);
  const cut = cutThermoformFrontGridHardwareSeats(runtime, {
    female, femaleSurface, clearance, field, accessories,
    keep: (value) => arena.keep(value),
  });
  return { ...cut, accessoryMeshes: accessories };
}

/** PCP host adapter: create/dispose the Manifold design context; Core owns seat dimensions and boolean cuts. */
export function cutThermoformStructuralSeats(runtime, design, female, femaleSurface, clearance, arena, field) {
  const ctx = buildContext(runtime, design);
  if (!ctx.supported) return { female, seats: [], reviewed: [{ role: 'structural-seat', status: 'unsupported', reason: ctx.reason }] };
  try {
    return cutThermoformStructuralSeatsFromContext({
      ctx, design: ctx.design || design, female, femaleSurface, clearance, arena, field,
    });
  } finally { ctx.dispose(); }
}

/** Build the actual legacy-style sampled-grid male/female tooling with MoldLab Manifold solids. */
export function buildThermoformGridMoulds(runtime, design, field) {
  if (!field?.modoRejilla || !(field.H instanceof Float32Array) || !(field.T instanceof Float32Array)) {
    return { supported: false, reason: 'missing-native-height-field' };
  }
  const started = globalThis.performance?.now?.() ?? Date.now();
  const op = design.opciones || {}, mould = op.molde || {};
  const thickness = clamp(finite(op.grosor, 1), 0.4, 20);
  const clearance = Math.max(0, finite(mould.holgura, 0));
  const base = clamp(finite(mould.base, 6), 2, 80);
  const size = field.H.length;
  const surface = new Float32Array(size);
  let minHeight = 0, maxOffsetSurface = -Infinity;
  for (let index = 0; index < size; index += 1) {
    const h = field.H[index];
    surface[index] = h + Math.max(0, field.T[index] - thickness);
    if (h < minHeight) minHeight = h;
  }
  const offsetRadius = thickness + clearance;
  const femaleSurface = dilateHeightFieldBall(surface, field.nx, field.ny, field.paso, offsetRadius);
  for (let index = 0; index < size; index += 1) if (femaleSurface[index] > maxOffsetSurface) maxOffsetSurface = femaleSurface[index];
  const maleBaseZ = Math.min(0, minHeight) - base;
  const femaleTopZ = maxOffsetSurface + base;
  const grid = { nx: field.nx, ny: field.ny, x0: field.x0, y0: field.y0, stepMm: field.paso };
  const arena = ownArena();
  try {
    // Both mould halves use the real manufacturing mask (the offset silhouette
    // including its frame/wall), not the rectangular bounds of the sampled grid.
    let male = manifoldFromGridMesh(runtime, buildClosedMaskedHeightFieldMesh(field.H, field.T, grid, maleBaseZ, true), arena);
    let female = manifoldFromGridMesh(runtime, buildClosedMaskedHeightFieldMesh(femaleSurface, field.T, grid, femaleTopZ, false), arena);
    const gridDetails = applyThermoformGridMouldDetails(runtime, {
      male, female, field, femaleSurface, maleBaseZ, femaleTopZ, mould, arena,
    });
    male = gridDetails.male;
    female = gridDetails.female;
    const { loosePins, points, pinMode, pinDiameter, pinHeight, vents } = gridDetails;
    // Cut hardware recesses before the broader perimeter/frame channels.
    // Otherwise a structural groove can already remove the thin contour edge
    // under an outside-mounted hinge, leaving the hardware pass unable to record
    // its dedicated clearance pocket even though the final cavity is present.
    const hardwareSeats = cutGridHardwareSeats(runtime, design, female, femaleSurface, clearance, arena, field);
    female = hardwareSeats.female;
    const structuralSeats = cutThermoformStructuralSeats(runtime, design, female, femaleSurface, clearance, arena, field);
    female = structuralSeats.female;
    let accessoryMeshes = hardwareSeats.accessoryMeshes.length
      ? hardwareSeats.accessoryMeshes
      : buildThermoformAccessoryMeshes(runtime, design, null, null, field);
    if (male.status() !== 'NoError' || female.status() !== 'NoError' || male.isEmpty() || female.isEmpty()) {
      const error = new Error('The native height-field mould halves failed Manifold validation.');
      error.code = 'GRID_TOOLING_INVALID_BOOLEAN';
      throw error;
    }
    const maleMesh = manifoldSolidToTriangleMesh(male), femaleMesh = manifoldSolidToTriangleMesh(female);
    const frontToolMeshes = { macho: { malla: maleMesh }, hembra: { malla: femaleMesh }, metadata: { hardwareSeats: hardwareSeats.seats, structuralSeats: structuralSeats.seats } };
    const rearTooling = op.atras
      ? buildThermoformRearGridTooling(runtime, design, frontToolMeshes)
      : null;
    if (rearTooling && !rearTooling.supported) {
      const error = new Error(`Native MoldLab rear grid tooling is unavailable: ${rearTooling.reason || 'unknown-reason'}.`);
      error.code = 'GRID_REAR_TOOLING_UNAVAILABLE';
      error.details = { mode: op.atras, reason: rearTooling.reason };
      throw error;
    }
    if (rearTooling?.supported && op.atras && rearTooling.moldes.metadata?.axis) {
      const frontClips = accessoryMeshes.filter((item) => item.role === 'grapa-clip' && item.side !== 'rear');
      const rearClips = frontClips.map((item) => ({
        ...item,
        id: `${item.id}-rear`,
        nombre: `${item.nombre} (posterior)`,
        malla: reflectTriangleMesh(item.malla, rearTooling.moldes.metadata.axis),
        mallaImpresion: reflectTriangleMesh(item.mallaImpresion || item.malla, rearTooling.moldes.metadata.axis),
        side: 'rear',
        metadata: { ...(item.metadata || {}), side: 'rear', mirroredFrom: item.id },
      }));
      if (rearClips.length) accessoryMeshes = [...accessoryMeshes, ...rearClips];
    }
    const elapsedMs = Math.max(0, (globalThis.performance?.now?.() ?? Date.now()) - started);
    const box = { x0: field.x0, y0: field.y0, x1: field.x0 + (field.nx - 1) * field.paso, y1: field.y0 + (field.ny - 1) * field.paso };
    return {
      supported: true,
      motor: { id: 'moldlab-core', version: ENGINE_VERSION, input: 'thermoform-native-height-field-tooling', elapsedMs,
        metadata: { grid: { nx: field.nx, ny: field.ny, stepMm: field.paso, requestedStepMm: field.resolucionSolicitada, resolutionLimited: field.resolucionLimitada, smoothing: field.suavizado, smoothingAlgorithm: field.algoritmo, smoothingPasses: field.pasadasSuavizado }, baseMm: base, sheetThicknessMm: thickness, sphericalOffsetMm: offsetRadius, pinMode, pinCount: points.length, ventCount: vents.length } },
      moldes: { macho: { malla: maleMesh, volumen: male.volume() }, hembra: { malla: femaleMesh, volumen: female.volume() }, ...(rearTooling?.supported ? { atras: rearTooling.moldes } : {}), ...(loosePins ? { pines: { malla: manifoldSolidToTriangleMesh(loosePins), metadata: { count: points.length, diameterMm: pinDiameter, heightMm: pinHeight } } } : {}), accesorios: accessoryMeshes, caja: box, separacion: clearance, holgura: clearance, forma: 'height-field-MoldLab', metadata: { engine: 'moldlab-core', grid: { nx: field.nx, ny: field.ny, stepMm: field.paso }, pins: { mode: pinMode, count: points.length }, vents, grapaNotches: field.grapaNotches || null, structuralSeats: structuralSeats.seats, structuralSeatReview: structuralSeats.reviewed, hardwareSeats: hardwareSeats.seats, hardwareSeatReview: hardwareSeats.reviewed, twoSided: rearTooling?.supported ? { enabled: true, mode: op.atras, method: rearTooling.moldes.metadata.method, axis: rearTooling.moldes.metadata.axis, axisSource: rearTooling.moldes.metadata.axisSource } : { enabled: false } } },
      comprobaciones: [
        { id: 'moldes', estado: 'ok', code: 'MOLDLAB_HEIGHT_FIELD_TOOLING', params: { nx: field.nx, ny: field.ny, offset: offsetRadius.toFixed(2) } },
        ...(structuralSeats.seats.length ? [{ id: 'moldes', estado: 'ok', code: 'MOLDLAB_GRID_STRUCTURAL_SEATS', params: { n: structuralSeats.seats.length } }] : []),
        ...(hardwareSeats.seats.length ? [{ id: 'moldes', estado: 'ok', code: 'MOLDLAB_GRID_HARDWARE_SEATS', params: { n: hardwareSeats.seats.length } }] : []),
        ...(hardwareSeats.reviewed.some((item) => !['cut', 'not-required-below-contact-face', 'not-required-no-female-collision'].includes(item.status)) ? [{ id: 'moldes', estado: 'aviso', code: 'MOLDLAB_GRID_HARDWARE_SEAT_REVIEW', params: { n: hardwareSeats.reviewed.filter((item) => !['cut', 'not-required-below-contact-face', 'not-required-no-female-collision'].includes(item.status)).length } }] : []),
        ...(rearTooling?.supported && rearTooling.moldes.metadata.hardwareSeatReview?.some((item) => !['cut', 'mirrored', 'not-required-no-female-collision'].includes(item.status)) ? [{ id: 'moldes', estado: 'aviso', code: 'MOLDLAB_GRID_REAR_HARDWARE_SEAT_REVIEW', params: { n: rearTooling.moldes.metadata.hardwareSeatReview.filter((item) => !['cut', 'mirrored', 'not-required-no-female-collision'].includes(item.status)).length } }] : []),
        ...(rearTooling?.supported && rearTooling.moldes.metadata.hardwareSeats?.length ? [{ id: 'moldes', estado: 'ok', code: 'MOLDLAB_GRID_REAR_HARDWARE_SEATS', params: { n: rearTooling.moldes.metadata.hardwareSeats.length } }] : []),
        ...(rearTooling?.supported ? [{ id: 'moldes', estado: 'ok', code: 'MOLDLAB_GRID_TWO_SIDED_NATIVE', params: { mode: op.atras } }] : []),
        ...(field.resolucionLimitada ? [{ id: 'moldes', estado: 'aviso', code: 'MOLDLAB_GRID_RESOLUTION_LIMITED' }] : []),
        ...(vents.length ? [{ id: 'moldes', estado: 'ok', code: 'MOLDLAB_GRID_VENTS', params: { n: vents.length } }] : []),
      ],
      tiempos: { moldlab: elapsedMs },
    };
  } finally { arena.dispose(); }
}



export function thermoformProductionSupport(design, purpose = 'sheet') {
  return supportFor(design, purpose);
}


function rotateVector2(vector, degrees) {
  const angle = degrees * Math.PI / 180, cosine = Math.cos(angle), sine = Math.sin(angle);
  return [vector[0] * cosine - vector[1] * sine, vector[0] * sine + vector[1] * cosine];
}

function buildViewerAccessoryContract(resolved, nativeParts) {
  return (resolved?.accessories || []).map((accessory, index) => {
    const frame = accessory.frame || {}, p = frame.p || [0, 0], giro = clamp(finite(accessory.giro, 0), -45, 45);
    const n = rotateVector2(frame.n || [0, 1], giro), t = rotateVector2(frame.t || [1, 0], giro);
    const part = nativeParts.find((item) => item.accessoryIndex === index);
    const metadata = part?.metadata || {};
    const outside = Math.max(0, finite(accessory.afuera, finite(metadata.outsideOffsetMm, 0)));
    let distance = 0;
    const correction = finite(metadata.edgeAttachmentCorrectionMm, finite(metadata.outwardCorrectionMm, 0));
    if (accessory.tipo === 'argolla' || accessory.tipo === 'arito' || accessory.tipo === 'rosca') {
      distance = Math.max(0, finite(metadata.outerDiameterMm, accessory.diametro || 0) / 2) + 0.5 + outside + correction;
    } else if (accessory.tipo === 'gancho') {
      const inner = Math.max(0, finite(metadata.innerDiameterMm, 6) / 2);
      const width = Math.max(0, finite(metadata.bodyWidthMm, 3));
      distance = inner + width + inner * 0.6 + 0.5 + outside + correction;
    } else if (accessory.tipo === 'cuello') {
      distance = Math.max(5, finite(metadata.majorDiameterMm, 10) / 2 + 0.5) + outside + correction;
    } else if (accessory.tipo === 'bisagra') {
      // The orange drag handle sits over the barrel centre, not on the contour.
      distance = Math.max(2.4, finite(metadata.fittedProfileHeightMm, 3.92) / 2 + correction);
    } else if (accessory.tipo === 'grapa') {
      // The clip's open mouth faces outward and its closed spine sits 4.7 mm
      // inward from the rim. Keep the drag handle at the real clip centre.
      distance = finite(metadata.clipCenterOutwardMm, -4.995) + correction + outside;
    } else {
      // Other tab connectors have no circular centre; keep their handle clear
      // of the artwork and the outer white line.
      distance = correction + 2.55 + outside;
    }
    const c = distance ? [p[0] + n[0] * distance, p[1] + n[1] * distance] : [...p];
    let largo;
    if (accessory.tipo === 'bisagra') largo = Math.max(0, finite(accessory.separacion, metadata.separationMm || 0));
    else if (accessory.tipo === 'saliente') largo = Math.max(0, finite(accessory.sale, metadata.protrusionMm || 0));
    else if (['cuello', 'rosca', 'argolla', 'arito', 'gancho'].includes(accessory.tipo)) largo = outside;
    const desnivelMm = clamp(finite(accessory.desnivelMm, 0), -30, 30);
    const surfaceZOffsetMm = finite(metadata.surfaceZOffsetMm, 0);
    const totalZOffsetMm = finite(metadata.totalZOffsetMm, surfaceZOffsetMm + desnivelMm);
    return { tipo: accessory.tipo, c, ancla: [...p], n, tg: t, giro, desnivelMm, surfaceZOffsetMm, totalZOffsetMm, meshCoordinatesIncludeZOffset: true, ...(metadata.verticalFitLimit ? { verticalFitLimit: metadata.verticalFitLimit } : {}), ...(largo != null ? { largo } : {}), index };
  });
}

export function buildThermoformPressedPart(runtime, design) {
  const support = supportFor(design, 'pressed');
  if (!support.supported) return { supported: false, reason: support.reason };
  const started = globalThis.performance?.now?.() ?? Date.now();
  const ctx = buildContext(runtime, design);
  if (!ctx.supported) return ctx;
  const arena = ctx.arena, op = design.opciones || {}, project = ctx.project;
  const sheetCtx = sheetGeometryContext(ctx);
  try {
    const negativeDepth = Math.max(0, ...project.regions.map((region) => Math.max(0, -thermoformSignedFormedHeight(design, region.sourceColorIndex))));
    const baseThickness = clamp(finite(op.grosorBase, 1), 0.4, 20);
    const bottomZ = -baseThickness - negativeDepth;
    const bodies = [];
    for (const region of project.regions) {
      const sourceColor = region.sourceColorIndex;
      const height = thermoformSignedFormedHeight(design, sourceColor);
      const topScale = clamp(finite(region.topScale, 1), 0.5, 1.5);
      const slices = region.profile === 'soft-crown' ? 12 : region.profile === 'draft-in' || region.profile === 'draft-out' ? 1 : 1;
      const originalSection = sheetCtx.sections[project.regions.indexOf(region)];
      let formingSection = originalSection;
      if (sheetCtx.expanderBand) formingSection = arena.keep(formingSection.subtract(sheetCtx.expanderBand));
      if (sheetCtx.designBorderBand) formingSection = arena.keep(formingSection.subtract(sheetCtx.designBorderBand));
      appendBody(bodies, arena, formingSection, bottomZ, height, sourceColor, { slices, topScale, role: 'pressed-region', solido: false });
    }
    const frameColor = resolveStructuralBorderColour(ctx, design);
    appendBody(bodies, arena, sheetCtx.baseSection, bottomZ, 0, ctx.converted.baseColorIndex, { role: 'pressed-base' });
    if (sheetCtx.designBorderBand) appendBody(bodies, arena, sheetCtx.designBorderBand, bottomZ, 0, frameColor, { role: 'pressed-design-border' });
    const expanderRampBodies = buildThermoformImageExpanderRamp({
      context: sheetCtx,
      design,
      baseZ: bottomZ,
      frameColor,
      extrudeSection: (section, z0, z1) => extrudeCrossSectionToTriangleMesh(arena, section, z0, z1),
    });
    bodies.push(...expanderRampBodies);
    const expanderRampCount = expanderRampBodies.length;
    if (sheetCtx.frameBand) appendBody(bodies, arena, sheetCtx.frameBand, bottomZ, 0, frameColor, { role: 'pressed-frame' });
    if (sheetCtx.wallBand) appendBody(bodies, arena, sheetCtx.wallBand, bottomZ, resolveThermoformPerimeterHeightMm(op.grosor, finite(op.pared?.alto, 0)), frameColor, { role: 'pressed-wall' });
    const placementField = buildThermoformHeightField(ctx, design).campo;
    // The final pressed solid uses a negative Z base so its complete lower face
    // can sit on the printer bed after assembly. The attached hinge must share
    // that exact base plane and stop at the real top of the white structural rim,
    // not at the tallest coloured artwork region.
    const hingePlacement = resolveThermoformHingePlacementEnvelope(ctx, design, op.grosor, {
      mode: 'pressed', bedPlaneZ: bottomZ,
    });
    const resolvedAccessories = resolveThermoformAccessoriesAndAxis(
      design, ctx.converted.scaling, runtime, project, hingePlacement,
    );
    const accessories = buildThermoformAccessoryMeshes(
      runtime, design, ctx.converted.scaling, project, placementField, hingePlacement,
    );
    // The pressed/front sheet contains only components that are integral to
    // that face. Rear-only neck halves and removable parts (cap, hinge pin,
    // coupler, clips) must never be merged into the sheet body: Orca then sees
    // disconnected islands and, for the raised cap handle, empty Z intervals.
    const attachedFrontAccessories = accessories.filter((item) =>
      item.printableSeparately !== true && item.side !== 'rear');
    for (const item of attachedFrontAccessories) bodies.push({ color: frameColor, malla: item.mallaImpresion || item.malla, solido: true,
      accesorio: item.role || item.tipo, lado: 'frente', indiceAccesorio: item.accessoryIndex, nombre: item.nombre });
    const viewerAccessories = buildViewerAccessoryContract(resolvedAccessories, accessories);
    if (!bodies.length) return { supported: false, reason: 'empty-pressed-geometry' };
    const elapsedMs = Math.max(0, (globalThis.performance?.now?.() ?? Date.now()) - started);
    const warnings = [];
    if (ctx.expanderReason === 'expander-needs-outward-border') warnings.push({ code: 'IMAGE_EXPANDER_REQUIRES_OUTWARD_BORDER' });
    if (project.regions.some((region) => region.profile !== 'flat')) warnings.push({ code: 'PROFILE_APPROXIMATION', text: 'El perfil de borde se aproxima mediante extrusión escalada; revisa las transiciones antes de fabricar.' });
    const contornos = project.regions.map((region) => ({ color: region.sourceColorIndex, z: thermoformSignedFormedHeight(design, region.sourceColorIndex), anillos: [region.contour, ...(region.holes || [])] }));
    const heights = [...new Set(project.regions.map((region) => thermoformSignedFormedHeight(design, region.sourceColorIndex)).filter((height) => Math.abs(height) > EPS))].sort((a, b) => a - b);
    const result = {
      supported: true, piezas: bodies, contornos, contorno: resolvedAccessories.contorno || [], accesorios: viewerAccessories,
      escalones: heights.map((alto) => ({ alto })), avisos: warnings.map((warning) => warning.text).filter(Boolean),
      medidas: { ancho: ctx.bounds.max[0] - ctx.bounds.min[0], alto: ctx.bounds.max[1] - ctx.bounds.min[1], escala: ctx.converted.scaling.scaleMmPerSourceUnit },
      motor: { id: 'moldlab-core', version: ENGINE_VERSION, input: 'thermoform-pressed-part', elapsedMs, metadata: { generatedRegions: project.regions.length, accessoryCount: accessories.length, baseThicknessMm: baseThickness, negativeReliefDepthMm: negativeDepth, outsideBorderWidthMm: ctx.outsideBorderWidth ?? 0, grapaNotches: ctx.grapaNotches || null, accessoryPlacementEnvelopeMm: resolvedAccessories.manufacturedEnvelopeMm || null, imageExpander: { applied: ctx.expanderApplied, widthMm: ctx.expanderWidthMm, rampBodies: expanderRampCount, reason: ctx.expanderReason || null } } },
      comprobaciones: warnings.map((warning) => ({ id: 'prensada', estado: 'aviso', code: warning.code, texto: warning.text })),
    };
    return result;
  } finally { ctx.dispose(); }
}

export function buildThermoformRearPressedPart(runtime, design, mode) {
  const support = supportFor({ ...design, opciones: { ...(design.opciones || {}), accesorios: [] } }, 'rear');
  if (!support.supported) return { supported: false, reason: support.reason };
  const started = globalThis.performance?.now?.() ?? Date.now();
  const ctx = buildContext(runtime, design);
  if (!ctx.supported) return ctx;
  const arena = ctx.arena, op = design.opciones || {};
  try {
    const zBase = -clamp(finite(op.grosorAtras, finite(op.grosorBase, 1)), 0.4, 20);
    const relief = mode === 'redondeada' ? Math.max(0.4, ...ctx.project.regions.map((r) => thermoformSignedFormedHeight(design, r.sourceColorIndex)).map(Math.abs)) : 0;
    const colour = Number.isInteger(Number(op.colorAtras)) ? Number(op.colorAtras) : ctx.converted.baseColorIndex;
    const section = ctx.sheetWallOuter || ctx.wallOuter;
    const malla = extrudeCrossSectionToTriangleMesh(arena, section, zBase, Math.max(zBase + 0.1, relief), { slices: mode === 'redondeada' ? 16 : 1, topScale: mode === 'redondeada' ? clamp(1 - finite(op.radioAtras, 1) / Math.max(20, ctx.bounds.max[0] - ctx.bounds.min[0]), 0.8, 0.98) : 1 });
    if (!malla) return { supported: false, reason: 'empty-rear-geometry' };
    const elapsedMs = Math.max(0, (globalThis.performance?.now?.() ?? Date.now()) - started);
    return {
      supported: true, piezas: [{ color: colour, malla, solido: true }], avisos: mode === 'redondeada' ? ['La cara posterior redondeada utiliza una corona escalada aproximada.'] : [],
      motor: { id: 'moldlab-core', version: ENGINE_VERSION, input: `thermoform-rear-${mode}`, elapsedMs, metadata: { grapaNotches: ctx.grapaNotches || null } },
      comprobaciones: mode === 'redondeada' ? [{ id: 'prensada', estado: 'aviso', code: 'REAR_ROUNDED_APPROXIMATION', texto: 'La cara posterior redondeada utiliza una corona escalada aproximada.' }] : [],
    };
  } finally { ctx.dispose(); }
}

export function buildThermoformPrintedSheet(runtime, design) {
  const support = supportFor(design, 'sheet');
  if (!support.supported) return { supported: false, reason: support.reason };
  const started = globalThis.performance?.now?.() ?? Date.now();
  const ctx = buildContext(runtime, design);
  if (!ctx.supported) return ctx;
  const arena = ctx.arena, op = design.opciones || {}, project = ctx.project;
  const sheetCtx = sheetGeometryContext(ctx);
  try {
    const thickness = clamp(finite(op.grosor, 1), 0.4, 20);
    const formMode = ['classic', 'plane', 'even'].includes(op.formMode) ? op.formMode : 'plane';
    const bodies = [];
    for (let i = 0; i < project.regions.length; i += 1) {
      const region = project.regions[i], sourceColor = region.sourceColorIndex, colour = design.colores?.[sourceColor] || {};
      const extra = op.modo === 'altura' ? Math.max(0, finite(colour.impresion)) : 0;
      const rounded = formMode === 'even';
      const slices = rounded ? 8 : (extra > EPS && region.profile === 'soft-crown' ? 8 : 1);
      let laminateSection = sheetCtx.sections[i];
      if (sheetCtx.expanderBand) laminateSection = arena.keep(laminateSection.subtract(sheetCtx.expanderBand));
      if (sheetCtx.designBorderBand) laminateSection = arena.keep(laminateSection.subtract(sheetCtx.designBorderBand));
      appendBody(bodies, arena, laminateSection, 0, thickness + extra, sourceColor, { slices, topScale: rounded ? 0.975 : extra > EPS ? clamp(finite(region.topScale, 1), 0.5, 1.5) : 1, role: 'laminate-region', sourceColorIndex: sourceColor, regionId: region.id, regionName: region.name, channel: region.channel, heightMm: region.height });
    }
    const frameColor = resolveStructuralBorderColour(ctx, design);
    const rounded = formMode === 'even';
    appendBody(bodies, arena, sheetCtx.baseSection, 0, thickness, ctx.converted.baseColorIndex, { slices: rounded ? 8 : 1, topScale: rounded ? 0.975 : 1, role: 'laminate-base' });
    const perimeterHeight = resolveThermoformPerimeterHeightMm(thickness);
    const frameHeight = resolveThermoformMeshTopHeightMm(design, thickness);
    const wallHeight = resolveThermoformPerimeterHeightMm(thickness, finite(op.pared?.alto, 0));
    if (sheetCtx.designBorderBand) {
      // The design rim must always stand above the sheet, in every form mode.
      // Its height scales with sheet thickness so a thicker sheet never leaves
      // a flush or recessed perimeter.
      appendBody(bodies, arena, sheetCtx.designBorderBand, 0, perimeterHeight, frameColor, { slices: rounded ? 8 : 1, topScale: rounded ? 0.975 : 1, role: 'laminate-design-border' });
    }
    if (sheetCtx.expanderBand) appendBody(bodies, arena, sheetCtx.expanderBand, 0, thickness, frameColor, { role: 'laminate-expander-band' });
    if (sheetCtx.frameBand) appendBody(bodies, arena, sheetCtx.frameBand, 0, frameHeight, frameColor, { role: 'laminate-frame' });
    if (sheetCtx.wallBand) appendBody(bodies, arena, sheetCtx.wallBand, 0, wallHeight, frameColor, { role: 'laminate-wall' });
    if (!bodies.length) return { supported: false, reason: 'empty-laminate-geometry' };

    const zones = buildThermoformNativePrintZones(sheetCtx, design, thickness, {
      extrudeMesh: (...args) => extrudeCrossSectionToTriangleMesh(...args),
      unionSections: (...args) => unionSections(...args),
      sourceRoot: (...args) => sourceRoot(...args),
    });
    const field = buildThermoformHeightField(ctx, design);
    // Match the hinge to the actual printed white perimeter, not the height
    // of coloured artwork. The attached hinge must start at the laminate bed
    // and its crown may reach, but never exceed, the highest structural rim.
    // The hinge ceiling is the physical outside rim, not the tallest coloured
    // mesh. Keep its top no higher than the edge so the two mould faces fit.
    const accessoryPlacement = resolveThermoformHingePlacementEnvelope(ctx, design, thickness, {
      mode: 'printed-sheet', bedPlaneZ: 0,
    });
    const resolvedAccessories = resolveThermoformAccessoriesAndAxis(
      design, ctx.converted.scaling, runtime, project, accessoryPlacement,
    );
    const accessories = buildThermoformAccessoryMeshes(
      runtime, design, ctx.converted.scaling, project, field.campo, accessoryPlacement,
    );
    const accessoryColor = Number.isInteger(Number(op.marco?.color)) ? Number(op.marco.color) : ctx.converted.baseColorIndex;
    const laminateBodies = [...bodies];
    const attachedFrontAccessories = accessories.filter((item) =>
      item.printableSeparately !== true && item.side !== 'rear');
    const attachedRearOnlyAccessories = accessories.filter((item) =>
      item.printableSeparately !== true && item.side === 'rear');
    const accessoryBody = (item, side) => ({ color: accessoryColor, malla: item.mallaImpresion || item.malla, solido: true,
      accesorio: item.role || item.tipo, lado: side, indiceAccesorio: item.accessoryIndex, nombre: item.nombre });
    for (const item of attachedFrontAccessories) bodies.push(accessoryBody(item, 'frente'));
    const viewerAccessories = buildViewerAccessoryContract(resolvedAccessories, accessories);
    const axisInfo = op.atras ? resolvedAccessories : null;
    let atras = null;
    if (op.atras && axisInfo?.axis) {
      // Legacy PCP's mirror mode reflects the attached front assembly but
      // replaces the front threaded half with the native rear half. Removable
      // cap/pin/coupler pieces stay in the separate-hardware group; mirroring
      // them into this object caused floating islands and an empty Z-layer run.
      // The common neck foot is mirrored so the rear half has the same keyed
      // edge overlap as the front.
      const rearFrontAccessories = attachedFrontAccessories.filter((item) => item.role !== 'neck-front');
      const rearBodies = op.atras === 'espejo'
        ? [
            ...laminateBodies.map((body) => ({ ...body, malla: reflectTriangleMesh(body.malla, axisInfo.axis) })),
            ...rearFrontAccessories.map((item) => ({ ...accessoryBody(item, 'trasera'), malla: reflectTriangleMesh(item.mallaImpresion || item.malla, axisInfo.axis) })),
            ...attachedRearOnlyAccessories.map((item) => ({ ...accessoryBody(item, 'trasera'), malla: reflectTriangleMesh(item.mallaImpresion || item.malla, axisInfo.axis) })),
          ]
        : [];
      if (op.atras === 'espejo' && attachedFrontAccessories.some((item) => item.role === 'neck-front')
        && !attachedRearOnlyAccessories.some((item) => item.role === 'neck-rear')) {
        return { supported: false, reason: 'rear-neck-half-missing' };
      }
      // The original exporter included one modifier per rear colour zone as well.
      // Mirror those actual native solids with the rear laminate so the downloaded
      // 3MF keeps the same per-zone slicing recipe on both sides of a two-sided part.
      const rearZones = op.atras === 'espejo'
        ? zones.map((zone) => ({ ...zone, malla: reflectTriangleMesh(zone.malla, axisInfo.axis) }))
        : [];
      atras = { cuerpos: rearBodies, zonas: rearZones, eje: axisInfo.axis, cambios: field.cambios.map((change) => ({ ...change })) };
    }

    const elapsedMs = Math.max(0, (globalThis.performance?.now?.() ?? Date.now()) - started);
    const warnings = [];
    if (op.suavizado !== 'recto') warnings.push({ code: 'SMOOTHING_APPROXIMATION', text: 'El suavizado del campo de vista es una aproximación; la malla exportada conserva los contornos vectoriales.' });
    if (op.atras && !atras?.eje) warnings.push({ code: 'REAR_AXIS_MISSING', text: 'No se pudo determinar el eje de la cara posterior.' });
    return {
      supported: true,
      opciones: op, cuerpos: bodies, cambios: field.cambios, colorMarco: field.colorMarco, zonas: zones, atras,
      campo: field.campo, moldes: null, contorno: resolvedAccessories.contorno || ctx.outline.toPolygons(), accesorios: viewerAccessories, medidas: field.medidas,
      comprobaciones: warnings.map((warning) => ({ id: 'lamina', estado: 'aviso', code: warning.code, texto: warning.text })),
      avisos: warnings.map((warning) => warning.text).filter(Boolean), tiempos: { moldlab: elapsedMs },
      motor: { id: 'moldlab-core', version: ENGINE_VERSION, input: 'thermoform-printed-laminate', elapsedMs,
        metadata: { generatedRegions: project.regions.length, printMode: project.printMode, printZoneCount: zones.length, frameWidthMm: ctx.frameWidth, wallWidthMm: ctx.wallWidth, outsideBorderWidthMm: ctx.outsideBorderWidth ?? 0, grapaNotches: ctx.grapaNotches || null, accessoryPlacementEnvelopeMm: { mode: accessoryPlacement.mode, bedPlaneZ: accessoryPlacement.bedPlaneZ, contourTopZ: accessoryPlacement.contourTopZ }, imageExpander: { applied: ctx.expanderApplied, widthMm: ctx.expanderWidthMm, reason: ctx.expanderReason || null }, rearMode: op.atras || null } },
    };
  } finally { ctx.dispose(); }
}

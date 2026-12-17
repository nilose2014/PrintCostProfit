/**
 * MoldLab 2.63.0 — smart six-axis tooling review in the automatic raster-to-thermoform workflow.
 * Builds the raised printable part and both tooling halves from the same
 * analysed raster project, then exposes a preview in the existing Thermoform visor.
 * Flat images do not encode physical depth: relief remains an explicit user setting.
 */
import { buildRasterMouldSet } from './raster-mould.mjs?build=2.1.0';
import { buildColourModel } from '../geometry/build-colour-model.mjs?build=2.1.0';
import { estimateSolidEquivalentMaterial } from './material-estimator.mjs?build=2.1.0';
import { inspectRasterManufacturingQuality } from './raster-quality-report.mjs?build=2.1.0';
import { recommendAutomaticThermoformSettings } from './thermoform-planner.mjs?build=2.1.0';
import { inspectManufacturingIntegrity } from './manufacturing-integrity.mjs?build=2.1.0';
import { buildSmartToolingPlan } from '../analysis/smart-tooling-plan.mjs?build=2.1.0';
import { calculateVertexNormals } from '../geometry/mesh-normals.mjs?build=2.1.0';
import { inspectAutomaticPreviewParity } from './preview-integrity.mjs?build=2.1.0';
import { applyPhysicalPullAxisOrientation } from '../geometry/pull-axis-orientation.mjs?build=2.1.0';
import { inspectPhysicalManufacturingPreflight } from '../validation/physical-manufacturing-preflight.mjs?build=2.1.0';
import { appendRasterThermoformHardware } from './automatic-thermoform-hardware.mjs?build=2.1.0';
import { manifoldSolidToTriangleMesh, reflectTriangleMesh, triangleMeshVerticalBounds } from '../geometry/manifold-mesh.mjs?build=2.1.0';
import { transformSolidForPullAxis } from '../geometry/pull-axis-orientation.mjs?build=2.1.0';
import { buildThermoformPrintedSheet, cutThermoformStructuralSeats } from '../integration/thermoform-production-bridge.mjs?build=2.1.0';
import { resolveThermoformPerimeterHeightMm, resolveThermoformMeshTopHeightMm } from '../fabrication/laminate-border-geometry.mjs?build=2.1.0';
import { resolveThermoformToolingDimensions } from '../fabrication/thermoform-tooling-dimensions.mjs?build=2.1.0';
import { buildMouldSet } from '../geometry/build-mould-set.mjs?build=2.1.0';
import { buildProjectFromThermoform, buildThermoformAccessoryMeshes } from '../integration/thermoform-vector-bridge.mjs?build=2.1.0';
import { cutThermoformFrontGridHardwareSeats } from '../hardware/thermoform-grid-hardware-seat-cuts.mjs?build=2.1.0';
import { projectThermoformAccessoryFootprint, measureThermoformFemaleSurfaceRange } from '../hardware/thermoform-grid-seat-geometry.mjs?build=2.1.0';
import { describeSolid } from '../geometry/manifold-runtime.mjs?build=2.1.0';

function toViewerMesh(solid) {
  const source = solid.getMesh();
  const stride = Number(source.numProp ?? 3);
  const vert = new Float32Array((source.vertProperties.length / stride) * 3);
  for (let i = 0, j = 0; i < source.vertProperties.length; i += stride, j += 3) {
    vert[j] = source.vertProperties[i];
    vert[j + 1] = source.vertProperties[i + 1];
    vert[j + 2] = source.vertProperties[i + 2];
  }
  const tri = new Uint32Array(source.triVerts);
  const norm = calculateVertexNormals(vert, tri);
  return { vert, tri, norm };
}

function viewerPalette(bodies) {
  const byColor = new Map();
  for (const body of bodies) {
    const color = String(body.color ?? '#999999').toLowerCase();
    if (!byColor.has(color)) byColor.set(color, { color, nombre: body.name ?? color });
  }
  return [...byColor.values()];
}

function buildMirroredRearFormedModel(runtime, formedModel, hardware) {
  if (!hardware?.rearHardware?.length && !hardware?.rearHinges?.length) return null;
  const axis = hardware.rearAxis;
  if (!Array.isArray(axis?.p) || !Array.isArray(axis?.t)) {
    throw new Error('El conector roscado requiere un eje de espejo válido para generar la cara posterior.');
  }
  const bodies = [];
  const owned = [];
  try {
    // Mirror the front laminate and attached artwork, omitting the front neck and
    // front hinge knuckles because their native rear partners are added below.
    for (const body of formedModel.bodies) {
      if (body.accessoryRole === 'neck-front' || body.accessoryRole === 'hinge') continue;
      const reflected = reflectTriangleMesh(manifoldSolidToTriangleMesh(body.solid), axis);
      const solid = runtime.Manifold.ofMesh({ numProp: 3, vertProperties: reflected.vert, triVerts: reflected.tri });
      const status = solid.status?.();
      if (status && status !== 'NoError' || solid.isEmpty?.() || !(solid.volume() > 0)) {
        solid.delete?.();
        throw new Error(`No se pudo reconstruir el sólido posterior reflejado de «${body.name || body.id}».`);
      }
      owned.push(solid);
      bodies.push({ ...body, id: `rear-${body.id}`, name: `${body.name || body.id} · posterior`, solid, side: 'rear' });
    }
    // The rear hinge is already reflected by the hardware adapter. Keep its
    // attached knuckle as an independent material body on the rear sheet; the
    // removable pin and coupler remain separate printable parts.
    for (const hinge of hardware.rearHinges || []) {
      owned.push(hinge.solid);
      bodies.push({ ...hinge, id: `rear-${hinge.id}`, name: hinge.name, side: 'rear' });
    }

    // The legacy two-face workflow fuses the rear threaded half into the rear
    // frame body of the frame colour. Merge that body with same-colour raster
    // regions and carve the neck out of differently-coloured regions so no
    // overlapping shells remain in the exported rear plate.
    if (hardware.rearHardware.length) {
      const rearFrame = bodies.find((body) => body.id === 'rear-base');
      if (!rearFrame) throw new Error('No se encontró el contorno posterior para unir la media rosca trasera.');
      const neckItems = [...hardware.rearHardware];
      if (neckItems.some((item) => item.accessoryRole !== 'neck-rear')) {
        const unsupported = neckItems.find((item) => item.accessoryRole !== 'neck-rear');
        throw new Error(`Herraje posterior no compatible con la unión al marco: ${unsupported.accessoryRole || unsupported.id}.`);
      }
      const absorbedBodies = bodies.filter((body) => body !== rearFrame && body.hardware !== true
        && String(body.color ?? '').toLowerCase() === String(rearFrame.color ?? '').toLowerCase());
      const neckUnion = runtime.Manifold.union(neckItems.map((item) => item.solid));
      const frameInputs = [rearFrame.solid, ...absorbedBodies.map((body) => body.solid), ...neckItems.map((item) => item.solid)];
      let mergedFrame = null;
      const carvedBodies = [];
      const intersections = [];
      try {
        mergedFrame = runtime.Manifold.union(frameInputs);
        const mergedStatus = mergedFrame.status?.();
        if ((mergedStatus && mergedStatus !== 'NoError') || mergedFrame.isEmpty?.() || !(mergedFrame.volume() > 0)) {
          throw new Error(`No se pudo fusionar el conector roscado posterior con el marco de la pieza${mergedStatus ? ` (${mergedStatus})` : ''}.`);
        }
        const mergedSet = new Set([rearFrame, ...absorbedBodies]);
        for (const body of bodies) {
          if (mergedSet.has(body) || body.hardware === true) continue;
          const overlap = body.solid.intersect(neckUnion);
          intersections.push(overlap);
          if (!(overlap.volume() > 1e-5)) continue;
          const difference = body.solid.subtract(neckUnion);
          const differenceStatus = difference.status?.();
          if ((differenceStatus && differenceStatus !== 'NoError') || (!(difference.volume() > 1e-7) && !difference.isEmpty?.())) {
            difference.delete?.();
            throw new Error(`No se pudo retirar la zona ocupada por el cuello posterior de «${body.name || body.id}».`);
          }
          carvedBodies.push({ body, solid: difference, remove: Boolean(difference.isEmpty?.() || !(difference.volume() > 1e-7)) });
        }

        const originalFrame = rearFrame.solid;
        const frameOwnedIndex = owned.indexOf(originalFrame);
        if (frameOwnedIndex >= 0) owned[frameOwnedIndex] = mergedFrame;
        else owned.push(mergedFrame);
        rearFrame.solid = mergedFrame;
        rearFrame.integratedHardware = neckItems.map((item) => ({
          id: item.id, name: item.name, accessoryRole: item.accessoryRole, accessoryType: item.accessoryType,
          originalVolumeMm3: item.solid.volume(), frameVolumeBeforeMm3: originalFrame.volume(),
        }));
        rearFrame.absorbedBodyIds = absorbedBodies.map((body) => body.id);
        rearFrame.carvedBodyIds = carvedBodies.map(({ body }) => body.id);
        originalFrame.delete?.();

        for (const body of absorbedBodies) {
          const ownedIndex = owned.indexOf(body.solid);
          if (ownedIndex >= 0) owned.splice(ownedIndex, 1);
          body.solid.delete?.();
          // The source body is now physically part of rear-base. Remove the
          // stale record as well as its WASM solid before building the summary.
          const bodyIndex = bodies.indexOf(body);
          if (bodyIndex >= 0) bodies.splice(bodyIndex, 1);
        }
        for (const update of carvedBodies) {
          const previous = update.body.solid;
          const ownedIndex = owned.indexOf(previous);
          if (update.remove) {
            if (ownedIndex >= 0) owned.splice(ownedIndex, 1);
            previous.delete?.();
            update.solid.delete?.();
            bodies.splice(bodies.indexOf(update.body), 1);
          } else {
            if (ownedIndex >= 0) owned[ownedIndex] = update.solid;
            else owned.push(update.solid);
            update.body.solid = update.solid;
            previous.delete?.();
          }
        }
        for (const item of neckItems) item.solid.delete?.();
        hardware.rearHardware.length = 0;
      } catch (error) {
        if (mergedFrame && !bodies.some((body) => body.solid === mergedFrame)) mergedFrame.delete?.();
        for (const update of carvedBodies) if (!bodies.some((body) => body.solid === update.solid)) update.solid.delete?.();
        throw error;
      } finally {
        neckUnion.delete?.();
        for (const intersection of intersections) intersection.delete?.();
      }
    }
    if (!bodies.length) throw new Error('La cara posterior no contiene cuerpos imprimibles.');
    const summary = bodies.map(({ id, name, color, channel, heightMm, solid, hardware: isHardware, accessoryRole, accessoryType, integratedHardware }) => ({
      id, name, color, channel, ...(heightMm === undefined ? {} : { heightMm }),
      triangles: solid.numTri(), volumeMm3: solid.volume(), ...(isHardware ? { hardware: true, accessoryRole, accessoryType } : {}),
      ...(integratedHardware?.length ? { integratedHardware } : {}), ...(bodies.find((body) => body.id === id)?.absorbedBodyIds?.length ? { absorbedBodyIds: bodies.find((body) => body.id === id).absorbedBodyIds } : {}), ...(bodies.find((body) => body.id === id)?.carvedBodyIds?.length ? { carvedBodyIds: bodies.find((body) => body.id === id).carvedBodyIds } : {}),
    }));
    // Rear neck solids have been consumed by the fused rear frame body;
    // reflected hinge knuckles are now owned by this rear model.
    hardware.rearHardware.length = 0;
    if (hardware.rearHinges) hardware.rearHinges.length = 0;
    return {
      bodies, summary,
      dispose() { for (let index = bodies.length - 1; index >= 0; index -= 1) { try { bodies[index].solid.delete(); } catch { /* idempotent cleanup */ } } },
    };
    return result;
  } catch (error) {
    for (const solid of owned) { try { solid.delete(); } catch { /* best effort cleanup */ } }
    throw error;
  }
}

function orientAdditionalFormedModel(model, orientation) {
  if (!model?.bodies?.length) return null;
  const original = model.bodies.map((body) => body.solid);
  const transformed = [];
  try {
    for (const solid of original) transformed.push(transformSolidForPullAxis(solid, orientation, {
      zOffsetMm: orientation.formedGroupZOffsetMm,
    }));
    model.bodies.forEach((body, index) => { body.solid = transformed[index]; });
    model.summary = model.bodies.map(({ id, name, color, channel, heightMm, solid, hardware, accessoryRole, accessoryType }) => ({
      id, name, color, channel, ...(heightMm === undefined ? {} : { heightMm }),
      triangles: solid.numTri(), volumeMm3: solid.volume(), ...(hardware ? { hardware: true, accessoryRole, accessoryType } : {}),
    }));
    const baseDispose = model.dispose.bind(model);
    let disposed = false;
    model.dispose = () => {
      if (disposed) return;
      disposed = true;
      for (const solid of transformed) { try { solid.delete(); } catch { /* best effort */ } }
      model.bodies.forEach((body, index) => { body.solid = original[index]; });
      baseDispose();
    };
    return { orientationApplied: true };
  } catch (error) {
    for (const solid of transformed) { try { solid.delete(); } catch { /* best effort */ } }
    throw error;
  }
}

function previewPiecesForModel(model, paletteIndex) {
  return model.bodies.map((body) => ({
    malla: toViewerMesh(body.solid),
    color: paletteIndex.get(String(body.color ?? '#999999').toLowerCase()) ?? 0,
    solido: true, nombre: body.name, id: body.id, canal: body.channel,
    ...(body.hardware === true ? { herraje: true, accessoryRole: body.accessoryRole, accessoryType: body.accessoryType, accessoryIndex: body.accessoryIndex, side: body.side || 'front' } : {}),
    ...(body.integratedHardware?.length ? { integratedHardware: body.integratedHardware } : {}),
  }));
}

function signedRingArea(ring) {
  let area = 0;
  for (let index = 0; index < ring.length; index += 1) {
    const a = ring[index], b = ring[(index + 1) % ring.length];
    area += a[0] * b[1] - b[0] * a[1];
  }
  return area / 2;
}

function ringForThermoformEditor(ring, positive) {
  const mapped = ring.map(([x, y]) => [Number(x), -Number(y)]);
  if ((signedRingArea(mapped) > 0) !== positive) mapped.reverse();
  return mapped;
}

/** Adapt the neutral raster project into the same native manufacturing contract
 * used by the former working thermoform kit, without importing its old engine. */
export function measureRasterProjectBounds(project) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  let pointCount = 0;
  for (const region of project?.regions ?? []) {
    const rings = [region?.contour, ...(Array.isArray(region?.holes) ? region.holes : [])];
    for (const ring of rings) {
      if (!Array.isArray(ring)) continue;
      for (const point of ring) {
        const x = Number(point?.[0]), y = Number(point?.[1]);
        if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
        minX = Math.min(minX, x); minY = Math.min(minY, y);
        maxX = Math.max(maxX, x); maxY = Math.max(maxY, y);
        pointCount += 1;
      }
    }
  }
  if (!pointCount) return null;
  return { minX, minY, maxX, maxY, width: maxX - minX, height: maxY - minY, pointCount };
}

function createRasterThermoformDesign(project, options = {}) {
  const bounds = measureRasterProjectBounds(project);
  const span = bounds ? Math.max(bounds.width, bounds.height) : 0;
  if (!(span > 0)) throw new Error('No se pudo calcular el tamaño real de la imagen para fabricar la matriz.');
  const requestedFrameWidth = Math.max(0, Math.min(30, Number(options.frameWidthMm ?? options.meshMarginMm ?? project.metadata?.automaticContourMm ?? 4) || 0));
  const thickness = Number(project.plate.thickness) || 1;
  const pinClearance = Math.max(0.05, Number(options.alignmentPinClearanceMm ?? options.clearanceMm ?? project.tooling?.clearance ?? 0.25));
  const toolingDimensions = resolveThermoformToolingDimensions({
    frameWidthMm: requestedFrameWidth,
    anchorWallWidthMm: options.anchorWallWidthMm ?? 0.85,
    wallMm: options.wallMm ?? project.tooling?.wall ?? 8,
    baseMm: options.baseMm ?? project.tooling?.base ?? 6,
    alignmentPins: options.alignmentPins !== false,
    alignmentPinMode: options.alignmentPins === false ? 'none' : 'separate',
    pinDiameterMm: options.pinDiameterMm ?? 4,
    pinClearanceMm: pinClearance,
    pinHeightMm: options.pinHeightMm ?? 6,
    fastenersEnabled: options.fastenersEnabled === true,
    screwBossDiameterMm: options.screwBossDiameterMm ?? 6,
    screwBossHeightMm: options.screwBossHeightMm ?? 5,
  });
  const frameWidth = toolingDimensions.frameWidthMm;
  const wallWidth = toolingDimensions.anchorWallWidthMm;
  const clearance = Math.max(0.05, Number(options.clearanceMm ?? project.tooling?.clearance ?? 0.25));
  const accessories = Array.isArray(options.accessories) ? options.accessories : [];
  const needsRear = accessories.some((item) => ['cuello', 'bisagra'].includes(item?.tipo));
  const regiones = project.regions.map((region) => ({
    // Preserve the raster region identity through the editor-shaped adapter;
    // manual names/colours/heights and later SQLite edits must remain attached
    // to the same source region after conversion into MoldLab Core.
    id: region.id,
    sourceRegionId: region.id,
    poligonos: [
      ringForThermoformEditor(region.contour, true),
      ...(region.holes || []).map((ring) => ringForThermoformEditor(ring, false)),
    ],
  }));
  const colores = project.regions.map((region) => ({
    color: region.color, nombre: region.name || region.id,
    formado: Number(region.height) || 0, impresion: project.source?.formMode === 'classic' ? Number(region.height) || 0 : 0, incluir: true,
    // Distinct raster regions retain their height but reuse the original
    // slicer channel through the editor's colour-group mapping.
    grupo: 'raster-channel', de: Number(region.channel) || 0,
    sentido: 'afuera',
  }));
  const perimeterHeight = resolveThermoformPerimeterHeightMm(thickness);
  const frameHeight = resolveThermoformMeshTopHeightMm({ opciones: { modo: 'altura' }, regiones, colores }, thickness);
  const wallHeight = resolveThermoformPerimeterHeightMm(thickness, options.anchorWallHeightMm ?? 3);
  return {
    nombre: project.name,
    sourceType: 'imagen', sourceEngine: 'moldlab-core',
    regiones, colores, dibujo: [],
    opciones: {
      formMode: project.source?.formMode || options.formMode || 'plane',
      modo: 'altura', apilado: project.printMode === 'monocolor' ? 'filamento' : 'multicolor',
      ancho: span, grosor: thickness, resolucion: Number(options.toolingResolutionMm) || 0.45,
      suavizado: 'recto', anchoSuavizado: 0,
      marco: { activo: true, color: 0, ancho: frameWidth, grosor: frameHeight },
      pared: { activa: true, ancho: wallWidth, alto: Math.max(perimeterHeight, wallHeight) },
      molde: {
        motor: 'rejilla', forma: 'silueta', margen: Math.max(0, Number(options.wallMm ?? project.tooling?.wall ?? 8)),
        base: toolingDimensions.baseMm,
        holgura: clearance, juego: clearance,
        pines: toolingDimensions.alignmentPinMode === 'none' ? 'ninguno' : 'sueltos',
        diametroPin: toolingDimensions.pinDiameterMm,
        holguraPin: toolingDimensions.pinClearanceMm,
        altoPin: toolingDimensions.pinHeightMm,
        tornillos: options.fastenersEnabled === true,
        respiraderos: options.ventilationEnabled === true,
        diametroRespiradero: Number(options.ventDiameterMm) || 0.8,
        refuerzo: options.reinforcementEnabled === true,
      },
      accesorios: accessories,
      toolingDimensions,
      ...(needsRear ? { atras: 'espejo' } : {}),
    },
  };
}

function createProductionFormedModel(runtime, sheet, project) {
  const owned = [], bodies = [];
  const structuralRoles = new Set(['laminate-base', 'laminate-design-border', 'laminate-expander-band', 'laminate-frame', 'laminate-wall']);
  const structural = [];
  try {
    for (const body of sheet.cuerpos || []) {
      if (!String(body.accesorio || '').startsWith('laminate-') || !body.malla) continue;
      const solid = runtime.Manifold.ofMesh({ numProp: 3, vertProperties: body.malla.vert, triVerts: body.malla.tri });
      const status = solid.status?.();
      if ((status && status !== 'NoError') || solid.isEmpty?.() || !(solid.volume() > 0)) {
        solid.delete?.();
        throw new Error(`La geometría de lámina «${body.accesorio}» no forma un sólido válido${status ? ` (${status})` : ''}.`);
      }
      owned.push(solid);
      if (structuralRoles.has(body.accesorio)) { structural.push({ body, solid }); continue; }
      const sourceRegion = project.regions.find((region) => region.id === body.regionId)
        || project.regions.find((region) => region.sourceColorIndex === body.sourceColorIndex);
      bodies.push({
        id: body.regionId || sourceRegion?.id || `region-${bodies.length + 1}`,
        name: body.regionName || sourceRegion?.name || `Región ${bodies.length + 1}`,
        color: sourceRegion?.color || project.baseColor,
        channel: Number.isInteger(body.channel) ? body.channel : Number(sourceRegion?.channel) || 0,
        heightMm: Number(body.heightMm ?? sourceRegion?.height) || 0,
        solid,
      });
    }
    if (!structural.length) throw new Error('La lámina nativa no generó el marco y el borde exterior de apoyo.');
    const frameSolid = structural.length === 1 ? structural[0].solid : runtime.Manifold.union(structural.map((item) => item.solid));
    if (!structural.some((item) => item.solid === frameSolid)) owned.push(frameSolid);
    for (const item of structural) {
      if (item.solid !== frameSolid) { item.solid.delete?.(); const index = owned.indexOf(item.solid); if (index >= 0) owned.splice(index, 1); }
    }
    bodies.unshift({ id: 'base', name: 'Marco y borde de anclaje', color: project.regions[0]?.color || '#d9dfe5', channel: 0, solid: frameSolid });
    const summary = bodies.map(({ id, name, color, channel, heightMm, solid }) => ({
      id, name, color, channel, ...(heightMm === undefined ? {} : { heightMm }),
      triangles: solid.numTri(), volumeMm3: solid.volume(),
    }));
    return {
      bodies, summary,
      dispose() { for (let index = bodies.length - 1; index >= 0; index -= 1) { try { bodies[index].solid.delete(); } catch { /* idempotent cleanup */ } } },
    };
  } catch (error) {
    for (const solid of owned) { try { solid.delete(); } catch { /* best effort cleanup */ } }
    throw error;
  }
}

function reflectAccessoryMeshToFemale(mesh, baseThicknessMm, maxReliefMm) {
  const vert = new Float32Array(mesh.vert);
  for (let index = 2; index < vert.length; index += 3) {
    vert[index] = Number((baseThicknessMm + maxReliefMm - vert[index]).toFixed(6));
  }
  let norm = mesh.norm;
  if (norm instanceof Float32Array && norm.length === vert.length) {
    norm = new Float32Array(norm);
    for (let index = 2; index < norm.length; index += 3) norm[index] = -norm[index];
  }
  return { ...mesh, vert, ...(norm ? { norm } : {}) };
}

function installNativeProductionTooling(runtime, mould, design, sheet) {
  // Use the same Boolean cross-section tooling builder as the established
  // vector Thermoform route. The sampled height-field builder creates shallow
  // closed shells; it is retained for preview sampling only, not final moulds.
  const production = mould.project?.metadata?.nativeThermoformProduction || {};
  const frameWidth = Math.max(0, Number(production.frameWidthMm) || 0);
  const wallWidth = Math.max(0, Number(production.wallWidthMm) || 0);
  const sourceWidth = Number(production.sourcePlateWidthMm);
  const sourceDepth = Number(production.sourcePlateDepthMm);
  const toolingProject = {
    ...mould.project,
    plate: {
      ...mould.project.plate,
      // buildProjectFromThermoform stores the artwork envelope; the automatic
      // laminate adapter expands its public plate for the frame and anchor
      // wall. Restore the artwork envelope for the tooling builder so the
      // silhouette offset is the only mould-wall expansion.
      width: Number.isFinite(sourceWidth) && sourceWidth > 0
        ? sourceWidth
        : Math.max(10, mould.project.plate.width - 2 * (frameWidth + wallWidth)),
      depth: Number.isFinite(sourceDepth) && sourceDepth > 0
        ? sourceDepth
        : Math.max(10, mould.project.plate.depth - 2 * (frameWidth + wallWidth)),
    },
  };
  const tooling = buildMouldSet(runtime, toolingProject, toolingProject.tooling || {});
  const transient = [];
  const keep = (value) => { if (value) transient.push(value); return value; };
  let finalFemale = tooling.female.solid;
  let finalFemaleOwned = false;
  let accessoryMeshes = [];
  let hardwareSeats = { seats: [], reviewed: [] };
  let structuralSeats = { seats: [], reviewed: [] };
  try {
    const field = sheet?.campo;
    if (field?.H instanceof Float32Array && field?.T instanceof Float32Array) {
      const baseThicknessMm = Math.max(0, Number(toolingProject.tooling?.base) || 0);
      const maxReliefMm = Math.max(0, ...toolingProject.regions.map((region) => Number(region.height) || 0));
      const sheetThicknessMm = Math.max(0.4, Number(toolingProject.plate.thickness) || 1);
      const femaleSurface = new Float32Array(field.H.length);
      for (let index = 0; index < femaleSurface.length; index += 1) {
        const sourceSurface = Number(field.H[index]) + Math.max(0, Number(field.T[index]) - sheetThicknessMm);
        femaleSurface[index] = baseThicknessMm + maxReliefMm - sourceSurface;
      }
      accessoryMeshes = buildThermoformAccessoryMeshes(runtime, design, null, toolingProject, field);
      const femaleAccessories = accessoryMeshes.map((item) => {
        // The negative cavity is the vertical inverse of the positive sheet.
        // Keep the underside neck foot in source coordinates: that foot sits
        // under the sheet and must not be recessed into the female tool.
        if (item.role === 'neck-foot') return item;
        let malla = reflectAccessoryMeshToFemale(item.malla, baseThicknessMm, maxReliefMm);
        const footprint = projectThermoformAccessoryFootprint(runtime, malla, Number(toolingProject.tooling?.clearance) || 0, { keep });
        const faceRange = footprint
          ? measureThermoformFemaleSurfaceRange(footprint.section, field, femaleSurface)
          : null;
        const accessoryBounds = triangleMeshVerticalBounds(malla);
        if (faceRange && Number.isFinite(accessoryBounds.maxZ)) {
          // Some compact fittings (notably the lip clip) sit below the local
          // contact face after the positive-to-negative Z reflection. Lift only
          // their seat reference to the measured local face; never move XY or
          // alter the printable accessory mesh exported as loose hardware.
          const requiredTop = faceRange.min + 0.35;
          const currentTop = accessoryBounds.maxZ + (Number(toolingProject.tooling?.clearance) || 0) + 0.08;
          const lift = Math.max(0, requiredTop - currentTop);
          if (lift > 1e-4) {
            const vert = new Float32Array(malla.vert);
            for (let index = 2; index < vert.length; index += 3) vert[index] = Number((vert[index] + lift).toFixed(6));
            malla = { ...malla, vert };
          }
        }
        return { ...item, malla };
      });
      hardwareSeats = cutThermoformFrontGridHardwareSeats(runtime, {
        female: finalFemale,
        femaleSurface,
        clearance: Number(toolingProject.tooling?.clearance) || 0,
        accessories: femaleAccessories,
        field,
        keep,
      });
      finalFemale = hardwareSeats.female;
      finalFemaleOwned = finalFemale !== tooling.female.solid;
      const structural = cutThermoformStructuralSeats(runtime, design, finalFemale, femaleSurface,
        Number(toolingProject.tooling?.clearance) || 0, { keep }, field);
      if (structural.female !== finalFemale) finalFemaleOwned = true;
      finalFemale = structural.female;
      structuralSeats = structural;
    }

    const originalDispose = tooling.dispose.bind(tooling);
    let toolingDisposed = false;
    tooling.dispose = () => {
      if (toolingDisposed) return;
      toolingDisposed = true;
      for (let index = transient.length - 1; index >= 0; index -= 1) {
        const value = transient[index];
        if (value === finalFemale || value === tooling.female.solid) continue;
        try { value.delete?.(); } catch { /* best-effort cleanup */ }
      }
      if (finalFemaleOwned && finalFemale !== tooling.female.solid) {
        try { finalFemale.delete?.(); } catch { /* best-effort cleanup */ }
      }
      originalDispose();
    };
    tooling.female.solid = finalFemale;
    tooling.female.summary = describeSolid(finalFemale);

    const baseDispose = mould.dispose.bind(mould);
    let disposed = false;
    mould.dispose = () => {
      if (disposed) return;
      disposed = true;
      try { tooling.dispose(); } finally { baseDispose(); }
    };
    mould.male = tooling.male;
    mould.female = tooling.female;
    mould.maleFrame = tooling.maleFrame;
    mould.multicolorComponents = tooling.multicolorComponents;
    mould.loosePinsSolid = tooling.loosePinsSolid;
    mould.metadata = {
      ...(tooling.metadata || {}),
      toolingRoute: 'moldlab-native-manifold-boolean-tooling',
      geometryFamily: 'silhouette-offset-positive-former-open-negative-cavity',
      artworkEnvelopeMm: { width: toolingProject.plate.width, depth: toolingProject.plate.depth },
      productionExpansionMm: { frame: frameWidth, anchorWall: wallWidth },
      hardwareSeats: hardwareSeats.seats,
      hardwareSeatReview: hardwareSeats.reviewed,
      structuralSeats: structuralSeats.seats,
      structuralSeatReview: structuralSeats.reviewed,
      cloneGeometryContract: {
        positiveFormer: true,
        negativeOpenCavity: true,
        independentColourComponents: tooling.multicolorComponents.length,
        cavityDepthMm: tooling.metadata?.cavityDepthMm ?? null,
      },
    };
    mould.nativeTooling = {
      supported: true,
      route: 'moldlab-native-manifold-boolean-tooling',
      moldes: { metadata: mould.metadata },
    };
    return mould.nativeTooling;
  } catch (error) {
    // buildMouldSet owns its own solids until the ownership wrapper is installed.
    for (let index = transient.length - 1; index >= 0; index -= 1) {
      const value = transient[index];
      if (value === finalFemale || value === tooling.female.solid) continue;
      try { value.delete?.(); } catch { /* best-effort cleanup */ }
    }
    if (finalFemaleOwned && finalFemale !== tooling.female.solid) {
      try { finalFemale.delete?.(); } catch { /* best-effort cleanup */ }
    }
    tooling.dispose();
    throw error;
  }
}

/**
 * @returns A complete automatic workflow containing moulds, a raised formed-part
 * model, visor-compatible preview meshes and a single dispose() owner.
 */
export function buildAutomaticThermoformFromRaster(runtime, analysis, options = {}) {
  const mould = buildRasterMouldSet(runtime, analysis, { ...options, skipGenericTooling: true, deferReleaseAnalysis: options.deferReleaseAnalysis !== false });
  let formedModel = null;
  let rearFormedModel = null;
  let orientationOwnership = null;
  let nativeSheet = null;
  let nativeDesign = null;
  let hardware = { count: 0, parts: [], types: [], looseHardware: [], rearHardware: [], rearHinges: [], rearAxis: null };
  const toolingDeferred = options.deferTooling === true;
  try {
    nativeDesign = createRasterThermoformDesign(mould.project, options);
    const converted = buildProjectFromThermoform(nativeDesign);
    // The native production bridge builds the same laminate frame/wall,
    // hardware seats and positive/negative mould surfaces used by MoldLab's
    // vector Thermoform workflow. Keep the raster source palette/region map.
    options.onProgress?.('building-sheet');
    nativeSheet = buildThermoformPrintedSheet(runtime, nativeDesign);
    if (!nativeSheet.supported) throw new Error(`No se pudo fabricar la lámina nativa: ${nativeSheet.reason || 'geometría no compatible'}.`);
    const sourcePlateWidthMm = Number(converted.project.plate.width);
    const sourcePlateDepthMm = Number(converted.project.plate.depth);
    const frameWidth = Number(nativeDesign.opciones.marco.ancho) || 0;
    const wallWidth = Number(nativeDesign.opciones.pared.ancho) || 0;
    converted.project.plate.width = Number((converted.project.plate.width + 2 * (frameWidth + wallWidth)).toFixed(4));
    converted.project.plate.depth = Number((converted.project.plate.depth + 2 * (frameWidth + wallWidth)).toFixed(4));
    converted.project.metadata = { ...(converted.project.metadata || {}), automaticContourMm: frameWidth + wallWidth,
      nativeThermoformProduction: { engine: 'moldlab-core', frameWidthMm: frameWidth, wallWidthMm: wallWidth, wallHeightMm: nativeDesign.opciones.pared.alto,
        sourcePlateWidthMm, sourcePlateDepthMm } };
    mould.project = converted.project;
    formedModel = createProductionFormedModel(runtime, nativeSheet, converted.project);
    if (!toolingDeferred) {
      options.onProgress?.('building-moulds');
      installNativeProductionTooling(runtime, mould, nativeDesign, nativeSheet);
      // When the caller explicitly requests the full release review (e.g. after
      // choosing an extraction axis), analyse the real native positive tool now
      // that it exists. Never ask the skipped generic raster mould for its solid.
      if (options.deferReleaseAnalysis === false) mould.analyzeRelease?.();
    }
    options.onProgress?.('building-hardware');
    const sheetAccessoryEnvelope = nativeSheet.motor?.metadata?.accessoryPlacementEnvelopeMm;
    const hingePlacement = sheetAccessoryEnvelope ? {
      ...sheetAccessoryEnvelope,
      mode: sheetAccessoryEnvelope.mode || 'printed-sheet',
      contourHeightMm: Math.max(0, Number(sheetAccessoryEnvelope.contourTopZ ?? 0) - Number(sheetAccessoryEnvelope.bedPlaneZ ?? 0)),
    } : {};
    hardware = appendRasterThermoformHardware(
      runtime, mould.project, formedModel, options.accessories, nativeDesign, hingePlacement,
    );
    if (!toolingDeferred) {
      options.onProgress?.('building-rear');
      rearFormedModel = buildMirroredRearFormedModel(runtime, formedModel, hardware);
    }
    const palette = viewerPalette([...formedModel.bodies, ...(rearFormedModel?.bodies ?? [])]);
    const materialProfile = String(options.materialProfile ?? 'PLA').toUpperCase();
    const materialDensity = Number(options.densityGcm3) || 1.24;
    const filamentDiameter = Number(options.filamentDiameterMm) || 1.75;
    const materialEstimate = estimateSolidEquivalentMaterial({ summary: [
      ...formedModel.summary,
      ...(rearFormedModel?.summary ?? []),
      ...hardware.looseHardware.map((item) => ({ id: item.id, name: item.name, color: item.color, channel: item.channel, volumeMm3: item.solid.volume() })),
    ] }, { densityGcm3: materialDensity, filamentDiameterMm: filamentDiameter });
    const qualityReport = inspectRasterManufacturingQuality(analysis, mould.project, {
      mmPerPixel: mould.scaling.mmPerPixel,
      nozzleWidthMm: options.nozzleWidthMm ?? 0.4,
      maxColorChannels: options.maxColorChannels ?? 4,
    });
    const automaticPlan = recommendAutomaticThermoformSettings(analysis, options);
    const manufacturingIntegrity = inspectManufacturingIntegrity(mould.project, {
      nozzleWidthMm: options.nozzleWidthMm ?? 0.4,
      minimumWallMm: options.minimumWallMm,
      minimumReliefMm: options.minimumReliefMm,
      releaseAnalysis: mould.releaseAnalysis,
    });
    const smartToolingPlan = buildSmartToolingPlan(mould.releaseAnalysis, { selectedAxis: options.pullDirection ?? 'auto' });
    if (mould.releaseAnalysisState === 'deferred' && options.pullDirection && options.pullDirection !== 'auto') {
      smartToolingPlan.selectedAxis = options.pullDirection;
      smartToolingPlan.note = 'The selected pull axis is saved; the six-axis comparison is deferred until release analysis is requested.';
    }
    const requestedAxis = options.pullDirection;
    // The automatic workflow must always leave the tooling in a real print
    // orientation. If the six-axis recommendation is deferred/unavailable,
    // use the established +Z build direction instead of exporting un-oriented
    // geometry that the physical preflight correctly blocks.
    const physicalAxis = requestedAxis && requestedAxis !== 'auto'
      ? requestedAxis
      : (smartToolingPlan.available ? smartToolingPlan.recommendedAxis : 'z+');
    if (!toolingDeferred && physicalAxis && ['x+', 'x-', 'y+', 'y-', 'z+', 'z-'].includes(physicalAxis)) {
      orientationOwnership = applyPhysicalPullAxisOrientation(mould, formedModel, physicalAxis);
      if (rearFormedModel) orientAdditionalFormedModel(rearFormedModel, orientationOwnership.orientation);
      mould.project.metadata = { ...(mould.project.metadata ?? {}), pullDirection: physicalAxis };
      smartToolingPlan.note = mould.releaseAnalysisState === 'deferred'
        ? 'The selected pull axis has been physically applied; the full six-axis comparison remains deferred.'
        : 'The selected pull axis was evaluated on the source geometry and physically applied by aligning it with +Z.';
    }
    if (!toolingDeferred) options.onProgress?.('validating');
    const physicalManufacturingPreflight = toolingDeferred ? null : inspectPhysicalManufacturingPreflight(runtime, {
      ...mould, formedModel, rearFormedModel, pullAxisOrientation: orientationOwnership?.orientation ?? null,
    }, { minimumOverhangAngleDeg: options.minimumOverhangAngleDeg ?? 45 });
    const paletteIndex = new Map(palette.map((entry, index) => [entry.color, index]));
    const frontFormedPieces = previewPiecesForModel(formedModel, paletteIndex);
    const rearFormedPieces = rearFormedModel ? previewPiecesForModel(rearFormedModel, paletteIndex) : [];
    // Parity is checked against the real formed laminate solids. Loose and
    // deferred rear fittings are separate preview objects and must still be
    // visible/selectable without being mistaken for laminate bodies.
    const previewMeasures = { ancho: mould.project.plate.width, fondo: mould.project.plate.depth, espesor: mould.project.plate.thickness };
    const parityPreview = {
      forma: { piezas: frontFormedPieces, medidas: previewMeasures },
      ...(rearFormedPieces.length ? { posterior: { piezas: rearFormedPieces, medidas: previewMeasures } } : {}),
      colores: palette,
    };
    const previewParity = inspectAutomaticPreviewParity({ formedModel, rearFormedModel, preview: parityPreview, project: mould.project });
    const frontLooseHardware = hardware.looseHardware.filter((body) => body.side !== 'rear');
    const rearAccessoryHardware = [
      ...(toolingDeferred ? hardware.rearHardware : []),
      ...(toolingDeferred ? hardware.rearHinges : []),
      ...hardware.looseHardware.filter((body) => body.side === 'rear'),
    ];
    const pieces = frontFormedPieces;
    const rearPieces = rearFormedPieces;
    const hardwareAccessories = {
      front: previewPiecesForModel({ bodies: frontLooseHardware }, paletteIndex),
      rear: previewPiecesForModel({ bodies: rearAccessoryHardware }, paletteIndex),
    };
    const preview = {
      forma: {
        schema: 'pcp-moldlab-automatic-formed-part-preview-1.0',
        unidades: 'mm', piezas: pieces,
        medidas: { ancho: mould.project.plate.width, fondo: mould.project.plate.depth, espesor: mould.project.plate.thickness },
        totalCuerpos: pieces.length,
      },
      ...(rearPieces.length ? { posterior: {
        schema: 'pcp-moldlab-automatic-rear-part-preview-1.0', unidades: 'mm', piezas: rearPieces,
        medidas: { ancho: mould.project.plate.width, fondo: mould.project.plate.depth, espesor: mould.project.plate.thickness },
        totalCuerpos: rearPieces.length,
      } } : {}),
      colores: palette,
      hardwareAccessories,
    };
    const blockingErrors = [...(mould.readiness?.errors ?? []), ...(qualityReport.errors ?? []), ...(manufacturingIntegrity.errors ?? []), ...(previewParity.errors ?? []), ...(physicalManufacturingPreflight?.errors ?? [])];
    const reviewWarnings = [...(mould.readiness?.warnings ?? []), ...(qualityReport.warnings ?? []), ...(manufacturingIntegrity.warnings ?? []), ...(physicalManufacturingPreflight?.warnings ?? [])];
    const workflow = {
      schema: 'pcp-moldlab-automatic-thermoform-1.0',
      engine: 'MoldLab',
      engineVersion: '2.63.0',
      hardware: { count: hardware.count, types: hardware.types, components: hardware.parts, looseCount: hardware.looseHardware.length, jointIntegrity: hardware.jointIntegrity ?? { required: false, ok: true }, placement: hardware.placement ?? { contour: [], anchors: [] } },
      // Warnings remain visible for review but do not masquerade as hard
      // geometry failures. Only blocking errors prevent a ready workflow.
      status: toolingDeferred ? 'preview-ready' : (blockingErrors.length ? 'review-required' : 'ready'),
      stages: {
        rasterAnalysis: 'complete',
        previewExportParity: previewParity.ok ? 'complete' : 'review-required',
        colourRegions: 'complete',
        formedPart: 'complete',
        positiveTool: toolingDeferred ? 'pending' : 'complete',
        negativeTool: toolingDeferred ? 'pending' : 'complete',
        exportPreparation: 'complete',
        manufacturingPlanning: 'complete',
        materialEstimation: 'complete',
        rasterQualityInspection: 'complete',
        manufacturingIntegrity: 'complete',
        topologyInspection: 'complete',
        physicalManufacturingPreflight: toolingDeferred ? 'pending' : (physicalManufacturingPreflight.ok ? 'complete' : 'review-required'),
        smartToolingComparison: smartToolingPlan.available ? 'complete' : 'review-required',
        toolReleaseReview: mould.releaseAnalysisState === 'deferred' ? 'deferred' : ((mould.releaseAnalysis?.error || mould.releaseAnalysis?.warnings?.length) ? 'review-required' : 'complete'),
        physicalPullAxis: toolingDeferred ? 'pending' : (orientationOwnership?.orientation?.applied ? 'complete' : 'not-applied'),
      },
      regionCount: mould.project.regions.length,
      bodyCount: formedModel.bodies.length + (rearFormedModel?.bodies.length ?? 0),
      rearFace: rearFormedModel
        ? { enabled: true, bodyCount: rearFormedModel.bodies.length, axis: hardware.rearAxis }
        : (toolingDeferred && (hardware.rearHardware.length || hardware.rearHinges.length)
          ? { enabled: true, pending: true, bodyCount: 0, axis: hardware.rearAxis }
          : { enabled: false, bodyCount: 0 }),
      reliefMode: mould.source?.heightMode ?? 'uniform',
      reliefHeightsMm: mould.project.regions.map((region) => ({ id: region.id, heightMm: region.height })),
      depthSource: 'configured-relief-height',
      materialProfile,
      notice: 'La profundidad no se deduce de la imagen plana; se utilizan las alturas de relieve configuradas.',
      reviewRequired: blockingErrors.length > 0 || reviewWarnings.length > 0,
      previewReady: true,
      toolingReady: !toolingDeferred,
      readyForExport: !toolingDeferred && blockingErrors.length === 0,
      reviewSummary: { blockingErrors: blockingErrors.length, warnings: reviewWarnings.length },
      previewExportParity: previewParity,
      manufacturingIntegritySummary: manufacturingIntegrity.summary,
      manufacturingIntegrityStatus: manufacturingIntegrity.ok ? 'passed' : 'blocked',
      physicalManufacturingPreflightStatus: physicalManufacturingPreflight?.status ?? 'pending',
      physicalManufacturingPreflightSummary: physicalManufacturingPreflight?.summary ?? null,
      topologySummary: manufacturingIntegrity.topology,
      toolReleaseSummary: manufacturingIntegrity.release,
      smartToolingPlanSummary: { available: smartToolingPlan.available, recommendedAxis: smartToolingPlan.recommendedAxis, selectedAxis: smartToolingPlan.selectedAxis, confidence: smartToolingPlan.confidence, candidateCount: smartToolingPlan.candidateCount ?? 0 },
    };
    let disposed = false;
    const ownershipState = { orientationOwnership, rearFormedModel, hardware, toolingCompleted: !toolingDeferred };
    const result = {
      ...mould,
      _mouldState: mould,
      _ownershipState: ownershipState,
      _deferredConstruction: toolingDeferred ? { nativeDesign, nativeSheet, hardware } : null,
      runtime,
      formedModel,
      // Preserve Core's canonical print-zone meshes and per-zone recipe for
      // the native slicer exporter. Rebuilding modifiers from raster regions
      // loses the separate solid border and the clone-compatible shell recipe.
      nativePrintZones: nativeSheet?.zonas ?? [],
      looseHardware: hardware.looseHardware,
      rearFormedModel,
      preview,
      previewParity,
      automaticWorkflow: workflow,
      materialEstimate,
      qualityReport,
      manufacturingIntegrity,
      physicalManufacturingPreflight,
      smartToolingPlan,
      pullAxisOrientation: orientationOwnership?.orientation ?? null,
      automaticPlan,
      dispose() {
        if (disposed) return;
        disposed = true;
        const ownedHardware = ownershipState.hardware ?? hardware;
        for (const item of ownedHardware.looseHardware ?? []) { try { item.solid.delete(); } catch { /* best effort cleanup */ } }
        if (ownershipState.orientationOwnership) ownershipState.orientationOwnership.dispose();
        else { try { formedModel?.dispose?.(); } finally { mould.dispose?.(); } }
        ownershipState.rearFormedModel?.dispose?.();
        for (const item of ownedHardware.rearHardware ?? []) { try { item.solid.delete(); } catch { /* best effort cleanup */ } }
        for (const item of ownedHardware.rearHinges ?? []) { try { item.solid.delete(); } catch { /* best effort cleanup */ } }
      },
    };
    return result;
  } catch (error) {
    for (const item of hardware?.looseHardware ?? []) { try { item.solid.delete(); } catch { /* best effort cleanup */ } }
    if (orientationOwnership) { try { orientationOwnership.dispose(); } catch { /* best effort */ } }
    else { try { formedModel?.dispose?.(); } catch { /* best effort */ } try { mould.dispose?.(); } catch { /* best effort */ } }
    try { rearFormedModel?.dispose?.(); } catch { /* best effort */ }
    for (const item of hardware?.rearHardware ?? []) { try { item.solid.delete(); } catch { /* best effort cleanup */ } }
    for (const item of hardware?.rearHinges ?? []) { try { item.solid.delete(); } catch { /* best effort cleanup */ } }
    throw error;
  }
}

/**
 * Refresh only the fitting solids while the deferred preview is open.
 * The raster segmentation, native sheet, height field and formed colour bodies
 * are retained; only accessory meshes, their preview buffers and the accessory
 * contract used by the final tooling are rebuilt.
 */
export function refreshAutomaticThermoformHardwarePreview(result, accessories = []) {
  const construction = result?._deferredConstruction;
  if (!construction || result?._ownershipState?.toolingCompleted || result?.rearFormedModel) {
    const error = new Error('La vista previa ya no conserva una construcción diferida; hay que reconstruir la pieza completa.');
    error.code = 'MOLDLAB_HARDWARE_REFRESH_REQUIRES_FULL_PREVIEW';
    throw error;
  }
  const formedModel = result.formedModel;
  const mould = result._mouldState;
  if (!formedModel?.bodies || !formedModel?.summary || !mould?.project || !construction.nativeDesign || !construction.nativeSheet?.campo) {
    throw new Error('La vista previa no conserva los datos necesarios para actualizar los herrajes.');
  }

  const configured = Array.isArray(accessories) ? structuredClone(accessories) : [];
  const retainedBodies = formedModel.bodies.filter((body) => body.hardware !== true);
  const retainedSummary = formedModel.summary.filter((body) => body.hardware !== true);
  const stagedModel = { bodies: [...retainedBodies], summary: [...retainedSummary] };
  const updatedDesign = {
    ...construction.nativeDesign,
    opciones: { ...(construction.nativeDesign.opciones || {}), accesorios: configured },
  };
  if (configured.some((item) => ['cuello', 'bisagra'].includes(item?.tipo))) updatedDesign.opciones.atras = 'espejo';
  else delete updatedDesign.opciones.atras;

  let nextHardware = null;
  try {
    const sheetAccessoryEnvelope = construction.nativeSheet.motor?.metadata?.accessoryPlacementEnvelopeMm;
    const hingePlacement = sheetAccessoryEnvelope ? {
      ...sheetAccessoryEnvelope,
      mode: sheetAccessoryEnvelope.mode || 'printed-sheet',
      contourHeightMm: Math.max(0, Number(sheetAccessoryEnvelope.contourTopZ ?? 0) - Number(sheetAccessoryEnvelope.bedPlaneZ ?? 0)),
    } : {};
    nextHardware = appendRasterThermoformHardware(
      result.runtime, mould.project, stagedModel, configured, updatedDesign, hingePlacement,
    );
    stagedModel.summary.splice(0, stagedModel.summary.length, ...stagedModel.bodies.map(({ id, name, color, channel, heightMm, solid, hardware, accessoryRole, accessoryType, side }) => ({
      id, name, color, channel, ...(heightMm === undefined ? {} : { heightMm }),
      triangles: solid.numTri(), volumeMm3: solid.volume(),
      ...(hardware ? { hardware: true, accessoryRole, accessoryType, ...(side ? { side } : {}) } : {}),
    })));

    // Preserve the already transferred base-part preview buffers. Accessory edits
    // must not triangulate every colour body again or copy megabytes of unchanged
    // vertices back from the worker on each placement.
    const palette = [...(result.preview?.colores ?? [])];
    const paletteColors = new Set(palette.map((entry) => String(entry.color).toLowerCase()));
    for (const body of stagedModel.bodies) {
      const color = String(body.color ?? '#999999').toLowerCase();
      if (!paletteColors.has(color)) { paletteColors.add(color); palette.push({ color, nombre: body.name ?? color }); }
    }
    const paletteIndex = new Map(palette.map((entry, index) => [String(entry.color).toLowerCase(), index]));
    const basePieces = (result.preview?.forma?.piezas ?? []).filter((piece) => piece.herraje !== true);
    const baseRearPieces = (result.preview?.posterior?.piezas ?? []).filter((piece) => piece.herraje !== true);
    const hardwareBodies = stagedModel.bodies.filter((body) => body.hardware === true);
    const frontLooseHardware = (nextHardware.looseHardware ?? []).filter((body) => body.side !== 'rear');
    const rearHardwareRecords = [
      ...(nextHardware.rearHardware ?? []),
      ...(nextHardware.rearHinges ?? []),
      ...(nextHardware.looseHardware ?? []).filter((body) => body.side === 'rear'),
    ];
    const attachedHardwarePieces = previewPiecesForModel({ bodies: hardwareBodies }, paletteIndex);
    const frontLoosePieces = previewPiecesForModel({ bodies: frontLooseHardware }, paletteIndex);
    const rearHardwarePieces = previewPiecesForModel({ bodies: rearHardwareRecords }, paletteIndex);
    const piecesForParity = [...basePieces, ...attachedHardwarePieces];
    const parityPreview = {
      forma: { ...result.preview.forma, piezas: piecesForParity, totalCuerpos: piecesForParity.length },
      ...(baseRearPieces.length ? { posterior: { ...(result.preview.posterior ?? {}), piezas: baseRearPieces, totalCuerpos: baseRearPieces.length } } : {}),
      colores: palette,
    };
    const previewParity = inspectAutomaticPreviewParity({
      formedModel: stagedModel, rearFormedModel: null, preview: parityPreview, project: mould.project,
    });
    const pieces = piecesForParity;
    const rearPieces = baseRearPieces;
    const preview = {
      ...result.preview,
      forma: { ...result.preview.forma, piezas: pieces, totalCuerpos: pieces.length },
      ...(rearPieces.length ? { posterior: {
        ...(result.preview.posterior ?? {}),
        schema: 'pcp-moldlab-automatic-rear-part-preview-1.0', unidades: 'mm', piezas: rearPieces,
        medidas: result.preview.posterior?.medidas ?? result.preview.forma.medidas,
        totalCuerpos: rearPieces.length,
      } } : { posterior: undefined }),
      colores: palette,
      hardwareAccessories: { front: frontLoosePieces, rear: rearHardwarePieces },
    };
    const materialEstimate = estimateSolidEquivalentMaterial({ summary: [
      ...stagedModel.summary,
      ...(nextHardware.looseHardware ?? []).map((item) => ({
        id: item.id, name: item.name, color: item.color, channel: item.channel, volumeMm3: item.solid.volume(),
      })),
    ] }, {
      densityGcm3: Number(construction.nativeDesign.opciones?.densityGcm3) || 1.24,
      filamentDiameterMm: Number(construction.nativeDesign.opciones?.filamentDiameterMm) || 1.75,
    });
    const previousHardware = construction.hardware || {};
    const oldHardwareBodies = formedModel.bodies.filter((body) => body.hardware === true);
    const oldAccessorySolids = [
      ...oldHardwareBodies.map((body) => body.solid),
      ...(previousHardware.looseHardware ?? []).map((body) => body.solid),
      ...(previousHardware.rearHardware ?? []).map((body) => body.solid),
      ...(previousHardware.rearHinges ?? []).map((body) => body.solid),
    ];
    const keepSolids = new Set(stagedModel.bodies.map((body) => body.solid));
    for (const solid of new Set(oldAccessorySolids)) {
      if (solid && !keepSolids.has(solid)) { try { solid.delete(); } catch { /* best-effort WASM cleanup */ } }
    }

    // Commit the staged model only after every replacement mesh and summary
    // has been built successfully. The original formed solids remain untouched.
    formedModel.bodies.splice(0, formedModel.bodies.length, ...stagedModel.bodies);
    formedModel.summary.splice(0, formedModel.summary.length, ...stagedModel.summary);
    construction.nativeDesign = updatedDesign;
    construction.hardware = nextHardware;
    result._ownershipState.hardware = nextHardware;
    result.looseHardware = nextHardware.looseHardware;
    result.preview = preview;
    result.materialEstimate = materialEstimate;
    result.previewParity = previewParity;
    result._hardwarePreviewDelta = {
      pieces: attachedHardwarePieces,
      loosePieces: frontLoosePieces,
      rearPieces: rearHardwarePieces,
      colors: palette,
      previewParity,
    };

    const workflow = result.automaticWorkflow;
    workflow.hardware = {
      count: nextHardware.count,
      types: nextHardware.types,
      components: nextHardware.parts,
      looseCount: nextHardware.looseHardware.length,
      jointIntegrity: nextHardware.jointIntegrity ?? { required: false, ok: true },
      placement: nextHardware.placement,
    };
    const hasRear = nextHardware.rearHardware.length > 0 || nextHardware.rearHinges.length > 0;
    workflow.rearFace = hasRear
      ? { enabled: true, pending: true, bodyCount: 0, axis: nextHardware.rearAxis }
      : { enabled: false, bodyCount: 0 };
    workflow.bodyCount = formedModel.bodies.length;
    workflow.previewReady = true;
    workflow.toolingReady = false;
    workflow.readyForExport = false;
    workflow.previewExportParity = previewParity;
    workflow.status = 'preview-ready';
    workflow.reviewRequired = true;
    workflow.stages.positiveTool = 'pending';
    workflow.stages.negativeTool = 'pending';
    workflow.stages.physicalManufacturingPreflight = 'pending';
    workflow.stages.physicalPullAxis = 'pending';
    workflow.stages.exportPreparation = 'pending';
    return result;
  } catch (error) {
    // New solids are isolated in stagedModel/nextHardware until the commit.
    const oldSolids = new Set(formedModel.bodies.map((body) => body.solid));
    for (const body of stagedModel.bodies) {
      if (!oldSolids.has(body.solid)) { try { body.solid.delete(); } catch { /* best-effort */ } }
    }
    for (const item of [
      ...(nextHardware?.looseHardware ?? []), ...(nextHardware?.rearHardware ?? []), ...(nextHardware?.rearHinges ?? []),
    ]) {
      if (!oldSolids.has(item.solid)) { try { item.solid.delete(); } catch { /* best-effort */ } }
    }
    throw error;
  }
}

/** Complete the expensive tooling and final validation after the user accepts the preview.
 * The positive sheet and front hardware remain alive in the worker; the two moulds,
 * rear face, physical orientation and final preflight are built only at this stage.
 */
export function completeAutomaticThermoformTooling(result, options = {}) {
  const construction = result?._deferredConstruction;
  if (!construction || result?._ownershipState?.toolingCompleted) return result;
  const mould = result._mouldState;
  if (!mould || !result.formedModel || !construction.nativeDesign || !construction.nativeSheet) {
    throw new Error('La vista previa no conserva los datos necesarios para terminar las matrices.');
  }

  if (!construction.toolingInstalled) {
    installNativeProductionTooling(result.runtime, mould, construction.nativeDesign, construction.nativeSheet);
    construction.toolingInstalled = true;
  }
  if (!construction.rearBuilt) {
    if (construction.hardware.rearHardware.length || construction.hardware.rearHinges.length) {
      options.onProgress?.('building-rear');
    }
    const rearFormedModel = buildMirroredRearFormedModel(result.runtime, result.formedModel, construction.hardware);
    result.rearFormedModel = rearFormedModel;
    result._ownershipState.rearFormedModel = rearFormedModel;
    construction.rearBuilt = true;
  }
  // Match the full-generation path: release review is only forced when an explicit
  // extraction axis was selected. Automatic mode keeps the established +Z default.
  if (mould.releaseAnalysisState === 'deferred' && options.pullDirection && options.pullDirection !== 'auto') {
    mould.analyzeRelease?.();
  }
  const smartToolingPlan = buildSmartToolingPlan(mould.releaseAnalysis, { selectedAxis: options.pullDirection ?? 'auto' });
  if (mould.releaseAnalysisState === 'deferred' && options.pullDirection && options.pullDirection !== 'auto') {
    smartToolingPlan.selectedAxis = options.pullDirection;
    smartToolingPlan.note = 'The selected pull axis is saved; the six-axis comparison is deferred until release analysis is requested.';
  }
  const requestedAxis = options.pullDirection;
  const physicalAxis = requestedAxis && requestedAxis !== 'auto'
    ? requestedAxis
    : (smartToolingPlan.available ? smartToolingPlan.recommendedAxis : 'z+');
  if (!['x+', 'x-', 'y+', 'y-', 'z+', 'z-'].includes(physicalAxis)) {
    throw new RangeError(`Unsupported physical pull axis: ${physicalAxis}`);
  }
  let orientationOwnership = result._ownershipState.orientationOwnership;
  if (!orientationOwnership) {
    orientationOwnership = applyPhysicalPullAxisOrientation(mould, result.formedModel, physicalAxis);
    result._ownershipState.orientationOwnership = orientationOwnership;
    if (result.rearFormedModel) orientAdditionalFormedModel(result.rearFormedModel, orientationOwnership.orientation);
  }
  mould.project.metadata = { ...(mould.project.metadata ?? {}), pullDirection: physicalAxis };
  smartToolingPlan.note = mould.releaseAnalysisState === 'deferred'
    ? 'The selected pull axis has been physically applied; the full six-axis comparison remains deferred.'
    : 'The selected pull axis was evaluated on the source geometry and physically applied by aligning it with +Z.';

  options.onProgress?.('validating');
  const physicalManufacturingPreflight = inspectPhysicalManufacturingPreflight(result.runtime, {
    ...mould,
    formedModel: result.formedModel,
    rearFormedModel: result.rearFormedModel,
    pullAxisOrientation: orientationOwnership.orientation,
  }, { minimumOverhangAngleDeg: options.minimumOverhangAngleDeg ?? 45 });
  const manufacturingIntegrity = inspectManufacturingIntegrity(mould.project, {
    nozzleWidthMm: options.nozzleWidthMm ?? 0.4,
    minimumWallMm: options.minimumWallMm,
    minimumReliefMm: options.minimumReliefMm,
    releaseAnalysis: mould.releaseAnalysis,
  });
  const palette = viewerPalette([...result.formedModel.bodies, ...(result.rearFormedModel?.bodies ?? [])]);
  const paletteIndex = new Map(palette.map((entry, index) => [entry.color, index]));
  const formedPieces = previewPiecesForModel(result.formedModel, paletteIndex);
  const rearFormedPieces = result.rearFormedModel ? previewPiecesForModel(result.rearFormedModel, paletteIndex) : [];
  const frontLooseHardware = (construction.hardware.looseHardware ?? []).filter((body) => body.side !== 'rear');
  const rearLooseHardware = (construction.hardware.looseHardware ?? []).filter((body) => body.side === 'rear');
  const hardwareAccessories = {
    front: previewPiecesForModel({ bodies: frontLooseHardware }, paletteIndex),
    rear: previewPiecesForModel({ bodies: rearLooseHardware }, paletteIndex),
  };
  const previewMeasures = { ancho: mould.project.plate.width, fondo: mould.project.plate.depth, espesor: mould.project.plate.thickness };
  // Export parity deliberately covers only printable formed solids. Removable
  // pins/couplers remain in a separate viewer-only collection and must not be
  // counted as laminate bodies by the 3MF parity validator.
  const parityPreview = {
    forma: { piezas: formedPieces, medidas: previewMeasures },
    ...(rearFormedPieces.length ? { posterior: { piezas: rearFormedPieces, medidas: previewMeasures } } : {}),
    colores: palette,
  };
  const previewParity = inspectAutomaticPreviewParity({
    formedModel: result.formedModel, rearFormedModel: result.rearFormedModel, preview: parityPreview, project: mould.project,
  });
  const pieces = formedPieces;
  const rearPieces = rearFormedPieces;
  const preview = {
    forma: {
      schema: 'pcp-moldlab-automatic-formed-part-preview-1.0', unidades: 'mm', piezas: pieces,
      medidas: { ancho: mould.project.plate.width, fondo: mould.project.plate.depth, espesor: mould.project.plate.thickness },
      totalCuerpos: pieces.length,
    },
    ...(rearPieces.length ? { posterior: {
      schema: 'pcp-moldlab-automatic-rear-part-preview-1.0', unidades: 'mm', piezas: rearPieces,
      medidas: { ancho: mould.project.plate.width, fondo: mould.project.plate.depth, espesor: mould.project.plate.thickness },
      totalCuerpos: rearPieces.length,
    } } : {}),
    colores: palette,
    hardwareAccessories,
  };
  const blockingErrors = [
    ...(result.readiness?.errors ?? []), ...(result.qualityReport?.errors ?? []),
    ...(manufacturingIntegrity.errors ?? []), ...(previewParity.errors ?? []), ...(physicalManufacturingPreflight.errors ?? []),
  ];
  const reviewWarnings = [
    ...(result.readiness?.warnings ?? []), ...(result.qualityReport?.warnings ?? []),
    ...(manufacturingIntegrity.warnings ?? []), ...(physicalManufacturingPreflight.warnings ?? []),
  ];

  result.male = mould.male;
  result.female = mould.female;
  result.maleFrame = mould.maleFrame;
  result.loosePinsSolid = mould.loosePinsSolid;
  result.multicolorComponents = mould.multicolorComponents;
  result.metadata = mould.metadata;
  result.releaseAnalysis = mould.releaseAnalysis;
  result.releaseAnalysisState = mould.releaseAnalysisState;
  result.pullAxisOrientation = orientationOwnership.orientation;
  result.preview = preview;
  result.previewParity = previewParity;
  result.manufacturingIntegrity = manufacturingIntegrity;
  result.physicalManufacturingPreflight = physicalManufacturingPreflight;
  result.smartToolingPlan = smartToolingPlan;
  result.materialEstimate = estimateSolidEquivalentMaterial({ summary: [
    ...result.formedModel.summary, ...(result.rearFormedModel?.summary ?? []),
    ...(construction.hardware.looseHardware ?? []).map((item) => ({ id: item.id, name: item.name, color: item.color, channel: item.channel, volumeMm3: item.solid.volume() })),
  ] }, { densityGcm3: Number(options.densityGcm3) || 1.24, filamentDiameterMm: Number(options.filamentDiameterMm) || 1.75 });
  const workflow = result.automaticWorkflow;
  workflow.stages.positiveTool = 'complete';
  workflow.stages.negativeTool = 'complete';
  workflow.stages.physicalManufacturingPreflight = physicalManufacturingPreflight.ok ? 'complete' : 'review-required';
  workflow.stages.physicalPullAxis = orientationOwnership.orientation.applied ? 'complete' : 'review-required';
  workflow.stages.smartToolingComparison = smartToolingPlan.available ? 'complete' : 'review-required';
  workflow.stages.toolReleaseReview = mould.releaseAnalysisState === 'deferred' ? 'deferred' : ((mould.releaseAnalysis?.error || mould.releaseAnalysis?.warnings?.length) ? 'review-required' : 'complete');
  workflow.status = blockingErrors.length ? 'review-required' : (reviewWarnings.length ? 'review-required' : 'ready');
  workflow.rearFace = result.rearFormedModel
    ? { enabled: true, bodyCount: result.rearFormedModel.bodies.length, axis: construction.hardware.rearAxis }
    : { enabled: false, bodyCount: 0 };
  workflow.bodyCount = result.formedModel.bodies.length + (result.rearFormedModel?.bodies.length ?? 0);
  workflow.previewReady = true;
  workflow.toolingReady = true;
  workflow.readyForExport = blockingErrors.length === 0;
  workflow.reviewRequired = blockingErrors.length > 0 || reviewWarnings.length > 0;
  workflow.reviewSummary = { blockingErrors: blockingErrors.length, warnings: reviewWarnings.length };
  workflow.previewExportParity = previewParity;
  workflow.manufacturingIntegritySummary = manufacturingIntegrity.summary;
  workflow.manufacturingIntegrityStatus = manufacturingIntegrity.ok ? 'passed' : 'blocked';
  workflow.physicalManufacturingPreflight = physicalManufacturingPreflight;
  workflow.physicalManufacturingPreflightStatus = physicalManufacturingPreflight.status;
  workflow.physicalManufacturingPreflightSummary = physicalManufacturingPreflight.summary;
  workflow.topologySummary = manufacturingIntegrity.topology;
  workflow.toolReleaseSummary = manufacturingIntegrity.release;
  workflow.smartToolingPlanSummary = {
    available: smartToolingPlan.available, recommendedAxis: smartToolingPlan.recommendedAxis,
    selectedAxis: smartToolingPlan.selectedAxis, confidence: smartToolingPlan.confidence,
    candidateCount: smartToolingPlan.candidateCount ?? 0,
  };
  workflow.physicalPullAxis = orientationOwnership.orientation;
  result._ownershipState.toolingCompleted = true;
  result._deferredConstruction = null;
  result._hardwarePreviewDelta = null;
  return result;
}


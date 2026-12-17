// PCP 2.0.351 — Native per-zone modifier mesh composition belongs to MoldLab Core.
import { signedArea } from '../geometry/polygon.mjs?build=2.1.0';
import { partitionByPriorityCuts } from './priority-zone-partitioner.mjs?build=2.1.0';
import { resolveThermoformPerimeterHeightMm, resolveThermoformMeshTopHeightMm } from './laminate-border-geometry.mjs?build=2.1.0';
// The production bridge injects only its Manifold arena helpers and mesh extrusion primitive.
const ZONE_MARGIN_MM = 0.4;
const ZONE_PATTERNS = ['honeycomb', 'gyroid'];
const ZONE_TOP_WALLS = 3;
const ZONE_BORDER_WALLS = 3;
const EPS = 1e-6;

function cleanRing(input) {
  if (!Array.isArray(input)) return null;
  const ring = input.map((point) => [Number(point?.[0]), Number(point?.[1])]).filter(([x, y]) => Number.isFinite(x) && Number.isFinite(y));
  if (ring.length > 1 && Math.hypot(ring[0][0] - ring.at(-1)[0], ring[0][1] - ring.at(-1)[1]) < EPS) ring.pop();
  return ring.length >= 3 && Math.abs(signedArea(ring)) > EPS ? ring : null;
}

/**
 * Builds the modifier meshes consumed by the real 3MF export path.
 * The context is the production contract assembled by the bridge; geometry
 * ownership and priority/partition rules live here in Core.
 */
export function buildThermoformNativePrintZones(ctx, design, thickness, helpers = {}) {
  const { extrudeMesh, unionSections, sourceRoot } = helpers;
  if (typeof extrudeMesh !== 'function' || typeof unionSections !== 'function' || typeof sourceRoot !== 'function') {
    throw new TypeError('Native print-zone composition requires extrusion, section-union and colour-root helpers');
  }
  const finite = (value, fallback = 0) => Number.isFinite(Number(value)) ? Number(value) : fallback;
  const op = design.opciones || {};
  if (op.zonas === false) return [];
  const { arena, project, sections, runtime } = ctx;
  const structuralBands = [ctx.designBorderBand, ctx.frameBand, ctx.wallBand].filter(Boolean);
  const solidBand = unionSections(runtime, arena, structuralBands);
  const grouped = new Map();
  for (let index = 0; index < project.regions.length; index += 1) {
    const region = project.regions[index];
    const colorIndex = region.sourceColorIndex;
    const colour = design.colores?.[colorIndex] || {};
    const root = sourceRoot(design, colorIndex);
    if (colour.incluir === false) continue;
    let section = sections[index];
    if (solidBand) section = arena.keep(section.subtract(solidBand));
    if (ctx.expanderBand) section = arena.keep(section.subtract(ctx.expanderBand));
    if (section.isEmpty() || section.area() < 0.01) continue;
    const extra = op.modo === 'altura' ? Math.max(0, finite(colour.impresion, 0)) : 0;
    const previous = grouped.get(root);
    if (previous) {
      previous.sections.push(section);
      previous.height = Math.max(previous.height, thickness + extra);
      previous.sourceIndices.push(colorIndex);
    } else {
      grouped.set(root, { root, sections: [section], height: thickness + extra, sourceIndices: [colorIndex] });
    }
  }
  if (!grouped.size && !solidBand) return [];

  const groups = [...grouped.values()].map((entry) => ({
    ...entry,
    section: unionSections(runtime, arena, entry.sections),
  })).filter((entry) => entry.section && !entry.section.isEmpty() && entry.section.area() >= 0.01);

  // Fill internal artwork holes as in legacy `siluetaLlena`, but keep all
  // structural perimeter bands as their own modifier geometry.
  const validRings = ctx.occupied.toPolygons().map(cleanRing).filter((ring) => ring && signedArea(ring) > 0);
  if (!validRings.length && !solidBand) return [];
  const filledArtwork = validRings.length ? arena.keep(runtime.CrossSection.ofPolygons(validRings, 'NonZero')) : null;
  const fullParts = [filledArtwork, ctx.expanderBand, ...structuralBands].filter(Boolean);
  const full = unionSections(runtime, arena, fullParts);
  if (!full || full.isEmpty()) return [];

  const singleNozzle = op.modo === 'altura' && op.apilado !== 'multicolor';
  const requestedBase = singleNozzle && op.colorBase !== null && op.colorBase !== '' && Number.isInteger(Number(op.colorBase))
    ? sourceRoot(design, Number(op.colorBase)) : null;
  const baseRoot = requestedBase != null && groups.some((entry) => entry.root === requestedBase) ? requestedBase : null;

  let frameColorIndex = Number.isInteger(Number(op.marco?.color)) && op.marco?.color !== null
    ? Number(op.marco.color) : null;
  if (frameColorIndex == null || design.colores?.[frameColorIndex]?.incluir === false) {
    frameColorIndex = null;
    const colourBand = ctx.designBorderBand || ctx.frameBand || ctx.wallBand;
    if (colourBand) {
      let bestArea = 0;
      for (let index = 0; index < project.regions.length; index += 1) {
        const colourIndex = project.regions[index].sourceColorIndex;
        if (design.colores?.[colourIndex]?.incluir === false) continue;
        const overlap = arena.keep(sections[index].intersect(colourBand));
        const area = overlap.area();
        if (area > bestArea) { bestArea = area; frameColorIndex = colourIndex; }
      }
    }
  }
  if (frameColorIndex == null) frameColorIndex = ctx.converted.baseColorIndex;
  const frameRoot = sourceRoot(design, frameColorIndex);
  const ordered = [...groups].sort((a, b) => a.height - b.height || b.section.area() - a.section.area());
  if (baseRoot != null) {
    const index = ordered.findIndex((entry) => entry.root === baseRoot);
    if (index > 0) ordered.unshift(ordered.splice(index, 1)[0]);
  }

  const classic = op.zonasModo === 'clasica' || !(Math.max(0, ...ordered.map((entry) => entry.height)) > thickness + 0.01);
  const laminaRoot = classic ? ordered[0]?.root : null;
  const colourGroups = ordered.filter((entry) => entry.root !== frameRoot);
  const patternByRoot = new Map(colourGroups.map((entry, index) => [entry.root, ZONE_PATTERNS[index % ZONE_PATTERNS.length]]));
  const wallByRoot = new Map();
  const layers = colourGroups.filter((entry) => entry.root !== laminaRoot);
  layers.forEach((entry, index) => wallByRoot.set(entry.root, Math.max(1, ZONE_TOP_WALLS - (layers.length - 1 - index))));
  if (laminaRoot != null) wallByRoot.set(laminaRoot, 0);

  // Artwork modifiers stop at the highest actual mesh surface. Structural
  // bands are emitted separately below so a taller outer wall cannot raise the
  // independent margin band around the artwork.
  const meshTopHeight = Math.max(thickness, resolveThermoformMeshTopHeightMm(design, thickness), ...ordered.map((entry) => entry.height));
  const topHeight = meshTopHeight;
  const zones = [];
  const layerCandidates = ordered.map((entry, index) => {
    let section = index === 0
      ? full.clone()
      : arena.keep(entry.section.offset(ZONE_MARGIN_MM, 'Round', 2, 24).intersect(full));
    if (solidBand) section = arena.keep(section.subtract(solidBand));
    return { entry, section };
  });
  const partition = partitionByPriorityCuts(layerCandidates, {
    keep: (section) => arena.keep(section),
    minimumArea: 0.05,
    minimumClaimArea: 0.05,
  });

  if (classic) {
    // The exported list stays top-to-bottom for compatibility, but ownership
    // is calculated once by the shared MoldLab priority solver.
    for (let index = partition.length - 1; index >= 0; index -= 1) {
      const { entry, section, visible } = partition[index];
      if (!visible) continue;
      const mesh = extrudeMesh(arena, section, 0, topHeight);
      if (mesh) zones.push({ k: entry.root, paredes: wallByRoot.get(entry.root) ?? 0,
        patron: patternByRoot.get(entry.root) || 'honeycomb', ...(entry.root === laminaRoot ? { lamina: true } : {}), malla: mesh });
    }
  } else {
    const sectionByRoot = new Map(partition.filter((zone) => zone.visible).map(({ entry, section }) => [entry.root, section]));
    for (const entry of ordered) {
      if (!(entry.height > thickness + 0.01)) continue;
      const section = sectionByRoot.get(entry.root);
      if (!section) continue;
      const mesh = extrudeMesh(arena, section, thickness, topHeight);
      if (mesh) zones.push({ k: entry.root, paredes: wallByRoot.get(entry.root) ?? 0,
        patron: patternByRoot.get(entry.root) || 'honeycomb', malla: mesh });
    }
    const laminateSection = solidBand ? arena.keep(full.subtract(solidBand)) : full.clone();
    if (!laminateSection.isEmpty() && laminateSection.area() >= 0.05) {
      const laminateMesh = extrudeMesh(arena, laminateSection, 0, thickness);
      if (laminateMesh) zones.push({ k: baseRoot ?? ordered[0]?.root ?? frameRoot, tipo: 'lamina', paredes: 0, patron: 'honeycomb', lamina: true, malla: laminateMesh });
    }
  }

  const borderEntries = [
    { section: ctx.designBorderBand, subtype: 'design-border', height: resolveThermoformPerimeterHeightMm(thickness) },
    { section: ctx.frameBand, subtype: 'mesh-margin', height: meshTopHeight },
    { section: ctx.wallBand, subtype: 'outer-wall', height: resolveThermoformPerimeterHeightMm(thickness, finite(op.pared?.alto, 0)) },
  ].filter((entry) => entry.section && !entry.section.isEmpty() && entry.section.area() >= 0.05);
  let emittedBorderSection = null;
  const borderMeshes = [];
  for (const entry of borderEntries) {
    const uniqueSection = emittedBorderSection
      ? arena.keep(entry.section.subtract(emittedBorderSection))
      : entry.section;
    if (!uniqueSection.isEmpty() && uniqueSection.area() >= 0.05) {
      const borderMesh = extrudeMesh(arena, uniqueSection, 0, entry.height);
      if (borderMesh) borderMeshes.push({ subtype: entry.subtype, height: entry.height, mesh: borderMesh });
      emittedBorderSection = emittedBorderSection
        ? unionSections(runtime, arena, [emittedBorderSection, uniqueSection])
        : uniqueSection;
    }
  }
  if (borderMeshes.length) {
    // Keep a single native Bambu/Orca border modifier, as in the original
    // project contract, while its disconnected mesh islands retain their
    // own Z heights (the mesh margin stays flush with the artwork and the
    // outer wall can remain higher). This avoids adding modifier parts to 3MF.
    const vertexCount = borderMeshes.reduce((sum, item) => sum + item.mesh.vert.length / 3, 0);
    const triangleCount = borderMeshes.reduce((sum, item) => sum + item.mesh.tri.length, 0);
    const vert = new Float32Array(vertexCount * 3);
    const tri = new Uint32Array(triangleCount);
    let vertexOffset = 0, floatOffset = 0, triangleOffset = 0;
    for (const item of borderMeshes) {
      vert.set(item.mesh.vert, floatOffset);
      for (let index = 0; index < item.mesh.tri.length; index += 1) {
        tri[triangleOffset + index] = item.mesh.tri[index] + vertexOffset;
      }
      vertexOffset += item.mesh.vert.length / 3;
      floatOffset += item.mesh.vert.length;
      triangleOffset += item.mesh.tri.length;
    }
    zones.push({
      k: frameRoot, tipo: 'borde', subtipo: 'structural-perimeter',
      subtipos: borderMeshes.map((item) => item.subtype),
      segmentos: borderMeshes.map((item) => ({ subtipo: item.subtype, alturaMm: item.height })),
      paredes: ZONE_BORDER_WALLS, patron: 'honeycomb', malla: { vert, tri },
    });
  }
  return zones;
}

/**
 * Post-orientation manufacturing preflight for MoldLab's automatic thermoform.
 * It audits the exact, already-oriented Manifold solids and checks the active
 * printer envelope when an actual slicer bed profile is supplied.
 * This is geometric screening, not a slicer simulation or physical certification.
 */
import { analyzePrintability } from '../analysis/printability-analysis.mjs';
import { inspectThermoformSolid } from './thermoform-mesh-audit.mjs';
import { calculateSafePrintableRectangle } from '../export/browser-3mf.mjs';
import { boundsFromManifoldSolid, dimensionsFromBounds, meshPayloadFromManifoldSolid, positiveAabbOverlap as hasPositiveAabbOverlap } from './mesh-buffer-analysis.mjs?build=2.1.0';

const EPS = 1e-4;
const MIN_COLLISION_VOLUME_MM3 = 1e-4;
const MAX_COLLISION_PAIRS = 1200;

function number(value, fallback = NaN) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function boundsOf(solid) {
  return boundsFromManifoldSolid(solid);
}

function dimensionsOf(bounds) {
  return dimensionsFromBounds(bounds);
}

function meshFromSolid(solid) {
  return meshPayloadFromManifoldSolid(solid);
}

function positiveAabbOverlap(a, b) {
  return hasPositiveAabbOverlap(a, b, EPS);
}

function inspectSolid(runtime, item, options, errors, warnings) {
  if (!item?.solid || typeof item.solid.getMesh !== 'function') {
    errors.push({ code: 'PRINT_PART_SOLID_MISSING', severity: 'error', partId: item?.id ?? 'unknown', partName: item?.name ?? 'Unknown part' });
    return null;
  }
  try {
    const solid = item.solid;
    const status = solid.status();
    const volumeMm3 = number(solid.volume(), 0);
    const boundsMm = boundsOf(solid);
    const dimensionsMm = dimensionsOf(boundsMm);
    const meshAudit = inspectThermoformSolid(runtime, meshFromSolid(solid), {
      label: item.name,
      requireSingleComponent: false,
      sampleLayers: false,
    });
    const printability = analyzePrintability(solid, {
      minimumOverhangAngleDeg: options.minimumOverhangAngleDeg ?? 45,
      bedToleranceMm: options.bedToleranceMm ?? 0.08,
    });
    const part = {
      id: item.id,
      name: item.name,
      role: item.role,
      matrixGroup: item.matrixGroup ?? null,
      printPlateGroup: item.printPlateGroup ?? item.matrixGroup ?? null,
      manifoldStatus: status,
      volumeMm3,
      boundsMm,
      dimensionsMm,
      meshAudit: {
        ok: meshAudit.ok,
        vertexCount: meshAudit.vertexCount,
        triangleCount: meshAudit.triangleCount,
        componentCount: meshAudit.componentCount,
        degenerateAt3mfPrecision: meshAudit.degenerateAt3mfPrecision,
        issues: meshAudit.issues,
      },
      printability,
    };
    if (status !== 'NoError' || solid.isEmpty?.() || !Number.isFinite(volumeMm3) || volumeMm3 <= 0) {
      errors.push({ code: 'PRINT_PART_MANIFOLD_INVALID', severity: 'error', partId: item.id, partName: item.name, manifoldStatus: status, volumeMm3 });
    }
    if (!meshAudit.ok || !meshAudit.validSolid) {
      errors.push({ code: 'PRINT_PART_MESH_INVALID', severity: 'error', partId: item.id, partName: item.name, issues: meshAudit.issues });
    }
    if (meshAudit.degenerateAt3mfPrecision > 0) {
      warnings.push({ code: 'PRINT_PART_3MF_PRECISION_DEGENERATES', severity: 'warning', partId: item.id, partName: item.name, count: meshAudit.degenerateAt3mfPrecision });
    }
    if (Math.abs(printability.bedMinZ) > 0.05) {
      const target = printability.bedMinZ < -0.05 ? errors : warnings;
      target.push({
        code: printability.bedMinZ < -0.05 ? 'PRINT_PART_BELOW_BUILD_PLATE' : 'PRINT_PART_NOT_RESTING_ON_BUILD_PLATE',
        severity: target === errors ? 'error' : 'warning',
        partId: item.id, partName: item.name, minZMm: printability.bedMinZ,
      });
    }
    if (printability.supportRecommended) warnings.push({ code: 'PRINT_PART_SUPPORT_REVIEW', severity: 'warning', partId: item.id, partName: item.name, overhangAreaMm2: printability.overhangAreaMm2, overhangRiskPercent: printability.overhangRiskPercent });
    if (printability.stability !== 'good') warnings.push({ code: 'PRINT_PART_BED_CONTACT_REVIEW', severity: 'warning', partId: item.id, partName: item.name, contactAreaMm2: printability.contactAreaMm2, stability: printability.stability });
    return part;
  } catch (error) {
    errors.push({ code: 'PRINT_PART_INSPECTION_FAILED', severity: 'error', partId: item.id, partName: item.name, message: String(error?.message ?? error) });
    return null;
  }
}

function registerCollisionPair(runtime, group, a, b, warnings, errors, stats) {
  if (!positiveAabbOverlap(a.bounds, b.bounds)) return;
  stats.candidatePairs += 1;
  if (stats.candidatePairs > MAX_COLLISION_PAIRS) { stats.truncated = true; return; }
  let overlap;
  try {
    overlap = a.solid.intersect(b.solid);
    const volumeMm3 = Math.max(0, number(overlap.volume(), 0));
    stats.checkedPairs += 1;
    if (overlap.status() !== 'NoError') {
      errors.push({ code: 'PRINT_COLLISION_CHECK_FAILED', severity: 'error', group: group.id, partA: a.name, partB: b.name, status: overlap.status() });
    } else if (volumeMm3 > MIN_COLLISION_VOLUME_MM3) {
      const collision = { code: 'PRINT_PARTS_VOLUME_INTERSECTION', severity: group.severity ?? 'error', group: group.id, partA: a.name, partB: b.name, overlapVolumeMm3: Number(volumeMm3.toFixed(5)) };
      stats.collisions.push(collision);
      (collision.severity === 'error' ? errors : warnings).push(collision);
    }
  } catch (error) {
    errors.push({ code: 'PRINT_COLLISION_CHECK_FAILED', severity: 'error', group: group.id, partA: a.name, partB: b.name, message: String(error?.message ?? error) });
  } finally {
    try { overlap?.delete?.(); } catch { /* best effort */ }
  }
}

function inspectCollisionPairs(runtime, groups, warnings, errors) {
  const stats = { candidatePairs: 0, checkedPairs: 0, truncated: false, collisions: [], skippedPairsByConstruction: 0, skippedGroups: [] };
  for (const group of groups) {
    if (group.skipPairwiseByConstruction === true) {
      const count = (group.items?.length ?? 0);
      const skipped = count * (count - 1) / 2;
      stats.skippedPairsByConstruction += skipped;
      if (skipped > 0) stats.skippedGroups.push({ id: group.id, pairs: skipped, proof: group.partitionProof ?? 'trusted-partition' });
      continue;
    }
    // This mode checks one assembly frame against the region set without
    // repeating the quadratic colour-to-colour comparisons. The region set is
    // proven disjoint by its source raster partition (see rasterPartitionIsSafe).
    if (Array.isArray(group.leftItems) && Array.isArray(group.rightItems)) {
      const left = group.leftItems.filter((item) => item?.solid?.boundingBox).map((item) => ({ ...item, bounds: boundsOf(item.solid) }));
      const right = group.rightItems.filter((item) => item?.solid?.boundingBox).map((item) => ({ ...item, bounds: boundsOf(item.solid) }));
      for (const a of left) {
        for (const b of right) {
          registerCollisionPair(runtime, group, a, b, warnings, errors, stats);
          if (stats.truncated) break;
        }
        if (stats.truncated) break;
      }
      if (stats.truncated) break;
      continue;
    }
    const items = (group.items ?? []).filter((item) => item?.solid?.boundingBox);
    const sorted = items.map((item) => ({ ...item, bounds: boundsOf(item.solid) }))
      .sort((a, b) => a.bounds.min[0] - b.bounds.min[0]);
    for (let left = 0; left < sorted.length; left += 1) {
      for (let right = left + 1; right < sorted.length; right += 1) {
        const a = sorted[left], b = sorted[right];
        if (b.bounds.min[0] >= a.bounds.max[0] - EPS) break;
        registerCollisionPair(runtime, group, a, b, warnings, errors, stats);
        if (stats.truncated) break;
      }
      if (stats.truncated) break;
    }
    if (stats.truncated) break;
  }
  if (stats.truncated) errors.push({ code: 'PRINT_COLLISION_ANALYSIS_LIMIT_REACHED', severity: 'error', maximumPairs: MAX_COLLISION_PAIRS, candidatePairs: stats.candidatePairs });
  return { ...stats, candidatePairs: Math.min(stats.candidatePairs, MAX_COLLISION_PAIRS) };
}

function rasterPartitionIsSafe(project) {
  if (project?.metadata?.rasterLabelPartition !== true || project?.metadata?.regionsAreAreaDisjoint !== true) return false;
  const regions = Array.isArray(project.regions) ? project.regions : [];
  if (!regions.length) return false;
  return regions.every((region) => {
    const profile = String(region.profile ?? 'flat');
    const topScale = number(region.topScale, profile === 'draft-in' ? 0.92 : profile === 'soft-crown' ? 0.94 : 1);
    // Inward/flat/crowned profiles stay inside the source pixel partition.
    // Outward draft and twist can cross the source boundary and need exact checks.
    return ['flat', 'draft-in', 'soft-crown'].includes(profile) && topScale <= 1 + EPS;
  });
}

function makeFormedAggregate(runtime, formedBodies) {
  if (!formedBodies.length) return null;
  if (formedBodies.length === 1) return { solid: formedBodies[0].solid, owned: false };
  return { solid: runtime.Manifold.union(formedBodies.map((body) => body.solid)), owned: true };
}

function collectToolingPrintItems(workflow) {
  const items = [];
  const add = (id, name, solid, matrixGroup, printPlateGroup = matrixGroup) => {
    if (solid && typeof solid.getMesh === 'function') items.push({ id, name, role: 'matrix-print-part', solid, matrixGroup, printPlateGroup });
  };
  const segmentation = workflow.segmentation;
  if (segmentation?.enabled) {
    for (const part of segmentation.male?.parts ?? []) {
      add(`seg-positive-${part.id}`, part.printName ?? `Bastidor macho ${part.index ?? ''}`.trim(), part.solid, 'positive');
    }
    for (const part of segmentation.female?.parts ?? []) {
      add(`seg-negative-${part.id}`, part.printName ?? `Matriz hembra ${part.index ?? ''}`.trim(), part.solid, 'negative');
    }
    for (const component of segmentation.colourComponents ?? []) {
      for (const part of component.segmentation?.parts ?? []) {
        add(`seg-colour-${component.id}-${part.id}`, part.printName ?? `${component.name ?? component.id} ${part.index ?? ''}`.trim(), part.solid, 'positive');
      }
    }
  } else if (workflow.multicolorComponents?.length) {
    add('positive-frame-print-part', workflow.maleFrame?.name ?? 'Bastidor macho', workflow.maleFrame?.solid ?? workflow.male.solid, 'positive');
    for (const component of workflow.multicolorComponents) {
      add(`positive-region-${component.id}`, component.name ?? `Región ${component.id}`, component.solid, 'positive');
    }
    add('negative-cavity-print-part', 'Matriz hembra', workflow.female.solid, 'negative');
  } else {
    add('positive-mould', 'Matriz macho', workflow.male.solid, 'positive');
    add('negative-mould', 'Matriz hembra', workflow.female.solid, 'negative');
  }
  // Loose registration pins are exported on the separate 'Piezas sueltas'
  // build plate. They must be inspected for mesh/printability and bed fit, but
  // must not be collision-tested against the frame at its source assembly pose.
  if (workflow.loosePinsSolid) add('registration-pins-print-part', 'Pasadores de registro', workflow.loosePinsSolid, 'positive', 'loose-hardware');
  return items;
}

/** Inspect already-oriented solids and, optionally, the actual active machine envelope. */
export function inspectPhysicalManufacturingPreflight(runtime, workflow, {
  bedProfile = null,
  minimumOverhangAngleDeg = 45,
  bedToleranceMm = 0.08,
  exportKind = null,
} = {}) {
  if (!runtime?.Manifold?.ofMesh || !workflow?.male?.solid || !workflow?.female?.solid || !workflow?.formedModel?.bodies?.length) {
    throw new TypeError('A complete oriented MoldLab thermoform workflow and Manifold runtime are required.');
  }
  const errors = [];
  const warnings = [];
  if (workflow.pullAxisOrientation?.applied !== true) {
    errors.push({ code: 'PULL_AXIS_NOT_PHYSICALLY_APPLIED', severity: 'error', partId: 'workflow' });
  }
  const parts = [];
  const settings = { minimumOverhangAngleDeg, bedToleranceMm };
  const formedBodies = workflow.formedModel.bodies;
  const formedAggregate = makeFormedAggregate(runtime, formedBodies);
  const rearFormedBodies = workflow.rearFormedModel?.bodies ?? [];
  const rearFormedAggregate = makeFormedAggregate(runtime, rearFormedBodies);
  const toolingPrintItems = collectToolingPrintItems(workflow);
  try {
    const multiComponentExport = !workflow.segmentation?.enabled && Boolean(workflow.multicolorComponents?.length);
    const candidates = [
      { id: 'formed-part', name: 'Pieza prensada · delantera', role: 'formed-part', solid: formedAggregate.solid },
      ...(rearFormedAggregate ? [{ id: 'formed-part-rear', name: 'Pieza prensada · posterior', role: 'formed-part-rear', solid: rearFormedAggregate.solid }] : []),
      ...(multiComponentExport || workflow.segmentation?.enabled ? [
        { id: 'positive-mould', name: 'Matriz macho completa (referencia)', role: 'positive-tooling-reference', solid: workflow.male.solid },
        { id: 'negative-mould', name: 'Matriz hembra completa (referencia)', role: 'negative-tooling-reference', solid: workflow.female.solid },
      ] : []),
      ...toolingPrintItems,
    ];
    const uniqueCandidates = [];
    const candidateKeys = new Set();
    for (const item of candidates) {
      const key = `${item.id}:${item.solid}`;
      if (candidateKeys.has(key)) continue;
      candidateKeys.add(key);
      uniqueCandidates.push(item);
    }
    for (const item of uniqueCandidates) {
      const part = inspectSolid(runtime, item, settings, errors, warnings);
      if (part) parts.push(part);
    }

    const positiveTooling = toolingPrintItems.filter((item) => item.matrixGroup === 'positive' && item.printPlateGroup !== 'loose-hardware');
    const negativeTooling = toolingPrintItems.filter((item) => item.matrixGroup === 'negative');
    const trustedRasterPartition = rasterPartitionIsSafe(workflow.project);
    const collisionGroups = [
      {
        id: 'formed-colour-regions',
        items: formedBodies.filter((body) => body.hardware !== true).map((body) => ({ name: body.name ?? body.id, solid: body.solid })),
        severity: 'error',
        ...(trustedRasterPartition ? { skipPairwiseByConstruction: true, partitionProof: 'exclusive-raster-pixel-partition-without-outward-draft' } : {}),
      },
      ...(rearFormedBodies.length ? [{
        id: 'rear-formed-colour-regions',
        items: rearFormedBodies.filter((body) => body.hardware !== true).map((body) => ({ name: body.name ?? body.id, solid: body.solid })),
        severity: 'error',
        ...(trustedRasterPartition ? { skipPairwiseByConstruction: true, partitionProof: 'mirrored-exclusive-raster-pixel-partition' } : {}),
      }] : []),
    ];
    const positiveFrame = positiveTooling.find((item) => item.id === 'positive-frame-print-part');
    const positiveRegions = positiveTooling.filter((item) => item !== positiveFrame);
    if (!workflow.segmentation?.enabled && workflow.multicolorComponents?.length && trustedRasterPartition && positiveRegions.length > 1) {
      collisionGroups.push({ id: 'positive-colour-partition', items: positiveRegions, severity: 'error', skipPairwiseByConstruction: true, partitionProof: 'exclusive-raster-pixel-partition-without-outward-draft' });
      if (positiveFrame && positiveRegions.length) collisionGroups.push({ id: 'positive-frame-vs-colour-regions', leftItems: [positiveFrame], rightItems: positiveRegions, severity: 'error' });
    } else if (positiveTooling.length > 1) {
      collisionGroups.push({ id: 'positive-tooling-components', items: positiveTooling, severity: 'error' });
    }
    if (negativeTooling.length > 1) collisionGroups.push({ id: 'negative-tooling-segments', items: negativeTooling, severity: 'error' });
    const collision = inspectCollisionPairs(runtime, collisionGroups, warnings, errors);

    const bed = { checked: false, printer: null, exportKind, widthMm: null, depthMm: null, safeWidthMm: null, safeDepthMm: null, printableHeightMm: null, parts: [], plates: [] };
    if (bedProfile !== null) {
      const width = number(bedProfile.width), depth = number(bedProfile.depth);
      const height = number(bedProfile.printableHeight);
      if (bedProfile.ok !== true || !(width >= 20) || !(depth >= 20)) {
        errors.push({ code: 'ACTIVE_BED_PROFILE_INVALID', severity: 'error', printer: bedProfile.printer ?? null });
      } else {
        bed.checked = true;
        bed.printer = bedProfile.printer ?? null;
        bed.widthMm = width;
        bed.depthMm = depth;
        bed.printableHeightMm = Number.isFinite(height) && height > 0 ? height : null;
        let safe = null;
        try {
          safe = calculateSafePrintableRectangle(bedProfile, width, depth);
          bed.safeWidthMm = safe.width;
          bed.safeDepthMm = safe.depth;
        } catch (error) {
          errors.push({ code: 'ACTIVE_BED_PROFILE_NO_SAFE_AREA', severity: 'error', printer: bed.printer, message: String(error?.message ?? error) });
        }
        const bedParts = exportKind === '3mf'
          ? parts.filter((part) => part.id === 'formed-part' || part.id === 'formed-part-rear')
          : exportKind === 'macho'
            ? parts.filter((part) => part.id === 'positive-mould')
            : exportKind === 'hembra'
              ? parts.filter((part) => part.id === 'negative-mould')
              : exportKind === 'matrices-3mf'
                ? parts.filter((part) => part.role === 'matrix-print-part')
                : exportKind === 'kit' || exportKind === 'project-3mf'
                  ? parts.filter((part) => part.id === 'formed-part' || part.id === 'formed-part-rear' || part.role === 'matrix-print-part')
                  : parts;
        for (const part of bedParts) {
          const [partWidth, partDepth, partHeight] = part.dimensionsMm;
          const fitsXY = Boolean(safe && partWidth <= safe.width + EPS && partDepth <= safe.depth + EPS);
          const result = { partId: part.id, widthMm: partWidth, depthMm: partDepth, heightMm: partHeight, fitsXY, fitsZ: null };
          if (safe && !fitsXY) errors.push({ code: 'PRINT_PART_EXCEEDS_BED_XY', severity: 'error', partId: part.id, partName: part.name, partWidthMm: partWidth, partDepthMm: partDepth, safeWidthMm: safe.width, safeDepthMm: safe.depth });
          if (bed.printableHeightMm !== null) {
            result.fitsZ = partHeight <= bed.printableHeightMm + EPS;
            if (!result.fitsZ) errors.push({ code: 'PRINT_PART_EXCEEDS_BED_HEIGHT', severity: 'error', partId: part.id, partName: part.name, partHeightMm: partHeight, printableHeightMm: bed.printableHeightMm });
          }
          bed.parts.push(result);
        }
        // Mirror the 3MF writer's build-plate groups: the writer places each
        // group with one shared translation, so the union envelope—not just
        // each member's individual size—must fit the safe bed rectangle.
        const plateGroups = new Map();
        for (const part of bedParts) {
          const key = part.id === 'formed-part' ? 'pieza-prensada-delantera'
            : part.id === 'formed-part-rear' ? 'pieza-prensada-posterior'
              : (part.role === 'matrix-print-part' ? (part.printPlateGroup === 'loose-hardware' ? 'piezas-sueltas' : part.matrixGroup === 'negative' ? 'matriz-hembra' : 'matriz-macho') : part.id);
          if (!plateGroups.has(key)) plateGroups.set(key, []);
          plateGroups.get(key).push(part);
        }
        for (const [group, members] of plateGroups) {
          const min = [0, 1, 2].map((axis) => Math.min(...members.map((part) => part.boundsMm.min[axis])));
          const max = [0, 1, 2].map((axis) => Math.max(...members.map((part) => part.boundsMm.max[axis])));
          const widthMm = max[0] - min[0], depthMm = max[1] - min[1], heightMm = max[2] - min[2];
          const fitsXY = Boolean(safe && widthMm <= safe.width + EPS && depthMm <= safe.depth + EPS);
          const fitsZ = bed.printableHeightMm === null ? null : heightMm <= bed.printableHeightMm + EPS;
          const plateReport = { group, partIds: members.map((part) => part.id), widthMm, depthMm, heightMm, fitsXY, fitsZ };
          bed.plates.push(plateReport);
          if (safe && !fitsXY) errors.push({ code: 'PRINT_PLATE_EXCEEDS_BED_XY', severity: 'error', group, partIds: plateReport.partIds, widthMm, depthMm, safeWidthMm: safe.width, safeDepthMm: safe.depth });
          if (fitsZ === false) errors.push({ code: 'PRINT_PLATE_EXCEEDS_BED_HEIGHT', severity: 'error', group, partIds: plateReport.partIds, heightMm, printableHeightMm: bed.printableHeightMm });
        }
        if (bed.printableHeightMm === null) warnings.push({ code: 'BED_PRINTABLE_HEIGHT_UNKNOWN', severity: 'warning', printer: bed.printer });
      }
    } else {
      warnings.push({ code: 'ACTIVE_BED_PROFILE_NOT_CHECKED', severity: 'warning' });
    }

    const status = errors.length ? 'blocked' : warnings.length ? 'review' : 'ready';
    return {
      schema: 'pcp-moldlab-physical-manufacturing-preflight-1.0',
      status,
      ok: errors.length === 0,
      generatedAfterPhysicalOrientation: workflow.pullAxisOrientation?.applied === true,
      pullAxisOrientation: workflow.pullAxisOrientation ?? null,
      partCount: parts.length,
      parts,
      collisionAnalysis: collision,
      bed,
      errors,
      warnings,
      summary: {
        blockingErrors: errors.length,
        warnings: warnings.length,
        collisionPairsChecked: collision.checkedPairs,
        collisionCount: collision.collisions.length,
        bedChecked: bed.checked,
        partsChecked: parts.length,
      },
      note: 'Geometric preflight of the oriented Manifold solids. XY safe-polygon placement is checked again by the 3MF exporter. This is not a slicer simulation, strength calculation or physical forming/release test.',
    };
  } finally {
    if (formedAggregate?.owned) formedAggregate.solid.delete();
    if (rearFormedAggregate?.owned) rearFormedAggregate.solid.delete();
  }
}

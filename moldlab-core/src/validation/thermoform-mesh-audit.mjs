/**
 * Manufacturing mesh audit for the native PCP thermoform pipeline.
 *
 * The audit checks the exact mesh payload sent to the 3MF writer, including
 * the writer's 0.0001 mm decimal precision. It deliberately does not delete
 * zero-area faces: some native extrusions use coincident faces as part of a
 * closed topology, and removing them can turn a valid Manifold into an open
 * mesh. Any future face repair must rebuild and revalidate the entire solid.
 *
 * This is a geometry/export preflight, not a physical-strength test or a
 * substitute for opening and slicing the resulting project in Snapmaker Orca.
 */
import { analyzeMeshPayload } from './mesh-buffer-analysis.mjs?build=2.1.0';

const MIN_VOLUME_MM3 = 1e-7;
const MIN_SLICE_AREA_MM2 = 1e-9;

export function sanitizeThermoformMeshPayload(mesh, label = 'mesh') {
  const analysis = analyzeMeshPayload(mesh, {
    precisionMm: 0.0001,
    minTriangleAreaSquared: 1e-18,
    maxIssues: 20,
  });
  // Preserve the original buffers and every triangle index. This is necessary
  // to keep the exact native manifold topology in the project and its 3MF.
  const cleanMesh = analysis.ok ? { vert: mesh.vert, tri: mesh.tri } : null;
  return {
    ok: analysis.ok,
    label,
    mesh: cleanMesh,
    vertexCount: analysis.vertexCount,
    triangleCount: analysis.triangleCount,
    sourceTriangleCount: analysis.triangleCount,
    exactDegenerateTriangles: analysis.exactDegenerateTriangles,
    degenerateAt3mfPrecision: analysis.degenerateAt3mfPrecision,
    boundsMm: analysis.boundsMm,
    zSpanMm: analysis.zSpanMm,
    issues: analysis.issues,
  };
}

export function validateThermoformMeshPayload(mesh, label = 'mesh') {
  const result = sanitizeThermoformMeshPayload(mesh, label);
  const { mesh: _mesh, ...report } = result;
  return report;
}

function sampleZCoverage(solid, bounds, layerHeightMm) {
  const span = bounds.max[2] - bounds.min[2];
  const count = Math.max(1, Math.ceil(span / layerHeightMm));
  const emptyLayers = [];
  for (let index = 0; index < count; index += 1) {
    const z = Math.min(bounds.max[2] - 1e-7, bounds.min[2] + (index + 0.5) * layerHeightMm);
    if (!(z > bounds.min[2] && z < bounds.max[2])) continue;
    let section;
    try {
      section = solid.slice(z);
      const area = Number(section.area());
      if (!Number.isFinite(area) || area <= MIN_SLICE_AREA_MM2) emptyLayers.push({ index, zMm: Number(z.toFixed(4)), areaMm2: Number.isFinite(area) ? area : null });
    } finally {
      section?.delete?.();
    }
  }
  const runs = [];
  for (const item of emptyLayers) {
    const last = runs[runs.length - 1];
    if (last && item.index === last.lastIndex + 1) {
      last.lastIndex = item.index;
      last.count += 1;
      last.endZMm = item.zMm;
    } else runs.push({ firstIndex: item.index, lastIndex: item.index, count: 1, startZMm: item.zMm, endZMm: item.zMm });
  }
  return { layerHeightMm, sampledLayers: count, emptyLayerCount: emptyLayers.length, emptyLayers, emptyRuns: runs };
}

export function inspectThermoformSolid(runtime, mesh, {
  label = 'mesh',
  layerHeightMm = 0.2,
  requireSingleComponent = true,
  sampleLayers = true,
} = {}) {
  const sanitised = sanitizeThermoformMeshPayload(mesh, label);
  const { mesh: cleanMesh, ...payload } = sanitised;
  if (!payload.ok) return { ...payload, validSolid: false, componentCount: 0, volumeMm3: 0, layerCoverage: null };
  if (!runtime?.Manifold?.ofMesh) throw new TypeError('A MoldLab Manifold runtime is required for solid mesh inspection.');
  let solid;
  let components = [];
  try {
    solid = runtime.Manifold.ofMesh({ numProp: 3, triVerts: cleanMesh.tri, vertProperties: cleanMesh.vert });
    const status = solid.status();
    const volumeMm3 = Number(solid.volume());
    const bounds = solid.boundingBox();
    components = solid.decompose();
    const componentCount = components.length;
    const layerCoverage = sampleLayers && Number.isFinite(layerHeightMm) && layerHeightMm > 0
      ? sampleZCoverage(solid, bounds, layerHeightMm)
      : null;
    const issues = [...payload.issues];
    if (status !== 'NoError') issues.push({ code: 'manifold-invalid', status });
    if (!Number.isFinite(volumeMm3) || volumeMm3 <= MIN_VOLUME_MM3) issues.push({ code: 'non-positive-volume', volumeMm3 });
    if (requireSingleComponent && componentCount !== 1) issues.push({ code: 'disconnected-mesh', componentCount });
    if (layerCoverage?.emptyLayers.length) issues.push({ code: 'vertical-empty-layer-run', runs: layerCoverage.emptyRuns });
    return {
      ...payload,
      ok: issues.length === 0,
      validSolid: status === 'NoError' && Number.isFinite(volumeMm3) && volumeMm3 > MIN_VOLUME_MM3,
      manifoldStatus: status,
      volumeMm3,
      componentCount,
      boundsMm: { min: [...bounds.min], max: [...bounds.max] },
      layerCoverage,
      issues,
    };
  } catch (error) {
    return { ...payload, ok: false, validSolid: false, componentCount: 0, volumeMm3: 0, layerCoverage: null, issues: [...payload.issues, { code: 'manifold-construction-failed', message: String(error?.message || error) }] };
  } finally {
    for (const component of components) {
      try { component.delete(); } catch { /* best effort */ }
    }
    solid?.delete?.();
  }
}

export function auditThermoformMeshAssembly(runtime, items, {
  label = 'assembly',
  layerHeightMm = 0.2,
  inspectParts = true,
} = {}) {
  const source = Array.isArray(items) ? items : [];
  if (!source.length) return { ok: false, label, partCount: 0, componentCount: 0, issues: [{ code: 'empty-assembly' }], parts: [] };
  const parts = [];
  const solids = [];
  try {
    for (let index = 0; index < source.length; index += 1) {
      const item = source[index];
      const mesh = item?.malla || item?.mallaImpresion || item;
      const sanitised = sanitizeThermoformMeshPayload(mesh, item?.nombre || item?.accesorio || item?.role || `${label} ${index + 1}`);
      const { mesh: cleanMesh, ...report } = sanitised;
      if (!report.ok) {
        parts.push({ ...report, ok: false, validSolid: false, componentCount: 0, layerCoverage: null });
        continue;
      }
      let solid;
      try {
        solid = runtime.Manifold.ofMesh({ numProp: 3, triVerts: cleanMesh.tri, vertProperties: cleanMesh.vert });
        const status = solid.status();
        const volumeMm3 = Number(solid.volume());
        const components = solid.decompose();
        const componentCount = components.length;
        for (const component of components) component.delete();
        const valid = status === 'NoError' && Number.isFinite(volumeMm3) && volumeMm3 > MIN_VOLUME_MM3;
        // Individual native bodies may intentionally contain multiple touching
        // islands which become one closed solid when united with the laminate.
        // Their Z coverage is diagnostic; the assembled sheet is the hard gate.
        const layerCoverage = inspectParts && valid
          ? sampleZCoverage(solid, solid.boundingBox(), layerHeightMm)
          : null;
        const issues = [];
        if (!valid) issues.push({ code: 'manifold-invalid-or-empty', status, volumeMm3 });
        parts.push({ ...report, ok: valid, validSolid: valid, manifoldStatus: status, volumeMm3, componentCount, layerCoverage, issues });
        if (valid) solids.push(solid);
        else solid.delete();
      } catch (error) {
        solid?.delete?.();
        parts.push({ ...report, ok: false, validSolid: false, componentCount: 0, layerCoverage: null, issues: [{ code: 'manifold-construction-failed', message: String(error?.message || error) }] });
      }
    }
    if (parts.length !== source.length || solids.length !== source.length) {
      return { ok: false, label, partCount: source.length, componentCount: 0, issues: [{ code: 'invalid-part-mesh' }], parts };
    }
    const assembly = runtime.Manifold.union(solids);
    try {
      const status = assembly.status();
      const volumeMm3 = Number(assembly.volume());
      const components = assembly.decompose();
      const componentCount = components.length;
      for (const component of components) component.delete();
      const bounds = assembly.boundingBox();
      const layerCoverage = sampleZCoverage(assembly, bounds, layerHeightMm);
      const issues = [];
      if (status !== 'NoError') issues.push({ code: 'assembly-manifold-invalid', status });
      if (!Number.isFinite(volumeMm3) || volumeMm3 <= MIN_VOLUME_MM3) issues.push({ code: 'assembly-non-positive-volume', volumeMm3 });
      if (componentCount !== 1) issues.push({ code: 'disconnected-assembly', componentCount });
      if (layerCoverage.emptyLayers.length) issues.push({ code: 'assembly-vertical-empty-layer-run', runs: layerCoverage.emptyRuns });
      if (parts.some((part) => !part.ok)) issues.push({ code: 'invalid-source-part' });
      return {
        ok: issues.length === 0,
        label,
        partCount: source.length,
        componentCount,
        manifoldStatus: status,
        volumeMm3,
        boundsMm: { min: [...bounds.min], max: [...bounds.max] },
        layerCoverage,
        parts,
        issues,
      };
    } finally { assembly.delete(); }
  } finally {
    for (const solid of solids) {
      try { solid.delete(); } catch { /* best effort */ }
    }
  }
}

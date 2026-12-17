import { inspectMeshTopology, computeDraftAngleReport } from './geometry-analysis.mjs';

function inspectSurface(mesh) {
  const indices = mesh.triVerts;
  const unique = new Set(indices);
  const points = [...unique].map(i => mesh.position(i));
  const bounds = [0,1,2].map(axis => {
    let min = Infinity, max = -Infinity;
    for (const point of points) { min = Math.min(min, point[axis]); max = Math.max(max, point[axis]); }
    return { min, max, size: max-min };
  });
  let area = 0, weighted = [0,0,0], degenerate = 0;
  for (let i=0;i<indices.length;i+=3) {
    const a=mesh.position(indices[i]), b=mesh.position(indices[i+1]), c=mesh.position(indices[i+2]);
    const ab=[b[0]-a[0],b[1]-a[1],b[2]-a[2]], ac=[c[0]-a[0],c[1]-a[1],c[2]-a[2]];
    const cross=[ab[1]*ac[2]-ab[2]*ac[1],ab[2]*ac[0]-ab[0]*ac[2],ab[0]*ac[1]-ab[1]*ac[0]];
    const triArea=Math.hypot(...cross)/2;
    if (triArea < 1e-10) { degenerate++; continue; }
    area+=triArea;
    const center=[(a[0]+b[0]+c[0])/3,(a[1]+b[1]+c[1])/3,(a[2]+b[2]+c[2])/3];
    for(let axis=0;axis<3;axis++) weighted[axis]+=center[axis]*triArea;
  }
  const centroid=area ? weighted.map(v=>v/area) : null;
  const diagonalMm=Math.hypot(...bounds.map(b=>b.size));
  return { boundsMm:bounds, uniqueVertexCount:unique.size, surfaceAreaMm2:area, surfaceCentroidMm:centroid, boundingDiagonalMm:diagonalMm, degenerateTriangleCount:degenerate };
}


/** Consolidated manufacturability screening. Metrics are geometric heuristics, not physical simulation. */
export function buildMoldReadinessReport(mesh, options = {}) {
  if (!mesh?.triVerts || typeof mesh.position !== 'function') throw new TypeError('A triangle mesh is required');
  if (mesh.triVerts.length % 3 !== 0 || mesh.triVerts.length === 0) throw new TypeError('Mesh triangle indices must be non-empty and divisible by three');
  const pullDirection = options.pullDirection ?? [0, 0, 1];
  const minimumDraftDegrees = Number(options.minimumDraftDegrees ?? 3);
  const minWallMm = Number(options.minWallMm ?? 1.5);
  if (!Array.isArray(pullDirection) || pullDirection.length !== 3 || pullDirection.some(v=>!Number.isFinite(v)) || Math.hypot(...pullDirection) < 1e-9) throw new RangeError('pullDirection must be a non-zero 3D vector');
  if (!Number.isFinite(minimumDraftDegrees) || minimumDraftDegrees < 0 || minimumDraftDegrees > 90) throw new RangeError('minimumDraftDegrees must be between 0 and 90');
  if (!Number.isFinite(minWallMm) || minWallMm <= 0) throw new RangeError('minWallMm must be positive');
  const topology = inspectMeshTopology(mesh);
  const surface = inspectSurface(mesh);
  const draft = computeDraftAngleReport(mesh, { pullDirection, minimumDraftDegrees });
  const undercutFaces = draft.faces.filter(f => f.angleToPullDeg < -minimumDraftDegrees);
  const lowDraftFaces = draft.faces.filter(f => Math.abs(f.angleToPullDeg) < minimumDraftDegrees);
  const issues = [];
  if (!topology.watertightApprox) issues.push({ severity:'critical', code:'mesh-open-or-nonmanifold', message:'Mesh has boundary or non-manifold edges; Boolean mold operations may fail.' });
  if (surface.degenerateTriangleCount) issues.push({ severity:'warning', code:'degenerate-triangles', count:surface.degenerateTriangleCount, message:'Degenerate triangles can destabilize mesh processing and Boolean operations.' });
  if (undercutFaces.length) issues.push({ severity:'warning', code:'potential-undercuts', count:undercutFaces.length, message:'Faces point against the selected pull direction; review release direction or split strategy.' });
  if (lowDraftFaces.length) issues.push({ severity:'warning', code:'low-draft', count:lowDraftFaces.length, message:'Faces are near parallel to the pull direction; verify draft and surface friction.' });
  const score = Math.max(0, Math.min(100, 100 - (topology.watertightApprox ? 0 : 45) - Math.min(40, undercutFaces.length / Math.max(1,draft.faceCount) * 100) - Math.min(15, lowDraftFaces.length / Math.max(1,draft.faceCount) * 100) - Math.min(10,surface.degenerateTriangleCount/Math.max(1,draft.faceCount)*100)));
  return { schema:'pcp-mold-readiness-report/2', score, verdict:score>=85?'review-ready':score>=60?'needs-review':'high-risk', pullDirection:draft.pullDirection, minimumDraftDegrees, minWallMm, ...surface, topology, draft:{faceCount:draft.faceCount,facesNearPull:draft.facesNearPull,minimumAngleDeg:draft.minAngleDeg,maximumAngleDeg:draft.maxAngleDeg}, potentialUndercutFaceCount:undercutFaces.length, lowDraftFaceCount:lowDraftFaces.length, issues, recommendations:[...(topology.watertightApprox?[]:['Repair mesh boundaries and non-manifold edges before Boolean operations.']),...(surface.degenerateTriangleCount?['Remove or remesh degenerate triangles before mold generation.']:[]),...(undercutFaces.length?['Evaluate alternate pull directions or split the mold into additional parts.']:[]),...(lowDraftFaces.length?['Add draft where process and part geometry permit.']:[]), 'Confirm wall thickness with a dedicated thickness measurement; this report does not calculate local thickness.', 'Validate the final mold in the slicer and perform a physical release test.'], disclaimer:'Geometric screening only; not a simulation of material, pressure, temperature, friction, or production safety.'};
}

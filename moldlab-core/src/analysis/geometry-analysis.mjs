/** Lightweight geometric/fabrication analysis utilities. Values are estimates, not thermoforming simulation. */
export function analyseSolid(solid){
 if(!solid?.getMesh)throw new TypeError('Expected Manifold solid'); const mesh=solid.getMesh(); const n=mesh.numVert;
 const limits = { lower: [Infinity, Infinity, Infinity], upper: [-Infinity, -Infinity, -Infinity] };
 for (let vertexIndex = 0; vertexIndex < n; vertexIndex += 1) {
  const point = mesh.position(vertexIndex);
  for (const axis of [0, 1, 2]) {
   if (point[axis] < limits.lower[axis]) limits.lower[axis] = point[axis];
   if (point[axis] > limits.upper[axis]) limits.upper[axis] = point[axis];
  }
 }
 const min = limits.lower, max = limits.upper;
 const extents=max.map((v,i)=>v-min[i]); const volume=solid.volume(); const boundsVolume=extents.reduce((a,b)=>a*b,1);
 return {valid:solid.status()==='NoError',status:solid.status(),vertices:n,triangles:mesh.numTri,volumeMm3:volume,surfaceAreaMm2:solid.surfaceArea(),bounds:{min,max,extents},boundingBoxVolumeMm3:boundsVolume,fillRatio:boundsVolume?volume/boundsVolume:0,notes:['Fill ratio describes solid occupancy of the bounding box; it is not a forming simulation.']};
}
export function estimateMaterialMass(volumeMm3,densityGcm3){const v=Number(volumeMm3),d=Number(densityGcm3);if(!Number.isFinite(v)||v<0||!Number.isFinite(d)||d<=0)throw new RangeError('Volume and density must be valid');return v/1000*d}
export function estimatePrintTime({volumeMm3,printerFlowMm3PerSecond=8,setupMinutes=0}={}){const v=Number(volumeMm3),flow=Number(printerFlowMm3PerSecond),setup=Number(setupMinutes);if(!Number.isFinite(v)||v<0||!Number.isFinite(flow)||flow<=0||!Number.isFinite(setup)||setup<0)throw new RangeError('Invalid print estimate inputs');return {minutes:v/flow/60+setup,extrusionMinutes:v/flow/60,setupMinutes:setup,accuracy:'rough volumetric estimate; excludes travel, cooling, supports and slicer effects'} }
export function inspectMeshTopology(mesh){if(!mesh?.triVerts||!mesh?.numVert)throw new TypeError('Expected Manifold mesh');const tris=mesh.triVerts;const edgeMap=new Map();for(let i=0;i<tris.length;i+=3){const tri=[tris[i],tris[i+1],tris[i+2]];for(let j=0;j<3;j++){const a=tri[j],b=tri[(j+1)%3],key=a<b?`${a}:${b}`:`${b}:${a}`;edgeMap.set(key,(edgeMap.get(key)||0)+1)}}let boundary=0,nonManifold=0;for(const count of edgeMap.values()){if(count===1)boundary++;else if(count>2)nonManifold++}return {triangleCount:tris.length/3,uniqueEdges:edgeMap.size,boundaryEdges:boundary,nonManifoldEdges:nonManifold,watertightApprox:boundary===0&&nonManifold===0};}
export function computeDraftAngleReport(mesh,{pullDirection=[0,0,1],minimumDraftDegrees=3}={}){const tri=mesh.triVerts;if(!mesh.vertProperties||!tri)throw new TypeError('Expected Manifold mesh');const dir=pullDirection.map(Number),norm=Math.hypot(...dir);if(!norm)throw new RangeError('Pull direction cannot be zero');const d=dir.map(v=>v/norm),faces=[];let min=Infinity,max=-Infinity;for(let i=0;i<tri.length;i+=3){const a=mesh.position(tri[i]),b=mesh.position(tri[i+1]),c=mesh.position(tri[i+2]);const u=b.map((v,j)=>v-a[j]),w=c.map((v,j)=>v-a[j]);const cross=[u[1]*w[2]-u[2]*w[1],u[2]*w[0]-u[0]*w[2],u[0]*w[1]-u[1]*w[0]],len=Math.hypot(...cross)||1,normal=cross.map(v=>v/len),dot=Math.max(-1,Math.min(1,normal.reduce((s,v,j)=>s+v*d[j],0))),angle=Math.asin(dot)*180/Math.PI;min=Math.min(min,angle);max=Math.max(max,angle);faces.push({triangle:i/3,angleToPullDeg:angle,normal})}return {pullDirection:d,minimumDraftDegrees,faceCount:faces.length,minAngleDeg:min,maxAngleDeg:max,facesNearPull:faces.filter(f=>Math.abs(f.angleToPullDeg)<minimumDraftDegrees).length,faces};}

import { midpoint2D, centerOfBounds2D } from '../analysis/point-metrics.mjs?build=2.1.0';
/** PCP MoldLab 0.8.0: independent mold engineering helpers. Estimates are not physical simulations. */
const finite=(v,n,min=-Infinity)=>{const x=Number(v);if(!Number.isFinite(x)||x<min)throw new RangeError(`${n} must be finite and >= ${min}`);return x};
const vec3=(v,n)=>{if(!Array.isArray(v)||v.length!==3)throw new TypeError(`${n} must be a 3-vector`);return v.map((x,i)=>finite(x,`${n}[${i}]`))};
const boundsCheck=(b)=>{if(!b?.min||!b?.max)throw new TypeError('bounds.min and bounds.max required');const min=vec3(b.min,'bounds.min'),max=vec3(b.max,'bounds.max');if(min.some((v,i)=>v>=max[i]))throw new RangeError('Bounds must have positive extents');return{min,max,extent:max.map((v,i)=>v-min[i])}};
/** Candidate XY hole grid, edge-safe and with optional polygon keep-outs. */
export function generateAdaptiveVentGrid({width,depth,spacing=20,edgeMargin=6,keepouts=[],stagger=false}={}){width=finite(width,'width',0.1);depth=finite(depth,'depth',0.1);spacing=finite(spacing,'spacing',0.5);edgeMargin=finite(edgeMargin,'edgeMargin',0);if(edgeMargin*2>=Math.min(width,depth))throw new RangeError('edgeMargin too large');const points=[];let row=0;for(let y=-depth/2+edgeMargin;y<=depth/2-edgeMargin+1e-8;y+=spacing,row++){const shift=stagger&&row%2?spacing/2:0;for(let x=-width/2+edgeMargin+shift;x<=width/2-edgeMargin+1e-8;x+=spacing){if(keepouts.some(k=>x>=k.minX&&x<=k.maxX&&y>=k.minY&&y<=k.maxY))continue;points.push({id:`vent-${points.length+1}`,x:Number(x.toFixed(4)),y:Number(y.toFixed(4)),row})}}return{points,rows:row,spacingMm:spacing,edgeMarginMm:edgeMargin,removedByKeepout:keepouts.length,staggered:!!stagger};}
/** Simple vent density recommendation from supplied hotspot points; no thermal/flow solver. */
export function recommendVentDensity({hotspots=[],baseSpacing=24,minSpacing=8,maxSpacing=40,hotspotRadius=30}={}){baseSpacing=finite(baseSpacing,'baseSpacing',1);minSpacing=finite(minSpacing,'minSpacing',1);maxSpacing=finite(maxSpacing,'maxSpacing',minSpacing);hotspotRadius=finite(hotspotRadius,'hotspotRadius',0.1);const valid=hotspots.map((p,i)=>({id:p.id??`hotspot-${i+1}`,x:finite(p.x,'hotspot.x'),y:finite(p.y,'hotspot.y'),severity:finite(p.severity??1,'hotspot.severity',0)}));return{zones:valid.map(p=>({ ...p,recommendedSpacingMm:Math.max(minSpacing,Math.min(maxSpacing,baseSpacing/(1+Math.min(3,p.severity)))),radiusMm:hotspotRadius,priority:p.severity>=2?'high':p.severity>=1?'medium':'low'})),baseSpacingMm:baseSpacing,method:'heuristic severity weighting'};}
/** Grid of coolant/air routing centerlines with excluded areas. */
export function generateCoolingPathGrid({bounds,spacing=25,edgeOffset=5,orientation='cross',keepouts=[]}={}){const b=boundsCheck(bounds);spacing=finite(spacing,'spacing',0.5);edgeOffset=finite(edgeOffset,'edgeOffset',0);if(edgeOffset*2>=Math.min(b.extent[0],b.extent[1]))throw new RangeError('edgeOffset too large');const paths=[];const add=(axis,start,end)=>{const mid = midpoint2D(start, end);if(keepouts.some(k=>mid[0]>=k.minX&&mid[0]<=k.maxX&&mid[1]>=k.minY&&mid[1]<=k.maxY))return;paths.push({id:`cool-${paths.length+1}`,axis,start,end,lengthMm:Math.hypot(end[0]-start[0],end[1]-start[1])})};const x0=b.min[0]+edgeOffset,x1=b.max[0]-edgeOffset,y0=b.min[1]+edgeOffset,y1=b.max[1]-edgeOffset;if(orientation==='x'||orientation==='cross')for(let y=y0;y<=y1+1e-8;y+=spacing)add('x',[x0,y],[x1,y]);if(orientation==='y'||orientation==='cross')for(let x=x0;x<=x1+1e-8;x+=spacing)add('y',[x,y0],[x,y1]);if(!['x','y','cross'].includes(orientation))throw new RangeError('orientation must be x, y or cross');return{paths,totalLengthMm:paths.reduce((s,p)=>s+p.lengthMm,0),spacingMm:spacing,orientation};}
/** Place a regular set of registration pins on the requested XY envelope edges. */
export function planEdgeConnectors({
  bounds,
  edges = ['x-min', 'x-max', 'y-min', 'y-max'],
  countPerEdge = 3,
  margin = 12,
  diameter = 6,
  clearance = 0.25,
} = {}) {
  const envelope = boundsCheck(bounds);
  const count = Math.floor(finite(countPerEdge, 'countPerEdge', 1));
  const inset = finite(margin, 'margin', 0);
  const pinDiameter = finite(diameter, 'diameter', 0.1);
  const radialClearance = finite(clearance, 'clearance', 0);
  const envelopeCenter = centerOfBounds2D(envelope);
  const pins = [];

  for (const edgeName of edges) {
    const fixedAxis = edgeName.startsWith('x') ? 0 : edgeName.startsWith('y') ? 1 : -1;
    if (fixedAxis < 0) throw new RangeError(`Unsupported edge ${edgeName}`);
    const travelAxis = 1 - fixedAxis;
    const travelLength = envelope.extent[travelAxis];
    const availableLength = travelLength - inset * 2;
    if (availableLength <= 0) throw new RangeError(`Margin too large for ${edgeName}`);

    const fixedCoordinate = edgeName.endsWith('min')
      ? envelope.min[fixedAxis]
      : envelope.max[fixedAxis];
    for (let slot = 0; slot < count; slot += 1) {
      const fraction = (slot + 1) / (count + 1);
      const center = [envelopeCenter[0], envelopeCenter[1], envelope.min[2]];
      center[fixedAxis] = fixedCoordinate;
      center[travelAxis] = envelope.min[travelAxis] + inset + availableLength * fraction;
      pins.push({
        id: `edge-connector-${pins.length + 1}`,
        edge: edgeName,
        center,
        pinDiameterMm: pinDiameter,
        holeDiameterMm: pinDiameter + radialClearance,
        clearanceMm: radialClearance,
      });
    }
  }
  return pins;
}
/** XY footprint overlap test for assembly objects; touching counts as non-overlap. */
export function detectFootprintCollisions(items,{gap=0}={}){gap=finite(gap,'gap',0);if(!Array.isArray(items))throw new TypeError('items array required');const valid=items.map((it,i)=>{const b=boundsCheck(it.bounds);return{id:it.id??`item-${i+1}`,bounds:b}});const collisions=[];for(let i=0;i<valid.length;i++)for(let j=i+1;j<valid.length;j++){const a=valid[i].bounds,b=valid[j].bounds;const overlapX=a.min[0]<b.max[0]+gap&&a.max[0]+gap>b.min[0],overlapY=a.min[1]<b.max[1]+gap&&a.max[1]+gap>b.min[1],overlapZ=a.min[2]<b.max[2]&&a.max[2]>b.min[2];if(overlapX&&overlapY&&overlapZ)collisions.push({a:valid[i].id,b:valid[j].id,overlapXY:true,overlapZ:true})}return{checked:valid.length,pairCount:valid.length*(valid.length-1)/2,collisions,collisionCount:collisions.length,clear:collisions.length===0};}
/** Evaluates four orthogonal bed orientations by footprint area and height. */
export function rankPrintOrientations(size,{bed=[220,220,250],margin=5}={}){const s=vec3(size,'size'),b=vec3(bed,'bed');margin=finite(margin,'margin',0);const orientations=[{name:'Z-up',size:s},{name:'X-up',size:[s[1],s[2],s[0]]},{name:'Y-up',size:[s[0],s[2],s[1]]},{name:'XY-rotated',size:[s[1],s[0],s[2]]}].map(o=>({...o,fit:o.size.every((v,i)=>v<=b[i]-2*margin),footprintMm2:o.size[0]*o.size[1],heightMm:o.size[2],score:o.size[0]*o.size[1]+o.size[2]*0.15}));return orientations.sort((a,b)=>Number(b.fit)-Number(a.fit)||a.score-b.score);}
/** Produces a mold workflow checklist and warnings from dimensions/settings. */
export function buildMoldReadinessChecklist({bounds,drawDepth=0,draftAngleDeg=5,ventCount=0,wallThickness=3,minimumWallThickness=2,splitRequired=false,connectorCount=0,material='unknown'}={}){const b=boundsCheck(bounds);drawDepth=finite(drawDepth,'drawDepth',0);draftAngleDeg=finite(draftAngleDeg,'draftAngleDeg',0);ventCount=Math.floor(finite(ventCount,'ventCount',0));wallThickness=finite(wallThickness,'wallThickness',0.1);minimumWallThickness=finite(minimumWallThickness,'minimumWallThickness',0.1);connectorCount=Math.floor(finite(connectorCount,'connectorCount',0));const tasks=[{id:'dimensions',label:'Verify overall dimensions',status:'ready',detail:`Envelope ${b.extent.map(x=>x.toFixed(2)).join(' × ')} mm`},{id:'draft',label:'Check draft angle',status:draftAngleDeg>=3?'ready':'warning',detail:`Configured ${draftAngleDeg}°; practical starting target is often >=3°, depending on shape/material`},{id:'walls',label:'Check wall thickness',status:wallThickness>=minimumWallThickness?'ready':'warning',detail:`${wallThickness} mm vs minimum configured ${minimumWallThickness} mm`},{id:'vacuum',label:'Check vacuum vents',status:ventCount>0?'ready':'warning',detail:`${ventCount} vents planned`},{id:'split',label:'Check assembly split',status:splitRequired?(connectorCount>0?'ready':'warning'):'not-required',detail:splitRequired?`${connectorCount} registration connectors`:'Single-part mold'},{id:'material',label:'Confirm material and process',status:material==='unknown'?'warning':'ready',detail:`Material: ${material}`},{id:'depth',label:'Review draw depth',status:drawDepth>0?'ready':'warning',detail:drawDepth>0?`${drawDepth} mm draw depth`:'Draw depth has not been specified'}];return{items:tasks,readyCount:tasks.filter(t=>t.status==='ready').length,warningCount:tasks.filter(t=>t.status==='warning').length,overall:tasks.some(t=>t.status==='warning')?'review-required':'ready',notice:'Checklist is an engineering aid and does not replace physical trials.'};}
/** Generic project manifest generator for portable versioned work. */
export function createMoldProjectManifest({name='Untitled Mold',version='0.8.0',units='mm',materials=[],operations=[],notes='',createdAt=null}={}){if(!Array.isArray(materials)||!Array.isArray(operations))throw new TypeError('materials and operations must be arrays');return{name,engine:'PCP MoldLab Independent Engine',engineVersion:'0.8.0',projectVersion:version,units,materials:[...materials],operations:operations.map((o,i)=>({id:o.id??`op-${i+1}`,type:o.type??'custom',enabled:o.enabled!==false,parameters:o.parameters??{}})),notes,createdAt,manifestSchema:1};}
/** Cost and material consumption estimator for a mold blank, not slicer data. */
export function estimateMoldMaterial({volumeMm3,densityGcm3=1.24,materialCostPerKg=20,printFlowMm3s=8,setupMinutes=0,failedPrintReservePercent=0}={}){const v=finite(volumeMm3,'volumeMm3',0),d=finite(densityGcm3,'densityGcm3',0.01),cost=finite(materialCostPerKg,'materialCostPerKg',0),flow=finite(printFlowMm3s,'printFlowMm3s',0.01),setup=finite(setupMinutes,'setupMinutes',0),reserve=finite(failedPrintReservePercent,'failedPrintReservePercent',0);const mass=v/1000*d,rawCost=mass/1000*cost,time=v/flow/60+setup;return{volumeMm3:v,massG:mass,materialCost:rawCost,reservePercent:reserve,reservedCost:rawCost*reserve/100,totalEstimatedMaterialCost:rawCost*(1+reserve/100),estimatedMinutes:time,estimateNotice:'Rough volume-based estimate; excludes slicer overhead, supports and real machine data'};}
/** Multi-zone draw-risk map by supplied severity polygons represented as axis-aligned boxes. */
export function classifyDrawRiskZones(zones,{highThreshold=2,mediumThreshold=1}={}){highThreshold=finite(highThreshold,'highThreshold',0);mediumThreshold=finite(mediumThreshold,'mediumThreshold',0);if(!Array.isArray(zones))throw new TypeError('zones must be an array');return zones.map((z,i)=>{const score=finite(z.score??0,'zone.score',0);const box=boundsCheck(z.bounds);return{id:z.id??`zone-${i+1}`,score,category:score>=highThreshold?'high':score>=mediumThreshold?'medium':'low',areaMm2:box.extent[0]*box.extent[1],bounds:box,advice:score>=highThreshold?'Consider reducing draw depth, increasing radius, or reviewing sheet size.':score>=mediumThreshold?'Review material distribution and corner radii.':'No elevated heuristic risk flagged.'}});}
/** Validate generic mesh statistics and return a compact manufacturability summary. */
export function makeMeshHealthReport({mesh,solidStatus='unknown',volumeMm3=null,surfaceAreaMm2=null}={}){if(!mesh||!Number.isFinite(mesh.numVert)||!Number.isFinite(mesh.numTri))throw new TypeError('mesh with numVert and numTri required');const validIndices=mesh.triVerts?mesh.triVerts.every(i=>Number.isInteger(i)&&i>=0&&i<mesh.numVert):null;return{vertices:mesh.numVert,triangles:mesh.numTri,indices:mesh.triVerts?.length??null,indicesValid:validIndices,solidStatus,volumeMm3:volumeMm3===null?null:finite(volumeMm3,'volumeMm3',0),surfaceAreaMm2:surfaceAreaMm2===null?null:finite(surfaceAreaMm2,'surfaceAreaMm2',0),healthy:validIndices===true&&solidStatus==='NoError',checks:{nonEmpty:mesh.numVert>0&&mesh.numTri>0,indexRange:validIndices,manifoldStatus:solidStatus==='NoError'},notice:'Mesh health checks are limited to supplied mesh data and solid status.'};}

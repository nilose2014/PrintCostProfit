/** MoldLab 1.9.0: automatic positive/female thermoforming toolset from a Manifold source solid. */
import { describeSolid } from '../geometry/manifold-runtime.mjs';
import { exportBinaryStl } from '../export/mesh-export.mjs';

const finite=(v,n,min=0)=>{const x=Number(v);if(!Number.isFinite(x)||x<min)throw new RangeError(`${n} must be finite and >= ${min}`);return x};
const vec3=v=>Array.isArray(v)&&v.length===3&&v.every(x=>Number.isFinite(Number(x)))?v.map(Number):(()=>{throw new TypeError('Expected finite xyz vector')})();
const bbox=s=>{const b=s.boundingBox();return{min:b.min.map(Number),max:b.max.map(Number),size:b.max.map((x,i)=>x-b.min[i])}};
const pointInRing=(p,ring)=>{let inside=false;for(let i=0,j=ring.length-1;i<ring.length;j=i++){const [xi,yi]=ring[i],[xj,yj]=ring[j];const cross=((yi>p[1])!==(yj>p[1]))&&(p[0]<(xj-xi)*(p[1]-yi)/(yj-yi+1e-30)+xi);if(cross)inside=!inside}return inside};
const dist2=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const ringContains=(p,rings)=>rings.reduce((inside,ring)=>pointInRing(p,ring)?!inside:inside,false);
function makeVentsFromProjection(source,options){
 const cs=source.project();try{
  const rings=cs.toPolygons().map(poly=>poly.map(p=>[Number(p[0]),Number(p[1])])).filter(r=>r.length>=3);
  if(!rings.length)return[];const b=bbox(source),pitch=finite(options.ventSpacingMm??12,'ventSpacingMm',3),inset=finite(options.ventInsetMm??3,'ventInsetMm',0),points=[];
  for(let x=b.min[0]+inset;x<=b.max[0]-inset;x+=pitch)for(let y=b.min[1]+inset;y<=b.max[1]-inset;y+=pitch){if(ringContains([x,y],rings)&&!points.some(p=>dist2([x,y],[p.x,p.y])<pitch*0.62))points.push({x:+x.toFixed(4),y:+y.toFixed(4),id:`auto-vent-${points.length+1}`,contourCount:rings.length})}
  // Add contour-edge samples so narrow features are not missed by the coarse grid.
  const edgePitch=Math.max(3,pitch*0.8);for(const ring of rings)for(let i=0;i<ring.length;i++){const a=ring[i],c=ring[(i+1)%ring.length],len=dist2(a,c),steps=Math.max(1,Math.ceil(len/edgePitch));for(let k=1;k<steps;k++){const t=k/steps,p=[a[0]+(c[0]-a[0])*t,a[1]+(c[1]-a[1])*t];if(ringContains(p,rings)&&!points.some(q=>dist2(p,[q.x,q.y])<Math.max(2,pitch*0.5)))points.push({x:+p[0].toFixed(4),y:+p[1].toFixed(4),id:`edge-vent-${points.length+1}`,contourCount:rings.length})}}
  return points;
 }finally{cs.delete()}
}
function routeVentBranches(vents,grid,spacing){
 const branches=[];for(const v of vents){let best=null,bestD=Infinity;for(const ch of grid){const candidates=[[v.x,ch.start[1]],[ch.start[0],v.y],[ch.end[0],v.y],[ch.end[0],ch.start[1]]];for(const p of candidates){const d=dist2([v.x,v.y],p);if(d<bestD){bestD=d;best=p}}}if(best&&bestD>0.1)branches.push({id:`vent-branch-${branches.length+1}`,start:[v.x,v.y],end:[best[0],best[1]],ventId:v.id,routeLengthMm:+bestD.toFixed(4)})}return branches;
}
function routePortToGrid(portXY,bounds,spacing,inset){
 const w=bounds.size[0],d=bounds.size[1],x0=-w/2+inset,x1=w/2-inset,y0=-d/2+inset,y1=d/2-inset;
 const px=Math.max(x0,Math.min(x1,Number(portXY[0]))),py=Math.max(y0,Math.min(y1,Number(portXY[1])));
 const gx=x0+Math.round((px-x0)/spacing)*spacing,gy=y0+Math.round((py-y0)/spacing)*spacing;
 return[{id:'port-route-x',start:[px,py],end:[gx,py]},{id:'port-route-y',start:[gx,py],end:[gx,gy]}].filter(r=>dist2(r.start,r.end)>0.5);
}
function makePathCutter(runtime,paths,z,diameter){const parts=[];try{for(const path of paths){const a=path.start,b=path.end,dx=b[0]-a[0],dy=b[1]-a[1],len=Math.hypot(dx,dy);if(len<1e-4)continue;const angle=Math.atan2(dy,dx)*180/Math.PI;parts.push(runtime.Manifold.cylinder(len,diameter/2,diameter/2,24).translate([0,0,-len/2]).rotate([0,90,angle]).translate([(a[0]+b[0])/2,(a[1]+b[1])/2,z]))}return parts.length?runtime.Manifold.union(parts):null}finally{for(const p of parts)try{p.delete()}catch{}}}
function normalizedSource(source,rotation=[0,0,0]){let rotated=source.clone();if(rotation.some(v=>Number(v)!==0)){const r=rotated.rotate(rotation);rotated.delete();rotated=r}const b=bbox(rotated);const normalized=rotated.translate([-((b.min[0]+b.max[0])/2),-((b.min[1]+b.max[1])/2),-b.min[2]]);rotated.delete();return{solid:normalized,bounds:bbox(normalized),rotation:rotation.map(Number)}}
function createPlate(runtime,w,d,h){return runtime.Manifold.cube([w,d,h],true).translate([0,0,h/2] )}
function cylinderBetween(runtime,a,b,r,segments=24){const len=dist2(a,b);const dx=b[0]-a[0],dy=b[1]-a[1],ang=Math.atan2(dy,dx)*180/Math.PI;return runtime.Manifold.cylinder(len,r,r,segments).translate([0,0,-len/2]).rotate([0,90,ang]).translate([(a[0]+b[0])/2,(a[1]+b[1])/2,a[2]])}
function xyCylinder(runtime,x,y,z,h,r,segments=32){return runtime.Manifold.cylinder(h,r,r,segments).translate([x,y,z] )}
function buildChannels(bounds,spacing=22,inset=6){const w=bounds.size[0],d=bounds.size[1],x0=-w/2+inset,x1=w/2-inset,y0=-d/2+inset,y1=d/2-inset;if(x1<=x0||y1<=y0)return[];const channels=[];for(let y=y0;y<=y1+1e-6;y+=spacing)channels.push({id:`channel-x-${channels.length+1}`,start:[x0,y],end:[x1,y]});for(let x=x0;x<=x1+1e-6;x+=spacing)channels.push({id:`channel-y-${channels.length+1}`,start:[x,y0],end:[x,y1]});return channels}
function makeChannelCutter(runtime,channels,z,diameter){const parts=[];try{for(const ch of channels){const dx=ch.end[0]-ch.start[0],dy=ch.end[1]-ch.start[1],len=Math.hypot(dx,dy);if(len<1e-5)continue;const angle=Math.atan2(dy,dx)*180/Math.PI;parts.push(runtime.Manifold.cylinder(len,diameter/2,diameter/2,24).translate([0,0,-len/2]).rotate([0,90,angle]).translate([(ch.start[0]+ch.end[0])/2,(ch.start[1]+ch.end[1])/2,z]))}return parts.length?runtime.Manifold.union(parts):null}finally{for(const p of parts)try{p.delete()}catch{}}}
function addPins(runtime,baseSolid,points,pinZ,pinHeight,pinRadius){const pins=[];try{for(const [x,y] of points)pins.push(xyCylinder(runtime,x,y,pinZ,pinHeight,pinRadius));return runtime.Manifold.union([baseSolid,...pins])}finally{for(const p of pins)try{p.delete()}catch{}}}
function makeThroughHolePattern(outerW,outerD,wall,pinInset,pinRadius,holeRadius,socketClearance=0){
 // Fixing holes belong at the centre of each flange side, not beside the
 // cavity corners. Corner locations are reserved for the registration pins.
 const halfFlange=wall/2;
 const minimumWeb=0.75;
 if(halfFlange-holeRadius<minimumWeb)throw new RangeError('Flange too small for safe side-centred mounting holes; increase wall thickness or reduce screw-hole diameter');
 if(pinInset-pinRadius-socketClearance<minimumWeb)throw new RangeError('Flange too small for registration pins and matching sockets; increase wall thickness or reduce pin diameter');
 const x=outerW/2-halfFlange,y=outerD/2-halfFlange;
 if(x<=2||y<=2)throw new RangeError('Flange too small for the independent screw-hole pattern');
 const pts=[[0,-y],[x,0],[0,y],[-x,0]];
 const pinPts=[[-outerW/2+pinInset,-outerD/2+pinInset],[outerW/2-pinInset,-outerD/2+pinInset],[outerW/2-pinInset,outerD/2-pinInset],[-outerW/2+pinInset,outerD/2-pinInset]];
 for(const p of pts)if(pinPts.some(q=>Math.hypot(p[0]-q[0],p[1]-q[1])<holeRadius+pinRadius+minimumWeb))throw new RangeError('Mounting holes collide with registration pins; increase flange dimensions');
 return pts;
}
function cutThroughHoles(runtime,solid,points,z0,z1,diameter){const cutters=points.map(([x,y])=>xyCylinder(runtime,x,y,(z0+z1)/2,z1-z0+0.2,diameter/2,48));try{const union=runtime.Manifold.union(cutters);try{return solid.subtract(union)}finally{union.delete()}}finally{for(const c of cutters)try{c.delete()}catch{}}}
/**
 * Generate an automatic positive former and female vacuum-forming cavity from a source solid.
 * This creates manufacturable geometry, not a thermoforming physics simulation.
 * Caller owns result.male and result.female and must call disposeAutoThermoformingMold.
 */
export function buildAutoThermoformingMold(runtime,sourceSolid,options={}){
 if(!runtime?.Manifold?.cube||!runtime?.Manifold?.cylinder||!sourceSolid?.clone)throw new TypeError('Manifold runtime and source solid required');
 const wall=finite(options.wallMm??12,'wallMm',2),base=finite(options.baseMm??8,'baseMm',2),clearance=finite(options.clearanceMm??0.35,'clearanceMm',0),pinD=finite(options.pinDiameterMm??5,'pinDiameterMm',1),pinH=finite(options.pinHeightMm??5,'pinHeightMm',1),socketClearance=finite(options.pinClearanceMm??0.25,'pinClearanceMm',0),ventD=finite(options.ventDiameterMm??1.2,'ventDiameterMm',0.3),channelD=finite(options.channelDiameterMm??2.5,'channelDiameterMm',0.5),channelDepth=finite(options.channelDepthMm??2.2,'channelDepthMm',0.5),channelSpacing=finite(options.channelSpacingMm??22,'channelSpacingMm',5),portD=finite(options.portDiameterMm??8,'portDiameterMm',2),screwHoleD=finite(options.screwHoleDiameterMm??options.mountHoleDiameterMm??4.5,'screwHoleDiameterMm',2),mountHoleD=screwHoleD,portXY=options.portXY??[0,0],rotation=vec3(options.rotationDeg??[0,0,0]);
 if(!Array.isArray(portXY)||portXY.length!==2||portXY.some(v=>!Number.isFinite(Number(v))))throw new TypeError('portXY must be [x,y]');
 const owns=[];const own=s=>{if(s?.delete)owns.push(s);return s};let norm=null,male=null,female=null;
 try{
  const normalized=normalizedSource(sourceSolid,rotation);norm=own(normalized.solid);const b=normalized.bounds;const [w,d,h]=b.size;if(w<=0||d<=0||h<=0)throw new Error('Source solid has zero-size bounds');
  const outerW=w+2*wall,outerD=d+2*wall,scale=1+2*clearance/Math.max(1,Math.min(w,d)),scaledHeight=h*scale,blockH=base+scaledHeight;const pinInset=Math.max(1,wall/2);const pinXY=[[-outerW/2+pinInset,-outerD/2+pinInset],[outerW/2-pinInset,-outerD/2+pinInset],[outerW/2-pinInset,outerD/2-pinInset],[-outerW/2+pinInset,outerD/2-pinInset]];const screwXY=makeThroughHolePattern(outerW,outerD,wall,pinInset,pinD/2,screwHoleD/2,socketClearance);
  // Male: flat backing plus normalized master, and four flange registration pins.
  const malePlate=own(createPlate(runtime,outerW,outerD,base));const master=own(norm.translate([0,0,base]));const maleUnion=own(runtime.Manifold.union([malePlate,master]));const maleWithPins=own(addPins(runtime,maleUnion,pinXY,base,pinH,pinD/2));male=own(cutThroughHoles(runtime,maleWithPins,screwXY,0,base+pinH+0.2,screwHoleD));
  // Female: full block; the scaled master is a clearance approximation, not a true offset surface.
  const femaleBlank=own(createPlate(runtime,outerW,outerD,blockH));const cavity=own(norm.scale(scale).translate([0,0,base]));let femaleCut=own(femaleBlank.subtract(cavity));
  const vents=options.vents==='auto'||options.vents==null?makeVentsFromProjection(norm,options):options.vents.map((p,i)=>({x:Number(p.x),y:Number(p.y),id:p.id??`vent-${i+1}`}));
  const channels=options.channels??buildChannels({size:[outerW,outerD]},channelSpacing,wall/2);
  const ventBranches=options.vents==='auto'||options.vents==null?routeVentBranches(vents,channels,channelSpacing):[];const portRoutes=options.portXY?routePortToGrid(portXY,{size:[outerW,outerD]},channelSpacing,wall/2):[];const routedChannels=[...channels,...ventBranches,...portRoutes];
  const channelZ=Math.max(0.35,base-channelDepth/2);const channelCut=own(makeChannelCutter(runtime,routedChannels,channelZ,channelD));if(channelCut){const next=own(femaleCut.subtract(channelCut));femaleCut=next}
  // Port is a vertical bore from the underside to the channel plane.
  const portHeight=Math.max(blockH+0.2,base+channelD,channelDepth+channelD);const portCut=own(xyCylinder(runtime,Number(portXY[0]),Number(portXY[1]),portHeight/2-0.1,portHeight,portD/2,48));const afterPort=own(femaleCut.subtract(portCut));femaleCut=afterPort;
  const ventCutters=[];for(const v of vents)ventCutters.push(own(xyCylinder(runtime,v.x,v.y,(blockH+0.2)/2-0.1,blockH+0.2,ventD/2,24)));
  let finalFemale=femaleCut;if(ventCutters.length){const ventUnion=own(runtime.Manifold.union(ventCutters));finalFemale=own(femaleCut.subtract(ventUnion))}
  // The female half needs four matching blind-through registration sockets at
  // the exact XY coordinates of the male pins. The screw/fixing pattern is
  // independent and centred on the four flange sides in BOTH halves.
  const socketD=pinD+2*socketClearance;
  const socketCutters=pinXY.map(([x,y])=>own(xyCylinder(runtime,x,y,-0.1,blockH+0.2,socketD/2,48)));
  const socketUnion=own(runtime.Manifold.union(socketCutters));
  const femaleWithSockets=own(finalFemale.subtract(socketUnion));
  const mountHoleCutters=screwXY.map(([x,y])=>own(xyCylinder(runtime,x,y,-0.1,blockH+0.2,screwHoleD/2,48)));
  const mountHoleUnion=own(runtime.Manifold.union(mountHoleCutters));
  const femaleRegistered=own(femaleWithSockets.subtract(mountHoleUnion));
  const maleReport=describeSolid(male),femaleReport=describeSolid(femaleRegistered);if(maleReport.status!=='NoError'||femaleReport.status!=='NoError')throw new Error(`Invalid generated solids: male=${maleReport.status}, female=${femaleReport.status}`);
  const components=[{id:'male-former',name:'Positive former',solid:male,geometry:maleReport},{id:'female-vacuum-cavity',name:'Female vacuum cavity',solid:femaleRegistered,geometry:femaleReport}];
  const result={schema:'pcp-auto-thermoforming-mold-1.9.0',version:'1.9.0',designName:String(options.designName??'Automatic thermoforming mold'),source:describeSolid(sourceSolid),normalizedSource:describeSolid(norm),parameters:{wallMm:wall,baseMm:base,clearanceMm:clearance,clearanceMethod:'uniform scale approximation',pinDiameterMm:pinD,pinHeightMm:pinH,pinClearanceMm:socketClearance,mountHoleDiameterMm:mountHoleD,screwHoleDiameterMm:screwHoleD,ventDiameterMm:ventD,channelDiameterMm:channelD,channelDepthMm:channelDepth,channelSpacingMm:channelSpacing,portDiameterMm:portD,portXY:[Number(portXY[0]),Number(portXY[1])],rotationDeg:rotation},features:{vents,channels,ventBranches,portRoutes,routedChannels,registrationPins:pinXY.map((p,i)=>({id:`pin-${i+1}`,xy:p,diameterMm:pinD})),registrationSockets:pinXY.map((p,i)=>({id:`pin-socket-${i+1}`,xy:p,diameterMm:+socketD.toFixed(4),through:true,matchedPin:`pin-${i+1}`})),mountingHoles:screwXY.map((p,i)=>({id:`mount-hole-${i+1}`,xy:p,diameterMm:mountHoleD,through:true,pattern:'four-side-centred'})),screwHoles:screwXY.map((p,i)=>({id:`screw-hole-${i+1}`,xy:p,diameterMm:screwHoleD,through:true,pattern:'four-side-centred'})),port:{xy:[Number(portXY[0]),Number(portXY[1])],diameterMm:portD}},parts:components,summary:{partCount:2,volumesMm3:components.map(p=>p.geometry.volumeMm3),totalVolumeMm3:+components.reduce((s,p)=>s+p.geometry.volumeMm3,0),totalTriangles:components.reduce((s,p)=>s+p.geometry.triangles,0)},warnings:[...(vents.length===0?['No vents generated; vacuum may not reach the cavity']:[]),...(channels.length===0?['No channels generated']:[]),'Clearance is approximated by scaling the source mesh.'
  ,'Vent placement is contour-aware but remains a geometric heuristic.'
  ,'Four side-centred mounting holes are aligned in both halves; four female sockets match the male registration pins.' ,'Vent branches and port routing use 2D axis-aligned paths; flow balance is not simulated.','Vacuum flow, sealing, sheet draw, and structural strength are not simulated.'],exportSTL:()=>components.map(p=>({id:p.id,name:p.name,bytes:exportBinaryStl(p.solid,{header:`PCP MoldLab 1.9.0 ${p.id}`}),triangles:p.solid.numTri(),volumeMm3:+p.solid.volume().toFixed(5)})),ownedSolids:components.map(p=>p.solid),dispose(){disposeAutoThermoformingMold(this)}};
  // Ownership transfer for final pair; intermediates are freed.
  for(const s of owns)if(s!==male&&s!==femaleRegistered)try{s.delete()}catch{};return result;
 }catch(error){for(const s of owns.reverse())try{s.delete()}catch{};throw error}
}
export function summarizeAutoThermoformingMold(result){if(result?.schema!=='pcp-auto-thermoforming-mold-1.9.0')throw new TypeError('1.9 automatic mold result required');return{schema:result.schema,version:result.version,designName:result.designName,source:result.source,normalizedSource:result.normalizedSource,parameters:result.parameters,features:result.features,parts:result.parts.map(p=>({id:p.id,name:p.name,geometry:p.geometry})),summary:result.summary,warnings:result.warnings}};
export function disposeAutoThermoformingMold(result){if(!result?.ownedSolids)return 0;let n=0;for(const s of result.ownedSolids)try{s.delete();n++}catch{}result.ownedSolids=[];return n};
export function createAutoMoldPCPManifest(result,{projectName=result?.designName??'MoldLab AutoMold'}={}){const s=summarizeAutoThermoformingMold(result);return{schema:'pcp-moldlab-automold-manifest-1.9.0',version:'1.9.0',projectName,units:'mm',mold:s,importTargets:s.parts.map(p=>({id:p.id,fileName:`${projectName.replace(/[^a-z0-9_-]/gi,'_')}_${p.id}.stl`,format:'STL',geometry:p.geometry})),costInputs:{filamentGrams:null,printTimeMinutes:null,material:null,printer:null},integrationNotes:['Import each STL component into PCP.','Replace volume-based estimates with slicer-derived grams/time after slicing.']}};

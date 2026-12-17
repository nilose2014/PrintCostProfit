import { cross3 as cross } from '../geometry/vector3.mjs?build=2.1.0';
/** PCP MoldLab 0.7 advanced manufacturing planning. These are estimates, not physical simulation. */
const n=(v,name,min=-Infinity)=>{const x=Number(v);if(!Number.isFinite(x)||x<min)throw new RangeError(`${name} must be finite and >= ${min}`);return x};
const vec=(v,name)=>{if(!Array.isArray(v)||v.length!==3||v.some(x=>!Number.isFinite(Number(x))))throw new TypeError(`${name} must be a finite 3-vector`);return v.map(Number)};
const norm=v=>Math.hypot(...v);
const unit=v=>{const l=norm(v);if(l<1e-12)throw new RangeError('Direction cannot be zero');return v.map(x=>x/l)};
const sub=(a,b)=>a.map((x,i)=>x-b[i]);
const dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0);

/** Heuristic face orientation scan: highlights faces facing away from the pull direction. */
export function analyzePotentialUndercuts(mesh,{pullDirection=[0,0,1],thresholdDegrees=5}={}){
 if(!mesh?.triVerts||!mesh?.position)throw new TypeError('Expected mesh with triangle and position data');const d=unit(vec(pullDirection,'pullDirection'));thresholdDegrees=n(thresholdDegrees,'thresholdDegrees',0);const tri=mesh.triVerts;const records=[];let likely=0,near=0;
 for(let i=0;i<tri.length;i+=3){const a=mesh.position(tri[i]),b=mesh.position(tri[i+1]),c=mesh.position(tri[i+2]);const normal=unit(cross(sub(b,a),sub(c,a)));const cosine=Math.max(-1,Math.min(1,dot(normal,d)));const angle=Math.acos(cosine)*180/Math.PI;const classification=angle>90+thresholdDegrees?'potential-undercut':angle<90-thresholdDegrees?'release-facing':'transition';if(classification==='potential-undercut')likely++;if(classification==='transition')near++;records.push({triangle:i/3,angleToPullDeg:angle,classification,normal});}
 return {pullDirection:d,thresholdDegrees,triangleCount:records.length,potentialUndercutFaces:likely,transitionFaces:near,faces:records,warning:'Directional face classification only. True undercut detection requires visibility/ray casting and a complete solid context.'};
}
/** Estimates local sheet draw/stretch using 3D triangle area / XY projected area. */
export function estimateSheetDraw(mesh,{initialThicknessMm=1,minimumThicknessMm=0.15,xyTolerance=1e-8}={}){
 if(!mesh?.triVerts||!mesh?.position)throw new TypeError('Expected mesh with triangle and position data');initialThicknessMm=n(initialThicknessMm,'initialThicknessMm',0.01);minimumThicknessMm=n(minimumThicknessMm,'minimumThicknessMm',0.01);const tri=mesh.triVerts;const bins=[];let area3=0,area2=0,ignored=0,minimum=Infinity,maximum=0;
 for(let i=0;i<tri.length;i+=3){const a=mesh.position(tri[i]),b=mesh.position(tri[i+1]),c=mesh.position(tri[i+2]);const ab=sub(b,a),ac=sub(c,a);const A3=norm(cross(ab,ac))/2;const A2=Math.abs(ab[0]*ac[1]-ab[1]*ac[0])/2;area3+=A3;if(A2<=xyTolerance){ignored++;continue;}area2+=A2;const ratio=Math.max(1,A3/A2),thickness=initialThicknessMm/ratio;minimum=Math.min(minimum,thickness);maximum=Math.max(maximum,thickness);bins.push({triangle:i/3,area3dMm2:A3,projectedAreaMm2:A2,drawRatio:ratio,estimatedThicknessMm:thickness,belowMinimum:thickness<minimumThicknessMm});}
 return {initialThicknessMm,minimumThicknessMm,triangleCount:tri.length/3,area3dMm2:area3,projectedAreaMm2:area2,averageAreaRatio:area2?area3/area2:0,estimatedMinThicknessMm:Number.isFinite(minimum)?minimum:null,estimatedMaxThicknessMm:maximum||null,trianglesBelowMinimum:bins.filter(b=>b.belowMinimum).length,ignoredNearVerticalTriangles:ignored,triangles:bins,warning:'Simplified area-ratio estimate. Does not model temperature, material rheology, pressure, friction, or time-dependent forming.'};
}
/** Computes a printable assembly layout using explicit bounds and keepout margins. */
export function planAssemblyLayout({components,bed=[220,220,250],margin=5,spacing=3,allowRotateXY=true}={}){
 if(!Array.isArray(components)||!components.length)throw new TypeError('components must be a non-empty array');const B=bed.map((x,i)=>n(x,`bed[${i}]`,0.1)),m=n(margin,'margin',0),s=n(spacing,'spacing',0);const usable=[B[0]-2*m,B[1]-2*m,B[2]-2*m];if(usable.some(x=>x<=0))throw new RangeError('Margin exceeds bed size');
 const sorted=components.map((c,i)=>{if(!c?.size||c.size.length!==3)throw new TypeError(`component ${i} needs size [x,y,z]`);const size=c.size.map((v,j)=>n(v,`component ${i} size[${j}]`,0.1));return{id:c.id??`component-${i+1}`,size,name:c.name??c.id??`Component ${i+1}`}}).sort((a,b)=>b.size[0]*b.size[1]-a.size[0]*a.size[1]);
 const placed=[];for(const c of sorted){const candidates=[c.size];if(allowRotateXY&&c.size[0]!==c.size[1])candidates.push([c.size[1],c.size[0],c.size[2]]);let found=null;for(const sz of candidates){if(sz.some((v,i)=>v>usable[i]))continue;outer:for(let y=m;y+sz[1]<=B[1]-m+1e-8;y+=s+sz[1])for(let x=m;x+sz[0]<=B[0]-m+1e-8;x+=s+sz[0]){for(const p of placed){const overlap=x<p.x+p.size[0]+s&&x+sz[0]+s>p.x&&y<p.y+p.size[1]+s&&y+sz[1]+s>p.y;if(overlap)continue;}found={x,y,z:m,size:sz,rotated:sz[0]!==c.size[0],id:c.id,name:c.name};break outer;}}
 if(!found){placed.push({id:c.id,name:c.name,size:c.size,unplaced:true,reason:'No free bed area for this component'});continue;}placed.push(found);}
 const unplaced=placed.filter(p=>p.unplaced);return{bedMm:B,usableMm:usable,marginMm:m,spacingMm:s,components:placed,placedCount:placed.length-unplaced.length,unplacedCount:unplaced.length,complete:!unplaced.length};
}
/** Creates a split plan with explicit cutting planes. Actual solid splitting is exposed separately. */
export function planCutPlanes({bounds,axis='x',maxSegment=100,kerf=0.3,keepout=2}={}){
 if(!bounds?.min||!bounds?.max)throw new TypeError('bounds required');const a={x:0,y:1,z:2}[axis];if(a===undefined)throw new RangeError('axis must x, y or z');maxSegment=n(maxSegment,'maxSegment',1);kerf=n(kerf,'kerf',0);keepout=n(keepout,'keepout',0);const lo=Number(bounds.min[a]),hi=Number(bounds.max[a]);if(!Number.isFinite(lo)||!Number.isFinite(hi)||hi<=lo)throw new RangeError('Invalid bounds');const length=hi-lo,count=Math.ceil(length/maxSegment),planes=[];for(let i=1;i<count;i++){const offset=lo+length*i/count;planes.push({id:`cut-${i}`,axis,coordinateMm:offset,kerfMm:kerf,keepoutMm:keepout,normal:axis==='x'?[1,0,0]:axis==='y'?[0,1,0]:[0,0,1]});}return{axis,lengthMm:length,maxSegmentMm:maxSegment,segments:count,cutCount:planes.length,planes,estimatedMaterialLossMm:planes.reduce((s,p)=>s+p.kerfMm,0)};
}
/** True Manifold split; returns owned solids and callers must delete them. */
export function splitManifoldSolid(solid,{axis='x',coordinate=0,normal=null}={}){if(!solid?.splitByPlane)throw new TypeError('Expected Manifold solid with splitByPlane');const axisNormal={x:[1,0,0],y:[0,1,0],z:[0,0,1]}[axis];if(!axisNormal&&!normal)throw new RangeError('axis must x, y or z');const direction=normal?unit(vec(normal,'normal')):axisNormal;const parts=solid.splitByPlane(direction,n(coordinate,'coordinate'));if(!Array.isArray(parts)||parts.length!==2)throw new Error('Manifold split did not return two solids');return parts;}
/** Generate pin cylinders and matching clearance cutters along a split plane. */
export function createSplitConnectorSpecs({bounds,axis='x',count=3,diameter=6,pinLength=12,clearance=0.25,inset=12}={}){
 if(!bounds?.min||!bounds?.max)throw new TypeError('bounds required');const ax={x:0,y:1,z:2}[axis];if(ax===undefined)throw new RangeError('axis must x/y/z');count=Math.floor(n(count,'count',1));diameter=n(diameter,'diameter',1);pinLength=n(pinLength,'pinLength',1);clearance=n(clearance,'clearance',0);inset=n(inset,'inset',0);const other=[0,1,2].filter(i=>i!==ax);const ranges=other.map(i=>bounds.max[i]-bounds.min[i]);if(ranges[0]<=2*inset)throw new RangeError('Inset too large for connector area');const seam=(bounds.min[ax]+bounds.max[ax])/2;const connectors=[];for(let i=0;i<count;i++){const t=(i+1)/(count+1),p=[0,0,0];p[ax]=seam;p[other[0]]=bounds.min[other[0]]+inset+t*(ranges[0]-2*inset);p[other[1]]=bounds.min[other[1]]+ranges[1]/2;connectors.push({id:`split-pin-${i+1}`,axis,center:p,diameterMm:diameter,pinLengthMm:pinLength,holeDiameterMm:diameter+clearance,clearanceMm:clearance,orientation:axis==='x'?[0,90,0]:axis==='y'?[90,0,0]:[0,0,0]});}return connectors;
}
/** Creates a male pin and a female clearance hole cutter for each connector spec. */
export function buildSplitRegistration(runtime,connectorSpecs,{overlap=0.8,segments=32}={}){
 overlap=n(overlap,'overlap',0);segments=Math.floor(n(segments,'segments',8));const pins=[],holes=[];try{for(const c of connectorSpecs){const axis=c.axis,dir=c.direction??1,baseRot=axis==='x'?[0,90,0]:axis==='y'?[90,0,0]:[0,0,0],rot=dir<0?(axis==='x'?[0,-90,0]:axis==='y'?[-90,0,0]:[180,0,0]):baseRot,idx={x:0,y:1,z:2}[axis];if(idx===undefined)throw new RangeError('Connector axis must x/y/z');const pinLength=n(c.pinLengthMm,'pinLengthMm',1),center=[...c.center];
 // Manifold.cylinder is based at local z=0 (not centred). Anchor the pin
 // slightly inside part A, then extend it through the seam into part B.
 center[idx]-=dir*overlap;
 const profile = ['hex', 'triangle', 'rectangle'].includes(c.profile) ? c.profile : 'round';
 const makeProfileSolid = (length, diameter) => {
   const radius = diameter / 2;
   if (profile === 'round') return runtime.Manifold.cylinder(length, radius, radius, segments);
   let polygon;
   if (profile === 'triangle') {
     polygon = Array.from({ length: 3 }, (_, vertex) => {
       const angle = (Math.PI * 2 / 3) * vertex + Math.PI / 2;
       return [Math.cos(angle) * radius, Math.sin(angle) * radius];
     });
   } else if (profile === 'rectangle') {
     polygon = [[-radius, -radius], [radius, -radius], [radius, radius], [-radius, radius]];
   } else {
     const sides = 6;
     polygon = Array.from({ length: sides }, (_, vertex) => {
       const angle = (Math.PI / 3) * vertex + Math.PI / 6;
       return [Math.cos(angle) * radius, Math.sin(angle) * radius];
     });
   }
   const section = runtime.CrossSection.ofPolygons([polygon]);
   try { return section.extrude(length, 1, 0, [1, 1]); } finally { section.delete(); }
 };
 const pin=makeProfileSolid(pinLength+overlap,c.diameterMm).rotate(rot).translate(center);pins.push(pin);
 // The cutter starts just across the seam in part B and makes a blind socket.
 const hc=[...c.center];hc[idx]-=dir*0.1;
 const hole=makeProfileSolid(pinLength+1,c.holeDiameterMm).rotate(rot).translate(hc);holes.push(hole);
 }return{pins:runtime.Manifold.union(pins),holeCutters:runtime.Manifold.union(holes)};}finally{for(const s of [...pins,...holes])try{s.delete()}catch{}}}
/** Generate countersink/counterbore machining specs from a screw pattern. */
export function makeFastenerSpecs(points,{holeDiameter=3.2,counterboreDiameter=6.2,counterboreDepth=3,head='socket',edgeMinWall=2}={}){holeDiameter=n(holeDiameter,'holeDiameter',0.1);counterboreDiameter=n(counterboreDiameter,'counterboreDiameter',holeDiameter);counterboreDepth=n(counterboreDepth,'counterboreDepth',0);edgeMinWall=n(edgeMinWall,'edgeMinWall',0);if(!Array.isArray(points))throw new TypeError('points must be an array');return points.map((p,i)=>({id:`fastener-${i+1}`,center:[Number(p.x),Number(p.y)],throughDiameterMm:holeDiameter,headType:head,headDiameterMm:counterboreDiameter,headDepthMm:counterboreDepth,minimumWallMm:edgeMinWall}));}
/** Applies connector pins to part A and clearance holes to part B. Caller owns returned solids. */
export function attachSplitRegistration(runtime,partA,partB,connectorSpecs,{overlap=0.8,segments=32}={}){
 if(!partA?.add||!partB?.subtract)throw new TypeError('Expected two Manifold solids');
 const built=buildSplitRegistration(runtime,connectorSpecs,{overlap,segments});
 try{return{partA:partA.add(built.pins),partB:partB.subtract(built.holeCutters),connectorCount:connectorSpecs.length};}
 finally{built.pins.delete();built.holeCutters.delete();}
}

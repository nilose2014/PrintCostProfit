/** Independent MoldLab tooling generators and solid operations (0.6.0). */
const finite = (v, name, min = -Infinity) => { const n = Number(v); if (!Number.isFinite(n) || n < min) throw new RangeError(`${name} must be finite and >= ${min}`); return n; };
const ownAll = (handles, value) => { if (value?.delete) handles.push(value); return value; };
const cleanup = (handles, keep = []) => { for (const h of [...handles].reverse()) if (!keep.includes(h)) { try { h.delete(); } catch {} } };

export function generatePerimeterHolePoints({width, depth, inset=8, spacing=25, cornerOffset=0}={}) {
  width=finite(width,'width',0.1); depth=finite(depth,'depth',0.1); inset=finite(inset,'inset',0); spacing=finite(spacing,'spacing',0.1);
  if (inset*2 >= Math.min(width,depth)) throw new RangeError('Inset leaves no perimeter');
  const x0=-width/2+inset, x1=width/2-inset, y0=-depth/2+inset, y1=depth/2-inset;
  const points=[]; const add=(x,y)=>{ const key=`${x.toFixed(5)},${y.toFixed(5)}`; if(!points.some(p=>p.key===key)) points.push({x,y,key}); };
  for(let x=x0+cornerOffset; x<=x1+1e-8; x+=spacing){add(x,y0);add(x,y1)}
  for(let y=y0+cornerOffset; y<=y1+1e-8; y+=spacing){add(x0,y);add(x1,y)}
  return points.map(({x,y})=>({x,y}));
}

export function generateChannelGrid({width,depth,spacing=30,edgeInset=8,orientation='both'}={}) {
  width=finite(width,'width',0.1); depth=finite(depth,'depth',0.1); spacing=finite(spacing,'spacing',0.1); edgeInset=finite(edgeInset,'edgeInset',0);
  if(edgeInset*2>=Math.min(width,depth)) throw new RangeError('Edge inset too large');
  const channels=[];
  if(orientation==='x'||orientation==='both') for(let y=-depth/2+edgeInset;y<=depth/2-edgeInset+1e-8;y+=spacing) channels.push({axis:'x',start:[-width/2+edgeInset,y],end:[width/2-edgeInset,y]});
  if(orientation==='y'||orientation==='both') for(let x=-width/2+edgeInset;x<=width/2-edgeInset+1e-8;x+=spacing) channels.push({axis:'y',start:[x,-depth/2+edgeInset],end:[x,depth/2-edgeInset]});
  return channels;
}

export function createBasePlate(runtime,{width,depth,thickness=8,cornerRadius=0,centerXY=true,centerZ=false}={}) {
  width=finite(width,'width',0.1); depth=finite(depth,'depth',0.1); thickness=finite(thickness,'thickness',0.1); cornerRadius=finite(cornerRadius,'cornerRadius',0);
  if(cornerRadius*2>=Math.min(width,depth)) throw new RangeError('Corner radius must be less than half the smaller dimension');
  const cs=runtime.CrossSection.square([width,depth],centerXY);
  const rounded=cornerRadius?cs.offset(-cornerRadius,'Round',2,24).offset(cornerRadius,'Round',2,24):cs;
  const solid=rounded.extrude(thickness);
  return centerZ?solid.translate([0,0,-thickness/2]):solid;
}

export function createCylinderHoleCutters(runtime,points,{diameter=3,height=10,segments=32,z=-0.1}={}) {
  diameter=finite(diameter,'diameter',0.05); height=finite(height,'height',0.1); segments=Math.floor(finite(segments,'segments',3));
  const cutters=[];
  try { for(const p of points){ if(!Number.isFinite(p.x)||!Number.isFinite(p.y) ) throw new TypeError('Hole points require finite x/y'); cutters.push(runtime.Manifold.cylinder(height,diameter/2,diameter/2,segments).translate([p.x,p.y,z])); }
    if(!cutters.length) return null; return runtime.Manifold.union(cutters);
  } finally { for(const c of cutters) try{c.delete()}catch{} }
}

export function drillSolid(runtime,solid,points,{diameter=3,height,segments=32,through=true,depth=5}={}) {
  if(!solid?.subtract) throw new TypeError('Expected solid Manifold');
  const box=solid.boundingBox(); const h=height??(box.max[2]-box.min[2]+2); const z=through?box.min[2]-1:box.max[2]-depth;
  const cutters=createCylinderHoleCutters(runtime,points,{diameter,height:h,segments,z}); if(!cutters) return solid.clone();
  try{return solid.subtract(cutters)}finally{cutters.delete()}
}

export function createVacuumChannelCutters(runtime,channels,{diameter=3,segments=24,z=0}={}) {
  diameter=finite(diameter,'diameter',0.1); segments=Math.floor(finite(segments,'segments',3)); const cutters=[];
  try { for(const ch of channels){const [x1,y1]=ch.start,[x2,y2]=ch.end; const len=Math.hypot(x2-x1,y2-y1); if(len<=0) continue;
      const angle=Math.atan2(y2-y1,x2-x1)*180/Math.PI;
      const cylinder=runtime.Manifold.cylinder(len,diameter/2,diameter/2,segments).translate([0,0,-len/2]).rotate([0,90,angle]).translate([(x1+x2)/2,(y1+y2)/2,z]);
      cutters.push(cylinder);
    } if(!cutters.length)return null; return runtime.Manifold.union(cutters);
  } finally {for(const c of cutters)try{c.delete()}catch{}}
}
export function subtractChannels(runtime,solid,channels,options={}){const cutter=createVacuumChannelCutters(runtime,channels,options);if(!cutter)return solid.clone();try{return solid.subtract(cutter)}finally{cutter.delete()}}

export function splitSolidByPlane(solid,{normal=[1,0,0],offset=0}={}){ if(!solid?.splitByPlane) throw new TypeError('Expected Manifold solid'); return solid.splitByPlane(normal,finite(offset,'offset')); }
export function unionSolids(runtime,solids){if(!Array.isArray(solids)||solids.length<2)throw new RangeError('At least two solids required');return runtime.Manifold.union(solids)}
export function subtractSolids(a,b){if(!a?.subtract||!b?.subtract)throw new TypeError('Expected Manifold solids');return a.subtract(b)}
export function intersectSolids(a,b){if(!a?.intersect)throw new TypeError('Expected Manifold solids');return a.intersect(b)}
export function translateSolid(solid,xyz){if(!solid?.translate||xyz.length!==3||xyz.some(v=>!Number.isFinite(Number(v))))throw new TypeError('Invalid translation');return solid.translate(xyz.map(Number))}
export function rotateSolid(solid,degrees){if(!solid?.rotate||degrees.length!==3||degrees.some(v=>!Number.isFinite(Number(v))))throw new TypeError('Invalid rotation');return solid.rotate(degrees.map(Number))}
export function scaleSolid(solid,xyz){if(!solid?.scale||xyz.length!==3||xyz.some(v=>!Number.isFinite(Number(v))||Number(v)===0))throw new TypeError('Invalid scale');return solid.scale(xyz.map(Number))}

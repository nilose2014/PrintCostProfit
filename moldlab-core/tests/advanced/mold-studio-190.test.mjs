import test from 'node:test';import assert from 'node:assert/strict';
import {loadManifoldRuntime} from '../../src/geometry/manifold-runtime.mjs';
import {buildAutoThermoformingMold,summarizeAutoThermoformingMold,disposeAutoThermoformingMold,createAutoMoldPCPManifest} from '../../src/advanced/mold-studio-190.mjs';
let runtime;
test('1.9.0 builds both halves with independent four-hole fastener pattern',async()=>{runtime??=await loadManifoldRuntime();const source=runtime.Manifold.cube([30,24,12],true);const r=buildAutoThermoformingMold(runtime,source,{wallMm:8,baseMm:6,clearanceMm:0.2,ventSpacingMm:8,channelSpacingMm:12,portXY:[0,0]});assert.equal(r.version,'1.9.0');assert.equal(r.features.screwHoles.length,4);assert.equal(r.features.mountingHoles.length,4);assert.ok(r.features.screwHoles.every(h=>h.through&&h.diameterMm===4.5));assert.ok(r.parts.every(p=>p.geometry.status==='NoError'));disposeAutoThermoformingMold(r);source.delete()});
test('1.9.0 screw-hole pattern is distinct from registration pins',async()=>{runtime??=await loadManifoldRuntime();const source=runtime.Manifold.cube([30,24,12],true);const r=buildAutoThermoformingMold(runtime,source,{wallMm:8,baseMm:6,vents:[],channels:[],portXY:[0,0]});for(const hole of r.features.screwHoles)for(const pin of r.features.registrationPins)assert.ok(Math.hypot(hole.xy[0]-pin.xy[0],hole.xy[1]-pin.xy[1])>5);disposeAutoThermoformingMold(r);source.delete()});
test('1.9.0 fastener holes remove material from positive and negative solids',async()=>{runtime??=await loadManifoldRuntime();const source=runtime.Manifold.cube([30,24,12],true);const a=buildAutoThermoformingMold(runtime,source,{wallMm:8,baseMm:6,vents:[],channels:[],portXY:[0,0],screwHoleDiameterMm:3.5});const b=buildAutoThermoformingMold(runtime,source,{wallMm:8,baseMm:6,vents:[],channels:[],portXY:[0,0],screwHoleDiameterMm:5.5});assert.ok(a.parts[0].solid.volume()>b.parts[0].solid.volume());assert.ok(a.parts[1].solid.volume()>b.parts[1].solid.volume());disposeAutoThermoformingMold(a);disposeAutoThermoformingMold(b);source.delete()});
test('1.9.0 manifest exports versioned mounting and screw-hole metadata',async()=>{runtime??=await loadManifoldRuntime();const source=runtime.Manifold.cube([18,16,8],true);const r=buildAutoThermoformingMold(runtime,source,{wallMm:6,baseMm:4,pinDiameterMm:3,vents:[],channels:[],portXY:[0,0]});const summary=summarizeAutoThermoformingMold(r),manifest=createAutoMoldPCPManifest(r);assert.equal(summary.version,'1.9.0');assert.equal(manifest.version,'1.9.0');assert.equal(manifest.mold.features.screwHoles.length,4);assert.ok(r.exportSTL().every(f=>f.bytes.readUInt32LE(80)===f.triangles));disposeAutoThermoformingMold(r);source.delete()});
test('1.9.0 rejects a flange too small for separate screw holes',async()=>{runtime??=await loadManifoldRuntime();const source=runtime.Manifold.cube([4,4,3],true);assert.throws(()=>buildAutoThermoformingMold(runtime,source,{wallMm:2,baseMm:2,vents:[],channels:[],portXY:[0,0]}),/Flange too small|collide/);source.delete()});
test('1.9.0 result disposes owned solids idempotently',async()=>{runtime??=await loadManifoldRuntime();const source=runtime.Manifold.cube([20,16,6],true);const r=buildAutoThermoformingMold(runtime,source,{wallMm:5,baseMm:4,pinDiameterMm:3,screwHoleDiameterMm:3,vents:[],channels:[],portXY:[0,0]});assert.equal(disposeAutoThermoformingMold(r),2);assert.equal(disposeAutoThermoformingMold(r),0);source.delete()});

test('1.9.0 female registration sockets exactly match male pin coordinates and side mounting holes are centred in the flange',async()=>{runtime??=await loadManifoldRuntime();const source=runtime.Manifold.cube([40,40,20],true);const r=buildAutoThermoformingMold(runtime,source,{wallMm:12,baseMm:8,vents:[],channels:[],portXY:[0,0],pinDiameterMm:5,pinClearanceMm:0.25,screwHoleDiameterMm:4.5});assert.equal(r.features.registrationSockets.length,4);assert.equal(r.features.mountingHoles.length,4);for(let i=0;i<4;i++){assert.deepEqual(r.features.registrationSockets[i].xy,r.features.registrationPins[i].xy);assert.equal(r.features.registrationSockets[i].diameterMm,5.5);assert.deepEqual(r.features.screwHoles[i].xy,r.features.mountingHoles[i].xy);}const outerW=64,outerD=64;const expected=[[0,-26],[26,0],[0,26],[-26,0]];assert.deepEqual(r.features.mountingHoles.map(h=>h.xy),expected);assert.ok(r.parts.every(p=>p.geometry.status==='NoError'));disposeAutoThermoformingMold(r);source.delete()});

test('female registration sockets are real through-bores and enlarge with the matched male pins',async()=>{runtime??=await loadManifoldRuntime();const source=runtime.Manifold.cube([40,40,20],true);const small=buildAutoThermoformingMold(runtime,source,{wallMm:12,baseMm:8,vents:[],channels:[],portXY:[0,0],pinDiameterMm:4,pinClearanceMm:0.25});const large=buildAutoThermoformingMold(runtime,source,{wallMm:12,baseMm:8,vents:[],channels:[],portXY:[0,0],pinDiameterMm:6,pinClearanceMm:0.25});assert.ok(large.parts[1].solid.volume()<small.parts[1].solid.volume(),'larger matched sockets remove more material from the female half');assert.ok(large.features.registrationSockets.every((socket,index)=>socket.matchedPin===large.features.registrationPins[index].id&&socket.through));disposeAutoThermoformingMold(small);disposeAutoThermoformingMold(large);source.delete()});


test('1.9.0 registration pins are attached to the top face of the male plate, not floating above it',async()=>{
 runtime??=await loadManifoldRuntime();
 const source=runtime.Manifold.cube([40,40,20],true);
 const base=8,pinHeight=5,pinDiameter=5;
 const r=buildAutoThermoformingMold(runtime,source,{wallMm:12,baseMm:base,pinHeightMm:pinHeight,pinDiameterMm:pinDiameter,vents:[],channels:[],portXY:[0,0]});
 const mesh=r.parts[0].solid.getMesh();
 try {
  for(const pin of r.features.registrationPins){
   const zs=[];
   for(let index=0;index<mesh.triVerts.length;index++){
    const point=mesh.position(mesh.triVerts[index]);
    if(Math.hypot(point[0]-pin.xy[0],point[1]-pin.xy[1])<=pinDiameter*0.55 && point[2]>=base-1e-4) zs.push(point[2]);
   }
   assert.ok(zs.length>0,`pin ${pin.id} must be present in the mesh`);
   assert.ok(Math.min(...zs)<=base+1e-3,`pin ${pin.id} must start at the plate face`);
   assert.ok(Math.abs(Math.max(...zs)-(base+pinHeight))<0.02,`pin ${pin.id} must reach its configured height`);
  }
 } finally { disposeAutoThermoformingMold(r); source.delete(); }
});

/** MoldLab 1.0.0: integrated solid splitting, registration, and workflow orchestration. */
import { splitManifoldSolid, createSplitConnectorSpecs, attachSplitRegistration } from './manufacturing-suite.mjs';
import { describeSolid } from '../geometry/manifold-runtime.mjs';
const finite=(v,n,min=0)=>{const x=Number(v);if(!Number.isFinite(x)||x<min)throw new RangeError(`${n} must be finite and >= ${min}`);return x;};
/** Perform an actual Manifold split and optionally add registration pins/holes. Caller owns returned solids. */
export function splitAndRegisterSolid(runtime,solid,{axis='x',coordinate=0,register=true,connectorCount=3,connectorDiameterMm=6,pinLengthMm=12,clearanceMm=0.25,insetMm=12,overlapMm=0.8,segments=32}={}){
 if(!runtime?.Manifold||!solid||typeof solid.splitByPlane!=='function')throw new TypeError('Expected runtime.Manifold and a Manifold solid');
 const coord=Number(coordinate);if(!Number.isFinite(coord))throw new TypeError('coordinate must be finite');
 const split=splitManifoldSolid(solid,{axis,coordinate:coord});
 try{
  const raw=[split[0],split[1]];
  if(!register)return {parts:raw.map((s,i)=>({id:`mold-half-${i+1}`,solid:s,report:describeSolid(s)})),connectorSpecs:[],registered:false,warning:'Parts are raw split solids; caller owns them.'};
  const box=solid.boundingBox(); const bounds={min:[box.min[0],box.min[1],box.min[2]],max:[box.max[0],box.max[1],box.max[2]]};
  const specs=createSplitConnectorSpecs({bounds,axis,count:connectorCount,diameter:connectorDiameterMm,pinLength:pinLengthMm,clearance:clearanceMm,inset:insetMm}).map(spec=>({...spec,direction:-1}));
  const registered=attachSplitRegistration(runtime,raw[0],raw[1],specs,{overlap:overlapMm,segments});
  if(!registered?.partA||!registered?.partB)throw new Error('Registration boolean did not return both solids');
  raw.forEach(s=>{try{s.delete()}catch{}});
  return {parts:[{id:'mold-half-A',solid:registered.partA,report:describeSolid(registered.partA)},{id:'mold-half-B',solid:registered.partB,report:describeSolid(registered.partB)}],connectorSpecs:specs,registered:true,connectorCount:specs.length,warning:'Split and registration booleans are executed by Manifold. Verify pin direction and fit on a test print.'};
 }catch(error){split.forEach(s=>{try{s.delete()}catch{}});throw error;}
}
/** Produces a manufacturing handoff report from actual solids and supplied print constraints. */
export function createMoldHandoff(parts,{projectName='Unnamed mold',material='PETG',printer='Unspecified',bedMm=[220,220,250],minimumWallMm=2,requiredChecks=['mesh-valid','fit-check','vacuum-check','test-forming'] }={}){
 if(!Array.isArray(parts)||!parts.length)throw new TypeError('parts must be a non-empty array');
 const bed=bedMm.map((v,i)=>finite(v,`bedMm[${i}]`,1));const minWall=finite(minimumWallMm,'minimumWallMm',0.1);
 const records=parts.map((p,i)=>{const solid=p?.solid??p;if(!solid||typeof solid.boundingBox!=='function')throw new TypeError(`part ${i} is not a Manifold solid`);const report=describeSolid(solid);const size=report.boundsMm.max.map((v,j)=>v-report.boundsMm.min[j]);const fits=size.every((v,j)=>v<=bed[j]);return{id:p?.id??`part-${i+1}`,name:p?.name??p?.id??`Part ${i+1}`,sizeMm:size,volumeMm3:report.volumeMm3,triangles:report.triangles,status:report.status,fitBed:fits,overBed:size.map((v,j)=>Math.max(0,v-bed[j]))};});
 const checks=requiredChecks.map(id=>({id,required:true,completed:false}));return {version:'1.0.0',projectName,material,printer,bedMm:bed,minimumWallMm:minWall,parts:records,checks,summary:{partCount:records.length,partsFitBed:records.filter(p=>p.fitBed).length,partsOverBed:records.filter(p=>!p.fitBed).map(p=>p.id),totalVolumeMm3:records.reduce((s,p)=>s+p.volumeMm3,0),totalTriangles:records.reduce((s,p)=>s+p.triangles,0)},createdAt:new Date().toISOString(),note:'Geometry and bed checks are computed from actual Manifold solids. Minimum wall is a project requirement and is not automatically measured here.'};
}
/** Safe ownership helper: delete a list of Manifold solids without stopping on already-disposed handles. */
export function disposeSolids(solids){if(!Array.isArray(solids))return 0;let disposed=0;for(const solid of solids){try{solid?.delete?.();disposed++;}catch{}}return disposed;}

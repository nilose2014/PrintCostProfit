/** Mold Studio 1.5.0: automated mold-feature application and optional split/registration. */
import { applyMoldManufacturingOperations, checkSolidAabbCollisions, exportSolidComponentsStl } from './mold-studio-140.mjs';
import { splitAndRegisterSolid, disposeSolids } from './mold-studio-100.mjs';
import { describeSolid } from '../geometry/manifold-runtime.mjs';

const num=(v,name,min=0)=>{const x=Number(v);if(!Number.isFinite(x)||x<min)throw new RangeError(`${name} must be finite and >= ${min}`);return x};
/** Apply feature cuts/ribs to a source Manifold solid, then optionally split and register. */
export function buildAutomaticMold(runtime, sourceSolid, options={}) {
  if(!runtime?.Manifold||!sourceSolid?.clone)throw new TypeError('Manifold runtime and source solid required');
  const { split=true, splitAxis='x', splitCoordinate=0, register=true, connectorCount=3,
    connectorDiameterMm=6, pinLengthMm=12, clearanceMm=0.25, insetMm=12, overlapMm=0.8,
    channels=[], channelDiameterMm=3, channelDepthMm=2, port=null, vents=[], ventDiameterMm=1.5,
    reinforcement=null, throughVents=true, ...meta }=options;
  num(channelDepthMm,'channelDepthMm',0.1);
  let processed=null, finalParts=[];
  try {
    const applied=applyMoldManufacturingOperations(runtime,sourceSolid,{reinforcement,channels,channelDiameterMm,channelDepthMm,port,vents,ventDiameterMm,throughVents});
    processed=applied.solid;
    if(split){
      const splitResult=splitAndRegisterSolid(runtime,processed,{axis:splitAxis,coordinate:splitCoordinate,register,connectorCount,connectorDiameterMm,pinLengthMm,clearanceMm,insetMm,overlapMm});
      finalParts=splitResult.parts;
      processed.delete();processed=null;
      const parts=finalParts.map(p=>({id:p.id,name:p.id,solid:p.solid,geometry:describeSolid(p.solid)}));
      const collision=checkSolidAabbCollisions(parts.map(p=>p.solid),{clearanceMm:0});
      return {schema:'pcp-automatic-mold-1.5',version:'1.5.0',designName:String(meta.designName??'Automatic Mold'),source:describeSolid(sourceSolid),featureOperations:applied.operations,featureSummary:applied.summary,split:{enabled:true,axis:splitAxis,coordinate:Number(splitCoordinate),registered:splitResult.registered,connectorSpecs:splitResult.connectorSpecs},parts,collisionScreen:collision,exportStl:()=>exportSolidComponentsStl(parts,{headerPrefix:'PCP MoldLab 1.5.0'}),ownedSolids:parts.map(p=>p.solid),notice:'Automated feature application and split are real Manifold operations. The split coordinate must be appropriate for the source geometry; this is not a thermoforming negative/positive mold derivation or physical validation.'};
    }
    finalParts=[{id:'mold-single',solid:processed}];processed=null;
    const parts=finalParts.map(p=>({id:p.id,name:p.id,solid:p.solid,geometry:describeSolid(p.solid)}));
    return {schema:'pcp-automatic-mold-1.5',version:'1.5.0',designName:String(meta.designName??'Automatic Mold'),source:describeSolid(sourceSolid),featureOperations:applied.operations,featureSummary:applied.summary,split:{enabled:false},parts,collisionScreen:checkSolidAabbCollisions(parts.map(p=>p.solid)),exportStl:()=>exportSolidComponentsStl(parts,{headerPrefix:'PCP MoldLab 1.5.0'}),ownedSolids:parts.map(p=>p.solid),notice:'Feature operations are real Manifold booleans. This result does not derive a thermoforming cavity or validate physical forming.'};
  } catch(e) { if(processed)try{processed.delete()}catch{};disposeSolids(finalParts.map(p=>p.solid));throw e; }
}
/** Summary safe to serialize; excludes live Manifold handles and function callbacks. */
export function summarizeAutomaticMold(result){if(!result?.schema?.startsWith('pcp-automatic-mold-1.5'))throw new TypeError('Automatic mold 1.5 result required');return{schema:result.schema,version:result.version,designName:result.designName,source:result.source,featureOperations:result.featureOperations,featureSummary:result.featureSummary,split:result.split,parts:result.parts.map(p=>({id:p.id,name:p.name,geometry:p.geometry})),collisionScreen:result.collisionScreen,notice:result.notice};}
/** Dispose the caller-owned solids returned by buildAutomaticMold. */
export function disposeAutomaticMold(result){if(!result?.ownedSolids)return 0;return disposeSolids(result.ownedSolids);}

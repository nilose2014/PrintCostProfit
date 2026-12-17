/** Geometry handler collection for the parametric tree; callers own returned solids. */
import {createBasePlate,drillSolid,subtractChannels,generateChannelGrid} from '../geometry/tooling-operations.mjs';
import {generateGridVents} from '../geometry/ventilation-layout.mjs';
export function createManifoldFeatureHandlers(runtime){return {
 'mould-base':(_previous,p)=>createBasePlate(runtime,p),
 'ventilation':(previous,p)=>{if(!previous)throw new Error('Ventilation needs a prior solid');const layout=p.points??generateGridVents(p.bounds,p);const points=Array.isArray(layout)?layout:layout.vents;return drillSolid(runtime,previous,points,{diameter:p.diameter??1,through:p.through!==false,depth:p.depth??5,segments:p.segments??24});},
 'vacuum-channel':(previous,p)=>{if(!previous)throw new Error('Channels need a prior solid');const channels=p.channels??generateChannelGrid(p);return subtractChannels(runtime,previous,channels,{diameter:p.diameter??3,height:p.height??10,segments:p.segments??24,z:p.z??0});},
 'boolean-union':(previous,p)=>{if(!previous||!p.solids?.length)throw new Error('Union requires previous solid and additional solids');return runtime.Manifold.union([previous,...p.solids]);},
 'boolean-subtract':(previous,p)=>{if(!previous||!p.cutter)throw new Error('Subtract requires a previous solid and cutter');return previous.subtract(p.cutter);},
 'boolean-intersect':(previous,p)=>{if(!previous||!p.other)throw new Error('Intersect requires two solids');return previous.intersect(p.other);},
 'translate':(previous,p)=>{if(!previous)throw new Error('Translate requires a solid');return previous.translate(p.vector??[0,0,0]);},
 'rotate':(previous,p)=>{if(!previous)throw new Error('Rotate requires a solid');return previous.rotate(p.degrees??[0,0,0]);},
 'scale':(previous,p)=>{if(!previous)throw new Error('Scale requires a solid');return previous.scale(p.factor??[1,1,1]);},
 'split':(previous,p)=>{if(!previous)throw new Error('Split requires a solid');const parts=previous.splitByPlane(p.normal??[1,0,0],p.offset??0);return {parts,metadata:{splitNormal:p.normal??[1,0,0],offset:p.offset??0}};}
};}

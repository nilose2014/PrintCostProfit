/** Starter profiles are editable project parameter objects, not manufacturing guarantees. */
export const MOULD_PRESETS=Object.freeze({
 compact:{id:'compact',name:'Compact single cavity',plate:{width:100,depth:100,thickness:20},tooling:{wall:8,base:8,clearance:0.25,alignmentPins:true,pinDiameter:4,pinHeight:6,fastenersEnabled:true,screwDiameter:3,screwBossDiameter:7,screwBossHeight:6},vacuum:{ventDiameter:0.8,spacing:18,edgeInset:8,channelDiameter:2.5,channelSpacing:24}},
 medium:{id:'medium',name:'Medium tooling',plate:{width:160,depth:140,thickness:25},tooling:{wall:10,base:10,clearance:0.3,alignmentPins:true,pinDiameter:5,pinHeight:8,fastenersEnabled:true,screwDiameter:4,screwBossDiameter:9,screwBossHeight:8},vacuum:{ventDiameter:1,spacing:22,edgeInset:10,channelDiameter:3,channelSpacing:30}},
 large:{id:'large',name:'Large tooling',plate:{width:240,depth:200,thickness:30},tooling:{wall:12,base:12,clearance:0.35,alignmentPins:true,pinDiameter:6,pinHeight:10,fastenersEnabled:true,screwDiameter:5,screwBossDiameter:11,screwBossHeight:10},vacuum:{ventDiameter:1.2,spacing:28,edgeInset:12,channelDiameter:4,channelSpacing:36}},
 quickRelease:{id:'quick-release',name:'Quick-release test fixture',plate:{width:140,depth:120,thickness:22},tooling:{wall:10,base:10,clearance:0.25,alignmentPins:true,pinDiameter:6,pinHeight:8,fastenersEnabled:false},vacuum:{ventDiameter:1,spacing:20,edgeInset:10,channelDiameter:3,channelSpacing:25}}
});
export function getMouldPreset(id){const preset=MOULD_PRESETS[id];if(!preset)throw new Error(`Unknown mould preset: ${id}`);return structuredClone(preset)}
export function listMouldPresets(){return Object.values(MOULD_PRESETS).map(({id,name})=>({id,name}))}

/**
 * Stable public facade for PCP-owned thermoform edge accessory solids.
 * Each accessory family is implemented in its own geometry module.
 */
export { argollaRedonda } from './accessory-edge-solid-ring.mjs?build=2.1.0';
export { cejaGrapa, grapaU } from './accessory-edge-solid-fixed-joint.mjs?build=2.1.0';
export { pestanaSaliente, pinzaSaliente } from './accessory-edge-solid-projecting-joint.mjs?build=2.1.0';
export { torreRosca } from './accessory-edge-solid-thread-tower.mjs?build=2.1.0';
export { solidosDeAccesorio } from './accessory-edge-solid-dispatch.mjs?build=2.1.0';

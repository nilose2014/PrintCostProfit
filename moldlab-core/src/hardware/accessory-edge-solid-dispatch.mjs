/** Compatibility dispatcher for PCP-authored edge accessory solids. */
import { GROSOR_LAMINA, enBorde } from './accessory-edge-geometry.mjs';
import { ACCESSORY_PART_SPACING_MM, echarSobrePlano } from './accessory-edge-solids-primitives.mjs?build=2.1.0';
import { argollaRedonda } from './accessory-edge-solid-ring.mjs?build=2.1.0';
import { grapaU } from './accessory-edge-solid-fixed-joint.mjs?build=2.1.0';
import { pinzaSaliente, pestanaSaliente } from './accessory-edge-solid-projecting-joint.mjs?build=2.1.0';
import { torreRosca } from './accessory-edge-solid-thread-tower.mjs?build=2.1.0';

/**
 * Dispatches legacy project accessory types to independently maintained solid builders.
 * PCP hinge and neck builders remain explicit injected dependencies until their dedicated
 * assembly contracts have been migrated.
 */
export function solidosDeAccesorio(wasm, keep, accessory, z0, deps, {
  sueltos = false,
  grosor = GROSOR_LAMINA,
  baseThicknessMm = 3,
  sheetThicknessMm = grosor,
} = {}) {
  const {
    UNION,
    medidasUnion,
    cuelloAdelante,
    tapaSola,
    medidasTornillo,
    ASA_TAPA,
    OPCIONES_TORNILLO,
    solidosBisagra,
    armada,
    OPCIONES_BISAGRA,
  } = deps;
  if (accessory.tipo === 'rosca') return [torreRosca(wasm, keep, accessory, z0)];
  if (accessory.redonda) return [argollaRedonda(wasm, keep, accessory, z0)];
  if (accessory.tipo === 'grapa') {
    const clip = keep(grapaU(wasm, keep, baseThicknessMm, UNION).rotate([90, 0, 0]));
    return [enBorde(keep, accessory, echarSobrePlano(keep, clip, ACCESSORY_PART_SPACING_MM), z0)];
  }
  if (accessory.tipo === 'saliente') {
    const protrusion = Math.max(0, accessory.sale ?? UNION.SALE);
    const parts = [enBorde(keep, accessory, pestanaSaliente(wasm, keep, protrusion, grosor, accessory.entra, UNION), z0)];
    if (sueltos) {
      const clip = keep(pinzaSaliente(wasm, keep, protrusion, UNION, { sheetThicknessMm }));
      parts.push(enBorde(keep, accessory, echarSobrePlano(keep, clip, protrusion + UNION.EJE + ACCESSORY_PART_SPACING_MM), z0));
    }
    return parts;
  }
  if (accessory.tipo === 'cuello') {
    const parts = [enBorde(keep, accessory, keep(cuelloAdelante(wasm)), z0)];
    if (sueltos) {
      const lid = keep(tapaSola(wasm, { asa: accessory.asa || ASA_TAPA }));
      parts.push(enBorde(keep, accessory,
        keep(lid.translate([0, OPCIONES_TORNILLO.largo + ACCESSORY_PART_SPACING_MM + medidasTornillo().Rt, 0])), z0));
    }
    return parts;
  }
  if (accessory.tipo === 'bisagra') {
    const hingeSolids = solidosBisagra(wasm, {
      ...(accessory.pasador ? { pasador: accessory.pasador } : {}),
      ...(accessory.largo ? { largo: accessory.largo } : {}),
      aire: accessory.separacion ?? OPCIONES_BISAGRA.aire,
      entre: accessory.entre ?? OPCIONES_BISAGRA.entre,
    });
    const parts = [enBorde(keep, accessory, hingeSolids.nudillo, z0)];
    if (sueltos === 'armada') {
      const assembled = armada(wasm, hingeSolids, 0);
      assembled.adelante.delete();
      assembled.atras.delete();
      parts.push(enBorde(keep, accessory, keep(assembled.pasante), z0));
      parts.push(enBorde(keep, accessory, keep(assembled.acople), z0));
    } else if (sueltos) {
      let y = hingeSolids.m.ejeMarco + hingeSolids.m.rN + ACCESSORY_PART_SPACING_MM;
      for (const part of [hingeSolids.pasante, hingeSolids.acopleImpreso]) {
        const bounds = part.boundingBox();
        const positioned = keep(part.translate([
          -(bounds.min[0] + bounds.max[0]) / 2,
          y - bounds.min[1],
          -bounds.min[2],
        ]));
        parts.push(enBorde(keep, accessory, positioned, z0));
        y += bounds.max[1] - bounds.min[1] + ACCESSORY_PART_SPACING_MM;
      }
    }
    hingeSolids.borrar();
    return parts;
  }
  return [];
}

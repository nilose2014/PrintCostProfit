/** PCP-authored rounded ring accessory solid. */
import { enBorde } from './accessory-edge-geometry.mjs';
import { perfilRedondo } from './accessory-edge-solids-primitives.mjs?build=2.1.0';

export function argollaRedonda(wasm, keep, accessory, z0) {
  const { ri, w, h, ytop, hondo } = accessory.redonda;
  const ring = keep(keep(wasm.Manifold.revolve(keep(new wasm.CrossSection([perfilRedondo(ri, w, h)], 'Positive')), 64)).translate([accessory.c[0], accessory.c[1], z0]));
  const length = ytop + hondo;
  const neck = keep(keep(keep(keep(new wasm.CrossSection([perfilRedondo(-w / 2, w, h)], 'Positive')).extrude(length)).rotate([90, 0, 0])).translate([0, ytop, 0]));
  return keep(ring.add(enBorde(keep, accessory, neck, z0)));
}

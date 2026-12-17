/** PCP-owned native female M3 threaded tower. */
import { resolveFemaleThreadDimensions } from './accessory-edge-fit.mjs?build=2.1.0';

export function torreRosca(wasm, keep, accessory, z0) {
  const cx = accessory.c[0];
  const cy = accessory.c[1];
  const dimensions = resolveFemaleThreadDimensions(accessory.def);
  const { height, rootRadius, pitch, depth: threadDepth, outerRadius, blindFloorMm: blindFloor, threadLength } = dimensions;
  const majorRadius = rootRadius + threadDepth;
  const boss = keep(keep(wasm.Manifold.cylinder(height, outerRadius, outerRadius * 0.8, 64)).translate([cx, cy, z0]));
  const halfWidth = pitch * 0.32;
  const profile = keep(new wasm.CrossSection([[[rootRadius, -halfWidth], [majorRadius, -halfWidth * 0.48], [majorRadius, halfWidth * 0.48], [rootRadius, halfWidth]]], 'NonZero'));
  const extendedLength = threadLength + 2 * pitch;
  const divisions = Math.max(48, Math.ceil((extendedLength / pitch) * 48));
  const helicalRidge = keep(profile.extrude(extendedLength, divisions, 360 * extendedLength / pitch).translate([cx, cy, z0 + blindFloor - pitch]));
  const bore = keep(wasm.Manifold.cylinder(threadLength, majorRadius, majorRadius, 96).translate([cx, cy, z0 + blindFloor]));
  const clip = keep(wasm.Manifold.cube([majorRadius * 2 + 4, majorRadius * 2 + 4, threadLength], true).translate([cx, cy, z0 + blindFloor + threadLength / 2]));
  const clippedRidge = keep(helicalRidge.intersect(clip));
  const femaleThreadTool = keep(bore.subtract(clippedRidge));
  const threadedBoss = keep(boss.subtract(femaleThreadTool));
  if (threadedBoss.status() !== 'NoError' || threadedBoss.volume() <= 0) {
    throw new Error('La torre M3 no ha podido generar una rosca hembra helicoidal válida.');
  }
  return threadedBoss;
}

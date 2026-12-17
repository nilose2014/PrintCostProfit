/**
 * Native MoldLab builders for the original PCP Thermoform accessory catalogue.
 * Coordinates are expressed in an edge-local frame: X follows the edge, +Y
 * points outwards and +Z is the sheet normal. No legacy motor geometry is used.
 */

export const CATALOGUE = Object.freeze({
  argolla: { radius: 5, inner: 2.5, name: 'Argolla' },
  arito: { radius: 3.5, inner: 1.6, name: 'Arito' },
  rosca: { radius: 4.5, inner: 1.25, height: 6, name: 'Rosca M3' },
  gancho: { inner: 3, width: 3, name: 'Gancho' },
  grapa: { width: 6.0098, clipLength: 5, name: 'Grapa de canal C adaptativa PCP' },
  saliente: { width: 8, axleRadius: 1.7, defaultProjection: 3, clipClearance: 0.3, name: 'Saliente con pinza en C' },
  cuello: { majorDiameter: 10, pitch: 2, threadDepth: 1, length: 6, name: 'Conector roscado' },
  bisagra: { pinDiameter: 2, play: 0.3, pinClearance: 0.1, wall: 1.2, knuckleLength: 10, separation: 0, between: 0.2, name: 'Bisagra de pasador y acople' },
});
export const SIZE = Object.freeze({ chico: 0.75, mediano: 1, grande: 1.3 });
export const UNION = Object.freeze({
  cutHalf: 6, play: 0.3, sideGap: 1, recess: 1, clipLength: 2,
  arm: 1.2, bead: 0.35, protrusion: 3, axleRadius: 1.7, tabWidth: 8,
});
const EPS = 1e-7;
export const finite = (value, fallback) => Number.isFinite(Number(value)) ? Number(value) : fallback;
export const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

export function keep(list, solid) { if (solid) list.push(solid); return solid; }
export function box(runtime, dims, center = [0, 0, 0]) {
  return runtime.Manifold.cube(dims, true).translate(center);
}
export function cylinderX(runtime, length, radius, center = [0, 0, 0], segments = 48) {
  return runtime.Manifold.cylinder(length, radius, radius, segments).rotate([0, 90, 0]).translate(center);
}
export function sectionRectangle(runtime, width, height, centerY = 0) {
  return runtime.CrossSection.square([width, height], true).translate([0, centerY]);
}
export function makeMesh(runtime, solid) {
  const mesh = solid.getMesh(), props = mesh.vertProperties, count = props.length / mesh.numProp;
  const vert = new Float32Array(count * 3);
  for (let i = 0; i < count; i += 1) {
    vert[i * 3] = props[i * mesh.numProp];
    vert[i * 3 + 1] = props[i * mesh.numProp + 1];
    vert[i * 3 + 2] = props[i * mesh.numProp + 2];
  }
  return { vert, tri: Uint32Array.from(mesh.triVerts) };
}
export function transformToEdge(solid, frame, giro = 0, outwardOffset = 0) {
  const tangent = frame.t || [1, 0];
  // `sampleBoundaryPoint` corrects the normal against the silhouette centre,
  // so it is authoritative even when Manifold returns the contour with the
  // opposite winding. Derive the rotation from that outward normal instead
  // of assuming that the ring's right-hand normal always points outside.
  // A Z rotation maps local +Y to [-sin(angle), cos(angle)]; this angle keeps
  // the accessory's local +Y exactly aligned with frame.n. Local +X may point
  // either way along the edge depending on the contour winding, but the
  // accessory is never mirrored into the artwork by an inward-facing frame.
  const normal = frame.n || [tangent[1], -tangent[0]];
  const angle = Math.atan2(-normal[0], normal[1]) * 180 / Math.PI + giro;
  const shift = outwardOffset;
  const origin = [frame.p[0] + normal[0] * shift, frame.p[1] + normal[1] * shift, 0];
  return solid.rotate([0, 0, angle]).translate(origin);
}
// Let the attachment foot overlap the outside edge of the white border slightly.
// This removes hairline gaps that Orca would otherwise keep as disconnected islands.
export const EDGE_ATTACHMENT_OVERLAP_MM = 0.12;
export function meshBounds(mesh) {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (let index = 0; index < mesh.vert.length; index += 3) {
    for (let axis = 0; axis < 3; axis += 1) {
      min[axis] = Math.min(min[axis], mesh.vert[index + axis]);
      max[axis] = Math.max(max[axis], mesh.vert[index + axis]);
    }
  }
  return { min, max };
}
export function emit(runtime, accessory, frame, solids, descriptions, defaults = {}) {
  const edgeAttachmentOverlapMm = clamp(finite(defaults.edgeAttachmentOverlapMm, EDGE_ATTACHMENT_OVERLAP_MM), 0, 1);
  const giro = clamp(finite(accessory.giro, 0), -45, 45);
  const tangent = frame.t || [1, 0];
  const rawNormal = frame.n || [tangent[1], -tangent[0]];
  const normalLength = Math.hypot(rawNormal[0], rawNormal[1]) || 1;
  const baseNormal = [rawNormal[0] / normalLength, rawNormal[1] / normalLength];
  const giroRad = giro * Math.PI / 180;
  const normal = [
    baseNormal[0] * Math.cos(giroRad) - baseNormal[1] * Math.sin(giroRad),
    baseNormal[0] * Math.sin(giroRad) + baseNormal[1] * Math.cos(giroRad),
  ];
  const placed = [];
  try {
    // Build the complete accessory family first. One signed edge correction is
    // then applied to every piece, preserving the family while removing gaps or intrusion.
    for (const item of solids) {
      const solid = transformToEdge(item.solid, frame, giro, item.outwardOffset ?? 0);
      const mesh = makeMesh(runtime, solid);
      const printMesh = item.printSolid ? makeMesh(runtime, item.printSolid) : mesh;
      if (!mesh.vert.length || !mesh.tri.length || !printMesh.vert.length || !printMesh.tri.length) {
        throw new Error(`Empty native ${accessory.tipo} mesh.`);
      }
      placed.push({ item, solid, mesh, printMesh });
    }
    const measured = placed.map((record) => {
      let minimumProjection = Infinity;
      for (let index = 0; index < record.mesh.vert.length; index += 3) {
        const dx = record.mesh.vert[index] - frame.p[0];
        const dy = record.mesh.vert[index + 1] - frame.p[1];
        minimumProjection = Math.min(minimumProjection, dx * normal[0] + dy * normal[1]);
      }
      if (!Number.isFinite(minimumProjection)) throw new Error(`Could not measure the outside edge of ${accessory.tipo}.`);
      return { ...record, minimumProjection };
    });
    // Only components intended to touch the mould edge participate in the
    // shared attachment correction. A removable clip is deliberately laid
    // flat and offset from the rim; including it here would drag the attached
    // retaining bead away from its matching seat.
    const attachable = measured.filter(({ item }) => item.alignOutsideEdge !== false && item.preserveEdgePosition !== true);
    const minimumAttachedProjection = attachable.length
      ? Math.min(...attachable.map((record) => record.minimumProjection))
      : null;
    const sharedCorrectionMm = minimumAttachedProjection == null
      ? 0
      : -edgeAttachmentOverlapMm - minimumAttachedProjection;
    const output = measured.map(({ item, solid, mesh, printMesh, minimumProjection }) => {
      const correctionMm = item.alignOutsideEdge === false || item.preserveEdgePosition === true ? 0 : sharedCorrectionMm;
      if (Math.abs(correctionMm) > 1e-7) {
        for (let index = 0; index < mesh.vert.length; index += 3) {
          mesh.vert[index] += normal[0] * correctionMm;
          mesh.vert[index + 1] += normal[1] * correctionMm;
        }
      }
      const bounds = meshBounds(mesh);
      const isLoose = item.alignOutsideEdge === false;
      return {
        id: `${accessory.id}-${item.suffix}`,
        role: item.role,
        nombre: item.name,
        tipo: accessory.tipo,
        color: item.color || '#8495a5',
        malla: mesh,
        mallaImpresion: printMesh,
        metadata: {
          nativeParametric: true,
          catalogueType: accessory.tipo,
          component: item.suffix,
          ...defaults,
          ...descriptions,
          edgeAttachment: item.edgeAttachment || (isLoose ? 'loose-separate-print-part' : item.preserveEdgePosition === true ? 'preserved-edge-position' : 'outside-rim-overlap'),
          minimumOutsideOverlapMm: isLoose ? 0 : finite(item.minimumOutsideOverlapMm, edgeAttachmentOverlapMm),
          edgeAttachmentCorrectionMm: Number(correctionMm.toFixed(4)),
          outwardCorrectionMm: Number(correctionMm.toFixed(4)),
          minimumMeasuredOutsideProjectionMm: Number((minimumProjection + correctionMm).toFixed(4)),
          volumeMm3: Number(solid.volume().toFixed(4)),
          triangleCount: mesh.tri.length / 3,
          boundsMm: bounds,
          printBoundsMm: meshBounds(printMesh),
        },
      };
    });
    return output;
  } finally {
    for (const record of placed) { try { record.solid.delete(); } catch { /* idempotent cleanup */ } }
    for (const item of solids) {
      try { item.solid.delete(); } catch { /* idempotent cleanup */ }
      if (item.printSolid && item.printSolid !== item.solid) {
        try { item.printSolid.delete(); } catch { /* idempotent cleanup */ }
      }
    }
  }
}

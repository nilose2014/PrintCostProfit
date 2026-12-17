import { triangleMeshBounds } from '../geometry/manifold-mesh.mjs?build=2.1.0';

const finite = (value, fallback = 0) => Number.isFinite(Number(value)) ? Number(value) : fallback;
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

export function sampleAccessorySurfaceHeight(field, point, plateThickness, outwardNormal = null) {
  if (!field || !(field.H instanceof Float32Array) || !(field.T instanceof Float32Array)
    || !Number.isInteger(field.nx) || !Number.isInteger(field.ny) || !(field.paso > 0)) return null;
  const normalLength = Array.isArray(outwardNormal) ? Math.hypot(outwardNormal[0], outwardNormal[1]) : 0;
  const inwardSampleMm = normalLength > 1e-8 ? Math.min(1.0, Math.max(0.3, field.paso * 0.7)) : 0;
  const samplePoint = inwardSampleMm > 0
    ? [point[0] - outwardNormal[0] / normalLength * inwardSampleMm, point[1] - outwardNormal[1] / normalLength * inwardSampleMm]
    : point;
  const gx = (samplePoint[0] - field.x0) / field.paso, gy = (samplePoint[1] - field.y0) / field.paso;
  const x0 = Math.floor(gx), y0 = Math.floor(gy), fx = gx - x0, fy = gy - y0;
  let weighted = 0, totalWeight = 0;
  for (const [dx, wx] of [[0, 1 - fx], [1, fx]]) {
    for (const [dy, wy] of [[0, 1 - fy], [1, fy]]) {
      const x = x0 + dx, y = y0 + dy;
      if (x < 0 || y < 0 || x >= field.nx || y >= field.ny) continue;
      const index = y * field.nx + x;
      if (field.etiqueta instanceof Int16Array && field.etiqueta[index] < 0) continue;
      const weight = wx * wy;
      if (weight <= 1e-8) continue;
      const height = Number(field.H[index]) + Math.max(0, Number(field.T[index]) - plateThickness);
      if (!Number.isFinite(height)) continue;
      weighted += height * weight;
      totalWeight += weight;
    }
  }
  if (totalWeight > 1e-8) return weighted / totalWeight;

  // Edge and corner anchors can lie half a cell outside the sampled silhouette.
  // Fall back to the nearest valid interior cell rather than treating the edge
  // accessory as if it were attached to the global Z=0 plane.
  const radius = Math.max(2, Math.min(16, Math.ceil(3.5 / field.paso)));
  let nearest = null, nearestDistance = Infinity;
  for (let y = Math.max(0, Math.floor(gy) - radius); y <= Math.min(field.ny - 1, Math.ceil(gy) + radius); y += 1) {
    for (let x = Math.max(0, Math.floor(gx) - radius); x <= Math.min(field.nx - 1, Math.ceil(gx) + radius); x += 1) {
      const index = y * field.nx + x;
      if (field.etiqueta instanceof Int16Array && field.etiqueta[index] < 0) continue;
      const distance = (x - gx) ** 2 + (y - gy) ** 2;
      if (distance >= nearestDistance) continue;
      const height = Number(field.H[index]) + Math.max(0, Number(field.T[index]) - plateThickness);
      if (!Number.isFinite(height)) continue;
      nearest = height;
      nearestDistance = distance;
    }
  }
  return nearest;
}

export function applyAccessorySurfaceElevations(parts, accessories, field, plateThickness, placement = {}) {
  // A missing height field must not disable the user's explicit up/down
  // adjustment. Old projects simply omit `desnivelMm` and remain at zero.
  const hasPhysicalEnvelope = ['pressed', 'printed-sheet'].includes(placement?.mode)
    && Number.isFinite(Number(placement.bedPlaneZ))
    && Number.isFinite(Number(placement.contourTopZ));
  const offsets = accessories.map((accessory) => {
    const bedResting = ['cuello', 'rosca', 'bisagra'].includes(accessory?.tipo);
    const attachedPhysicalHinge = hasPhysicalEnvelope && accessory?.tipo === 'bisagra';
    // The two shallow rails remain on the opposing formed edges; the U/C clamp
    // is a loose printable component and must stay flat on the print bed.
    const grapaClamp = accessory?.tipo === 'grapa';
    const sampled = !bedResting && !grapaClamp && field
      ? sampleAccessorySurfaceHeight(field, accessory.frame?.p, plateThickness, accessory.frame?.n)
      : 0;
    const grapaBaseZ = placement?.mode === 'pressed' ? -plateThickness : 0;
    const surface = grapaClamp
      ? grapaBaseZ
      : Number.isFinite(sampled) ? sampled : 0;
    const manual = clamp(finite(accessory?.desnivelMm, 0), -30, 30);
    // In the final pressed solid the sheet's bottom is below local Z=0 by the
    // base thickness (and any inward forming depth). The attached hinge must
    // share that exact plane; loose pin/coupler parts remain laid out at Z=0.
    const bedPlaneZ = attachedPhysicalHinge ? Number(placement.bedPlaneZ) : 0;
    const contourTopZ = attachedPhysicalHinge ? Number(placement.contourTopZ) : null;
    return { surface, manual, desired: bedResting ? bedPlaneZ : surface + manual,
      bedResting, attachedPhysicalHinge, bedPlaneZ, contourTopZ, contourHeightMm: Number(accessory?.contourHeightMm) };
  });
  return parts.map((item) => {
    const adjustment = offsets[item.accessoryIndex];
    if (!adjustment) return item;
    const { surface, manual, bedResting: accessoryBedResting, attachedPhysicalHinge, bedPlaneZ, contourTopZ, contourHeightMm } = adjustment;
    const bedResting = accessoryBedResting || item.role === 'grapa-clip';
    const desired = bedResting ? bedPlaneZ : surface + manual;
    const source = item.mallaImpresion || item.malla;
    if (!(source?.vert instanceof Float32Array)) return item;
    // The live vertex buffer is authoritative. Some older modules kept a
    // pre-placement boundsMm object, which could leave a screw/hinge slightly
    // above or below the actual bed plane after a geometry update.
    const baseBounds = triangleMeshBounds(source);
    let offset = desired;
    let verticalLimit = null;
    if (bedResting) {
      // Loose hardware and the existing thread/neck fittings use their local
      // print-bed plane. The attached hinge in a pressed assembly instead uses
      // the actual lower face of that assembly (see attachedPressedHinge).
      offset = bedPlaneZ - Number(baseBounds.min?.[2] ?? 0);
    }
    if (attachedPhysicalHinge && item.role === 'hinge') {
      // Compare both limits in the same world Z coordinates as the pressed
      // base and its real white perimeter wall/frame. Both the pressed-part
      // and printed-sheet exporters supply this envelope; do not derive it
      // from raised colour regions, which may be taller than the white rim.
      const maximumOffset = contourTopZ - Number(baseBounds.max?.[2] ?? 0);
      const minimumOffset = bedPlaneZ - Number(baseBounds.min?.[2] ?? 0);
      if (maximumOffset < minimumOffset - 1e-4) {
        const error = new RangeError('La bisagra no cabe entre la cama y la altura real del contorno blanco. Reduce el pasador o aumenta la altura estructural del borde.');
        error.code = 'HINGE_BED_AND_CONTOUR_FIT_FAILED';
        error.details = { contourHeightMm, bedPlaneZ, contourTopZ, baseBounds, maximumPermittedOffsetMm: maximumOffset, minimumBedOffsetMm: minimumOffset };
        throw error;
      }
      offset = minimumOffset;
      const finalTop = Number((baseBounds.max[2] + offset).toFixed(4));
      const finalBottom = Number((baseBounds.min[2] + offset).toFixed(4));
      verticalLimit = {
        minimumOffsetMm: Number(minimumOffset.toFixed(4)),
        maximumOffsetMm: Number(maximumOffset.toFixed(4)),
        bedPlaneZMm: Number(bedPlaneZ.toFixed(4)),
        contourTopZMm: Number(contourTopZ.toFixed(4)),
        contourHeightMm: Number(contourHeightMm.toFixed(4)),
        bottomHeightMm: finalBottom,
        topHeightMm: finalTop,
        bottomOnBed: Math.abs(finalBottom - bedPlaneZ) <= 1e-4,
        topWithinContour: finalTop <= contourTopZ + 1e-4,
        clamped: Math.abs(offset - (surface + manual)) > 1e-5,
        loweredToFit: finalTop < contourTopZ - 1e-4,
      };
    } else if (item.tipo === 'bisagra' && item.role === 'hinge'
      && Number.isFinite(contourHeightMm) && contourHeightMm > 0) {
      // Standalone/sheet accessory builds retain their local Z=0 bed plane.
      // A printed-sheet/pressed assembly supplies the stricter physical
      // base/wall envelope in world coordinates.
      const maximumOffset = contourHeightMm - Number(baseBounds.max?.[2] ?? 0);
      const minimumOffset = -Number(baseBounds.min?.[2] ?? 0);
      if (maximumOffset < minimumOffset - 1e-4) {
        const error = new RangeError('La bisagra no cabe entre la cama y la altura real del contorno blanco. Reduce el pasador o aumenta la altura estructural del borde.');
        error.code = 'HINGE_BED_AND_CONTOUR_FIT_FAILED';
        error.details = { contourHeightMm, baseBounds, maximumPermittedOffsetMm: maximumOffset, minimumBedOffsetMm: minimumOffset };
        throw error;
      }
      offset = minimumOffset;
      const finalTop = Number((baseBounds.max[2] + offset).toFixed(4));
      const finalBottom = Number((baseBounds.min[2] + offset).toFixed(4));
      verticalLimit = {
        minimumOffsetMm: Number(minimumOffset.toFixed(4)),
        maximumOffsetMm: Number(maximumOffset.toFixed(4)),
        contourHeightMm: Number(contourHeightMm.toFixed(4)),
        bottomHeightMm: finalBottom,
        topHeightMm: finalTop,
        bottomOnBed: Math.abs(finalBottom) <= 1e-4,
        topWithinContour: finalTop <= contourHeightMm + 1e-4,
        clamped: Math.abs(offset - (surface + manual)) > 1e-5,
        loweredToFit: false,
      };
    }
    const shifted = Math.abs(offset) >= 1e-6;
    let mesh = source;
    if (shifted) {
      const vert = Float32Array.from(source.vert);
      for (let index = 2; index < vert.length; index += 3) vert[index] += offset;
      mesh = { ...source, vert };
    }
    const finalMalla = item.malla === source ? mesh : item.malla;
    const finalPrintMesh = item.mallaImpresion === source ? mesh : item.mallaImpresion;
    const assemblyBounds = finalMalla?.vert instanceof Float32Array ? triangleMeshBounds(finalMalla) : null;
    const printBounds = finalPrintMesh?.vert instanceof Float32Array ? triangleMeshBounds(finalPrintMesh) : bounds;
    return {
      ...item,
      malla: finalMalla,
      mallaImpresion: finalPrintMesh,
      metadata: {
        ...item.metadata,
        surfaceZOffsetMm: Number(surface.toFixed(4)),
        userZOffsetMm: Number(manual.toFixed(4)),
        requestedTotalZOffsetMm: Number((surface + manual).toFixed(4)),
        totalZOffsetMm: Number(offset.toFixed(4)),
        ...(verticalLimit ? { verticalFitLimit: verticalLimit } : {}),
        ...(bedResting ? { bedContactConstraint: {
          required: true,
          onBed: Math.abs(printBounds.min[2] - bedPlaneZ) <= 1e-4,
          bottomZMm: Number(printBounds.min[2].toFixed(4)),
          targetBedZMm: Number(bedPlaneZ.toFixed(4)),
        } } : {}),
        boundsMm: assemblyBounds,
        printBoundsMm: printBounds,
      },
    };
  });
}

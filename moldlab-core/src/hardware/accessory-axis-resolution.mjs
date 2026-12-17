import { createRegionCrossSection } from '../geometry/region-shape.mjs?build=2.1.0';
import { signedArea } from '../geometry/polygon.mjs?build=2.1.0';
import { ACCESSORY_BOUNDARY_EPSILON as EPS, finite, clamp, ringBounds, cleanRing } from './accessory-boundary-math.mjs?build=2.1.0';
import { canonicalizeThermoformBoundaryRing, sampleThermoformBoundaryPoint } from './accessory-boundary-frame.mjs?build=2.1.0';

function distancePointToRing(point, ring) {
  if (!Array.isArray(point) || !Array.isArray(ring) || ring.length < 2) return Infinity;
  let best = Infinity;
  for (let index = 0; index < ring.length; index += 1) {
    const a = ring[index], b = ring[(index + 1) % ring.length];
    const dx = b[0] - a[0], dy = b[1] - a[1];
    const length2 = dx * dx + dy * dy || 1;
    const t = clamp(((point[0] - a[0]) * dx + (point[1] - a[1]) * dy) / length2, 0, 1);
    best = Math.min(best, Math.hypot(point[0] - (a[0] + dx * t), point[1] - (a[1] + dy * t)));
  }
  return best;
}
function contourHeightAtAccessory(diseno, project, point, borderWidthMm) {
  const groups = Array.isArray(diseno?.grupos) ? diseno.grupos : [];
  const plateThicknessMm = Math.max(0, finite(project?.plate?.thickness, 0));
  // The actual contour can be made from several colour regions at the same
  // perimeter position (for example the base + raised border). Looking only at
  // the nearest polygon picked whichever one happened to be a fraction closer,
  // which could undersize the Hinge pin even when a taller contour region
  // occupied the same edge. Measure the tallest region that reaches this edge.
  const reachTolerance = Math.max(3, Math.max(0, borderWidthMm) + 1.5);
  const maximumHeightAtEdge = (regions) => {
    if (!regions.length) return 0;
    const touching = regions.filter((region) => distancePointToRing(point, region.contour) <= reachTolerance);
    const candidates = touching.length ? touching : regions;
    return Math.max(0, ...candidates.map((region) => finite(region.height, 0)));
  };

  const contourGroup = groups.find((group) => String(group?.nombre || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase() === 'contorno');
  if (contourGroup) {
    const sourceIndexes = new Set((diseno.colores || []).map((colour, index) => colour?.grupo === contourGroup.id ? index : -1).filter((index) => index >= 0));
    const contourRegions = project.regions.filter((region) => sourceIndexes.has(Number(region.sourceColorIndex)));
    if (contourRegions.length) return plateThicknessMm + maximumHeightAtEdge(contourRegions);
  }

  // Without a dedicated Contorno group, use the maximum height among every
  // region that actually meets the manufactured perimeter. This avoids using
  // a low base region merely because its polygon edge is microscopically nearer
  // than the raised contour/border band.
  return plateThicknessMm + maximumHeightAtEdge(project.regions || []);
}
export function resolveThermoformAccessoriesAndAxis(diseno, scaling, runtime, project, placement = {}) {
  if (!runtime?.CrossSection || !Array.isArray(project?.regions) || !project.regions.length) {
    throw new TypeError('A native MoldLab project is required to resolve accessory edge positions.');
  }
  const sections = [];
  let silhouette = null;
  try {
    for (const region of project.regions) sections.push(createRegionCrossSection(runtime, region));
    if (!sections.length) return { axis: null, accessories: [], silhouette: null, contorno: [], manufacturedEnvelopeMm: { drawingBorderMm: 0, frameOuterMm: 0, wallOuterMm: 0, totalMm: 0 } };
    // The editor's `dibujo` is the actual external cut-line. Colour regions can
    // be split into separate islands (or omit transparent gaps), so placing
    // fittings on their largest union component can put them inside the plaque.
    // Prefer the drawing contour and fall back to the region union only when
    // the source has no explicit silhouette.
    const drawingRings = (diseno.dibujo || []).map(cleanRing).filter(Boolean);
    if (drawingRings.length && scaling?.centre && scaling?.scaleMmPerSourceUnit) {
      const [cx, cy] = scaling.centre, scale = scaling.scaleMmPerSourceUnit;
      const mapped = drawingRings.map((ring) => ring.map(([x, y]) => [(x - cx) * scale, (cy - y) * scale]));
      silhouette = runtime.CrossSection.ofPolygons(mapped, 'EvenOdd');
    } else {
      silhouette = sections.length === 1 ? sections[0].clone() : runtime.CrossSection.union(sections);
    }
    // Accessories must be attached to the OUTERMOST manufactured rim, not
    // merely to the source drawing edge. The pressed-part builder creates these
    // successive perimeter bands after the drawing: an optional outward 2D
    // border, the manufacturing frame (`marco`) and the reinforcing wall
    // (`pared`). Previously we accounted for `borde` only, so on the default
    // frame+wall setup the hinge foot was positioned several millimetres
    // underneath the visible white contour. That made the hardware appear
    // missing/embedded even though its own edge-overlap metadata was valid.
    // Keep these dimensions in mm, matching buildContext() exactly.
    const op = diseno.opciones || {};
    const drawingBorderMm = diseno.borde?.hacia === 'afuera'
      ? clamp(Math.max(0, finite(diseno.borde?.ancho, 0)), 0, 30)
      : 0;
    const frameOuterMm = clamp(op.marco?.activo === false ? 0 : finite(op.marco?.ancho, 0), 0, 30);
    const wallOuterMm = clamp(op.pared?.activa === false ? 0 : finite(op.pared?.ancho, 0), 0, 12);
    const manufacturedOutsideOffsetMm = drawingBorderMm + frameOuterMm + wallOuterMm;
    // Apply the bands in the same order and as separate offsets as buildContext:
    // offset(offset(source, border), frame), then offset(..., wall). A single
    // summed offset is not equivalent on tight concave contours and can place
    // the fitting a fraction of a millimetre inside the real printed wall.
    // All accessories, including the detached grapa, are located relative to
    // the final manufactured outline. The grapa itself is then offset outward
    // as a separate print component; it never cuts or joins the mould wall.
    const orderedOffsets = [drawingBorderMm, frameOuterMm, wallOuterMm];
    for (let index = 0; index < orderedOffsets.length; index += 1) {
      const offsetMm = orderedOffsets[index];
      if (offsetMm > EPS) {
        const expanded = silhouette.offset(offsetMm, 'Round', 2, 24);
        if (!expanded.isEmpty() && expanded.area() > silhouette.area()) {
          silhouette.delete?.();
          silhouette = expanded;
        } else expanded.delete?.();
      }
    }
    const largestOuterRing = (section) => {
      const rings = section.toPolygons().map(cleanRing).filter(Boolean);
      const source = rings.filter((ring) => signedArea(ring) > 0)
        .sort((a, b) => Math.abs(signedArea(b)) - Math.abs(signedArea(a)))[0]
        || rings.slice().sort((a, b) => Math.abs(signedArea(b)) - Math.abs(signedArea(a)))[0];
      return canonicalizeThermoformBoundaryRing(source);
    };
    const outer = largestOuterRing(silhouette);
    if (!outer) return { axis: null, accessories: [], silhouette: null, contorno: [], manufacturedEnvelopeMm: { drawingBorderMm, frameOuterMm, wallOuterMm, totalMm: manufacturedOutsideOffsetMm } };
    const configuredAccessories = Array.isArray(diseno.opciones?.accesorios) ? diseno.opciones.accesorios : [];
    const hasThreadedClosurePair = configuredAccessories.some((item) => item?.tipo === 'cuello')
      && configuredAccessories.some((item) => item?.tipo === 'bisagra');
    const accessories = configuredAccessories.map((item, index) => {
      // Older saved projects can contain the neck and hinge directions swapped.
      // When both halves form the threaded closure pair, their manufacturing
      // contract is fixed: threaded neck at the drawing tip, hinge at the opposite edge.
      // Normalise only this pair; all other user-positioned accessories remain untouched.
      const placementItem = hasThreadedClosurePair && item?.manualPlacement !== true && item?.tipo === 'cuello'
        ? { ...item, dir: 90, pos: undefined }
        : hasThreadedClosurePair && item?.manualPlacement !== true && item?.tipo === 'bisagra'
          ? { ...item, dir: 270, pos: undefined }
          : item;
      // The project contour is already scaled and centred in millimetres.
      // Anchors sit on the true outside of the added border; the catalogue foot
      // overlaps inward from that edge so it fuses to the perimeter rather than
      // being buried in the artwork.
      const boundaryFrame = sampleThermoformBoundaryPoint(outer, placementItem);
      const offsetOutMm = clamp(finite(placementItem.offsetOutMm, 0), -20, 35);
      const frame = {
        ...boundaryFrame,
        point: [
          boundaryFrame.point[0] + boundaryFrame.normal[0] * offsetOutMm,
          boundaryFrame.point[1] + boundaryFrame.normal[1] * offsetOutMm,
        ],
      };
      const measuredContourHeightMm = contourHeightAtAccessory(diseno, project, boundaryFrame.point, manufacturedOutsideOffsetMm);
      const suppliedEnvelopeHeightMm = Number(placement.contourHeightMm);
      const hasSuppliedEnvelopeHeight = Number.isFinite(suppliedEnvelopeHeightMm) && suppliedEnvelopeHeightMm > 0;
      // A removable Hinge pin must fit the actual mating contour, not only the
      // configured frame/wall height. At this edge several stacked regions may
      // contribute to the real profile. Use the larger of the measured local
      // contour and the physical manufacturing envelope so a low wall setting
      // can never silently produce a 4.2 mm channel for a 5.625 mm contour.
      const contourHeightMm = placementItem.tipo === 'grapa'
        ? Math.max(measuredContourHeightMm, hasSuppliedEnvelopeHeight ? suppliedEnvelopeHeightMm : 0)
        : hasSuppliedEnvelopeHeight ? suppliedEnvelopeHeightMm : measuredContourHeightMm;
      const contourHeightSource = placementItem.tipo === 'grapa'
        ? (measuredContourHeightMm >= (hasSuppliedEnvelopeHeight ? suppliedEnvelopeHeightMm : 0)
          ? 'maximum-local-contour-region-and-plate-thickness'
          : 'physical-manufacturing-envelope')
        : hasSuppliedEnvelopeHeight ? 'physical-manufacturing-envelope' : 'measured-local-contour';
      return {
        ...placementItem,
        id: `tf-accessory-${index + 1}`,
        frame: { p: frame.point, t: frame.tangent, n: frame.normal },
        contourHeightMm: Number(contourHeightMm.toFixed(4)),
        contourHeightSource,
        measuredContourHeightMm: Number(measuredContourHeightMm.toFixed(4)),
        ...(hasSuppliedEnvelopeHeight ? { suppliedEnvelopeHeightMm: Number(suppliedEnvelopeHeightMm.toFixed(4)) } : {}),
      };
    });
    const neck = accessories.find((item) => item.tipo === 'cuello');
    const hinge = accessories.find((item) => item.tipo === 'bisagra');
    // reflectTriangleMesh consumes axis.t as the normal to the mirror plane,
    // not as its tangent. The mirror plane itself is the mechanical hinge line.
    // Passing frame.t here reflected the sheet around a perpendicular axis:
    // the rear neck stayed on the front/top half and the lower half disappeared.
    if (hinge) return { axis: { p: hinge.frame.p, t: hinge.frame.n }, axisSource: 'hinge', accessories, contorno: outer.map((point) => [...point]), manufacturedEnvelopeMm: { drawingBorderMm, frameOuterMm, wallOuterMm, totalMm: manufacturedOutsideOffsetMm } };
    if (neck) return { axis: { p: neck.frame.p, t: neck.frame.n }, axisSource: 'neck', accessories, contorno: outer.map((point) => [...point]), manufacturedEnvelopeMm: { drawingBorderMm, frameOuterMm, wallOuterMm, totalMm: manufacturedOutsideOffsetMm } };
    const bounds = ringBounds([outer]);
    const centreMm = [(bounds.minX + bounds.maxX) / 2, (bounds.minY + bounds.maxY) / 2];
    const width = bounds.maxX - bounds.minX, height = bounds.maxY - bounds.minY;
    // Reflect along the longest dimension: axis.t is its perpendicular normal.
    const reflectionNormal = width >= height ? [0, 1] : [1, 0];
    return { axis: { p: centreMm, t: reflectionNormal }, axisSource: 'inferred-longest-axis', accessories, contorno: outer.map((point) => [...point]), manufacturedEnvelopeMm: { drawingBorderMm, frameOuterMm, wallOuterMm, totalMm: manufacturedOutsideOffsetMm } };
  } finally {
    silhouette?.delete?.();
    for (const section of sections) { try { section.delete?.(); } catch { /* best effort */ } }
  }
}

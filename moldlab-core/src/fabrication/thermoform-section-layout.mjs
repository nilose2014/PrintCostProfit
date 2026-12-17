/**
 * Core-owned 2D thermoform section layout.
 *
 * Builds the manufacturing cross-sections shared by the pressed part, rear
 * tool and printable laminate: colour-region union, external contour, editor
 * border band, image-expander band, frame, wall and printable base section.
 *
 * This module intentionally owns no UI state and does not create/dispose the
 * caller's Manifold arena. Every generated solid is registered with `arena`.
 */
import { createRegionCrossSection } from '../geometry/region-shape.mjs?build=2.1.0';
import { signedArea } from '../geometry/polygon.mjs?build=2.1.0';
import { createThermoformGrapaHoleRing, thermoformGrapaHoleMetrics, THERMOFORM_GRAPA_REFERENCE_BASE_MM, THERMOFORM_GRAPA_REFERENCE_HOLE_WIDTH_MM, THERMOFORM_GRAPA_REFERENCE_HOLE_DEPTH_MM, THERMOFORM_GRAPA_REFERENCE_OUTER_WEB_MM, THERMOFORM_GRAPA_HOLE_POINT_COUNT } from './thermoform-grapa-hole-profile.mjs?build=2.1.0';

const EPS = 1e-6;
const finite = (value, fallback = 0) => Number.isFinite(Number(value)) ? Number(value) : fallback;
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

function cleanRing(input) {
  if (!Array.isArray(input)) return null;
  const ring = input
    .map((point) => [Number(point?.[0]), Number(point?.[1])])
    .filter(([x, y]) => Number.isFinite(x) && Number.isFinite(y));
  if (ring.length > 1 && Math.hypot(ring[0][0] - ring.at(-1)[0], ring[0][1] - ring.at(-1)[1]) < EPS) ring.pop();
  return ring.length >= 3 && Math.abs(signedArea(ring)) > EPS ? ring : null;
}

const GRAPA_HOLE_DEFAULTS = Object.freeze({ widthMm: THERMOFORM_GRAPA_REFERENCE_HOLE_WIDTH_MM, depthMm: THERMOFORM_GRAPA_REFERENCE_HOLE_DEPTH_MM, pointCount: THERMOFORM_GRAPA_HOLE_POINT_COUNT, remainingOuterWebMm: THERMOFORM_GRAPA_REFERENCE_OUTER_WEB_MM, referenceBaseMm: THERMOFORM_GRAPA_REFERENCE_BASE_MM });

function subtractSectionCuts(runtime, section, cutters, arena) {
  if (!section || !cutters?.length) return section;
  let output = section;
  for (const cutter of cutters) output = arena.keep(output.subtract(cutter));
  return output;
}

function buildGrapaMeshHoles(runtime, resolvedAccessories, arena, { rearMirrored = false, baseThicknessMm = 3 } = {}) {
  const accessories = (resolvedAccessories?.accessories || []).filter((item) => item?.tipo === 'grapa' && item?.frame?.p && item?.frame?.t && item?.frame?.n);
  const cutters = [];
  const rows = [];
  for (const accessory of accessories) {
    const { p, t, n } = accessory.frame;
    const tangentLength = Math.hypot(Number(t[0]), Number(t[1]));
    const normalLength = Math.hypot(Number(n[0]), Number(n[1]));
    if (!Number.isFinite(tangentLength) || !Number.isFinite(normalLength) || tangentLength < EPS || normalLength < EPS
      || !Number.isFinite(Number(p[0])) || !Number.isFinite(Number(p[1]))) {
      throw new TypeError(`The grapa ${accessory.id || '(unnamed)'} has an invalid perimeter frame.`);
    }
    const tangent = [Number(t[0]) / tangentLength, Number(t[1]) / tangentLength];
    const normal = [Number(n[0]) / normalLength, Number(n[1]) / normalLength];
    const baseThickness = finite(accessory.baseThicknessMm ?? accessory.metadata?.baseThicknessMm, baseThicknessMm);
    if (baseThickness <= 0) throw new RangeError(`The grapa ${accessory.id || '(unnamed)'} needs a positive base thickness.`);
    const scale = baseThickness / GRAPA_HOLE_DEFAULTS.referenceBaseMm;
    const remainingOuterWebMm = GRAPA_HOLE_DEFAULTS.remainingOuterWebMm * scale;
    const ring = createThermoformGrapaHoleRing({
      widthMm: GRAPA_HOLE_DEFAULTS.widthMm * scale,
      depthMm: GRAPA_HOLE_DEFAULTS.depthMm * scale,
      pointCount: GRAPA_HOLE_DEFAULTS.pointCount,
    });
    const metrics = thermoformGrapaHoleMetrics(ring);
    const inset = metrics.depthMm / 2 + remainingOuterWebMm;
    const centre = [Number(p[0]) - normal[0] * inset, Number(p[1]) - normal[1] * inset];
    const outline = ring.map(([localTangent, localOutward]) => [
      centre[0] + tangent[0] * localTangent + normal[0] * localOutward,
      centre[1] + tangent[1] * localTangent + normal[1] * localOutward,
    ]);
    cutters.push(arena.keep(runtime.CrossSection.ofPolygons([outline], 'Positive')));
    const faces = rearMirrored ? ['front', 'rear'] : ['front'];
    rows.push({
      id: String(accessory.id || ''), type: 'through-hole',
      profile: 'moldlab-parametric-d-arch-v1',
      widthMm: metrics.widthMm, depthMm: metrics.depthMm,
      insetFromOutsideMm: Number(inset.toFixed(4)),
      remainingOuterWebMm: Number(remainingOuterWebMm.toFixed(4)),
      throughSheet: true, pointCount: metrics.pointCount,
      faces, mirroredRearFace: rearMirrored,
      baseThicknessMm: Number(baseThickness.toFixed(3)),
      baseThicknessScale: Number(scale.toFixed(6)),
    });
  }
  return { cutters, rows };
}

function crossSectionFromDrawing(runtime, design, scaling, fallback) {
  const source = (design.dibujo || []).map(cleanRing).filter(Boolean);
  if (!source.length) return fallback.clone();
  const [cx, cy] = scaling.centre, scale = scaling.scaleMmPerSourceUnit;
  const mapped = source.map((ring) => ring.map(([x, y]) => [(x - cx) * scale, (cy - y) * scale]));
  // The editor can reverse ring winding when converting screen Y coordinates.
  // EvenOdd keeps outer loops and interior cut-outs stable regardless of winding.
  return runtime.CrossSection.ofPolygons(mapped, 'EvenOdd');
}

/**
 * @param {object} runtime Initialised Manifold runtime.
 * @param {object} design Effective editor design (after image-expander prep).
 * @param {object} converted Result of buildProjectFromThermoform().
 * @param {{keep(value: object): object}} arena Caller-owned Manifold lifetime arena.
 * @returns {object} Manufacturing section-layout contract, or an unsupported result.
 */
export function buildThermoformSectionLayout(runtime, design, converted, arena, resolvedAccessories = null) {
  if (!runtime?.CrossSection || !converted?.project || typeof arena?.keep !== 'function') {
    throw new TypeError('A Manifold runtime, converted thermoform project and arena are required.');
  }
  const project = converted.project;
  const sections = project.regions.map((region) => arena.keep(createRegionCrossSection(runtime, region)));
  if (!sections.length) return { supported: false, reason: 'no-included-regions' };

  // When the editor marks an image as an exclusive pixel-label partition,
  // regions cannot cover the same source pixels. Avoid quadratic Manifold cuts.
  if (converted.project.metadata?.rasterLabelPartition !== true) {
    for (let i = 0; i < sections.length; i += 1) {
      for (let j = i + 1; j < sections.length; j += 1) {
        const overlap = arena.keep(sections[i].intersect(sections[j]));
        if (overlap.area() > 0.015) return { supported: false, reason: 'overlapping-regions' };
      }
    }
  }

  const occupied = arena.keep(sections.length === 1 ? sections[0].clone() : runtime.CrossSection.union(sections));
  const sourceOutline = arena.keep(crossSectionFromDrawing(runtime, design, converted.scaling, occupied));
  // The 2D MoldLab editor stores `dibujo` WITHOUT its uniform outside border,
  // while the edited colour regions already INCLUDE the border band. Compare
  // against the expanded manufacturing silhouette, not the pre-border source
  // outline. The old check rejected valid raster/SVG jobs as
  // `regions-outside-outline` as soon as an outward border was enabled.
  const hasSourceOutline = Array.isArray(design.dibujo) && design.dibujo.length > 0;
  const scaleMmPerSourceUnit = Math.max(EPS, finite(converted.scaling?.scaleMmPerSourceUnit, 1));
  // Border width is stored in drawing/source units, while Manifold sections
  // are already expressed in millimetres. Convert before applying offsets.
  const outsideBorderWidth = hasSourceOutline && design.borde?.hacia === 'afuera'
    ? clamp(Math.max(0, finite(design.borde?.ancho, 0)) * scaleMmPerSourceUnit, 0, 30)
    : 0;
  const outline = outsideBorderWidth > EPS
    ? arena.keep(sourceOutline.offset(outsideBorderWidth, 'Round', 2, 24))
    : sourceOutline;
  // The uniform drawing border is a dedicated structural band. Keep it
  // separate from decorative colour zones so the slicer can apply solid
  // top/bottom shells and a 40% honeycomb core to the real perimeter.
  const insideBorderWidth = hasSourceOutline && design.borde?.hacia === 'adentro'
    ? clamp(Math.max(0, finite(design.borde?.ancho, 0)) * scaleMmPerSourceUnit, 0, 30)
    : 0;
  let designBorderBand = null;
  if (outsideBorderWidth > EPS) {
    designBorderBand = arena.keep(outline.subtract(sourceOutline));
  } else if (insideBorderWidth > EPS) {
    const innerOutline = arena.keep(sourceOutline.offset(-insideBorderWidth, 'Round', 2, 24));
    designBorderBand = arena.keep(sourceOutline.subtract(innerOutline));
  }
  if (designBorderBand && (designBorderBand.isEmpty() || designBorderBand.area() < 0.01)) designBorderBand = null;

  let expanderCore = null, expanderBand = null, expanderWidthMm = 0;
  if (design.expansor?.dibujo?.length) {
    const [cx, cy] = converted.scaling.centre, scale = converted.scaling.scaleMmPerSourceUnit;
    const coreRings = design.expansor.dibujo.map(cleanRing).filter(Boolean)
      .filter((ring) => signedArea(ring) > 0)
      .map((ring) => ring.map(([x, y]) => [(x - cx) * scale, (cy - y) * scale]));
    if (coreRings.length) {
      expanderCore = arena.keep(runtime.CrossSection.ofPolygons(coreRings, 'NonZero'));
      expanderBand = arena.keep(sourceOutline.subtract(expanderCore));
      if (expanderBand.isEmpty() || expanderBand.area() < 0.01) { expanderBand.delete(); expanderBand = null; }
      expanderWidthMm = Math.max(0, finite(design.expansor.ancho, 0));
    }
  }

  const outside = arena.keep(occupied.subtract(outline));
  const outsideArea = outside.area();
  const occupiedArea = occupied.area();
  const outsideTolerance = Math.max(0.05, occupiedArea * 0.0001);
  if (outsideArea > outsideTolerance) {
    const bounds = outside.bounds();
    const detail = `outsideAreaMm2=${outsideArea.toFixed(4)}; toleranceMm2=${outsideTolerance.toFixed(4)}; occupiedAreaMm2=${occupiedArea.toFixed(2)}; bounds=${bounds.min.map((v) => v.toFixed(3)).join(',')}:${bounds.max.map((v) => v.toFixed(3)).join(',')}; outwardBorderMm=${outsideBorderWidth.toFixed(3)}`;
    return { supported: false, reason: 'regions-outside-outline', error: detail };
  }

  const op = design.opciones || {};
  // Border bands produced by the 2D editor are already part of `occupied`.
  // `marco` is a separate optional manufacturing frame; combining it with
  // `design.borde` double-offset the same border and added duplicate bodies.
  const frameWidth = clamp(op.marco?.activo === false ? 0 : finite(op.marco?.ancho, 0), 0, 30);
  const wallWidth = clamp(op.pared?.activa === false ? 0 : finite(op.pared?.ancho, 0), 0, 12);
  const outerFrameRaw = arena.keep(frameWidth > EPS ? outline.offset(frameWidth, 'Round', 2, 32) : outline.clone());
  const wallOuterRaw = arena.keep(wallWidth > EPS ? outerFrameRaw.offset(wallWidth, 'Round', 2, 32) : outerFrameRaw.clone());
  const frameBandRaw = frameWidth > EPS ? arena.keep(outerFrameRaw.subtract(outline)) : null;
  const wallBandRaw = wallWidth > EPS ? arena.keep(wallOuterRaw.subtract(outerFrameRaw)) : null;

  // The removable PCP C-channel grapa sits in a matching parametric D-arch
  // through-seat cut into each laminate. Keep tooling cross-sections untouched:
  // these seats belong to the paired formed sheets, not to the male/female moulds.
  const { cutters: grapaHoleCutters, rows: grapaNotches } = buildGrapaMeshHoles(runtime, resolvedAccessories, arena, { rearMirrored: design?.opciones?.atras === 'espejo', baseThicknessMm: finite(converted.project.tooling?.base, finite(design?.opciones?.molde?.base, 3)) });
  const sheetSections = sections.map((section) => subtractSectionCuts(runtime, section, grapaHoleCutters, arena));
  const sheetOccupied = subtractSectionCuts(runtime, occupied, grapaHoleCutters, arena);
  const sheetOutline = subtractSectionCuts(runtime, outline, grapaHoleCutters, arena);
  const sheetOuterFrame = subtractSectionCuts(runtime, outerFrameRaw, grapaHoleCutters, arena);
  const sheetWallOuter = subtractSectionCuts(runtime, wallOuterRaw, grapaHoleCutters, arena);
  const sheetDesignBorderBand = subtractSectionCuts(runtime, designBorderBand, grapaHoleCutters, arena);
  const sheetExpanderBand = subtractSectionCuts(runtime, expanderBand, grapaHoleCutters, arena);
  const sheetFrameBand = subtractSectionCuts(runtime, frameBandRaw, grapaHoleCutters, arena);
  const sheetWallBand = subtractSectionCuts(runtime, wallBandRaw, grapaHoleCutters, arena);
  const baseWithoutArtwork = arena.keep(outline.subtract(occupied));
  const baseWithoutStructuralBands = designBorderBand
    ? arena.keep(baseWithoutArtwork.subtract(designBorderBand))
    : baseWithoutArtwork;
  const baseSection = expanderBand
    ? arena.keep(baseWithoutStructuralBands.subtract(expanderBand))
    : baseWithoutStructuralBands;
  const sheetBaseWithoutArtwork = arena.keep(sheetOutline.subtract(sheetOccupied));
  const sheetBaseWithoutStructuralBands = sheetDesignBorderBand
    ? arena.keep(sheetBaseWithoutArtwork.subtract(sheetDesignBorderBand))
    : sheetBaseWithoutArtwork;
  const sheetBaseSection = sheetExpanderBand
    ? arena.keep(sheetBaseWithoutStructuralBands.subtract(sheetExpanderBand))
    : sheetBaseWithoutStructuralBands;
  const grapaSeatSummary = grapaNotches.length ? { count: grapaNotches.length, holes: grapaNotches } : null;

  return {
    supported: true,
    sections, occupied, outline, outerFrame: outerFrameRaw,
    designBorderBand, frameBand: frameBandRaw, wallBand: wallBandRaw, wallOuter: wallOuterRaw, baseSection,
    sheetSections, sheetOccupied, sheetOutline, sheetOuterFrame, sheetWallOuter,
    sheetDesignBorderBand, sheetExpanderBand, sheetFrameBand, sheetWallBand, sheetBaseSection,
    bounds: wallOuterRaw.bounds(), frameWidth, wallWidth, outsideBorderWidth, insideBorderWidth,
    expanderCore, expanderBand, expanderWidthMm, grapaNotches: grapaSeatSummary,
  };
}

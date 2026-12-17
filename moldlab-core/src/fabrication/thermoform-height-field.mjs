/**
 * Core-owned rasterisation of the signed thermoform relief into its production height field.
 * Preserves PCP's established grid spacing, outline inclusion, colour priority,
 * thickness overrides and signed smoothing contract.
 */
import { pointInRing, signedArea } from '../geometry/polygon.mjs?build=2.1.0';
import { smoothHeightField } from '../geometry/height-field-grid.mjs?build=2.1.0';
import { resolveThermoformPerimeterHeightMm, resolveThermoformMeshTopHeightMm } from './laminate-border-geometry.mjs?build=2.1.0';

const EPS = 1e-6;
const finite = (value, fallback = 0) => Number.isFinite(Number(value)) ? Number(value) : fallback;
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
function cleanRing(input) {
  if (!Array.isArray(input)) return null;
  const ring = input.map((point) => [Number(point?.[0]), Number(point?.[1])])
    .filter(([x, y]) => Number.isFinite(x) && Number.isFinite(y));
  if (ring.length > 1 && Math.hypot(ring[0][0] - ring.at(-1)[0], ring[0][1] - ring.at(-1)[1]) < EPS) ring.pop();
  return ring.length >= 3 && Math.abs(signedArea(ring)) > EPS ? ring : null;
}
function signedFormedHeight(design, sourceColorIndex) {
  const colour = design.colores?.[sourceColorIndex] || {};
  const formed = Math.max(0, finite(colour.formado));
  return colour.sentido === 'adentro' ? -formed : formed;
}

export function buildThermoformHeightField(ctx, design) {
  const op = design.opciones || {}, { bounds, project, wallOuter } = ctx;
  const designSpanX = bounds.max[0] - bounds.min[0], designSpanY = bounds.max[1] - bounds.min[1];
  const requested = finite(op.resolucion, 0);
  const paso = clamp(requested > 0 ? requested : Math.max(0.35, Math.min(1.2, Math.max(designSpanX, designSpanY) / 320)), 0.25, 2);
  const gridMode = op.molde?.motor === 'rejilla';
  const pinMode = op.molde?.pines || 'ninguno';
  const pinDiameter = pinMode !== 'ninguno' ? Math.max(0, finite(op.molde?.diametroPin, 4)) : 0;
  const pinClearance = pinMode !== 'ninguno' ? Math.max(0, finite(op.molde?.holguraPin, finite(op.molde?.holgura, 0.3))) : 0;
  const pinFlangeWidthMm = pinMode !== 'ninguno'
    ? Math.max(0, finite(ctx.frameWidth, finite(op.marco?.ancho, 0)) + finite(ctx.wallWidth, finite(op.pared?.ancho, 0)))
    : 0;
  const gridMargin = gridMode
    ? Math.max(0, finite(op.molde?.margen, 10)) + pinDiameter + 2 * pinClearance
    : 0;
  // The field's XY extent includes an external sampling halo. Registration
  // sockets use the same 0.45-flange offset as buildMouldSet.registrationPoints,
  // measured inward from wallOuter. Any change to pin
  // size, clearance, frame or wall therefore updates the pin coordinates too.
  const pinGridInsetMm = gridMargin + pinFlangeWidthMm * 0.45;
  const x0 = bounds.min[0] - gridMargin, y0 = bounds.min[1] - gridMargin;
  const maxX = bounds.max[0] + gridMargin, maxY = bounds.max[1] + gridMargin;
  const spanX = maxX - x0, spanY = maxY - y0;
  const sheetThickness = clamp(finite(op.grosor, 1), 0.4, 20);
  const offsetRadius = sheetThickness + Math.max(0, finite(op.molde?.holgura, 0));
  // Keep the exact spherical dilation kernel bounded; report the coarser effective grid in `campo.paso`.
  const dilationStepFloor = gridMode ? offsetRadius / 8 : 0;
  const actualStep = Math.max(paso, spanX / 421, spanY / 421, dilationStepFloor);
  const nx = Math.max(2, Math.min(422, Math.ceil(spanX / actualStep) + 1));
  const ny = Math.max(2, Math.min(422, Math.ceil(spanY / actualStep) + 1));
  const H = new Float32Array(nx * ny), T = new Float32Array(nx * ny), etiqueta = new Int16Array(nx * ny).fill(-1);
  const outlineRings = wallOuter.toPolygons().map(cleanRing).filter(Boolean);
  const expanderRings = ctx.expanderBand ? ctx.expanderBand.toPolygons().map(cleanRing).filter(Boolean) : []; 
  const frameRings = ctx.frameBand ? ctx.frameBand.toPolygons().map(cleanRing).filter(Boolean) : [];
  const wallRings = ctx.wallBand ? ctx.wallBand.toPolygons().map(cleanRing).filter(Boolean) : [];
  const insideMulti = (point, rings) => rings.reduce((inside, ring) => pointInRing(point, ring, { includeBoundary: true }) ? !inside : inside, false);
  const regionRings = project.regions.map((region) => ({
    color: region.sourceColorIndex,
    contour: region.contour,
    holes: region.holes || [],
    region,
  }));
  const thickness = clamp(finite(op.grosor, 1), 0.4, 20);
  const frameColor = Number.isInteger(Number(op.marco?.color)) ? Number(op.marco.color) : ctx.converted.baseColorIndex;
  const frameThickness = resolveThermoformMeshTopHeightMm(design, thickness);
  const wallThickness = resolveThermoformPerimeterHeightMm(thickness, finite(op.pared?.alto, 0));

  for (let j = 0; j < ny; j += 1) {
    for (let i = 0; i < nx; i += 1) {
      const idx = j * nx + i, point = [x0 + i * actualStep, y0 + j * actualStep];
      if (!insideMulti(point, outlineRings)) continue;
      etiqueta[idx] = frameColor;
      T[idx] = thickness;
      if (frameRings.length && insideMulti(point, frameRings)) T[idx] = frameThickness;
      if (wallRings.length && insideMulti(point, wallRings)) T[idx] = wallThickness;
      if (expanderRings.length && insideMulti(point, expanderRings)) continue;
      for (const entry of regionRings) {
        if (!pointInRing(point, entry.contour, { includeBoundary: true })) continue;
        if (entry.holes.some((hole) => pointInRing(point, hole, { includeBoundary: true }))) continue;
        etiqueta[idx] = entry.color;
        H[idx] = signedFormedHeight(design, entry.color);
        const colour = design.colores?.[entry.color] || {};
        const extra = op.modo === 'altura' ? Math.max(0, finite(colour.impresion)) : 0;
        T[idx] = thickness + extra;
        break;
      }
    }
  }

  // The native height-field preview now follows the former grid algorithm:
  // signed morphological shrink followed by the matching separable box blur.
  // This affects the relief field itself, not only a cosmetic viewer overlay.
  const smoothing = smoothHeightField(H, nx, ny, {
    mode: op.suavizado || 'recto', widthMm: finite(op.anchoSuavizado, 0), stepMm: actualStep,
  });
  H.set(smoothing.values);

  const cambios = [];
  if (op.modo === 'altura') {
    const order = [...new Map(project.regions.map((r) => [r.sourceColorIndex, Math.max(0, finite(design.colores?.[r.sourceColorIndex]?.impresion))])).entries()]
      .sort((a, b) => a[1] - b[1] || a[0] - b[0]);
    order.forEach(([color, altura]) => cambios.push({ color, altura }));
  }
  const requestedStep = requested > 0 ? requested : 0;
  return {
    campo: {
      nx, ny, x0, y0, paso: actualStep, H, T, etiqueta,
      algoritmo: smoothing.algorithm, suavizado: op.suavizado || 'recto',
      radioSuavizadoCeldas: smoothing.radiusCells, pasadasSuavizado: smoothing.passes,
      modoRejilla: gridMode, resolucionSolicitada: requestedStep,
      resolucionLimitada: actualStep > paso + 1e-6,
      margenRejillaMm: gridMargin,
      pinFlangeWidthMm,
      pinClearanceMm: pinClearance,
      pinGridInsetMm,
      grapaNotches: ctx.grapaNotches || null,
    },
    cambios, colorMarco: frameColor, medidas: { ancho: designSpanX, alto: designSpanY, escala: ctx.converted.scaling.scaleMmPerSourceUnit },
  };
}


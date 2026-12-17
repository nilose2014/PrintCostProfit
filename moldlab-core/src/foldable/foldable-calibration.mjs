/**
 * Print-in-place-independent hinge fit calibration for MoldLab Foldable.
 * The test sleeves use the production pin diameter and the same radial
 * clearance convention as foldable-geometry.mjs. Their bore axes are
 * horizontal, matching the print orientation of the production hinge barrels.
 */
import { createStoredZip } from '../export/stored-zip.mjs';
import { meshToBinaryStl } from '../export/stl-mesh.mjs';
import { buildFoldableAssembly, inspectFoldableMesh } from './foldable-geometry.mjs';
import { validateFoldableOptions } from './foldable-options.mjs';

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const round = (value, places = 3) => Number(Number(value).toFixed(places));
const clearanceLabel = (value) => Number(value).toFixed(2).replace('.', '-');

function createMeshBuilder() {
  const vertices = [];
  const triangles = [];
  const indices = new Map();
  const vertex = (point) => {
    const key = point.map((value) => Math.round(value * 1e5)).join(':');
    if (indices.has(key)) return indices.get(key);
    const index = vertices.length / 3;
    vertices.push(...point);
    indices.set(key, index);
    return index;
  };
  const tri = (a, b, c) => triangles.push(vertex(a), vertex(b), vertex(c));
  const quad = (a, b, c, d) => { tri(a, b, c); tri(a, c, d); };
  return { vertex, tri, quad, finish: () => ({ vert: Float32Array.from(vertices), tri: Uint32Array.from(triangles) }) };
}

/** Five distinct radial-clearance values centred as closely as possible on the configured value. */
export function foldableCalibrationClearances(configuredRadialClearanceMm = 0.25) {
  const base = Number(configuredRadialClearanceMm);
  if (!Number.isFinite(base)) throw new TypeError('La holgura radial de calibración debe ser numérica.');
  const min = 0.05, max = 0.8;
  const values = [];
  for (const offset of [-0.2, -0.1, 0, 0.1, 0.2]) {
    const value = round(clamp(base + offset, min, max), 2);
    if (!values.includes(value)) values.push(value);
  }
  const grid = Array.from({ length: 16 }, (_, index) => round(min + index * 0.05, 2))
    .sort((a, b) => Math.abs(a - base) - Math.abs(b - base) || a - b);
  for (const value of grid) {
    if (values.length >= 5) break;
    if (!values.includes(value)) values.push(value);
  }
  return Object.freeze(values.sort((a, b) => a - b).slice(0, 5));
}

/**
 * Builds a short horizontal-axis sleeve with a flattened outer underside.
 * The inner bore remains circular and fully round; this mirrors the Z-up
 * printing orientation of the real hinge barrels while giving the coupon
 * enough flat contact area to stay stable on the build plate.
 */
function buildHorizontalSleeve({ boreRadiusMm, wallMm, lengthMm = 8, segments = 48 }) {
  if (!(boreRadiusMm > 0) || !(wallMm >= 0.8) || !(lengthMm > 0) || !Number.isInteger(segments) || segments < 24) {
    throw new RangeError('Las dimensiones de la probeta de bisagra no son válidas.');
  }
  const outerRadius = boreRadiusMm + wallMm;
  const flatDepth = Math.min(0.45, wallMm * 0.3);
  const centreZ = outerRadius - flatDepth;
  if (centreZ <= boreRadiusMm + 0.25) throw new RangeError('La pared inferior de la probeta es demasiado fina.');
  const builder = createMeshBuilder();
  const outer0 = [], outer1 = [], inner0 = [], inner1 = [];
  for (let index = 0; index < segments; index += 1) {
    const angle = Math.PI * 2 * index / segments;
    const cosine = Math.cos(angle), sine = Math.sin(angle);
    let outerRadial = outerRadius;
    if (centreZ + outerRadius * sine < 0) outerRadial = centreZ / -sine;
    const outerY = outerRadial * cosine;
    const outerZ = Math.max(0, centreZ + outerRadial * sine);
    const innerY = boreRadiusMm * cosine;
    const innerZ = centreZ + boreRadiusMm * sine;
    outer0.push([0, outerY, outerZ]);
    outer1.push([lengthMm, outerY, outerZ]);
    inner0.push([0, innerY, innerZ]);
    inner1.push([lengthMm, innerY, innerZ]);
  }
  for (let index = 0; index < segments; index += 1) {
    const next = (index + 1) % segments;
    builder.quad(outer0[index], outer0[next], outer1[next], outer1[index]);
    builder.quad(inner0[next], inner0[index], inner1[index], inner1[next]);
    // End caps: outward normal is -X at the entry and +X at the exit.
    builder.quad(outer0[next], outer0[index], inner0[index], inner0[next]);
    builder.quad(outer1[index], outer1[next], inner1[next], inner1[index]);
  }
  const mesh = builder.finish();
  inspectFoldableMesh(mesh);
  return { mesh, outerRadiusMm: outerRadius, flatDepthMm: flatDepth, centreZMm: centreZ, lengthMm };
}

function normaliseMeshToOrigin(mesh) {
  const audit = inspectFoldableMesh(mesh);
  const { min } = audit.bounds;
  const vert = Float32Array.from(mesh.vert);
  for (let index = 0; index < vert.length; index += 3) {
    vert[index] -= min[0];
    vert[index + 1] -= min[1];
    vert[index + 2] -= min[2];
  }
  return { vert, tri: mesh.tri };
}

/** Create a ZIP with five production-matched horizontal sleeves and one real production pin. */
export function createFoldableHingeCalibrationKit(input = {}, { manifoldRuntime = null } = {}) {
  if (!manifoldRuntime?.Manifold) {
    throw new TypeError('El motor geométrico Manifold todavía no está inicializado. Vuelve a abrir Diseños plegables.');
  }
  const validation = validateFoldableOptions(input);
  if (!validation.valid) throw new RangeError(validation.errors.map((error) => error.message).join(' '));
  const options = validation.options;
  const assembly = buildFoldableAssembly(options, { manifoldRuntime });
  const productionPin = assembly.parts.find((part) => part.group === 'hinge');
  if (!productionPin?.mesh) throw new Error('No se ha podido generar el pasador de referencia de la bisagra.');
  const pinDiameterMm = Number(productionPin.metadata?.pinDiameterMm ?? options.hingePinDiameterMm);
  const radialClearancesMm = foldableCalibrationClearances(options.hingeClearanceMm);
  const wallMm = Math.max(0.9, options.wallMm * 0.9);
  const files = {};
  const samples = [];

  radialClearancesMm.forEach((radialClearanceMm, index) => {
    const boreRadiusMm = pinDiameterMm / 2 + radialClearanceMm;
    const boreDiameterMm = boreRadiusMm * 2;
    const sleeve = buildHorizontalSleeve({ boreRadiusMm, wallMm });
    const file = `probetas/${String(index + 1).padStart(2, '0')}-casquillo-holgura-radial-${clearanceLabel(radialClearanceMm)}mm.stl`;
    files[file] = meshToBinaryStl(sleeve.mesh, `MoldLab Hinge Gauge radial ${radialClearanceMm.toFixed(2)} mm`);
    samples.push({
      index: index + 1,
      file,
      radialClearanceMm,
      diametralClearanceMm: round(radialClearanceMm * 2, 3),
      pinDiameterMm: round(pinDiameterMm, 3),
      boreDiameterMm: round(boreDiameterMm, 3),
      outerDiameterMm: round(sleeve.outerRadiusMm * 2, 3),
      lengthMm: sleeve.lengthMm,
      flatDepthMm: round(sleeve.flatDepthMm, 3),
      recommended: Math.abs(radialClearanceMm - options.hingeClearanceMm) < 1e-8,
      meshAudit: inspectFoldableMesh(sleeve.mesh),
    });
  });

  const pinMesh = normaliseMeshToOrigin(productionPin.mesh);
  const pinPath = 'probetas/pasador-real-de-referencia.stl';
  files[pinPath] = meshToBinaryStl(pinMesh, 'MoldLab Foldable production hinge pin');
  const metadata = {
    schema: 'moldlab.foldable-hinge-calibration',
    schemaVersion: 1,
    generatedBy: 'MoldLab Core',
    units: 'mm',
    method: 'horizontal-bore-production-orientation',
    configuredRadialClearanceMm: options.hingeClearanceMm,
    pinDiameterMm: round(pinDiameterMm, 3),
    pinSourcePartId: productionPin.id,
    pinFile: pinPath,
    samples,
    instructions: [
      'Imprime los cinco casquillos y el pasador con el mismo material, boquilla, altura de capa y perfil que usarás para el mecanismo definitivo.',
      'Los agujeros de los casquillos están orientados horizontalmente para reproducir la orientación de impresión de las bisagras reales.',
      'Prueba el mismo pasador en cada casquillo empezando por la menor holgura radial.',
      'Elige la menor holgura que permita introducir y girar el pasador suavemente, sin forzarlo y sin juego excesivo.',
      'El diámetro del agujero aumenta en dos veces la holgura radial indicada: diámetro del pasador + 2 × holgura radial.',
      'Anota el resultado y configura después Holgura de bisagras en el proyecto. La probeta no sustituye una prueba de resistencia del conjunto completo.',
    ],
  };
  files['calibracion/moldlab-foldable-hinge-calibration.json'] = JSON.stringify(metadata, null, 2);
  files['LEEME.txt'] = [
    'MoldLab · Probeta de calibración de bisagras plegables',
    'Motor geométrico: MoldLab Core',
    'Unidades: milímetros (mm).',
    '',
    `Pasador real del proyecto: ${pinDiameterMm.toFixed(2)} mm de diámetro.`,
    `Holgura radial configurada: ${options.hingeClearanceMm.toFixed(2)} mm.`,
    '',
    'Incluye cinco casquillos de prueba con agujero horizontal y el pasador de referencia generado por el mismo motor que las piezas definitivas.',
    'Imprime las seis piezas con el mismo material y perfil que usarás para el diseño final.',
    'Introduce el pasador en cada casquillo. Empieza por la holgura menor y elige la primera que gire con suavidad, sin forzar ni presentar juego excesivo.',
    'La holgura indicada es RADIAL. El diámetro del agujero es diámetro del pasador + dos veces la holgura radial.',
    'Configura el valor elegido en «Holgura de bisagras» y vuelve a generar el diseño antes de exportar el conjunto completo.',
    '',
    'La probeta verifica ajuste dimensional; no certifica resistencia, fatiga ni durabilidad de la bisagra. Haz una prueba de carga del conjunto antes de usarlo.',
    '',
    'Casquillos incluidos:',
    ...samples.map((sample) => `${sample.index}. ${sample.radialClearanceMm.toFixed(2)} mm radial · agujero ${sample.boreDiameterMm.toFixed(2)} mm · ${sample.file}`),
    `Pasador: ${pinPath}`,
  ].join('\n');

  return {
    data: createStoredZip(files),
    files: Object.keys(files),
    radialClearancesMm,
    pinDiameterMm,
    configuredRadialClearanceMm: options.hingeClearanceMm,
    samples,
    metadata,
  };
}

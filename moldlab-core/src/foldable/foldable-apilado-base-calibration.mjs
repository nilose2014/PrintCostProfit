/** Printable dimensional coupons for the native Apilado base interfaces. */
import { createStoredZip } from '../export/stored-zip.mjs';
import { meshToBinaryStl } from '../export/stl-mesh.mjs';
import { inspectFoldableMesh } from './foldable-geometry.mjs';
import { resolveFoldableDimensions, validateFoldableOptions } from './foldable-options.mjs';
import { resolveApiladoBaseInterfaceDesign } from './foldable-apilado-base-interface.mjs';

const round = (value, places = 3) => Number(Number(value).toFixed(places));
const cos30 = Math.cos(Math.PI / 6);

function withOwnedManifolds(runtime, callback) {
  const owned = [];
  const own = (solid) => { if (solid && typeof solid.delete === 'function') owned.push(solid); return solid; };
  try { return callback(own); }
  finally { for (let index = owned.length - 1; index >= 0; index -= 1) { try { owned[index].delete(); } catch { /* dispose remaining WASM handles */ } } }
}

function toFoldableMesh(solid) {
  const source = solid.getMesh();
  const stride = Number(source.numProp || 3);
  if (!source.vertProperties?.length || stride < 3 || source.vertProperties.length % stride) {
    throw new Error('Manifold devolvió una probeta sin vértices válidos.');
  }
  const vert = new Float32Array((source.vertProperties.length / stride) * 3);
  for (let index = 0, target = 0; index < source.vertProperties.length; index += stride, target += 3) {
    vert[target] = source.vertProperties[index];
    vert[target + 1] = source.vertProperties[index + 1];
    vert[target + 2] = source.vertProperties[index + 2];
  }
  const tri = Uint32Array.from(source.triVerts || []);
  if (!tri.length || tri.length % 3) throw new Error('Manifold devolvió una probeta sin triángulos válidos.');
  return { vert, tri };
}

function auditPrintable(mesh, label) {
  const audit = inspectFoldableMesh(mesh);
  if (!audit.closed || audit.boundaryEdges || audit.nonManifoldEdges || !(audit.signedVolumeMm3 > 0)) {
    throw new Error(`${label} no forma un sólido cerrado imprimible.`);
  }
  return audit;
}

function buildDProfile(M, own, radiusMm, flatXmm, z0Mm, heightMm, sideMm) {
  const cylinder = own(M.cylinder(heightMm, radiusMm, radiusMm, 96).translate([0, 0, z0Mm]));
  const clip = own(M.cube([sideMm * 2, sideMm * 2, heightMm + 0.4], false)
    .translate([flatXmm, -sideMm, z0Mm - 0.2]));
  const dProfile = own(cylinder.intersect(clip));
  if (dProfile.status() !== 'NoError') throw new Error(`El perfil en D no es válido: ${dProfile.status()}.`);
  return dProfile;
}

function buildDSeatCoupon(runtime, { rodRadiusMm, headRadiusMm, clearanceMm, baseThicknessMm, depthMm }) {
  return withOwnedManifolds(runtime, (own) => {
    const M = runtime.Manifold;
    const sideMm = Math.max(30, headRadiusMm * 4.2);
    const plate = own(M.cube([sideMm, sideMm, baseThicknessMm], false).translate([-sideMm / 2, -sideMm / 2, 0]));
    const pocketFlatX = -rodRadiusMm + 0.6 - clearanceMm;
    const pocket = buildDProfile(M, own, headRadiusMm + clearanceMm, pocketFlatX,
      baseThicknessMm - depthMm, depthMm + 0.25, sideMm);
    const cut = own(plate.subtract(pocket));
    if (cut.status() !== 'NoError') throw new Error(`El alojamiento D con ${clearanceMm.toFixed(2)} mm no es válido: ${cut.status()}.`);
    const mesh = toFoldableMesh(cut);
    return { mesh, audit: auditPrintable(mesh, 'La probeta del alojamiento D') };
  });
}

function buildCentralRodHeadStub(runtime, { rodRadiusMm, headRadiusMm }) {
  return withOwnedManifolds(runtime, (own) => {
    const M = runtime.Manifold;
    const shaftHeightMm = 8;
    const headHeightMm = 2.4;
    const shaft = own(M.cylinder(shaftHeightMm, rodRadiusMm, rodRadiusMm, 64).translate([0, 0, headHeightMm]));
    const head = own(M.cylinder(headHeightMm, headRadiusMm, headRadiusMm, 64));
    const raw = own(M.union([head, shaft]));
    const flatX = -rodRadiusMm + 0.6;
    const clip = own(M.cube([40, 40, shaftHeightMm + headHeightMm + 1], false)
      .translate([flatX, -20, -0.5]));
    const clipped = own(raw.intersect(clip));
    if (clipped.status() !== 'NoError') throw new Error(`La cabeza de la varilla de prueba no es válida: ${clipped.status()}.`);
    const mesh = toFoldableMesh(clipped);
    return { mesh, audit: auditPrintable(mesh, 'La probeta de la cabeza de la varilla') };
  });
}

function buildPedestalTopCoupon(runtime, { topApothemMm, innerRadiusMm }) {
  return withOwnedManifolds(runtime, (own) => {
    const M = runtime.Manifold;
    const heightMm = 6;
    const outerRadiusMm = topApothemMm / cos30;
    const outer = own(M.cylinder(heightMm, outerRadiusMm, outerRadiusMm, 6).rotate([0, 0, 30]));
    const bore = own(M.cylinder(heightMm + 2, innerRadiusMm, innerRadiusMm, 96).translate([0, 0, -1]));
    const ring = own(outer.subtract(bore));
    if (ring.status() !== 'NoError') throw new Error(`La sección de apoyo hexagonal no es válida: ${ring.status()}.`);
    const mesh = toFoldableMesh(ring);
    return { mesh, audit: auditPrintable(mesh, 'La probeta del apoyo hexagonal') };
  });
}

function buildTelescopicFootCoupon(runtime, { footApothemMm, footHeightMm, innerRadiusMm }) {
  return withOwnedManifolds(runtime, (own) => {
    const M = runtime.Manifold;
    const hexRadius = footApothemMm / cos30;
    const flangeRadius = (footApothemMm + 1.6) / cos30;
    const body = own(M.cylinder(footHeightMm, hexRadius, hexRadius, 6).rotate([0, 0, 30]));
    const flange = own(M.cylinder(1.2, flangeRadius, flangeRadius, 6).rotate([0, 0, 30]).translate([0, 0, 0.8]));
    const outer = own(M.union([body, flange]));
    const bore = own(M.cylinder(footHeightMm + 2, innerRadiusMm, innerRadiusMm, 96).translate([0, 0, -1]));
    const cut = own(outer.subtract(bore));
    if (cut.status() !== 'NoError') throw new Error(`El pie telescópico de prueba no es válido: ${cut.status()}.`);
    const mesh = toFoldableMesh(cut);
    return { mesh, audit: auditPrintable(mesh, 'La probeta de entrada del pie telescópico') };
  });
}

/**
 * Build a ZIP with five D-seat clearances and five real hex-foot bore options,
 * plus the matching male rod-head and base-pedestal coupons.
 */
export function createFoldableApiladoBaseCalibrationKit(input = {}, { manifoldRuntime = null } = {}) {
  const validation = validateFoldableOptions(input);
  if (!validation.valid) throw new RangeError(validation.errors.map((error) => error.message).join(' '));
  const options = validation.options;
  if (options.model !== 'apilado') throw new RangeError('Las probetas de la base solo están disponibles para el modelo Apilado.');
  if (!manifoldRuntime?.Manifold) throw new TypeError('Se necesita el motor Manifold de MoldLab para fabricar las probetas de la base.');

  const dimensions = resolveFoldableDimensions(options);
  const firstTube = dimensions.tubeSections[0];
  const baseInterface = resolveApiladoBaseInterfaceDesign({
    tubeOuterRadiusMm: dimensions.tubeOuterRadiusMm,
    firstTubeInnerRadiusMm: firstTube.innerRadiusMm,
    baseInnerRadiusMm: dimensions.baseInnerRadiusMm,
    centralRodDiameterMm: options.centralRodDiameterMm,
    baseWallTopZMm: dimensions.baseHousingTopZMm,
    firstTubeFootBaseZMm: firstTube.footBaseZMm,
    firstTubeFootHeightMm: firstTube.footHeightMm,
    firstJointPinAxisZMm: dimensions.floorBaseZsMm[0] + 4,
    firstJointPinEnvelopeDiameterMm: options.tubeLockPinDiameterMm + 0.2,
    firstJointGrooveStartZMm: dimensions.floorBaseZsMm[0] + 4 - (options.tubeLockPinDiameterMm / 2) - 0.6,
  });
  const rodRadiusMm = options.centralRodDiameterMm / 2;
  const headRadiusMm = rodRadiusMm * 1.78;
  const baseSeatClearancesMm = [0.1, 0.2, 0.3, 0.4, 0.5];
  const targetFootClearanceMm = baseInterface.actualRadialClearanceMm;
  const footClearancesMm = [-0.2, -0.1, 0, 0.1, 0.2].map((offset) => round(targetFootClearanceMm + offset, 2));
  if (footClearancesMm.some((value) => value <= 0.05)) throw new RangeError('La escalera de holguras del pie no deja un ajuste positivo imprimible.');

  const files = {};
  const seatSamples = [];
  for (const [index, clearanceMm] of baseSeatClearancesMm.entries()) {
    const built = buildDSeatCoupon(manifoldRuntime, {
      rodRadiusMm, headRadiusMm, clearanceMm,
      baseThicknessMm: options.baseThicknessMm,
      depthMm: 3.7,
    });
    const file = `base/alojamiento-D/muestra-${String(index + 1).padStart(2, '0')}-holgura-${clearanceMm.toFixed(2).replace('.', '-')}mm.stl`;
    files[file] = meshToBinaryStl(built.mesh, `MoldLab Apilado D seat ${clearanceMm.toFixed(2)} mm`);
    seatSamples.push({ index: index + 1, clearanceMm, file, audit: built.audit });
  }

  const rodStub = buildCentralRodHeadStub(manifoldRuntime, { rodRadiusMm, headRadiusMm });
  const rodStubFile = 'base/alojamiento-D/cabeza-varilla-central-D.stl';
  files[rodStubFile] = meshToBinaryStl(rodStub.mesh, 'MoldLab Apilado central rod D head fit stub');

  const pedestal = buildPedestalTopCoupon(manifoldRuntime, {
    topApothemMm: baseInterface.pedestalTopApothemMm,
    innerRadiusMm: baseInterface.hubInnerRadiusMm,
  });
  const pedestalFile = 'base/pie-telescopico/seccion-superior-soporte-hexagonal.stl';
  files[pedestalFile] = meshToBinaryStl(pedestal.mesh, 'MoldLab Apilado pedestal upper fit coupon');

  const footSamples = [];
  for (const [index, clearanceMm] of footClearancesMm.entries()) {
    const innerRadiusMm = baseInterface.pedestalTopCircumradiusMm + clearanceMm;
    const built = buildTelescopicFootCoupon(manifoldRuntime, {
      footApothemMm: firstTube.footApothemMm,
      footHeightMm: firstTube.footHeightMm,
      innerRadiusMm,
    });
    const file = `base/pie-telescopico/muestra-${String(index + 1).padStart(2, '0')}-holgura-${clearanceMm.toFixed(2).replace('.', '-')}mm.stl`;
    files[file] = meshToBinaryStl(built.mesh, `MoldLab Apilado telescopic foot ${clearanceMm.toFixed(2)} mm`);
    footSamples.push({ index: index + 1, clearanceMm, innerRadiusMm: round(innerRadiusMm), file, recommended: Math.abs(clearanceMm - targetFootClearanceMm) < 1e-6, audit: built.audit });
  }

  const metadata = {
    schema: 'moldlab.foldable-apilado-base-calibration',
    schemaVersion: 1,
    generatedBy: 'MoldLab Core',
    units: 'mm',
    baseInterface,
    centralRodSeat: {
      productionShape: 'D-pocket',
      rodDiameterMm: round(options.centralRodDiameterMm, 2),
      headRadiusMm: round(headRadiusMm, 3),
      headHeightMm: 2.4,
      productionClearanceMm: 0.3,
      seatDepthMm: 3.7,
      plateThicknessMm: round(options.baseThicknessMm, 2),
      samples: seatSamples,
      matchingRodStubFile: rodStubFile,
      rodStubAudit: rodStub.audit,
    },
    telescopicFoot: {
      stage: 1,
      footInnerRadiusProductionMm: round(firstTube.innerRadiusMm, 3),
      footOuterApothemMm: round(firstTube.footApothemMm, 3),
      footHeightMm: round(firstTube.footHeightMm, 3),
      pedestalFile,
      pedestalAudit: pedestal.audit,
      targetClearanceMm: round(targetFootClearanceMm, 3),
      samples: footSamples,
    },
    instructions: [
      'Imprime las cinco placas de alojamiento D y la probeta de cabeza de varilla. Prueba el mismo macho con cada alojamiento; el ajuste de 0,30 mm corresponde al valor actual del diseño.',
      'El alojamiento D se imprime con la cavidad hacia arriba para que pueda fabricarse sin soportes. Para comprobar el sentido de montaje, gira la placa en la mano: la varilla entra desde la cara abierta, como en la base real.',
      'Imprime la sección superior del soporte hexagonal y las cinco probetas del pie telescópico. Cada pie usa el contorno hexagonal real del primer piso y un taladro interior alternativo.',
      'Desliza cada pie sobre la sección del soporte. Debe entrar sin forzar ni inclinarse, conservar el juego radial indicado y apoyar sin balanceo. El valor marcado como recomendado reproduce la holgura geométrica actual.',
      'Estas probetas verifican dimensiones y entrada inicial; no representan la resistencia de la base ni certifican cargas, fatiga o durabilidad. Imprime y prueba el conjunto completo antes de utilizarlo.',
    ],
  };
  files['calibracion/moldlab-foldable-apilado-base-calibration.json'] = JSON.stringify(metadata, null, 2);
  files['LEEME.txt'] = [
    'MoldLab · Probetas de unión de base y pie telescópico Apilado',
    'Motor geométrico: MoldLab Core · Unidades: milímetros (mm).',
    '',
    `Varilla central: Ø${options.centralRodDiameterMm.toFixed(2)} mm · cabeza Ø${(headRadiusMm * 2).toFixed(2)} mm · asiento D ${metadata.centralRodSeat.productionClearanceMm.toFixed(2)} mm radial · profundidad ${metadata.centralRodSeat.seatDepthMm.toFixed(2)} mm.`,
    `Pie telescópico: apotema exterior ${firstTube.footApothemMm.toFixed(2)} mm · taladro de producción Ø${(firstTube.innerRadiusMm * 2).toFixed(2)} mm.`,
    `Soporte hexagonal: apotema superior ${baseInterface.pedestalTopApothemMm.toFixed(3)} mm · radio circunscrito ${baseInterface.pedestalTopCircumradiusMm.toFixed(3)} mm · holgura radial prevista ${baseInterface.actualRadialClearanceMm.toFixed(3)} mm.`,
    '',
    'El apotema hexagonal no es el radio exterior: el radio circunscrito es apotema / cos(30°). MoldLab usa el radio circunscrito para mantener la holgura real con el taladro interior del pie.',
    '',
    'ALOJAMIENTO D DE LA VARILLA',
    `Cabeza de prueba: ${rodStubFile}`,
    ...seatSamples.map((sample) => `  ${sample.clearanceMm.toFixed(2)} mm radial: ${sample.file}${Math.abs(sample.clearanceMm - 0.3) < 1e-6 ? ' · valor de producción' : ''}`),
    '',
    'ENTRADA DEL PIE TELESCÓPICO',
    `Soporte hexagonal: ${pedestalFile}`,
    `Entrada axial del pie: ${baseInterface.pedestalFootEngagementMm.toFixed(2)} mm.`,
    `Separación del pedestal al inicio de la ranura bayoneta: ${baseInterface.pedestalTopToGrooveClearanceMm.toFixed(2)} mm.`,
    ...footSamples.map((sample) => `  ${sample.clearanceMm.toFixed(2)} mm radial: ${sample.file}${sample.recommended ? ' · valor geométrico actual' : ''}`),
    '',
    'La probeta D se imprime con la cavidad hacia arriba. El pie telescópico conserva la orientación de la pieza real. Usa el mismo material, boquilla, altura de capa y flujo que en el conjunto definitivo.',
    'Las probetas verifican el ajuste inicial y la entrada; no certifican resistencia ni vida útil.',
  ].join('\n');

  return {
    data: createStoredZip(files),
    files: Object.keys(files),
    baseSeatClearancesMm,
    footClearancesMm,
    metadata,
  };
}

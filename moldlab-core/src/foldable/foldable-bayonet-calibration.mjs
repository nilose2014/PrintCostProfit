/**
 * Printable MoldLab fit coupons for the native Apilado telescopic L-bayonet.
 * The short samples are generated from the same tube, groove, and pin
 * dimensions as the production assembly; it runs entirely inside MoldLab Core.
 */
import { createStoredZip } from '../export/stored-zip.mjs';
import { meshToBinaryStl } from '../export/stl-mesh.mjs';
import { buildFoldableBayonetCalibrationMeshes, inspectFoldableMesh } from './foldable-geometry.mjs';
import { validateFoldableOptions } from './foldable-options.mjs';

const round = (value, places = 3) => Number(Number(value).toFixed(places));
const label = (value) => Number(value).toFixed(2).replace('.', '-');

/** Five distinct production clearances centred on the project's tube setting. */
export function foldableBayonetCalibrationClearances(configuredClearanceMm = 0.3) {
  const base = Number(configuredClearanceMm);
  if (!Number.isFinite(base) || base < 0.1 || base > 1.5) {
    throw new RangeError('La holgura entre tubos debe estar entre 0,1 y 1,5 mm.');
  }
  const values = [];
  for (const offset of [-0.2, -0.1, 0, 0.1, 0.2]) {
    const value = round(Math.min(1.5, Math.max(0.1, base + offset)), 2);
    if (!values.includes(value)) values.push(value);
  }
  const candidates = Array.from({ length: 29 }, (_, index) => round(0.1 + index * 0.05, 2))
    .sort((a, b) => Math.abs(a - base) - Math.abs(b - base) || a - b);
  for (const value of candidates) {
    if (values.length >= 5) break;
    if (!values.includes(value)) values.push(value);
  }
  return Object.freeze(values.sort((a, b) => a - b).slice(0, 5));
}

/**
 * Create a ZIP containing a lower L-grooved sleeve and five upper sleeve/pin
 * samples for every telescopic joint in the configured Apilado tower.
 */
export function createFoldableBayonetCalibrationKit(input = {}, { manifoldRuntime = null } = {}) {
  const validation = validateFoldableOptions(input);
  if (!validation.valid) throw new RangeError(validation.errors.map((error) => error.message).join(' '));
  const options = validation.options;
  if (options.model !== 'apilado') throw new RangeError('La probeta de bayoneta solo está disponible para el modelo Apilado.');
  const clearancesMm = foldableBayonetCalibrationClearances(options.tubeClearanceMm);
  const geometry = buildFoldableBayonetCalibrationMeshes(options, {
    manifoldRuntime,
    clearancesMm,
    sampleLiftMm: 6,
  });
  const files = {};
  const joints = [];

  for (const joint of geometry.joints) {
    const prefix = `probetas/piso-${String(joint.stage).padStart(2, '0')}`;
    const lowerFile = `${prefix}/00-casquillo-inferior-ranura-L.stl`;
    files[lowerFile] = meshToBinaryStl(joint.lowerSleeveMesh, `MoldLab Apilado lower bayonet sleeve stage ${joint.stage}`);
    const samples = [];

    for (const sample of joint.samples) {
      const samplePrefix = `${prefix}/muestra-${String(sample.index).padStart(2, '0')}-holgura-${label(sample.clearanceMm)}mm`;
      const upperFile = `${samplePrefix}-camisa-superior.stl`;
      const pinsFile = `${samplePrefix}-par-pasadores.stl`;
      files[upperFile] = meshToBinaryStl(sample.upperSleeveMesh, `MoldLab Apilado upper fit sleeve ${sample.clearanceMm.toFixed(2)} mm`);
      files[pinsFile] = meshToBinaryStl(sample.pinPairMesh, `MoldLab Apilado radial pin pair ${sample.clearanceMm.toFixed(2)} mm`);
      samples.push({
        index: sample.index,
        clearanceMm: round(sample.clearanceMm, 2),
        recommended: sample.recommended,
        upperSleeveFile: upperFile,
        pinPairFile: pinsFile,
        dimensionsMm: {
          lowerOuterRadius: round(sample.lowerOuterRadiusMm),
          upperInnerRadius: round(sample.upperInnerRadiusMm),
          upperOuterRadius: round(sample.upperOuterRadiusMm),
          tubeWall: round(sample.tubeWallMm),
          pinDiameter: round(sample.pinDiameterMm),
          pinHoleDiameter: round(sample.pinHoleDiameterMm),
          pinLength: round(sample.pinLengthMm),
          axialSampleLift: round(sample.sampleLiftMm),
          lockRotation: round(sample.lockRotationDeg),
          retainingSeatDrop: round(sample.seatDropMm),
        },
        meshAudit: {
          upperSleeve: sample.upperSleeveAudit,
          pinPair: sample.pinAudit,
        },
      });
    }

    joints.push({
      stage: joint.stage,
      lowerSleeveFile: lowerFile,
      lowerSleeveDimensionsMm: {
        outerRadius: round(joint.lowerOuterRadiusMm),
        innerRadius: round(joint.lowerInnerRadiusMm),
        length: 18,
      },
      groove: {
        radialClearancePerSide: round(geometry.grooveRadialClearanceMm),
        depth: round(geometry.grooveDepthMm),
        axialStart: round(joint.groove.axialStartMm),
        axialEnd: round(joint.groove.axialEndMm),
        lockRotation: round(joint.groove.lockRotationDeg),
        retainingSeatDrop: round(joint.groove.seatDropMm),
        slotHalfAngle: round(joint.groove.slotHalfAngleDeg, 4),
      },
      lowerSleeveAudit: joint.lowerSleeveAudit,
      samples,
    });
  }

  const metadata = {
    schema: 'moldlab.foldable-bayonet-calibration',
    schemaVersion: 1,
    generatedBy: 'MoldLab Core',
    units: 'mm',
    method: 'production-derived-short-telescopic-L-bayonet-coupons',
    configuredTubeClearanceMm: round(geometry.configuredClearanceMm, 2),
    tubeWallMm: round(geometry.tubeWallMm, 2),
    pinDiameterMm: round(geometry.pinDiameterMm, 2),
    pinHoleDiameterMm: round(geometry.pinHoleDiameterMm, 2),
    sampleLiftMm: geometry.sampleLiftMm,
    grooveRadialClearanceMm: geometry.grooveRadialClearanceMm,
    grooveDepthMm: geometry.grooveDepthMm,
    lockRotationDeg: geometry.lockRotationDeg,
    seatDropMm: geometry.seatDropMm,
    stages: joints,
    instructions: [
      'Imprime el casquillo inferior de cada piso y las cinco camisas superiores con sus respectivos pares de pasadores.',
      'Cada conjunto es una probeta corta derivada de la unión telescópica real de ese piso; no representa la resistencia de la torre completa.',
      'Introduce la camisa superior en el casquillo inferior y comprueba que entra sin forzar ni inclinarse.',
      'Inserta los dos pasadores opuestos por los taladros de la camisa superior. Los pasadores deben quedar sujetos sin holgura excesiva.',
      'Eleva la camisa 6 mm, gira el ángulo de bloqueo indicado y comprueba que ambos pasadores recorren las ranuras en L y bajan al asiento de retención.',
      'Prueba primero la muestra de menor holgura. Elige la menor holgura que permita deslizar y girar con suavidad, sin atasco ni juego lateral excesivo.',
      'La holgura indicada es radial entre la superficie exterior inferior y el taladro interior superior. La ranura conserva la holgura radial de pasador propia del diseño de producción.',
      'Registra el resultado y configura después Holgura entre tubos en el proyecto. Regenera la geometría antes de exportar las piezas definitivas.',
      'Imprime con el mismo material, boquilla, altura de capa, flujo y orientación que usarás en el conjunto final.',
      'La probeta verifica ajuste dimensional y recorrido básico; no certifica carga, desgaste, fatiga ni durabilidad. Haz una prueba de carga controlada del conjunto completo antes de utilizarlo.',
    ],
  };
  files['calibracion/moldlab-foldable-bayonet-calibration.json'] = JSON.stringify(metadata, null, 2);
  files['LEEME.txt'] = [
    'MoldLab · Probetas de ajuste telescópico y cierre bayoneta Apilado',
    'Motor geométrico: MoldLab Core · Unidades: milímetros (mm).',
    '',
    `Holgura entre tubos configurada: ${geometry.configuredClearanceMm.toFixed(2)} mm.`,
    `Espesor del tubo: ${geometry.tubeWallMm.toFixed(2)} mm.`,
    `Pasadores: Ø${geometry.pinDiameterMm.toFixed(2)} mm · taladros Ø${geometry.pinHoleDiameterMm.toFixed(2)} mm.`,
    `Recorrido corto de prueba: ${geometry.sampleLiftMm.toFixed(2)} mm · giro: ${geometry.lockRotationDeg.toFixed(1)}° · asiento: ${geometry.seatDropMm.toFixed(2)} mm.`,
    '',
    'Cada piso incluye un casquillo inferior con las ranuras en L reales y cinco camisas superiores con holguras alternativas. Cada camisa tiene su par de pasadores correspondiente.',
    'Monta una muestra cada vez sobre el casquillo inferior del mismo piso. Comprueba el deslizamiento, introduce los dos pasadores, eleva 6 mm, gira y deja que bajen al asiento.',
    'Elige la menor holgura que funcione con suavidad y sin juego lateral excesivo. El nombre de cada archivo indica la holgura radial en milímetros.',
    'Usa el mismo material y perfil que para el conjunto definitivo. La probeta no certifica resistencia, carga máxima, fatiga ni vida útil.',
    '',
    ...joints.flatMap((joint) => [
      `PISO ${joint.stage}: casquillo ${joint.lowerSleeveFile}`,
      ...joint.samples.map((sample) => `  Muestra ${sample.index}: ${sample.clearanceMm.toFixed(2)} mm radial · camisa ${sample.upperSleeveFile} · pasadores ${sample.pinPairFile}${sample.recommended ? ' · valor configurado actual' : ''}`),
      '',
    ]),
  ].join('\n');

  return {
    data: createStoredZip(files),
    files: Object.keys(files),
    clearancesMm,
    jointCount: joints.length,
    sampleLiftMm: geometry.sampleLiftMm,
    metadata,
  };
}

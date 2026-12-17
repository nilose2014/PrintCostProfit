/**
 * Production-derived physical cycle/wear test package for Apilado telescopic bayonets.
 * This creates repeatable test pieces and an observation protocol; it never predicts
 * fatigue life, allowable load, or mechanical strength from geometry alone.
 */
import { createStoredZip } from '../export/stored-zip.mjs';
import { meshToBinaryStl } from '../export/stl-mesh.mjs';
import { buildFoldableBayonetCalibrationMeshes, inspectFoldableMesh } from './foldable-geometry.mjs';
import { validateFoldableOptions } from './foldable-options.mjs';

export const FOLDABLE_BAYONET_WEAR_TEST_SCHEMA = 'moldlab.foldable-bayonet-wear-test';
export const FOLDABLE_BAYONET_WEAR_TEST_SCHEMA_VERSION = 1;
export const FOLDABLE_BAYONET_WEAR_TEST_DEFAULT_CHECKPOINTS = Object.freeze([0, 10, 25, 50, 100, 250, 500]);

const round = (value, places = 3) => Number(Number(value).toFixed(places));
const pad = (value) => String(value).padStart(2, '0');

export function normaliseFoldableBayonetWearCheckpoints(value = FOLDABLE_BAYONET_WEAR_TEST_DEFAULT_CHECKPOINTS) {
  if (!Array.isArray(value) || value.length < 3 || value.length > 12) {
    throw new RangeError('El plan de desgaste debe contener entre 3 y 12 puntos de control.');
  }
  const checkpoints = value.map(Number);
  if (checkpoints[0] !== 0 || checkpoints.some((item, index) => !Number.isInteger(item) || item < 0 || item > 1_000_000 || (index > 0 && item <= checkpoints[index - 1]))) {
    throw new RangeError('Los puntos de control deben empezar en cero y aumentar en ciclos enteros, sin duplicados.');
  }
  return Object.freeze([...checkpoints]);
}

function csvCell(value) {
  const text = String(value ?? '');
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function buildCycleCsv(stages, checkpoints) {
  const header = [
    'stage', 'sample_id', 'target_cycles', 'cycles_completed',
    'radial_clearance_mm', 'pin_retention', 'articulation_movement',
    'wear_level', 'cracks_or_permanent_deformation', 'opening_force_n',
    'closing_force_n', 'notes',
  ];
  const lines = [header.join(',')];
  for (const stage of stages) {
    for (const target of checkpoints) {
      lines.push([
        stage.stage, stage.sampleId, target, target === 0 ? 0 : '',
        '', '', '', '', '', '', '', '',
      ].map(csvCell).join(','));
    }
  }
  return `${lines.join('\n')}\n`;
}

/**
 * Create a ZIP with one production-derived short sleeve pair per Apilado joint,
 * matching opposed pins, a cycle protocol, a JSON geometry snapshot and a CSV log.
 */
export function createFoldableBayonetWearTestKit(input = {}, {
  manifoldRuntime = null,
  checkpoints = FOLDABLE_BAYONET_WEAR_TEST_DEFAULT_CHECKPOINTS,
  sampleLiftMm = 6,
} = {}) {
  const validation = validateFoldableOptions(input);
  if (!validation.valid) throw new RangeError(validation.errors.map((error) => error.message).join(' '));
  const options = validation.options;
  if (options.model !== 'apilado') {
    throw new RangeError('El kit de ensayo cíclico solo está disponible para el modelo Apilado.');
  }
  const cycleCheckpoints = normaliseFoldableBayonetWearCheckpoints(checkpoints);
  if (!Number.isFinite(sampleLiftMm) || sampleLiftMm < 4 || sampleLiftMm > 10) {
    throw new RangeError('La carrera de la probeta de desgaste debe estar entre 4 y 10 mm.');
  }
  const geometry = buildFoldableBayonetCalibrationMeshes(options, {
    manifoldRuntime,
    clearancesMm: [options.tubeClearanceMm],
    sampleLiftMm,
  });
  const files = {};
  const stages = [];

  for (const joint of geometry.joints) {
    const sample = joint.samples[0];
    if (!sample) throw new Error(`No se generó la probeta del piso ${joint.stage}.`);
    const prefix = `probetas-desgaste/piso-${pad(joint.stage)}`;
    const lowerFile = `${prefix}/casquillo-inferior.stl`;
    const upperFile = `${prefix}/camisa-superior.stl`;
    const pinsFile = `${prefix}/par-pasadores.stl`;
    const lowerAudit = inspectFoldableMesh(joint.lowerSleeveMesh);
    const upperAudit = inspectFoldableMesh(sample.upperSleeveMesh);
    const pinsAudit = inspectFoldableMesh(sample.pinPairMesh);
    for (const [label, audit] of [['casquillo inferior', lowerAudit], ['camisa superior', upperAudit], ['par de pasadores', pinsAudit]]) {
      if (!audit.closed || audit.boundaryEdges || audit.nonManifoldEdges || !(audit.signedVolumeMm3 > 0)) {
        throw new Error(`La probeta ${label} del piso ${joint.stage} no es un sólido cerrado válido.`);
      }
    }
    files[lowerFile] = meshToBinaryStl(joint.lowerSleeveMesh, `MoldLab wear lower sleeve stage ${joint.stage}`);
    files[upperFile] = meshToBinaryStl(sample.upperSleeveMesh, `MoldLab wear upper sleeve stage ${joint.stage}`);
    files[pinsFile] = meshToBinaryStl(sample.pinPairMesh, `MoldLab wear pin pair stage ${joint.stage}`);
    stages.push({
      stage: joint.stage,
      sampleId: `apilado-piso-${pad(joint.stage)}`,
      files: { lowerSleeve: lowerFile, upperSleeve: upperFile, pinPair: pinsFile },
      dimensionsMm: {
        lowerOuterRadius: round(joint.lowerOuterRadiusMm),
        lowerInnerRadius: round(joint.lowerOuterRadiusMm - geometry.tubeWallMm),
        upperInnerRadius: round(sample.upperInnerRadiusMm),
        upperOuterRadius: round(sample.upperOuterRadiusMm),
        tubeWall: round(sample.tubeWallMm),
        radialTubeClearance: round(sample.clearanceMm),
        pinDiameter: round(sample.pinDiameterMm),
        pinHoleDiameter: round(sample.pinHoleDiameterMm),
        pinLength: round(sample.pinLengthMm),
        sampleLift: round(sample.sampleLiftMm),
        lockRotation: round(sample.lockRotationDeg),
        retainingSeatDrop: round(sample.seatDropMm),
        groove: {
          axialStart: round(joint.groove.axialStartMm),
          axialEnd: round(joint.groove.axialEndMm),
          effectiveDepth: round(joint.groove.effectiveDepthMm ?? joint.groove.depthMm ?? geometry.grooveDepthMm),
          radialClearance: round(geometry.grooveRadialClearanceMm),
        },
      },
      meshAudit: { lowerSleeve: lowerAudit, upperSleeve: upperAudit, pinPair: pinsAudit },
    });
  }

  const cycleDefinition = 'Una repetición completa: desde la posición recogida, elevar la camisa los milímetros de carrera indicados, girar hasta el tope de bloqueo, dejar asentar el pasador, elevarlo para liberar el asiento, girar en sentido inverso y volver a la posición inicial.';
  const metadata = {
    schema: FOLDABLE_BAYONET_WEAR_TEST_SCHEMA,
    schemaVersion: FOLDABLE_BAYONET_WEAR_TEST_SCHEMA_VERSION,
    generatedBy: 'MoldLab Core',
    status: 'planned-not-tested',
    units: 'mm',
    method: 'production-derived-short-telescopic-L-bayonet-cycle-coupons',
    design: {
      model: options.model,
      size: options.size,
      materialPreset: options.preset,
      floors: options.floors,
      tubeWallMm: round(geometry.tubeWallMm),
      configuredRadialClearanceMm: round(geometry.configuredClearanceMm),
      pinDiameterMm: round(geometry.pinDiameterMm),
      pinHoleDiameterMm: round(geometry.pinHoleDiameterMm),
      grooveRadialClearanceMm: round(geometry.grooveRadialClearanceMm),
      grooveDepthMm: round(geometry.grooveDepthMm),
      lockRotationDeg: round(geometry.lockRotationDeg),
      seatDropMm: round(geometry.seatDropMm),
      sampleLiftMm: round(geometry.sampleLiftMm),
    },
    cycleDefinition,
    checkpoints: cycleCheckpoints,
    stages,
    interpretation: {
      strengthCertification: false,
      fatigueLifePrediction: false,
      allowableLoadPrediction: false,
      statement: 'El paquete define probetas y registra observaciones físicas. No predice vida útil, resistencia a fatiga, carga admisible ni seguridad del conjunto.',
    },
  };

  const protocol = [
    'MoldLab Core · Ensayo cíclico de desgaste de bayoneta Apilado',
    '',
    'OBJETIVO',
    'Registrar el cambio de ajuste, movimiento y retención de las uniones telescópicas impresas durante ciclos repetidos. Este protocolo no es una certificación ni una predicción de vida útil.',
    '',
    'ANTES DE EMPEZAR',
    '1. Imprime el casquillo inferior, la camisa superior y el par de pasadores de cada piso incluido en el kit.',
    '2. Utiliza el mismo material, boquilla, altura de capa, temperaturas, orientación y número de paredes que tienes previsto usar en la pieza definitiva. Anota cualquier diferencia.',
    '3. Retira rebabas sin alterar intencionadamente las superficies de contacto. No lijes una muestra de forma distinta a las demás.',
    '4. Comprueba el montaje manualmente. Si una pieza se atasca, agrieta o requiere fuerza anormal, detén la prueba y registra el resultado.',
    '',
    'DEFINICIÓN DE UN CICLO',
    cycleDefinition,
    '',
    'PUNTOS DE INSPECCIÓN',
    `Registra las observaciones en ${'ensayo/registro-ciclos.csv'} al alcanzar estos ciclos: ${cycleCheckpoints.join(', ')}. En cada punto revisa la holgura radial, la libertad de giro, la retención de ambos pasadores, el desgaste visible y cualquier grieta o deformación permanente.`,
    'Si mides fuerzas de apertura o cierre, utiliza el mismo montaje y el mismo método en todas las mediciones; anota el instrumento, la dirección de carga y las condiciones en las notas.',
    '',
    'CRITERIOS DE PARADA',
    'Detén la prueba ante grietas, blanqueamiento del material, deformación permanente, pérdida de un pasador, bloqueo inesperado o pérdida visible de retención. No intentes superar un atasco aplicando más fuerza.',
    '',
    'REGISTRO Y LIMITACIONES',
    'Anota únicamente medidas observadas. No extrapoles los ciclos alcanzados a una vida útil estimada y no uses este ensayo como certificación de resistencia, fatiga, carga admisible o seguridad. Los resultados solo son comparables cuando se mantienen constantes material, perfil, orientación, geometría y método.',
  ].join('\n');
  const csv = buildCycleCsv(stages, cycleCheckpoints);
  files['ensayo/plan-de-ensayo.json'] = JSON.stringify(metadata, null, 2);
  files['ensayo/protocolo-ciclos.md'] = protocol;
  files['ensayo/registro-ciclos.csv'] = csv;
  files['LEEME.txt'] = [
    'MoldLab Core · Kit de ensayo cíclico de bayoneta Apilado',
    '',
    'Las probetas de cada piso se derivan de la geometría telescópica activa y usan la holgura radial configurada en el proyecto.',
    'Imprime cada conjunto con el mismo material y perfil que la pieza definitiva.',
    'Consulta ensayo/protocolo-ciclos.md antes de iniciar la prueba y registra observaciones en ensayo/registro-ciclos.csv.',
    'El plan JSON conserva las cotas y los puntos de inspección usados para generar el kit.',
    '',
    'No se calcula ni certifica resistencia, vida a fatiga, carga admisible o seguridad. Es necesario ensayar físicamente las muestras.',
  ].join('\n');

  return Object.freeze({
    data: createStoredZip(files),
    files: Object.freeze(Object.keys(files)),
    metadata: Object.freeze(metadata),
    jointCount: stages.length,
    checkpoints: cycleCheckpoints,
    cycleRows: stages.length * cycleCheckpoints.length,
  });
}

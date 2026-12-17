/**
 * Structured records for physical verification of a foldable hinge assembly.
 * These records preserve observations only; they do not infer load capacity,
 * fatigue life or manufacturing safety from user-entered cycle counts.
 */
import { parseFoldableCalibrationProfile } from './foldable-calibration-profile.mjs';

export const FOLDABLE_MECHANICAL_TEST_SCHEMA = 'moldlab.foldable-mechanical-test-report';
export const FOLDABLE_MECHANICAL_TEST_SCHEMA_VERSION = 2;
export const FOLDABLE_MECHANICAL_TEST_SUPPORTED_SCHEMA_VERSIONS = Object.freeze([1, 2]);

const FIT_RESULTS = new Set(['free', 'resistance', 'blocked']);
const PIN_RETENTION_RESULTS = new Set(['secure', 'loose', 'missing']);
const WEAR_LEVELS = new Set(['none', 'light', 'moderate', 'severe']);
const ASSESSMENTS = new Set(['accepted', 'adjustment', 'rejected']);
const MOUNTING_CONDITIONS = new Set(['assembled', 'fixture', 'handheld', 'other', 'not_recorded']);
const LOAD_DIRECTIONS = new Set(['none', 'not_recorded', 'axial', 'radial', 'tangential']);
const CYCLE_METHODS = new Set(['manual', 'slow', 'continuous', 'not_tested', 'not_recorded']);

const cleanText = (value, max = 500) => String(value ?? '').trim().replace(/\s+/g, ' ').slice(0, max);
const round = (value, places = 3) => Number(Number(value).toFixed(places));

function optionalNumber(value, min, max, field, places = 3) {
  if (value === '' || value === null || value === undefined) return null;
  const number = Number(value);
  if (!Number.isFinite(number) || number < min || number > max) {
    throw new RangeError(`${field} debe estar entre ${min} y ${max}.`);
  }
  return round(number, places);
}

function requiredChoice(value, choices, field) {
  const choice = String(value ?? '').trim();
  if (!choices.has(choice)) throw new TypeError(`${field} no es una opción válida.`);
  return choice;
}

function normaliseCalibrationSnapshot(input) {
  const parsed = parseFoldableCalibrationProfile(input);
  if (!parsed.valid) throw new TypeError(parsed.errors.map((item) => item.message).join(' '));
  const profile = parsed.profile;
  return Object.freeze({
    schema: profile.schema,
    schemaVersion: profile.schemaVersion,
    sourceSchemaVersion: [1, 2].includes(Number(input?.sourceSchemaVersion)) ? Number(input.sourceSchemaVersion) : parsed.sourceSchemaVersion,
    engine: profile.engine,
    createdAt: profile.createdAt,
    context: profile.context,
    calibration: profile.calibration,
  });
}

export function createFoldableMechanicalTestReport(input = {}) {
  const calibrationId = cleanText(input.calibrationId, 120);
  if (!calibrationId) throw new TypeError('Selecciona una calibración vinculada a esta prueba.');
  const calibration = normaliseCalibrationSnapshot(input.calibrationProfile);
  if (input.testDate === '' || input.testDate === null) throw new TypeError('Introduzca una fecha de prueba válida.');
  const testDate = input.testDate ? new Date(input.testDate) : new Date();
  if (!Number.isFinite(testDate.getTime())) throw new TypeError('La fecha de la prueba no es válida.');

  const cyclesTested = Number(input.cyclesTested ?? 0);
  if (!Number.isInteger(cyclesTested) || cyclesTested < 0 || cyclesTested > 1_000_000) {
    throw new RangeError('Los ciclos probados deben ser un número entero entre 0 y 1.000.000.');
  }

  const notes = cleanText(input.notes, 1000);
  const createdAt = input.createdAt ? new Date(input.createdAt) : new Date();
  if (!Number.isFinite(createdAt.getTime())) throw new TypeError('La fecha de registro no es válida.');
  if (!input.testProtocol || typeof input.testProtocol !== 'object') throw new TypeError('El protocolo de ensayo es obligatorio.');
  const protocolInput = input.testProtocol;
  const mountingCondition = requiredChoice(protocolInput.mountingCondition, MOUNTING_CONDITIONS, 'La condición de montaje');
  const fixtureDescription = cleanText(protocolInput.fixtureDescription, 300);
  const loadDirection = requiredChoice(protocolInput.loadDirection, LOAD_DIRECTIONS, 'La dirección de carga');
  const loadAppliedN = optionalNumber(protocolInput.loadAppliedN, 0.001, 2000, 'La carga aplicada', 2);
  if (['none', 'not_recorded'].includes(loadDirection) && loadAppliedN !== null) throw new TypeError('Indica una dirección para la carga aplicada.');
  if (!['none', 'not_recorded'].includes(loadDirection) && loadAppliedN === null) throw new TypeError('Indica la carga aplicada o selecciona que no se ha aplicado carga.');
  const cycleMethod = requiredChoice(protocolInput.cycleMethod, CYCLE_METHODS, 'El método de ciclos');
  if (cyclesTested === 0 && !['not_tested', 'not_recorded'].includes(cycleMethod)) throw new TypeError('Selecciona que no se han probado ciclos cuando el contador es cero.');
  if (cyclesTested > 0 && cycleMethod === 'not_tested') throw new TypeError('Selecciona un método de ciclos cuando se han registrado ciclos.');
  return Object.freeze({
    schema: FOLDABLE_MECHANICAL_TEST_SCHEMA,
    schemaVersion: FOLDABLE_MECHANICAL_TEST_SCHEMA_VERSION,
    engine: 'MoldLab Core',
    createdAt: createdAt.toISOString(),
    testDate: testDate.toISOString(),
    calibration: Object.freeze({
      id: calibrationId,
      snapshot: calibration,
    }),
    testProtocol: Object.freeze({
      mountingCondition,
      fixtureDescription,
      loadAppliedN,
      loadDirection,
      cycleMethod,
    }),
    observations: Object.freeze({
      articulationMovement: requiredChoice(input.articulationMovement, FIT_RESULTS, 'El resultado del giro'),
      pinRetention: requiredChoice(input.pinRetention, PIN_RETENTION_RESULTS, 'La retención del pasador'),
      wearLevel: requiredChoice(input.wearLevel, WEAR_LEVELS, 'El desgaste observado'),
      cyclesTested,
      measuredRadialClearanceMm: optionalNumber(input.measuredRadialClearanceMm, 0, 2, 'La holgura radial medida', 3),
      manualAssessment: requiredChoice(input.manualAssessment, ASSESSMENTS, 'La valoración manual'),
      notes,
    }),
    interpretation: Object.freeze({
      source: 'user-recorded-observations',
      automatedStrengthCertification: false,
      message: 'Registro de observaciones; no constituye una certificación de resistencia ni de vida útil.',
    }),
  });
}

export function parseFoldableMechanicalTestReport(value) {
  let source;
  try { source = typeof value === 'string' ? JSON.parse(value) : value; }
  catch { return { valid: false, report: null, errors: [{ field: 'json', message: 'El informe no contiene JSON válido.' }] }; }
  const sourceVersion = Number(source?.schemaVersion);
  if (!source || source.schema !== FOLDABLE_MECHANICAL_TEST_SCHEMA || ![1, 2].includes(sourceVersion)) {
    return { valid: false, report: null, errors: [{ field: 'schema', message: 'El informe no es compatible con MoldLab Core.' }] };
  }
  try {
    if (sourceVersion >= 2 && (!source.testProtocol || typeof source.testProtocol !== 'object')) throw new TypeError('El protocolo de ensayo del informe no está completo.');
    const report = createFoldableMechanicalTestReport({
      calibrationId: source.calibration?.id,
      calibrationProfile: source.calibration?.snapshot,
      testDate: source.testDate,
      testProtocol: sourceVersion >= 2 ? source.testProtocol : {
        mountingCondition: 'not_recorded', fixtureDescription: '', loadAppliedN: null,
        loadDirection: 'not_recorded', cycleMethod: 'not_recorded',
      },
      ...source.observations,
      createdAt: source.createdAt,
    });
    return { valid: true, report, errors: [] };
  } catch (error) {
    return { valid: false, report: null, errors: [{ field: 'report', message: error.message }] };
  }
}

/**
 * Native MoldLab schema for measured foldable-hinge fit results.
 * Version 2 records the slicer process conditions used to print the coupon,
 * so a measured clearance is not silently reused across materially different
 * nozzle, layer-height, filament or temperature settings.
 */
import { normaliseFoldableOptions } from './foldable-options.mjs';

export const FOLDABLE_CALIBRATION_PROFILE_SCHEMA = 'moldlab.foldable-hinge-calibration-profile';
export const FOLDABLE_CALIBRATION_PROFILE_SCHEMA_VERSION = 2;

const round = (value, places = 3) => Number(Number(value).toFixed(places));
const cleanText = (value, fallback = '') => String(value ?? '').trim().replace(/\s+/g, ' ').slice(0, 100) || fallback;
const normaliseKey = (value) => cleanText(value).toLocaleLowerCase('en-US');

function finiteRange(value, min, max, places = 3) {
  const raw = Array.isArray(value) ? value[0] : value;
  if (raw === null || raw === undefined || (typeof raw === 'string' && !raw.trim())) return null;
  const number = Number(raw);
  return Number.isFinite(number) && number >= min && number <= max ? round(number, places) : null;
}

function normaliseFilamentConditions(items) {
  if (!Array.isArray(items)) return Object.freeze([]);
  const output = items.slice(0, 8).map((item) => Object.freeze({
    profileName: cleanText(item?.profileName),
    type: cleanText(item?.type),
    nozzleTemperatureC: finiteRange(item?.nozzleTemperatureC, 0, 350, 1),
    bedTemperatureC: finiteRange(item?.bedTemperatureC, 0, 150, 1),
  })).filter((item) => item.profileName || item.type || item.nozzleTemperatureC !== null || item.bedTemperatureC !== null);
  return Object.freeze(output);
}

function normalisePrintConditions(input = {}) {
  const source = input && typeof input === 'object' ? input : {};
  return Object.freeze({
    printerProfileName: cleanText(source.printerProfileName),
    processProfileName: cleanText(source.processProfileName),
    nozzleDiameterMm: finiteRange(source.nozzleDiameterMm, 0.1, 5, 3),
    layerHeightMm: finiteRange(source.layerHeightMm, 0.01, 2, 3),
    filaments: normaliseFilamentConditions(source.filaments),
  });
}

export function createFoldableCalibrationProfile(input = {}) {
  const sampleIndex = Number(input.sampleIndex);
  const radialClearanceMm = Number(input.radialClearanceMm);
  const pinDiameterMm = Number(input.pinDiameterMm);
  if (!Number.isInteger(sampleIndex) || sampleIndex < 1 || sampleIndex > 5) {
    throw new RangeError('El número de probeta debe estar entre 1 y 5.');
  }
  if (!Number.isFinite(radialClearanceMm) || radialClearanceMm < 0.05 || radialClearanceMm > 0.8) {
    throw new RangeError('La holgura radial medida debe estar entre 0,05 y 0,80 mm.');
  }
  if (!Number.isFinite(pinDiameterMm) || pinDiameterMm < 1.2 || pinDiameterMm > 5) {
    throw new RangeError('El diámetro del pasador debe estar entre 1,2 y 5 mm.');
  }
  const createdAt = input.createdAt ? new Date(input.createdAt) : new Date();
  if (!Number.isFinite(createdAt.getTime())) throw new TypeError('La fecha de calibración no es válida.');
  const radial = round(radialClearanceMm, 2);
  return Object.freeze({
    schema: FOLDABLE_CALIBRATION_PROFILE_SCHEMA,
    schemaVersion: FOLDABLE_CALIBRATION_PROFILE_SCHEMA_VERSION,
    engine: 'MoldLab Core',
    createdAt: createdAt.toISOString(),
    context: Object.freeze({
      printerName: cleanText(input.printerName, 'Impresora sin especificar'),
      materialName: cleanText(input.materialName, 'Material sin especificar'),
      slicer: cleanText(input.slicer, 'auto'),
      projectName: cleanText(input.projectName, 'Diseño plegable'),
      printConditions: normalisePrintConditions(input.printConditions),
    }),
    calibration: Object.freeze({
      sampleIndex,
      radialClearanceMm: radial,
      diametralClearanceMm: round(radial * 2, 3),
      pinDiameterMm: round(pinDiameterMm, 3),
    }),
  });
}

export function parseFoldableCalibrationProfile(value) {
  let source;
  try { source = typeof value === 'string' ? JSON.parse(value) : value; }
  catch { return { valid: false, profile: null, errors: [{ field: 'json', message: 'El perfil de calibración no contiene JSON válido.' }] }; }
  const schemaVersion = Number(source?.schemaVersion);
  if (!source || source.schema !== FOLDABLE_CALIBRATION_PROFILE_SCHEMA || ![1, 2].includes(schemaVersion)) {
    return { valid: false, profile: null, errors: [{ field: 'schema', message: 'El perfil no es compatible con MoldLab Core.' }] };
  }
  try {
    // Schema v1 did not store slicer process conditions. It remains readable,
    // but normalises to v2 with an empty conditions object (unverified status).
    const profile = createFoldableCalibrationProfile({
      ...source.context,
      ...source.calibration,
      printConditions: source.context?.printConditions,
      createdAt: source.createdAt,
    });
    return { valid: true, profile, sourceSchemaVersion: schemaVersion, legacy: schemaVersion === 1, errors: [] };
  } catch (error) {
    return { valid: false, profile: null, errors: [{ field: 'calibration', message: error.message }] };
  }
}

/**
 * Compares saved and active print conditions. Missing values are reported as
 * unknown, never treated as a match. Numeric tolerances only absorb display
 * rounding; they are not manufacturing tolerances.
 */
export function compareFoldableCalibrationContext(profileInput, currentInput = {}) {
  const parsed = parseFoldableCalibrationProfile(profileInput);
  if (!parsed.valid) throw new TypeError(parsed.errors.map((item) => item.message).join(' '));
  const saved = parsed.profile.context.printConditions;
  const current = normalisePrintConditions(currentInput);
  const differences = [];
  const unknown = [];
  const compareText = (label, left, right) => {
    if (!left || !right) { unknown.push(label); return; }
    if (normaliseKey(left) !== normaliseKey(right)) differences.push(label);
  };
  const compareNumber = (label, left, right, tolerance = 0.001) => {
    if (!Number.isFinite(left) || !Number.isFinite(right)) { unknown.push(label); return; }
    if (Math.abs(left - right) > tolerance) differences.push(label);
  };

  const savedSlicer = parsed.profile.context.slicer;
  const currentSlicer = cleanText(currentInput.slicer);
  if (savedSlicer && savedSlicer !== 'auto' && currentSlicer) compareText('laminador', savedSlicer, currentSlicer);
  else unknown.push('laminador');
  compareText('perfil de máquina', saved.printerProfileName, current.printerProfileName);
  compareText('perfil de proceso', saved.processProfileName, current.processProfileName);
  compareNumber('diámetro de boquilla', saved.nozzleDiameterMm, current.nozzleDiameterMm, 0.001);
  compareNumber('altura de capa', saved.layerHeightMm, current.layerHeightMm, 0.001);

  const savedFilaments = saved.filaments || [];
  const currentFilaments = current.filaments || [];
  if (!savedFilaments.length || !currentFilaments.length) {
    unknown.push('filamentos y temperaturas');
  } else {
    if (savedFilaments.length !== currentFilaments.length) differences.push('número de filamentos');
    const key = (item) => normaliseKey(item.profileName || item.type);
    const currentByKey = new Map(currentFilaments.map((item) => [key(item), item]));
    for (const filament of savedFilaments) {
      const match = currentByKey.get(key(filament));
      if (!key(filament) || !match) {
        differences.push('tipo de filamento');
        continue;
      }
      if (filament.nozzleTemperatureC !== null || match.nozzleTemperatureC !== null) {
        compareNumber('temperatura de boquilla', filament.nozzleTemperatureC, match.nozzleTemperatureC, 3);
      }
      if (filament.bedTemperatureC !== null || match.bedTemperatureC !== null) {
        compareNumber('temperatura de cama', filament.bedTemperatureC, match.bedTemperatureC, 3);
      }
    }
  }
  const uniqueDifferences = [...new Set(differences)];
  const uniqueUnknown = [...new Set(unknown)];
  const status = uniqueDifferences.length ? 'different' : uniqueUnknown.length ? 'unverified' : 'match';
  return Object.freeze({ status, compatible: status === 'match', differences: Object.freeze(uniqueDifferences), unknown: Object.freeze(uniqueUnknown) });
}

export function applyFoldableCalibrationProfile(profileInput, optionsInput = {}) {
  const parsed = parseFoldableCalibrationProfile(profileInput);
  if (!parsed.valid) throw new TypeError(parsed.errors.map((item) => item.message).join(' '));
  return normaliseFoldableOptions({ ...optionsInput, hingeClearanceMm: parsed.profile.calibration.radialClearanceMm });
}

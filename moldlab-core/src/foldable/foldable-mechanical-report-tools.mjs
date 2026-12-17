/**
 * Import, de-duplicate, filter and compare MoldLab mechanical-test exports.
 * Comparison is descriptive only: unlike measurements and contexts are never
 * promoted into a strength, fatigue-life or safety conclusion.
 */
import { parseFoldableMechanicalTestReport } from './foldable-mechanical-test.mjs';

export const FOLDABLE_MECHANICAL_TEST_EXPORT_SCHEMA = 'moldlab.foldable-mechanical-test-export';
export const FOLDABLE_MECHANICAL_TEST_EXPORT_SCHEMA_VERSION = 1;

const clean = (value) => String(value ?? '').trim().replace(/\s+/g, ' ');
const norm = (value) => clean(value).toLocaleLowerCase('en-US');
const finite = (value) => Number.isFinite(Number(value)) && value !== null && value !== undefined && value !== '';

function parseReportOrThrow(value) {
  const parsed = parseFoldableMechanicalTestReport(value);
  if (!parsed.valid) throw new TypeError(parsed.errors.map((item) => item.message).join(' '));
  return parsed.report;
}

/** Parse the standalone JSON package created by the phase-11 exporter. */
export function parseFoldableMechanicalTestExport(value) {
  let source;
  try { source = typeof value === 'string' ? JSON.parse(value) : value; }
  catch { return { valid: false, report: null, sourceRecordId: '', exportedFromRecordId: '', exportedAt: null, errors: [{ field: 'json', message: 'El archivo no contiene JSON válido.' }] }; }
  if (!source || source.schema !== FOLDABLE_MECHANICAL_TEST_EXPORT_SCHEMA || Number(source.schemaVersion) !== FOLDABLE_MECHANICAL_TEST_EXPORT_SCHEMA_VERSION) {
    return { valid: false, report: null, sourceRecordId: '', exportedFromRecordId: '', exportedAt: null, errors: [{ field: 'schema', message: 'El archivo no es una exportación de informe mecánico compatible de MoldLab.' }] };
  }
  try {
    const report = parseReportOrThrow(source.report);
    const exportedAt = source.exportedAt ? new Date(source.exportedAt) : null;
    if (source.exportedAt && !Number.isFinite(exportedAt.getTime())) throw new TypeError('La fecha de exportación no es válida.');
    const sourceRecordId = clean(source.sourceRecordId).slice(0, 160);
    const exportedFromRecordId = clean(source.exportedFromRecordId).slice(0, 160);
    return { valid: true, report, sourceRecordId, exportedFromRecordId, exportedAt: exportedAt?.toISOString() || null, errors: [] };
  } catch (error) {
    return { valid: false, report: null, sourceRecordId: '', exportedFromRecordId: '', exportedAt: null, errors: [{ field: 'report', message: error.message }] };
  }
}

/** Stable duplicate-detection key; this is not a cryptographic signature. */
export function fingerprintFoldableMechanicalTestReport(value) {
  const report = parseReportOrThrow(value);
  const input = JSON.stringify(report);
  const hash = (seed) => {
    let h = seed >>> 0;
    for (let i = 0; i < input.length; i += 1) {
      h ^= input.charCodeAt(i);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    return h.toString(16).padStart(8, '0');
  };
  return `moldlab-report-v1-${hash(0x811c9dc5)}${hash(0x9e3779b9)}`;
}

export function getFoldableMechanicalTestContext(value) {
  const report = parseReportOrThrow(value);
  const context = report.calibration.snapshot.context;
  const print = context.printConditions || {};
  const calibration = report.calibration.snapshot.calibration;
  const filaments = (Array.isArray(print.filaments) ? print.filaments : []).map((item) => ({
    profileName: clean(item.profileName),
    type: clean(item.type),
    nozzleTemperatureC: finite(item.nozzleTemperatureC) ? Number(item.nozzleTemperatureC) : null,
    bedTemperatureC: finite(item.bedTemperatureC) ? Number(item.bedTemperatureC) : null,
  }));
  const slicer = clean(context.slicer) === 'auto' ? '' : clean(context.slicer);
  const profileTuple = [
    slicer, clean(print.printerProfileName), clean(print.processProfileName),
    finite(print.nozzleDiameterMm) ? Number(print.nozzleDiameterMm) : null,
    finite(print.layerHeightMm) ? Number(print.layerHeightMm) : null,
    filaments.map((item) => [norm(item.profileName || item.type), item.nozzleTemperatureC, item.bedTemperatureC]).sort((a, b) => String(a[0]).localeCompare(String(b[0]))),
  ];
  const calibrationTuple = [
    Number(calibration.sampleIndex), Number(calibration.radialClearanceMm),
    Number(calibration.diametralClearanceMm), Number(calibration.pinDiameterMm),
  ];
  return Object.freeze({
    printerName: clean(context.printerName),
    materialName: clean(context.materialName),
    slicer,
    printerProfileName: clean(print.printerProfileName),
    processProfileName: clean(print.processProfileName),
    nozzleDiameterMm: finite(print.nozzleDiameterMm) ? Number(print.nozzleDiameterMm) : null,
    layerHeightMm: finite(print.layerHeightMm) ? Number(print.layerHeightMm) : null,
    filaments: Object.freeze(filaments.map((item) => Object.freeze(item))),
    sampleIndex: Number(calibration.sampleIndex),
    radialClearanceMm: Number(calibration.radialClearanceMm),
    diametralClearanceMm: Number(calibration.diametralClearanceMm),
    pinDiameterMm: Number(calibration.pinDiameterMm),
    profileFilterKey: JSON.stringify(profileTuple),
    profileLabel: [slicer, print.printerProfileName, print.processProfileName,
      finite(print.nozzleDiameterMm) ? `${Number(print.nozzleDiameterMm).toFixed(2)} mm` : '',
      finite(print.layerHeightMm) ? `${Number(print.layerHeightMm).toFixed(2)} mm` : ''].map(clean).filter(Boolean).join(' · ') || 'No registrado',
    calibrationFilterKey: JSON.stringify(calibrationTuple),
    calibrationLabel: `M${calibration.sampleIndex} · ${Number(calibration.radialClearanceMm).toFixed(2)} mm · Ø${Number(calibration.pinDiameterMm).toFixed(2)} mm`,
  });
}

/**
 * entries: [{ id, metadata, report }]. Empty filters mean "all". Unknown
 * contexts are retained only when no corresponding filter is selected.
 */
export function filterFoldableMechanicalTestEntries(entries, filters = {}) {
  return (Array.isArray(entries) ? entries : []).filter((entry) => {
    const context = getFoldableMechanicalTestContext(entry.report);
    if (filters.printer && context.printerName !== filters.printer) return false;
    if (filters.material && context.materialName !== filters.material) return false;
    if (filters.profile && context.profileFilterKey !== filters.profile) return false;
    if (filters.calibration && context.calibrationFilterKey !== filters.calibration) return false;
    return true;
  });
}

function compareValue(field, left, right, label, numeric = false) {
  const hasLeft = numeric ? finite(left) : clean(left) !== '';
  const hasRight = numeric ? finite(right) : clean(right) !== '';
  let status = 'same';
  if (!hasLeft || !hasRight) status = 'unverified';
  else if (numeric ? Math.abs(Number(left) - Number(right)) > 0.0005 : norm(left) !== norm(right)) status = 'different';
  return Object.freeze({ field, label, left: hasLeft ? left : null, right: hasRight ? right : null, status });
}

export function compareFoldableMechanicalTestReports(leftValue, rightValue) {
  const left = parseReportOrThrow(leftValue);
  const right = parseReportOrThrow(rightValue);
  const a = getFoldableMechanicalTestContext(left);
  const b = getFoldableMechanicalTestContext(right);
  const context = [
    compareValue('printerName', a.printerName, b.printerName, 'Impresora'),
    compareValue('materialName', a.materialName, b.materialName, 'Material'),
    compareValue('slicer', a.slicer, b.slicer, 'Laminador'),
    compareValue('printerProfileName', a.printerProfileName, b.printerProfileName, 'Perfil de máquina'),
    compareValue('processProfileName', a.processProfileName, b.processProfileName, 'Perfil de proceso'),
    compareValue('nozzleDiameterMm', a.nozzleDiameterMm, b.nozzleDiameterMm, 'Diámetro de boquilla (mm)', true),
    compareValue('layerHeightMm', a.layerHeightMm, b.layerHeightMm, 'Altura de capa (mm)', true),
    compareValue('filaments', a.filaments.length ? JSON.stringify(a.filaments) : null, b.filaments.length ? JSON.stringify(b.filaments) : null, 'Filamentos y temperaturas'),
    compareValue('sampleIndex', a.sampleIndex, b.sampleIndex, 'Muestra de calibración', true),
    compareValue('radialClearanceMm', a.radialClearanceMm, b.radialClearanceMm, 'Holgura radial de calibración (mm)', true),
    compareValue('diametralClearanceMm', a.diametralClearanceMm, b.diametralClearanceMm, 'Holgura diametral de calibración (mm)', true),
    compareValue('pinDiameterMm', a.pinDiameterMm, b.pinDiameterMm, 'Diámetro del pasador (mm)', true),
  ];
  const contextStatus = context.some((item) => item.status === 'different') ? 'different'
    : context.some((item) => item.status === 'unverified') ? 'unverified' : 'same';
  const leftObs = left.observations;
  const rightObs = right.observations;
  const leftProtocol = left.testProtocol;
  const rightProtocol = right.testProtocol;
  const loadValue = (protocolValue) => protocolValue.loadDirection === 'none' && protocolValue.loadAppliedN == null ? 'none' : protocolValue.loadAppliedN;
  const leftLoad = loadValue(leftProtocol);
  const rightLoad = loadValue(rightProtocol);
  const loadComparison = leftLoad === 'none' || rightLoad === 'none'
    ? Object.freeze({ field: 'loadAppliedN', label: 'Carga aplicada (N)', left: leftLoad, right: rightLoad, status: leftLoad === rightLoad ? 'same' : 'different' })
    : compareValue('loadAppliedN', leftLoad, rightLoad, 'Carga aplicada (N)', true);
  const protocol = [
    compareValue('mountingCondition', leftProtocol.mountingCondition, rightProtocol.mountingCondition, 'Condición de montaje'),
    compareValue('fixtureDescription', leftProtocol.fixtureDescription, rightProtocol.fixtureDescription, 'Descripción del soporte'),
    loadComparison,
    compareValue('loadDirection', leftProtocol.loadDirection, rightProtocol.loadDirection, 'Dirección de carga'),
    compareValue('cycleMethod', leftProtocol.cycleMethod, rightProtocol.cycleMethod, 'Método de ciclos'),
  ];
  const observations = [
    compareValue('articulationMovement', leftObs.articulationMovement, rightObs.articulationMovement, 'Movimiento de articulación'),
    compareValue('pinRetention', leftObs.pinRetention, rightObs.pinRetention, 'Retención del pasador'),
    compareValue('measuredRadialClearanceMm', leftObs.measuredRadialClearanceMm, rightObs.measuredRadialClearanceMm, 'Holgura radial medida (mm)', true),
    compareValue('cyclesTested', leftObs.cyclesTested, rightObs.cyclesTested, 'Ciclos probados', true),
    compareValue('wearLevel', leftObs.wearLevel, rightObs.wearLevel, 'Desgaste observado'),
    compareValue('manualAssessment', leftObs.manualAssessment, rightObs.manualAssessment, 'Valoración manual'),
  ];
  return Object.freeze({
    contextStatus,
    context: Object.freeze(context),
    protocol: Object.freeze(protocol),
    observations: Object.freeze(observations),
    interpretation: 'Comparación descriptiva de datos registrados. Las diferencias no demuestran causalidad, resistencia ni vida útil.',
  });
}

export const FOLDABLE_MECHANICAL_TEST_BATCH_EXPORT_SCHEMA = 'moldlab.foldable-mechanical-test-batch-export';
export const FOLDABLE_MECHANICAL_TEST_BATCH_EXPORT_SCHEMA_VERSION = 1;
export const FOLDABLE_MECHANICAL_TEST_BATCH_MAX_REPORTS = 500;

/**
 * Build a portable batch containing regular MoldLab report exports.
 * Entries may be local library entries ({ id, report, metadata }) or report
 * wrappers already returned by parseFoldableMechanicalTestExport.
 */
export function createFoldableMechanicalTestBatchExport(entries, exportedAt = new Date()) {
  if (!Array.isArray(entries) || entries.length < 1 || entries.length > FOLDABLE_MECHANICAL_TEST_BATCH_MAX_REPORTS) {
    throw new RangeError(`El conjunto debe contener entre 1 y ${FOLDABLE_MECHANICAL_TEST_BATCH_MAX_REPORTS} informes.`);
  }
  const stamp = new Date(exportedAt);
  if (!Number.isFinite(stamp.getTime())) throw new TypeError('La fecha de exportación del conjunto no es válida.');
  const reports = entries.map((entry, index) => {
    if (entry?.schema === FOLDABLE_MECHANICAL_TEST_EXPORT_SCHEMA) {
      const parsed = parseFoldableMechanicalTestExport(entry);
      if (!parsed.valid) throw new TypeError(`Informe ${index + 1}: ${parsed.errors.map((item) => item.message).join(' ')}`);
      return {
        schema: FOLDABLE_MECHANICAL_TEST_EXPORT_SCHEMA,
        schemaVersion: FOLDABLE_MECHANICAL_TEST_EXPORT_SCHEMA_VERSION,
        exportedAt: parsed.exportedAt || stamp.toISOString(),
        sourceRecordId: parsed.sourceRecordId,
        exportedFromRecordId: parsed.exportedFromRecordId,
        report: parsed.report,
      };
    }
    const report = parseReportOrThrow(entry?.report ?? entry);
    const id = clean(entry?.id || entry?.metadata?.id || '');
    const sourceRecordId = clean(entry?.metadata?.sourceRecordId || entry?.sourceRecordId || id).slice(0, 160);
    const exportedFromRecordId = clean(entry?.id || entry?.metadata?.exportedFromRecordId || '').slice(0, 160);
    return {
      schema: FOLDABLE_MECHANICAL_TEST_EXPORT_SCHEMA,
      schemaVersion: FOLDABLE_MECHANICAL_TEST_EXPORT_SCHEMA_VERSION,
      exportedAt: stamp.toISOString(),
      sourceRecordId,
      exportedFromRecordId,
      report,
    };
  });
  return Object.freeze({
    schema: FOLDABLE_MECHANICAL_TEST_BATCH_EXPORT_SCHEMA,
    schemaVersion: FOLDABLE_MECHANICAL_TEST_BATCH_EXPORT_SCHEMA_VERSION,
    exportedAt: stamp.toISOString(),
    reportCount: reports.length,
    reports: Object.freeze(reports),
  });
}

/** Strictly parse every item in a batch; a malformed child rejects the batch. */
export function parseFoldableMechanicalTestBatchExport(value) {
  let source;
  try { source = typeof value === 'string' ? JSON.parse(value) : value; }
  catch { return { valid: false, reports: [], exportedAt: null, errors: [{ field: 'json', message: 'El archivo no contiene JSON válido.' }] }; }
  if (!source || source.schema !== FOLDABLE_MECHANICAL_TEST_BATCH_EXPORT_SCHEMA || Number(source.schemaVersion) !== FOLDABLE_MECHANICAL_TEST_BATCH_EXPORT_SCHEMA_VERSION) {
    return { valid: false, reports: [], exportedAt: null, errors: [{ field: 'schema', message: 'El archivo no es un conjunto de informes mecánicos compatible de MoldLab.' }] };
  }
  const exportedAt = source.exportedAt ? new Date(source.exportedAt) : null;
  if (source.exportedAt && !Number.isFinite(exportedAt.getTime())) {
    return { valid: false, reports: [], exportedAt: null, errors: [{ field: 'exportedAt', message: 'La fecha de exportación del conjunto no es válida.' }] };
  }
  if (!Array.isArray(source.reports) || source.reports.length < 1 || source.reports.length > FOLDABLE_MECHANICAL_TEST_BATCH_MAX_REPORTS) {
    return { valid: false, reports: [], exportedAt: exportedAt?.toISOString() || null, errors: [{ field: 'reports', message: `El conjunto debe contener entre 1 y ${FOLDABLE_MECHANICAL_TEST_BATCH_MAX_REPORTS} informes.` }] };
  }
  if (source.reportCount !== undefined && Number(source.reportCount) !== source.reports.length) {
    return { valid: false, reports: [], exportedAt: exportedAt?.toISOString() || null, errors: [{ field: 'reportCount', message: 'El número declarado de informes no coincide con el contenido del conjunto.' }] };
  }
  const reports = [];
  const errors = [];
  source.reports.forEach((item, index) => {
    const parsed = parseFoldableMechanicalTestExport(item);
    if (!parsed.valid) errors.push(...parsed.errors.map((error) => ({ ...error, field: `reports[${index}].${error.field}`, message: `Informe ${index + 1}: ${error.message}` })));
    else reports.push(parsed);
  });
  if (errors.length) return { valid: false, reports: [], exportedAt: exportedAt?.toISOString() || null, errors };
  return { valid: true, reports, exportedAt: exportedAt?.toISOString() || null, errors: [] };
}

const counts = (values) => Object.freeze(Object.fromEntries([...values.entries()].sort(([a], [b]) => String(a).localeCompare(String(b)))));
const average = (values) => values.length ? Number((values.reduce((sum, value) => sum + value, 0) / values.length).toFixed(3)) : null;

/** Descriptive roll-up grouped by printer, material and exact print profile. */
export function summarizeFoldableMechanicalTestsByProfile(entries) {
  const groups = new Map();
  for (const entry of Array.isArray(entries) ? entries : []) {
    const report = parseReportOrThrow(entry.report);
    const context = getFoldableMechanicalTestContext(report);
    const key = JSON.stringify([context.printerName, context.materialName, context.profileFilterKey]);
    if (!groups.has(key)) groups.set(key, {
      key,
      printerName: context.printerName,
      materialName: context.materialName,
      profileLabel: context.profileLabel,
      reportIds: [],
      calibrationKeys: new Set(),
      dates: [],
      cycleValues: [],
      measuredClearances: [],
      manualAssessments: new Map(),
      wearLevels: new Map(),
      protocolKeys: new Set(),
      unverifiedProtocolCount: 0,
    });
    const group = groups.get(key);
    group.reportIds.push(clean(entry.id));
    group.calibrationKeys.add(context.calibrationFilterKey);
    const date = new Date(report.testDate);
    if (Number.isFinite(date.getTime())) group.dates.push(date.toISOString());
    group.cycleValues.push(Number(report.observations.cyclesTested) || 0);
    if (finite(report.observations.measuredRadialClearanceMm)) group.measuredClearances.push(Number(report.observations.measuredRadialClearanceMm));
    const assessment = clean(report.observations.manualAssessment) || 'not_recorded';
    const wear = clean(report.observations.wearLevel) || 'not_recorded';
    group.manualAssessments.set(assessment, (group.manualAssessments.get(assessment) || 0) + 1);
    group.wearLevels.set(wear, (group.wearLevels.get(wear) || 0) + 1);
    const protocol = report.testProtocol;
    const protocolKey = JSON.stringify([protocol.mountingCondition, protocol.fixtureDescription, protocol.loadDirection, protocol.loadAppliedN, protocol.cycleMethod]);
    group.protocolKeys.add(protocolKey);
    if ([protocol.mountingCondition, protocol.loadDirection, protocol.cycleMethod].some((value) => !value || value === 'not_recorded')) group.unverifiedProtocolCount += 1;
  }
  return [...groups.values()].map((group) => {
    const cycleValues = group.cycleValues;
    const measured = group.measuredClearances;
    const dates = group.dates.sort();
    return Object.freeze({
      key: group.key,
      printerName: group.printerName,
      materialName: group.materialName,
      profileLabel: group.profileLabel,
      reportCount: group.reportIds.length,
      calibrationCount: group.calibrationKeys.size,
      firstTestDate: dates[0] || null,
      lastTestDate: dates.at(-1) || null,
      cycles: Object.freeze({ count: cycleValues.length, min: cycleValues.length ? Math.min(...cycleValues) : null, max: cycleValues.length ? Math.max(...cycleValues) : null, mean: average(cycleValues) }),
      measuredRadialClearanceMm: Object.freeze({ count: measured.length, min: measured.length ? Math.min(...measured) : null, max: measured.length ? Math.max(...measured) : null, mean: average(measured) }),
      manualAssessments: counts(group.manualAssessments),
      wearLevels: counts(group.wearLevels),
      protocolVariantCount: group.protocolKeys.size,
      unverifiedProtocolCount: group.unverifiedProtocolCount,
    });
  }).sort((a, b) => `${a.printerName}|${a.materialName}|${a.profileLabel}`.localeCompare(`${b.printerName}|${b.materialName}|${b.profileLabel}`));
}

/**
 * Reproducibility matrix of protocols that have actually been recorded.
 * It does not prescribe loads or infer whether a test passed.
 */
export function buildFoldableMechanicalTestMatrix(entries) {
  const rows = new Map();
  for (const entry of Array.isArray(entries) ? entries : []) {
    const report = parseReportOrThrow(entry.report);
    const context = getFoldableMechanicalTestContext(report);
    const protocol = report.testProtocol;
    const configurationKey = JSON.stringify([context.printerName, context.materialName, context.profileFilterKey]);
    const protocolKey = JSON.stringify([protocol.mountingCondition, protocol.fixtureDescription, protocol.loadDirection, protocol.loadAppliedN, protocol.cycleMethod]);
    const key = JSON.stringify([configurationKey, protocolKey]);
    if (!rows.has(key)) rows.set(key, {
      key, printerName: context.printerName, materialName: context.materialName, profileLabel: context.profileLabel,
      mountingCondition: protocol.mountingCondition,
      fixtureDescription: protocol.fixtureDescription,
      loadDirection: protocol.loadDirection,
      loadAppliedN: protocol.loadAppliedN,
      cycleMethod: protocol.cycleMethod,
      reportIds: [], dates: [], cycleCounts: [], unverifiedFields: new Set(),
    });
    const row = rows.get(key);
    row.reportIds.push(clean(entry.id));
    const date = new Date(report.testDate);
    if (Number.isFinite(date.getTime())) row.dates.push(date.toISOString());
    row.cycleCounts.push(Number(report.observations.cyclesTested) || 0);
    if (protocol.mountingCondition === 'not_recorded') row.unverifiedFields.add('mountingCondition');
    if (protocol.loadDirection === 'not_recorded') row.unverifiedFields.add('loadDirection');
    if (protocol.cycleMethod === 'not_recorded') row.unverifiedFields.add('cycleMethod');
  }
  return [...rows.values()].map((row) => {
    const dates = row.dates.sort();
    return Object.freeze({
      key: row.key,
      printerName: row.printerName,
      materialName: row.materialName,
      profileLabel: row.profileLabel,
      mountingCondition: row.mountingCondition,
      fixtureDescription: row.fixtureDescription,
      loadDirection: row.loadDirection,
      loadAppliedN: row.loadAppliedN,
      cycleMethod: row.cycleMethod,
      reportCount: row.reportIds.length,
      reportIds: Object.freeze([...row.reportIds]),
      firstTestDate: dates[0] || null,
      lastTestDate: dates.at(-1) || null,
      minCycles: row.cycleCounts.length ? Math.min(...row.cycleCounts) : null,
      maxCycles: row.cycleCounts.length ? Math.max(...row.cycleCounts) : null,
      unverifiedFields: Object.freeze([...row.unverifiedFields]),
    });
  }).sort((a, b) => `${a.printerName}|${a.materialName}|${a.profileLabel}|${a.mountingCondition}|${a.loadDirection}|${a.cycleMethod}`.localeCompare(`${b.printerName}|${b.materialName}|${b.profileLabel}|${b.mountingCondition}|${b.loadDirection}|${b.cycleMethod}`));
}

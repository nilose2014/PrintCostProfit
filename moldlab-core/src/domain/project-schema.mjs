import { validateProjectRegions } from './project-region-validation.mjs?build=2.1.0';

/**
 * PCP MoldLab — independent project model.
 * Coordinate system: millimetres; XY is the design plane; +Z is relief height.
 * This module is original PCP code and deliberately contains no UI concerns.
 */

export const PROJECT_SCHEMA_VERSION = 1;
export const MAX_COLOR_CHANNELS = 8;

export function createProject(overrides = {}) {
  const plate = {
    width: 120,
    depth: 80,
    thickness: 1.6,
    ...overrides.plate,
  };

  return {
    schemaVersion: PROJECT_SCHEMA_VERSION,
    id: overrides.id ?? cryptoSafeId(),
    name: overrides.name ?? 'Nuevo diseño',
    units: 'mm',
    printMode: overrides.printMode ?? 'multicolor',
    channelCount: overrides.channelCount ?? 8,
    plate,
    regions: Array.isArray(overrides.regions) ? structuredClone(overrides.regions) : [],
    metadata: overrides.metadata && typeof overrides.metadata === 'object' ? structuredClone(overrides.metadata) : {},
    tooling: {
      wall: 8,
      base: 8,
      clearance: 0.25,
      alignmentPins: true,
      pinDiameter: 4,
      pinHeight: 6,
      fastenersEnabled: true,
      screwDiameter: 3,
      screwPitch: 0.5,
      screwThreadDepth: 0.32,
      screwThreadClearance: 0.08,
      screwBossDiameter: 6,
      screwBossHeight: 5,
      ventilationEnabled: false,
      ventDiameter: 0.8,
      ventSpacing: 10,
      ventEdgeOffset: 2,
      maxVents: 1200,
      vacuumChannelsEnabled: false,
      channelSpacing: 20,
      channelDiameter: 2.4,
      vacuumPortDiameter: 4.0,
      channelEdgeInset: 7,
      reinforcementEnabled: false,
      reinforcementPattern: 'cross',
      reinforcementRibHeightMm: 4,
      reinforcementRibThicknessMm: 2.4,
      reinforcementSpacingMm: 30,
      reinforcementEdgeInsetMm: 12,
      profile: 'flat',
      ...overrides.tooling,
    },
  };
}

function cryptoSafeId() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  return `mld-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function validateProject(project) {
  const errors = [];
  const warnings = [];
  const fail = (code, path, details = {}) => errors.push({ code, path, ...details });

  if (!project || typeof project !== 'object') {
    return { ok: false, errors: [{ code: 'PROJECT_NOT_OBJECT', path: '' }], warnings };
  }
  if (project.schemaVersion !== PROJECT_SCHEMA_VERSION) {
    fail('UNSUPPORTED_SCHEMA_VERSION', 'schemaVersion', { expected: PROJECT_SCHEMA_VERSION });
  }
  if (project.units !== 'mm') fail('UNSUPPORTED_UNITS', 'units');

  const mode = project.printMode;
  if (!['monocolor', 'multicolor', 'height-change'].includes(mode)) {
    fail('INVALID_PRINT_MODE', 'printMode');
  }
  const channels = Number(project.channelCount);
  if (!Number.isInteger(channels) || channels < 1 || channels > MAX_COLOR_CHANNELS) {
    fail('INVALID_CHANNEL_COUNT', 'channelCount', { min: 1, max: MAX_COLOR_CHANNELS });
  }
  if (mode === 'monocolor' && channels !== 1) {
    warnings.push({ code: 'MONOCOLOR_FORCES_ONE_CHANNEL', path: 'channelCount', effectiveValue: 1 });
  }

  const plate = project.plate ?? {};
  for (const [field, min, max] of [['width', 10, 600], ['depth', 10, 600], ['thickness', 0.4, 20]]) {
    const value = Number(plate[field]);
    if (!Number.isFinite(value) || value < min || value > max) {
      fail('PLATE_DIMENSION_OUT_OF_RANGE', `plate.${field}`, { min, max, value });
    }
  }

  validateProjectRegions(project, channels, fail);

  const tooling = {
    wall: 8, base: 8, clearance: 0.25, alignmentPins: true, pinDiameter: 4, pinHeight: 6,
    fastenersEnabled: true, screwDiameter: 3, screwPitch: 0.5, screwThreadDepth: 0.32, screwThreadClearance: 0.08,
    screwBossDiameter: 6, screwBossHeight: 5, ventilationEnabled: false, ventDiameter: 0.8,
    ventSpacing: 10, ventEdgeOffset: 2, maxVents: 1200, vacuumChannelsEnabled: false,
    channelSpacing: 20, channelDiameter: 2.4, vacuumPortDiameter: 4.0, channelEdgeInset: 7, ...project.tooling,
  };
  for (const [field, min, max] of [['wall', 2, 40], ['base', 2, 80], ['clearance', 0.05, 1.5], ['pinDiameter', 1.75, 12], ['pinHeight', 2, 25], ['screwDiameter', 2, 8], ['screwPitch', 0.2, 3], ['screwThreadDepth', 0.08, 1.5], ['screwThreadClearance', 0, 0.3], ['screwBossDiameter', 4, 20], ['screwBossHeight', 2, 20]]) {
    const value = Number(tooling[field]);
    if (!Number.isFinite(value) || value < min || value > max) {
      fail('TOOLING_PARAMETER_OUT_OF_RANGE', `tooling.${field}`, { min, max, value });
    }
  }

  const threadCoreRadius = (Number(tooling.screwDiameter) + 2 * Number(tooling.screwThreadClearance)) / 2 - Number(tooling.screwThreadDepth);
  if (threadCoreRadius <= 0.45) fail('TOOLING_THREAD_CORE_TOO_THIN', 'tooling.screwThreadDepth', { effectiveCoreRadiusMm: threadCoreRadius, minimumCoreRadiusMm: 0.45 });

  for (const [field, min, max] of [['ventDiameter', 0.25, 3], ['ventSpacing', 3, 60], ['ventEdgeOffset', 0.5, 20], ['maxVents', 1, 5000], ['channelSpacing', 6, 80], ['channelDiameter', 0.8, 5], ['vacuumPortDiameter', 1, 8], ['channelEdgeInset', 1, 100]]) {
    const value = Number(tooling[field]);
    if (!Number.isFinite(value) || value < min || value > max) fail('TOOLING_PARAMETER_OUT_OF_RANGE', `tooling.${field}`, { min, max, value });
  }
  if (typeof tooling.ventilationEnabled !== 'boolean' || typeof tooling.vacuumChannelsEnabled !== 'boolean') {
    fail('TOOLING_BOOLEAN_INVALID', 'tooling.ventilationEnabled');
  }

  return { ok: errors.length === 0, errors, warnings };
}

export function normaliseChannelCount(mode, requestedCount) {
  if (mode === 'monocolor') return 1;
  const n = Number(requestedCount);
  if (!Number.isInteger(n)) return 1;
  return Math.max(1, Math.min(MAX_COLOR_CHANNELS, n));
}

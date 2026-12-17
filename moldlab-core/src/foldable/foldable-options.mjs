/**
 * Independent parametric contract for MoldLab foldable designs.
 * This module is implemented inside MoldLab and has no legacy application imports.
 */
export const FOLDABLE_PROJECT_SCHEMA = 'moldlab.foldable-project';
export const FOLDABLE_PROJECT_SCHEMA_VERSION = 1;

import { resolveFoldableArchitectureDimensions } from './foldable-model-architectures.mjs';
import { resolveApiladoBaseInterfaceDesign } from './foldable-apilado-base-interface.mjs';
import { resolveFoldableBayonetStopDesign } from './foldable-bayonet-stops.mjs';

export const FOLDABLE_DEFAULTS = Object.freeze({
  name: 'Organizador plegable de cajones',
  model: 'apilado',
  preset: 'normal',
  size: 'medium',
  autoTubeSizing: false,
  diameterMm: 150,
  floors: 3,
  petalCount: 6,
  floorHeightMm: 30,
  upperTubeRiseMm: 51,
  firstFloorTravelMm: 60,
  openingAngleDeg: 25,
  drawerMotionClearanceMm: 0.4,
  openingProgress: 0,
  telescopicProgress: 0,
  handleProgress: 0,
  tubeLockProgress: 0,
  tubeSeatEngaged: false,
  tubeSeatReleaseProgress: 0,
  tubeLockSeatDropMm: 2.4,
  wallMm: 1.6,
  drawerFloorMm: 1.6,
  drawerOuterWallMm: 2,
  baseWallMm: 2,
  baseThicknessMm: 6,
  baseStorageHeightMm: 13,
  baseRearWallHeightMm: 40,
  baseDividerTaperDeg: 30,
  baseRimTaperDeg: 0,
  baseShelfWidthMm: 8,
  hingeClearanceMm: 0.2,
  hingePinDiameterMm: 4,
  hingeClipClearanceMm: 0.16,
  hingeRetainerInterferenceMm: 0.16,
  tubeInnerDiameterMm: 14,
  fixedTubeHeightMm: 70,
  pinEdgeMarginMm: 4,
  slotClearanceMm: 0.6,
  tubeSeatDropExtraMm: 1.2,
  channelDepthMm: 1.2,
  baseSideMm: 46,
  holeDiameterMm: 4.2,
  knobDiameterMm: 34,
  knobThicknessMm: 5,
  knobStemMm: 10,
  tubeWallMm: 2,
  tubeClearanceMm: 0.3,
  tubeTravelMm: 43,
  tubeLockRotationDeg: 90,
  tubeLockPinDiameterMm: 4,
  centralRodDiameterMm: 9,
  includeLid: true,
  handleHeightMm: 35,
  bedWidthMm: 256,
  bedDepthMm: 256,
  targetSlicer: 'snapmaker',
  accordionTrayCount: 4,
  accordionTrayWidthMm: 132,
  accordionTrayDepthMm: 82,
  accordionTrayHeightMm: 24,
  accordionLidMode: 'articulada',
  accordionLidThicknessMm: 1.8,
  accordionLidHingePinDiameterMm: 2.4,
  accordionLidHingeClearanceMm: 0.3,
  accordionLidLatchThicknessMm: 1.4,
  accordionStabilizerMode: 'outriggers',
  accordionStabilizerReachMm: 120,
  accordionCompartments: 2,
  accordionLevelPitchMm: 36,
  accordionOpeningAngleDeg: 62,
  accordionWallMm: 2,
  accordionFloorMm: 2.2,
  accordionPinDiameterMm: 3.2,
  accordionHingeClearanceMm: 0.25,
  accordionHingeAxialClearanceMm: 0.4,
  accordionHandleWidthMm: 72,
  accordionHandleHeightMm: 32,
  accordionHandleThicknessMm: 6,
  accordionHandleAxleDiameterMm: 4,
  accordionHandleAxleClearanceMm: 0.2,
  accordionBaseThicknessMm: 6,
  accordionBaseWidthExtraMm: 36,
  accordionBaseDepthMm: 62,
  accordionMountingHoleDiameterMm: 4.5,
  accordionCornerRadiusMm: 6,
  // Legacy field retained for older project files; full-height tray fronts ignore it.
  accordionFrontLipMm: 9,
  accordionDividerLayout: 'transversal',
  accordionTrayProfile: 'redondeada',
  accordionSwingPattern: 'alternating',
  accordionStopTrackClearanceMm: 0.35,
  accordionFollowerDiameterMm: 3.2,
  accordionFollowerArmThicknessMm: 5.6,
  accordionHandleProgress: 0,
  accordionLockProgress: 0,
});

export const FOLDABLE_PRESETS = Object.freeze({
  sizes: Object.freeze({
    // MoldLab validated size presets for the supported product envelope.
    small: Object.freeze({ diameterMm: 90, floors: 2, petalCount: 6, floorHeightMm: 30, openingAngleDeg: 25, centralRodDiameterMm: 7 }),
    medium: Object.freeze({ diameterMm: 150, floors: 3, petalCount: 6, floorHeightMm: 30, openingAngleDeg: 25 }),
    large: Object.freeze({ diameterMm: 200, floors: 4, petalCount: 6, floorHeightMm: 30, openingAngleDeg: 25 }),
  }),
  materials: Object.freeze({
    normal: Object.freeze({ wallMm: 1.6, drawerFloorMm: 1.6, drawerOuterWallMm: 2, baseWallMm: 2, baseThicknessMm: 6, tubeWallMm: 2 }),
    // Eco preset uses reduced wall stock to lower material consumption.
    // The 2 mm candidate base plate is not used: MoldLab's central-rod seat
    // currently requires >=3.7 mm and would become invalid at 2 mm.
    eco: Object.freeze({ wallMm: 0.8, drawerFloorMm: 0.8, drawerOuterWallMm: 0.8, baseWallMm: 1.2, baseThicknessMm: 4, tubeWallMm: 1.6 }),
  }),
});

export const FOLDABLE_FIELDS = Object.freeze([
  { key: 'diameterMm', label: 'Diámetro exterior objetivo', unit: 'mm', min: 60, max: 300, step: 1, group: 'basic' },
  { key: 'floors', label: 'Número de pisos', unit: '', min: 1, max: 6, step: 1, integer: true, group: 'basic' },
  { key: 'petalCount', label: 'Número de cajones por piso', unit: '', min: 4, max: 8, step: 1, integer: true, group: 'basic' },
  { key: 'floorHeightMm', label: 'Altura de cada piso', unit: 'mm', min: 10, max: 80, step: 1, group: 'basic' },
  { key: 'upperTubeRiseMm', label: 'Altura del tramo superior de tubos', unit: 'mm', min: 30, max: 120, step: 1, group: 'advanced' },
  { key: 'openingAngleDeg', label: 'Ángulo de apertura', unit: '°', min: 0, max: 60, step: 1, group: 'basic' },
  { key: 'drawerMotionClearanceMm', label: 'Holgura mínima de movimiento entre cajones', unit: 'mm', min: 0, max: 2, step: 0.1, group: 'advanced' },
  { key: 'wallMm', label: 'Espesor de las paredes de los cajones', unit: 'mm', min: 0.6, max: 5, step: 0.1, group: 'advanced' },
  { key: 'drawerFloorMm', label: 'Espesor del fondo de los cajones', unit: 'mm', min: 0.8, max: 4, step: 0.1, group: 'advanced' },
  { key: 'drawerOuterWallMm', label: 'Espesor de la pared exterior de los cajones', unit: 'mm', min: 0.4, max: 5, step: 0.1, group: 'advanced' },
  { key: 'baseWallMm', label: 'Espesor de las paredes de la base', unit: 'mm', min: 1, max: 5, step: 0.1, group: 'advanced' },
  { key: 'firstFloorTravelMm', label: 'Carrera telescópica del primer piso', unit: 'mm', min: 20, max: 90, step: 1, group: 'advanced' },
  { key: 'tubeTravelMm', label: 'Carrera telescópica de los pisos superiores', unit: 'mm', min: 4, max: 60, step: 0.5, group: 'advanced' },
  { key: 'baseThicknessMm', label: 'Grosor de la base', unit: 'mm', min: 3.7, max: 12, step: 0.2, group: 'advanced' },
  { key: 'baseStorageHeightMm', label: 'Profundidad de los cajones fijos de la base', unit: 'mm', min: 8, max: 40, step: 1, group: 'advanced' },
  { key: 'baseRearWallHeightMm', label: 'Altura máxima de la pared interior de la base', unit: 'mm', min: 0, max: 40, step: 0.5, group: 'advanced' },
  { key: 'baseDividerTaperDeg', label: 'Ángulo de entrada de los separadores de la base', unit: '°', min: 0, max: 45, step: 1, group: 'advanced' },
  { key: 'baseRimTaperDeg', label: 'Ángulo de apertura de la pared exterior de la base', unit: '°', min: 0, max: 45, step: 1, group: 'advanced' },
  { key: 'baseShelfWidthMm', label: 'Ancho de los apoyos interiores de la base', unit: 'mm', min: 0, max: 20, step: 0.5, group: 'advanced' },
  { key: 'hingeClearanceMm', label: 'Holgura radial de bisagras', unit: 'mm', min: 0.05, max: 0.8, step: 0.05, group: 'advanced' },
  { key: 'hingePinDiameterMm', label: 'Diámetro del pasador', unit: 'mm', min: 1.2, max: 5, step: 0.1, group: 'advanced' },
  { key: 'hingeClipClearanceMm', label: 'Holgura del clip del soporte de bisagra', unit: 'mm', min: 0.05, max: 0.4, step: 0.01, group: 'advanced' },
  { key: 'hingeRetainerInterferenceMm', label: 'Interferencia de la arandela retenedora', unit: 'mm', min: 0.05, max: 0.4, step: 0.01, group: 'advanced' },
  { key: 'tubeInnerDiameterMm', label: 'Diámetro exterior del tubo fijo', unit: 'mm', min: 10, max: 30, step: 0.5, group: 'advanced' },
  { key: 'tubeWallMm', label: 'Espesor de tubos centrales', unit: 'mm', min: 1, max: 4, step: 0.1, group: 'advanced' },
  { key: 'tubeClearanceMm', label: 'Holgura entre tubos', unit: 'mm', min: 0.1, max: 1.5, step: 0.05, group: 'advanced' },
  { key: 'tubeLockRotationDeg', label: 'Giro de bloqueo de los tubos', unit: '°', min: 10, max: 120, step: 1, group: 'advanced' },
  { key: 'tubeLockPinDiameterMm', label: 'Diámetro de los pasadores de bloqueo', unit: 'mm', min: 1.2, max: 4, step: 0.1, group: 'advanced' },
  { key: 'centralRodDiameterMm', label: 'Diámetro de la varilla central', unit: 'mm', min: 5, max: 9, step: 0.2, group: 'advanced' },
  { key: 'handleHeightMm', label: 'Altura del asa', unit: 'mm', min: 0, max: 60, step: 1, group: 'advanced' },
  { key: 'bedWidthMm', label: 'Ancho útil de la cama', unit: 'mm', min: 100, max: 400, step: 1, group: 'advanced' },
  { key: 'bedDepthMm', label: 'Profundidad útil de la cama', unit: 'mm', min: 100, max: 400, step: 1, group: 'advanced' },
  { key: 'targetSlicer', label: 'Laminador de destino', type: 'select', choices: [{ value: 'snapmaker', label: 'Snapmaker Orca' }, { value: 'orca', label: 'OrcaSlicer' }, { value: 'bambu', label: 'Bambu Studio' }, { value: 'creality', label: 'Creality Print' }, { value: 'auto', label: 'Automático' }], group: 'advanced' },
 ]);

const slicerChoices = [
  { value: 'snapmaker', label: 'Snapmaker Orca' },
  { value: 'orca', label: 'OrcaSlicer' },
  { value: 'bambu', label: 'Bambu Studio' },
  { value: 'creality', label: 'Creality Print' },
  { value: 'auto', label: 'Automático' },
];

// Model-specific controls. Compacto deliberately exposes only tower-core
// parameters: it has no drawers, petals, lid or folding handle.
export const COMPACT_TOWER_FIELDS = Object.freeze([
  { key: 'floors', label: 'Número de pisos', unit: '', min: 1, max: 6, step: 1, integer: true, group: 'basic' },
  { key: 'tubeInnerDiameterMm', label: 'Diámetro exterior del tubo fijo', unit: 'mm', min: 10, max: 30, step: 0.5, group: 'basic' },
  { key: 'tubeWallMm', label: 'Espesor de tubos centrales', unit: 'mm', min: 1, max: 4, step: 0.1, group: 'basic' },
  { key: 'tubeClearanceMm', label: 'Holgura entre tubos', unit: 'mm', min: 0.1, max: 1.5, step: 0.05, group: 'basic' },
  { key: 'tubeTravelMm', label: 'Carrera telescópica por tubo', unit: 'mm', min: 4, max: 60, step: 0.5, group: 'basic' },
  { key: 'upperTubeRiseMm', label: 'Altura del apoyo hexagonal', unit: 'mm', min: 4, max: 40, step: 0.5, group: 'advanced' },
  { key: 'fixedTubeHeightMm', label: 'Altura del tubo fijo', unit: 'mm', min: 30, max: 200, step: 1, group: 'advanced' },
  { key: 'tubeLockRotationDeg', label: 'Giro de bloqueo de los tubos', unit: '°', min: 10, max: 120, step: 1, group: 'advanced' },
  { key: 'tubeLockPinDiameterMm', label: 'Diámetro de los pasadores de bloqueo', unit: 'mm', min: 1.2, max: 4, step: 0.1, group: 'advanced' },
  { key: 'pinEdgeMarginMm', label: 'Desplazamiento axial del pasador', unit: 'mm', min: 1, max: 15, step: 0.2, group: 'advanced' },
  { key: 'slotClearanceMm', label: 'Holgura tangencial de la ranura', unit: 'mm', min: 0.1, max: 1.5, step: 0.05, group: 'advanced' },
  { key: 'channelDepthMm', label: 'Profundidad de la ranura', unit: 'mm', min: 0.2, max: 1.8, step: 0.1, group: 'advanced' },
  { key: 'tubeSeatDropExtraMm', label: 'Caída adicional del asiento', unit: 'mm', min: 0, max: 3, step: 0.1, group: 'advanced' },
  { key: 'baseSideMm', label: 'Lado de la base', unit: 'mm', min: 20, max: 100, step: 1, group: 'advanced' },
  { key: 'baseThicknessMm', label: 'Grosor de la base', unit: 'mm', min: 2, max: 12, step: 0.2, group: 'advanced' },
  { key: 'holeDiameterMm', label: 'Diámetro del taladro del pasador', unit: 'mm', min: 1.2, max: 6, step: 0.1, group: 'advanced' },
  { key: 'knobDiameterMm', label: 'Diámetro de la perilla', unit: 'mm', min: 15, max: 80, step: 1, group: 'advanced' },
  { key: 'knobThicknessMm', label: 'Espesor de la perilla', unit: 'mm', min: 2, max: 12, step: 0.2, group: 'advanced' },
  { key: 'knobStemMm', label: 'Longitud del casquillo', unit: 'mm', min: 4, max: 30, step: 0.5, group: 'advanced' },
  { key: 'bedWidthMm', label: 'Ancho útil de la cama', unit: 'mm', min: 100, max: 400, step: 1, group: 'advanced' },
  { key: 'bedDepthMm', label: 'Profundidad útil de la cama', unit: 'mm', min: 100, max: 400, step: 1, group: 'advanced' },
  { key: 'targetSlicer', label: 'Laminador de destino', type: 'select', choices: slicerChoices, group: 'advanced' },
]);

export const ACCORDION_FIELDS = Object.freeze([
  { key: 'accordionTrayCount', label: 'Número de bandejas', unit: '', min: 2, max: 6, step: 1, integer: true, group: 'basic' },
  { key: 'accordionTrayWidthMm', label: 'Ancho de bandeja', unit: 'mm', min: 70, max: 220, step: 1, group: 'basic' },
  { key: 'accordionTrayDepthMm', label: 'Fondo de bandeja', unit: 'mm', min: 45, max: 160, step: 1, group: 'basic' },
  { key: 'accordionTrayHeightMm', label: 'Altura de bandeja', unit: 'mm', min: 14, max: 42, step: 1, group: 'basic' },
  { key: 'accordionLidMode', label: 'Tapas individuales', type: 'select', choices: [{ value: 'articulada', label: 'Tapa articulada con pasador y cierre frontal' }, { value: 'sin-tapas', label: 'Sin tapas' }], group: 'basic' },
  { key: 'accordionLidThicknessMm', label: 'Grosor de tapa', unit: 'mm', min: 1.4, max: 3, step: 0.2, group: 'advanced' },
  { key: 'accordionLidHingePinDiameterMm', label: 'Diámetro del pasador de tapa', unit: 'mm', min: 2, max: 3.2, step: 0.1, group: 'advanced' },
  { key: 'accordionLidHingeClearanceMm', label: 'Holgura radial de bisagra de tapa', unit: 'mm', min: 0.18, max: 0.5, step: 0.02, group: 'advanced' },
  { key: 'accordionLidLatchThicknessMm', label: 'Grosor del cierre flexible de tapa', unit: 'mm', min: 1, max: 2, step: 0.1, group: 'advanced' },
  { key: 'accordionStabilizerMode', label: 'Estabilidad al desplegar', type: 'select', choices: [{ value: 'outriggers', label: 'Cuatro brazos laterales desmontables' }, { value: 'none', label: 'Base compacta sin estabilizadores' }], group: 'basic' },
  { key: 'accordionStabilizerReachMm', label: 'Alcance de los brazos estabilizadores (mínimo automático)', unit: 'mm', min: 80, max: 400, step: 5, group: 'advanced' },
  { key: 'accordionLevelPitchMm', label: 'Separación vertical de niveles', unit: 'mm', min: 22, max: 70, step: 1, group: 'basic' },
  { key: 'accordionOpeningAngleDeg', label: 'Ángulo de apertura lateral', unit: '°', min: 20, max: 85, step: 1, group: 'basic' },
  { key: 'accordionCompartments', label: 'Divisiones por bandeja', unit: '', min: 1, max: 4, step: 1, integer: true, group: 'basic' },
  { key: 'accordionWallMm', label: 'Grosor de pared', unit: 'mm', min: 1.2, max: 4, step: 0.1, group: 'advanced' },
  { key: 'accordionFloorMm', label: 'Grosor del fondo', unit: 'mm', min: 1.4, max: 4, step: 0.1, group: 'advanced' },
  { key: 'accordionPinDiameterMm', label: 'Diámetro del pasador', unit: 'mm', min: 2.4, max: 5, step: 0.1, group: 'advanced' },
  { key: 'accordionHingeClearanceMm', label: 'Holgura radial de bisagras', unit: 'mm', min: 0.12, max: 0.55, step: 0.01, group: 'advanced' },
  { key: 'accordionHingeAxialClearanceMm', label: 'Holgura axial de bisagras', unit: 'mm', min: 0.15, max: 0.8, step: 0.05, group: 'advanced' },
  { key: 'accordionHandleWidthMm', label: 'Ancho del asa de transporte', unit: 'mm', min: 40, max: 100, step: 1, group: 'advanced' },
  { key: 'accordionHandleHeightMm', label: 'Altura del asa de transporte', unit: 'mm', min: 24, max: 50, step: 1, group: 'advanced' },
  { key: 'accordionHandleThicknessMm', label: 'Grosor del asa de transporte', unit: 'mm', min: 4, max: 9, step: 0.5, group: 'advanced' },
  { key: 'accordionHandleAxleDiameterMm', label: 'Diámetro del eje del asa', unit: 'mm', min: 3.2, max: 6, step: 0.1, group: 'advanced' },
  { key: 'accordionHandleAxleClearanceMm', label: 'Holgura del eje del asa', unit: 'mm', min: 0.15, max: 0.6, step: 0.05, group: 'advanced' },
  { key: 'accordionBaseThicknessMm', label: 'Grosor de la base', unit: 'mm', min: 4, max: 12, step: 0.2, group: 'advanced' },
  { key: 'accordionBaseWidthExtraMm', label: 'Ensanche anticaída de la base', unit: 'mm', min: 20, max: 70, step: 1, group: 'advanced' },
  { key: 'accordionBaseDepthMm', label: 'Fondo de la base', unit: 'mm', min: 42, max: 100, step: 1, group: 'advanced' },
  { key: 'accordionMountingHoleDiameterMm', label: 'Diámetro de los alojamientos de estabilizador', unit: 'mm', min: 4.5, max: 8, step: 0.1, group: 'advanced' },
  { key: 'accordionCornerRadiusMm', label: 'Radio de esquinas de las bandejas', unit: 'mm', min: 2, max: 12, step: 0.5, group: 'advanced' },
  { key: 'accordionDividerLayout', label: 'Distribución de separadores', type: 'select', choices: [{ value: 'ninguna', label: 'Ninguna' }, { value: 'transversal', label: 'Transversal' }, { value: 'longitudinal', label: 'Longitudinal' }, { value: 'cuadricula', label: 'Cuadrícula' }], group: 'advanced' },
  { key: 'accordionTrayProfile', label: 'Forma de las bandejas', type: 'select', choices: [{ value: 'redondeada', label: 'Redondeada' }, { value: 'trapezoidal', label: 'Trapezoidal' }], group: 'basic' },
  { key: 'accordionSwingPattern', label: 'Patrón de apertura lateral', type: 'select', choices: [{ value: 'alternating', label: 'Alternada izquierda/derecha' }, { value: 'left', label: 'Todas a la izquierda' }, { value: 'right', label: 'Todas a la derecha' }, { value: 'pairs', label: 'Por parejas' }], group: 'advanced' },
  { key: 'accordionStopTrackClearanceMm', label: 'Holgura de los topes de giro', unit: 'mm', min: 0.15, max: 0.8, step: 0.05, group: 'advanced' },
  { key: 'accordionFollowerDiameterMm', label: 'Diámetro de seguidores dobles', unit: 'mm', min: 2.4, max: 4.2, step: 0.1, group: 'advanced' },
  { key: 'accordionFollowerArmThicknessMm', label: 'Grosor del brazo reforzado', unit: 'mm', min: 4, max: 8, step: 0.2, group: 'advanced' },
]);

export const ANTENNA_TOWER_FIELDS = Object.freeze(COMPACT_TOWER_FIELDS.map((field) => {
  if (field.key === 'tubeInnerDiameterMm') return { ...field, label: 'Diámetro exterior del tubo interior más estrecho' };
  if (field.key === 'fixedTubeHeightMm') return { ...field, label: 'Altura del tubo fijo exterior' };
  if (field.key === 'upperTubeRiseMm') return { ...field, label: 'Altura del cabezal hexagonal superior' };
  if (field.key === 'baseThicknessMm') return { ...field, label: 'Grosor de la placa de base' };
  return { ...field };
}));

const allFields = [...FOLDABLE_FIELDS, ...ACCORDION_FIELDS,
  ...COMPACT_TOWER_FIELDS.filter((field) => !FOLDABLE_FIELDS.some((existing) => existing.key === field.key)),
  ...ANTENNA_TOWER_FIELDS.filter((field) => !FOLDABLE_FIELDS.some((existing) => existing.key === field.key)
    && !COMPACT_TOWER_FIELDS.some((existing) => existing.key === field.key))];
const numericFields = FOLDABLE_FIELDS.filter((field) => field.type !== 'select');
const compactNumericFields = COMPACT_TOWER_FIELDS.filter((field) => field.type !== 'select');
const antennaNumericFields = ANTENNA_TOWER_FIELDS.filter((field) => field.type !== 'select');
const numericKeys = numericFields.map((field) => field.key);
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

/**
 * Resolves the centre-tube stock from the MoldLab load envelope.
 *
 * The rule is continuous in body diameter and stage count: it first estimates
 * the radial stock needed for the product envelope, then applies a bounded
 * stage-load correction. Wall stock is derived separately from tube diameter
 * and the number of moving stages. The relation is evaluated from the product envelope and moving-stage load,
 * without discrete tube-size tables.
 */
export function resolveFoldableTubeSizing({ diameterMm = 150, floors = 3 } = {}) {
  const diameter = clamp(Number.isFinite(Number(diameterMm)) ? Number(diameterMm) : 150, 90, 300);
  const stageCount = clamp(Math.round(Number.isFinite(Number(floors)) ? Number(floors) : 3), 1, 6);

  // Product-envelope baseline: two validated mechanical anchor ranges, joined
  // with a continuous slope so intermediate dimensions do not jump at presets.
  const envelopeDiameter = diameter <= 150
    ? 12 + ((diameter - 90) / 60) * 2
    : 14 + ((diameter - 150) / 50) * 3;
  const nominalStages = 2 + ((diameter - 90) / 55);
  const stageLoadCorrection = (stageCount - nominalStages) * 0.35;
  const tubeInnerDiameterMm = Math.round(clamp(envelopeDiameter + stageLoadCorrection, 10, 24) * 2) / 2;
  const tubeWallMm = Math.round(clamp(
    2 + 0.07 * (tubeInnerDiameterMm - 14) + 0.06 * (stageCount - 3),
    2,
    3.2,
  ) * 10) / 10;

  return Object.freeze({
    tubeInnerDiameterMm,
    tubeWallMm,
    stageCount,
    envelopeDiameterMm: diameter,
    method: 'moldlab-continuous-load-envelope-v1',
  });
}

export function normaliseFoldableOptions(input = {}) {
  const source = input && typeof input === 'object' ? input : {};
  const result = { ...FOLDABLE_DEFAULTS, ...source };
  for (const field of allFields) {
    if (field.type === 'select') {
      const allowed = (field.choices || []).map((choice) => choice.value);
      result[field.key] = allowed.includes(String(result[field.key])) ? String(result[field.key]) : FOLDABLE_DEFAULTS[field.key];
      continue;
    }
    const value = Number(result[field.key]);
    if (!Number.isFinite(value)) result[field.key] = FOLDABLE_DEFAULTS[field.key];
    else result[field.key] = field.integer ? Math.round(value) : value;
  }
  result.floors = clamp(result.floors, 1, 6);
  result.petalCount = clamp(result.petalCount, 4, 8);
  result.model = ['apilado', 'compacto', 'antena', 'acordeon'].includes(String(result.model)) ? String(result.model) : 'apilado';
  if (['compacto', 'antena'].includes(result.model) && (!Object.prototype.hasOwnProperty.call(source, 'upperTubeRiseMm') || Number(result.upperTubeRiseMm) > 40)) result.upperTubeRiseMm = 8;
  if (result.model === 'antena') {
    if (!Object.prototype.hasOwnProperty.call(source, 'tubeLockRotationDeg')) result.tubeLockRotationDeg = 45;
    if (!Object.prototype.hasOwnProperty.call(source, 'tubeTravelMm')) result.tubeTravelMm = 12;
    if (!Object.prototype.hasOwnProperty.call(source, 'baseThicknessMm')) result.baseThicknessMm = 3;
  }
  result.autoTubeSizing = result.model === 'apilado' && result.autoTubeSizing !== false;
  const hasAccordionHandleProgress = source.accordionHandleProgress !== undefined && source.accordionHandleProgress !== null;
  const legacyAccordionHandleProgress = Object.prototype.hasOwnProperty.call(source, 'accordionLockProgress') ? source.accordionLockProgress : 0;
  result.accordionHandleProgress = clamp(Number(hasAccordionHandleProgress ? source.accordionHandleProgress : legacyAccordionHandleProgress) || 0, 0, 100);
  // Legacy projects stored the folding carry-handle angle in accordionLockProgress.
  result.accordionLockProgress = result.accordionHandleProgress;
  if (result.model === 'acordeon') {
    result.accordionTrayCount = clamp(result.accordionTrayCount, 2, 6);
    result.accordionCompartments = clamp(result.accordionCompartments, 1, 4);
    result.accordionLidMode = result.accordionLidMode === 'sin-tapas' ? 'sin-tapas' : 'articulada';
    result.accordionStabilizerMode = ['outriggers', 'none'].includes(result.accordionStabilizerMode) ? result.accordionStabilizerMode : 'outriggers';
    result.accordionDividerLayout = ['ninguna', 'transversal', 'longitudinal', 'cuadricula'].includes(result.accordionDividerLayout) ? result.accordionDividerLayout : 'transversal';
    result.accordionTrayProfile = ['redondeada', 'trapezoidal'].includes(result.accordionTrayProfile) ? result.accordionTrayProfile : 'redondeada';
    result.accordionSwingPattern = ['alternating', 'left', 'right', 'pairs'].includes(result.accordionSwingPattern) ? result.accordionSwingPattern : 'alternating';
    result.accordionLevelPitchMm = Math.max(result.accordionTrayHeightMm + 8, result.accordionLevelPitchMm);
    result.autoTubeSizing = false;
    result.includeLid = false;
    result.name = String(result.name || 'Organizador modular Acordeón');
  }
  if (result.model === 'apilado' && result.autoTubeSizing) {
    const tubeStock = resolveFoldableTubeSizing({ diameterMm: result.diameterMm, floors: result.floors });
    result.tubeInnerDiameterMm = tubeStock.tubeInnerDiameterMm;
    result.tubeWallMm = tubeStock.tubeWallMm;
    result.tubeSizingMethod = tubeStock.method;
  }
  if (['compacto', 'antena', 'acordeon'].includes(result.model)) result.includeLid = false;
  result.preset = ['normal', 'eco'].includes(result.preset) ? result.preset : 'normal';
  result.size = ['small', 'medium', 'large', 'custom'].includes(result.size) ? result.size : 'custom';
  result.includeLid = result.includeLid !== false;
  result.name = String(result.name || FOLDABLE_DEFAULTS.name).trim().slice(0, 80) || FOLDABLE_DEFAULTS.name;
  return result;
}

export function validateFoldableOptions(input = {}) {
  const options = normaliseFoldableOptions(input);
  const errors = [];
  if (options.model === 'acordeon') {
    for (const field of ACCORDION_FIELDS) {
      const value = Number(options[field.key]);
      if (value < field.min || value > field.max) errors.push({ field: field.key, value, min: field.min, max: field.max, message: `${field.label} debe estar entre ${field.min} y ${field.max}${field.unit ? ` ${field.unit}` : ''}.` });
    }
    if (options.accordionTrayHeightMm + 8 > options.accordionLevelPitchMm) errors.push({ field: 'accordionLevelPitchMm', message: 'La separación vertical debe superar la altura de la bandeja al menos 8 mm.' });
    if (options.accordionWallMm * 2 >= options.accordionTrayWidthMm || options.accordionWallMm * 2 >= options.accordionTrayDepthMm) errors.push({ field: 'accordionWallMm', message: 'El grosor de pared no deja espacio interior útil.' });
    if (options.accordionCornerRadiusMm * 2 >= Math.min(options.accordionTrayWidthMm, options.accordionTrayDepthMm)) errors.push({ field: 'accordionCornerRadiusMm', message: 'El radio de esquina es demasiado grande para la bandeja.' });
    if (options.accordionBaseDepthMm < 2 * options.accordionBaseThicknessMm + 24) errors.push({ field: 'accordionBaseDepthMm', message: 'La base necesita margen suficiente alrededor de la espina para no perder estabilidad.' });
    if (options.accordionFloorMm >= options.accordionTrayHeightMm - 4) errors.push({ field: 'accordionFloorMm', message: 'El fondo es demasiado grueso para la altura de la bandeja.' });
    if (options.accordionLidMode === 'articulada' && options.accordionLevelPitchMm - options.accordionTrayHeightMm < options.accordionLidThicknessMm + 5.5) errors.push({ field: 'accordionLevelPitchMm', message: 'Deja al menos 5,5 mm sobre la tapa para alojar la bisagra sin roces entre niveles.' });
    if (options.accordionStabilizerMode === 'outriggers' && options.accordionMountingHoleDiameterMm < 4.5) errors.push({ field: 'accordionMountingHoleDiameterMm', message: 'Los brazos estabilizadores necesitan alojamientos de al menos 4,5 mm.' });
    return { valid: errors.length === 0, errors, options };
  }
  if (options.model === 'compacto' || options.model === 'antena') {
    const antenna = options.model === 'antena';
    const fields = antenna ? antennaNumericFields : compactNumericFields;
    for (const field of fields) {
      const value = Number(options[field.key]);
      if (value < field.min || value > field.max) {
        errors.push({ field: field.key, value, min: field.min, max: field.max, message: `${field.label} debe estar entre ${field.min} y ${field.max}${field.unit ? ` ${field.unit}` : ''}.` });
      }
    }
    try {
      resolveFoldableBayonetStopDesign({
        wallMm: options.tubeWallMm, requestedGrooveDepthMm: options.channelDepthMm,
        pinDiameterMm: options.tubeLockPinDiameterMm, lockRotationDeg: options.tubeLockRotationDeg,
        radialClearanceMm: options.slotClearanceMm,
        seatDropMm: 2 * options.slotClearanceMm + options.tubeSeatDropExtraMm,
        direction: antenna ? 'inward' : 'outward',
      });
    } catch (error) {
      errors.push({ field: 'tubeWallMm', message: error?.message || 'El espesor del tubo no admite un tope de bayoneta reforzado.' });
    }
    if (options.holeDiameterMm <= options.tubeLockPinDiameterMm) errors.push({ field: 'holeDiameterMm', message: 'El taladro debe superar el diámetro del pasador para conservar holgura de montaje.' });
    const guideDiameter = antenna ? options.tubeInnerDiameterMm : options.tubeInnerDiameterMm;
    if (options.tubeLockPinDiameterMm + 2 * options.slotClearanceMm >= Math.PI * guideDiameter) errors.push({ field: 'tubeLockPinDiameterMm', message: 'El pasador y su holgura superan el espacio de guiado disponible.' });
    if (antenna && options.baseSideMm < options.tubeInnerDiameterMm + 2 * options.floors * (options.tubeWallMm + options.tubeClearanceMm) + 6) {
      errors.push({ field: 'baseSideMm', message: 'La base de Antena necesita margen alrededor del tubo fijo exterior.' });
    }
    if (!errors.length) {
      try { resolveFoldableArchitectureDimensions(options.model, options); }
      catch (error) { errors.push({ field: 'tubeInnerDiameterMm', message: error?.message || `Las cotas del mecanismo ${antenna ? 'Antena' : 'Compacto'} no son compatibles.` }); }
    }
    return { valid: errors.length === 0, errors, options };
  }
  for (const field of numericFields) {
    const value = Number(options[field.key]);
    if (value < field.min || value > field.max) {
      const message = field.key === 'drawerMotionClearanceMm'
        ? 'La holgura de movimiento entre cajones debe estar entre 0 y 2 mm.'
        : `${field.label} debe estar entre ${field.min} y ${field.max}${field.unit ? ` ${field.unit}` : ''}.`;
      errors.push({ field: field.key, value, min: field.min, max: field.max, message });
    }
  }
  if (options.hingePinDiameterMm + options.hingeClearanceMm * 2 >= options.floorHeightMm * 0.45) {
    errors.push({ field: 'hingePinDiameterMm', message: 'El pasador es demasiado grueso para la altura disponible de la bisagra.' });
  }
  if (options.hingeClipClearanceMm > options.wallMm * 0.25) {
    errors.push({ field: 'hingeClipClearanceMm', message: 'La holgura del clip supera el 25 % de la pared disponible y puede perder retención.' });
  }
  if (options.hingeRetainerInterferenceMm >= options.hingePinDiameterMm - 0.6) {
    errors.push({ field: 'hingeRetainerInterferenceMm', message: 'La interferencia de la arandela deja un taladro demasiado pequeño para fabricar.' });
  }
  if (options.hingePinDiameterMm / 2 - options.hingeRetainerInterferenceMm / 2 < 0.3) {
    errors.push({ field: 'hingeRetainerInterferenceMm', message: 'La arandela no conserva un diámetro interior mínimo de 0,6 mm.' });
  }
  if (options.tubeWallMm * 2 + options.tubeClearanceMm >= options.diameterMm * 0.3) {
    errors.push({ field: 'tubeWallMm', message: 'El tubo central no deja espacio suficiente para el mecanismo plegable.' });
  }
  if (options.tubeTravelMm < 4 || options.tubeTravelMm > 60) {
    errors.push({ field: 'tubeTravelMm', message: 'La carrera de los pisos superiores debe estar entre 4 y 60 mm para conservar el solape de guiado.' });
  }
  if (options.firstFloorTravelMm < 20 || options.firstFloorTravelMm > 90) {
    errors.push({ field: 'firstFloorTravelMm', message: 'La carrera del primer piso debe estar entre 20 y 90 mm para salir de la base.' });
  }
  if (options.baseThicknessMm < 3.7) {
    errors.push({ field: 'baseThicknessMm', message: 'La base necesita al menos 3,7 mm para alojar la cabeza de la varilla central.' });
  }
  if (options.centralRodDiameterMm <= options.hingePinDiameterMm + 0.8) {
    errors.push({ field: 'centralRodDiameterMm', message: 'La varilla central debe superar el diámetro del pasador de cierre al menos 0,8 mm para conservar pared alrededor del taladro.' });
  }
  if (options.centralRodDiameterMm + 0.8 >= options.tubeInnerDiameterMm - options.tubeWallMm * 2) {
    errors.push({ field: 'centralRodDiameterMm', message: 'La varilla central es demasiado gruesa para el diámetro interior del tubo fijo.' });
  }
  try {
    resolveFoldableBayonetStopDesign({
      wallMm: options.tubeWallMm, requestedGrooveDepthMm: options.channelDepthMm,
      pinDiameterMm: options.tubeLockPinDiameterMm, lockRotationDeg: options.tubeLockRotationDeg,
      radialClearanceMm: options.slotClearanceMm, seatDropMm: options.tubeLockSeatDropMm,
      direction: 'outward',
    });
  } catch (error) {
    errors.push({ field: 'tubeWallMm', message: error?.message || 'El espesor del tubo no admite un tope de bayoneta reforzado.' });
  }
  try {
    const tubeOuterRadiusMm = options.tubeInnerDiameterMm / 2;
    const baseOriginZMm = -(options.baseThicknessMm + 10);
    const baseWallTopZMm = baseOriginZMm + options.baseThicknessMm + options.baseStorageHeightMm;
    const firstTubeFootBaseZMm = options.floors > 1 ? 3 : Math.max(0, baseWallTopZMm);
    const firstTubeFootHeightMm = Math.min(8, options.floorHeightMm * 0.32);
    const firstJointPinAxisZMm = firstTubeFootBaseZMm + 4;
    const firstJointGrooveStartZMm = firstJointPinAxisZMm - options.tubeLockPinDiameterMm / 2 - 0.6;
    resolveApiladoBaseInterfaceDesign({
      tubeOuterRadiusMm,
      firstTubeInnerRadiusMm: tubeOuterRadiusMm + options.tubeClearanceMm,
      baseInnerRadiusMm: Math.max(5, (options.diameterMm / 2) * 0.065),
      centralRodDiameterMm: options.centralRodDiameterMm,
      baseWallTopZMm,
      firstTubeFootBaseZMm,
      firstTubeFootHeightMm,
      firstJointPinAxisZMm,
      firstJointPinEnvelopeDiameterMm: options.tubeLockPinDiameterMm + 0.2,
      firstJointGrooveStartZMm,
    });
  } catch (error) {
    errors.push({ field: 'tubeInnerDiameterMm', message: error?.message || 'Las cotas del soporte de la base no son compatibles.' });
  }
  if (options.openingProgress > 0 && options.openingAngleDeg === 0) {
    // Zero angle is allowed: the structure simply remains closed.
  }
  return { valid: errors.length === 0, errors, options };
}

export function resolveFoldableDimensions(input = {}) {
  const validation = validateFoldableOptions(input);
  if (!validation.valid) throw new RangeError(validation.errors.map((item) => item.message).join(' '));
  const op = validation.options;
  if (op.model === 'acordeon') {
    const count = op.accordionTrayCount;
    const height = 8 + count * op.accordionLevelPitchMm + 18;
    return Object.freeze({
      architecture: 'side-hinged-rectangular-accordion', trayCount: count,
      trayWidthMm: op.accordionTrayWidthMm, trayDepthMm: op.accordionTrayDepthMm, trayHeightMm: op.accordionTrayHeightMm,
      levelPitchMm: op.accordionLevelPitchMm, totalClosedHeightMm: height, totalHeightMm: height, maxDeployedHeightMm: height,
      totalAvailableTravelMm: 0, estimatedOuterDiameterMm: Math.hypot(op.accordionTrayWidthMm, op.accordionTrayDepthMm),
      maxOuterRadiusMm: Math.hypot(op.accordionTrayWidthMm, op.accordionTrayDepthMm) / 2, openRiseMm: 0,
    });
  }
  const radius = op.diameterMm / 2;
  const floorPitch = op.floorHeightMm;
  const openRise = op.floorHeightMm * Math.tan(op.openingAngleDeg * Math.PI / 180) * (op.openingProgress / 100);
  const baseOuterRadius = radius * 0.42;
  const baseInnerRadius = Math.max(5, radius * 0.065);
  const baseStorageInnerRadius = baseOuterRadius + Math.max(1.6, op.baseWallMm * 1.25);
  const baseStorageOuterRadius = Math.max(baseStorageInnerRadius + 12, radius - Math.max(1.5, op.baseWallMm));
  const tubeOuterRadius = op.tubeInnerDiameterMm / 2;
  const tubeInnerRadius = tubeOuterRadius - op.tubeWallMm;
  // Apilado support datums: each tier rests on the previous tier and the
  // last sleeve begins below its own support foot.
  const baseOriginZMm = -(op.baseThicknessMm + 10);
  const baseHousingTopZMm = baseOriginZMm + op.baseThicknessMm + op.baseStorageHeightMm;
  const baseToDrawerSeatGapMm = 0;
  const floorBaseZsMm = Array.from({ length: op.floors }, (_, index) => op.floors > 1
    ? 3 + index * floorPitch
    : Math.max(0, baseHousingTopZMm));
  // The lid disc is seated 3.8 mm above the last drawer's top:
  // Ø150 / 3 floors gives 96.8 mm, roof top 118.2 mm and pin axis 119.9 mm.
  const lidSeatZMm = floorBaseZsMm[floorBaseZsMm.length - 1] + op.floorHeightMm + 3.8;
  const commonTubeTopZMm = (op.floors > 1 ? 3 + (op.floors - 1) * floorPitch : floorBaseZsMm[0]) + op.upperTubeRiseMm;
  const tubeSections = Array.from({ length: op.floors }, (_, index) => {
    const innerRadiusMm = tubeOuterRadius + op.tubeClearanceMm + index * (op.tubeWallMm + op.tubeClearanceMm);
    const outerRadiusMm = innerRadiusMm + op.tubeWallMm;
    const footApothemMm = outerRadiusMm + op.tubeClearanceMm + op.tubeWallMm;
    const footBaseZMm = floorBaseZsMm[index];
    const baseZMm = index === op.floors - 1 && op.includeLid && op.floors > 1
      ? floorBaseZsMm[index - 1] + 8 + 2
      : footBaseZMm;
    const topZMm = commonTubeTopZMm + (index === op.floors - 1 && op.floors > 1 ? 1 : 0);
    return Object.freeze({
      floor: index + 1, innerRadiusMm, outerRadiusMm, footApothemMm,
      baseZMm, footBaseZMm, topZMm, lengthMm: topZMm - baseZMm,
      footHeightMm: Math.min(8, op.floorHeightMm * 0.32),
      travelMm: index === 0 ? op.firstFloorTravelMm : op.tubeTravelMm,
      overlapWithNextMm: index < op.floors - 1 ? Math.max(0, topZMm - (floorBaseZsMm[index + 1] + (index + 1 === op.floors - 1 && op.includeLid ? 10 : 0))) : 0,
    });
  });
  // The roof must always sit above the final telescopic sleeve. Higher floor
  // counts or custom floor heights can otherwise push the tube through the lid.
  // Keep the nominal 21.4 mm collar height, but preserve at least 1.2 mm of roof
  // material above the highest sleeve when that sleeve rises beyond the datum.
  const lidRoofTopZMm = Math.max(lidSeatZMm + 21.4, tubeSections.at(-1).topZMm + 1.2);
  // Lid latch datums preserve clearance above the roof, seating flat and
  // unseated rod tip.
  const lidLockPinAxisZMm = lidRoofTopZMm + op.tubeClearanceMm + 0.7 * op.hingePinDiameterMm / 2;
  const lidTubePinAxisZMm = (lidSeatZMm + 2.4 + tubeSections[tubeSections.length - 1].topZMm) / 2;
  const lidClosureSeatDropMm = op.floors * 0.4 + 0.2;
  const centralRodNominalTipZMm = lidLockPinAxisZMm + op.hingePinDiameterMm / 2 + 2;
  const centralRodHoleZMm = lidLockPinAxisZMm - 0.7 * op.hingePinDiameterMm / 2;
  const centralRodTipZMm = centralRodNominalTipZMm - lidClosureSeatDropMm;
  const lidClosureCapSlotTopZMm = centralRodNominalTipZMm + 0.3;
  const lidClosureCapTopZMm = lidClosureCapSlotTopZMm + 1.2;
  const maxTubeTopZMm = Math.max(baseHousingTopZMm, op.includeLid ? lidRoofTopZMm : 0, ...tubeSections.map((section) => section.topZMm));
  const totalHeightMm = maxTubeTopZMm - baseOriginZMm;
  const maxTelescopicTravelMm = op.firstFloorTravelMm + Math.max(0, op.floors - 1) * op.tubeTravelMm;
  const maxDeployedHeightMm = totalHeightMm + maxTelescopicTravelMm;
  const floorRadialStep = op.tubeClearanceMm;
  const petalBaseRadius = Math.max(baseOuterRadius + 5, radius - Math.max(1.5, op.wallMm));
  const compartmentOuterRadius = petalBaseRadius;
  const openingRad = op.openingAngleDeg * Math.PI / 180 * (op.openingProgress / 100);
  const maxOuterRadius = compartmentOuterRadius * Math.cos(openingRad) + op.floorHeightMm * Math.sin(openingRad) + 2.75;
  return Object.freeze({
    radiusMm: radius,
    floorPitchMm: floorPitch,
    openRiseMm: openRise,
    baseOuterRadiusMm: baseOuterRadius,
    baseInnerRadiusMm: baseInnerRadius,
    baseStorageInnerRadiusMm: baseStorageInnerRadius,
    baseStorageOuterRadiusMm: baseStorageOuterRadius,
    tubeInnerRadiusMm: tubeInnerRadius,
    tubeOuterRadiusMm: tubeOuterRadius,
    tubeSections,
    totalHeightMm,
    baseOriginZMm, baseHousingTopZMm, baseToDrawerSeatGapMm, lidSeatZMm, floorBaseZsMm, maxTelescopicTravelMm, maxDeployedHeightMm,
    estimatedOuterDiameterMm: 2 * maxOuterRadius,
    petalBaseRadiusMm: petalBaseRadius,
    compartmentOuterRadiusMm: compartmentOuterRadius,
    floorRadialStepMm: floorRadialStep,
    tubeGuideRadialHeightMm: 0,
    tubeStageRadialPitchMm: op.tubeWallMm + op.tubeClearanceMm,
    lidRoofTopZMm, lidLockPinAxisZMm, lidTubePinAxisZMm, lidClosureSeatDropMm, centralRodNominalTipZMm, centralRodHoleZMm, centralRodTipZMm, lidClosureCapSlotTopZMm, lidClosureCapTopZMm,
    petalAngleStepDeg: 360 / op.petalCount,
    petalCoverageDeg: 360 / op.petalCount * 0.92,
  });
}

export function applyFoldablePreset(input = {}, { size, preset } = {}) {
  const base = normaliseFoldableOptions(input);
  const nextSize = FOLDABLE_PRESETS.sizes[size] ? size : (size === 'custom' ? 'custom' : base.size);
  const nextPreset = FOLDABLE_PRESETS.materials[preset] ? preset : base.preset;
  return normaliseFoldableOptions({
    ...base,
    ...(FOLDABLE_PRESETS.sizes[nextSize] || {}),
    ...(FOLDABLE_PRESETS.materials[nextPreset] || {}),
    size: nextSize,
    preset: nextPreset,
    autoTubeSizing: nextSize !== 'custom',
  });
}

export function serialiseFoldableProject(input = {}) {
  const validation = validateFoldableOptions(input);
  if (!validation.valid) throw new RangeError(validation.errors.map((item) => item.message).join(' '));
  return {
    schema: FOLDABLE_PROJECT_SCHEMA,
    schemaVersion: FOLDABLE_PROJECT_SCHEMA_VERSION,
    engine: 'MoldLab Core',
    options: validation.options,
    derived: ['compacto', 'antena'].includes(validation.options.model)
      ? resolveFoldableArchitectureDimensions(validation.options.model, validation.options)
      : resolveFoldableDimensions(validation.options),
  };
}

export function parseFoldableProject(value) {
  const source = typeof value === 'string' ? JSON.parse(value) : value;
  if (!source || source.schema !== FOLDABLE_PROJECT_SCHEMA || Number(source.schemaVersion) !== FOLDABLE_PROJECT_SCHEMA_VERSION) {
    throw new TypeError('El archivo no es un proyecto plegable compatible de MoldLab.');
  }
  return validateFoldableOptions(source.options);
}

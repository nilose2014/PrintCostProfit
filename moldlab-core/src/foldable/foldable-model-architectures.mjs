import { resolveFoldableBayonetStopDesign } from './foldable-bayonet-stops.mjs';

/**
 * Dimensional solver for MoldLab's telescopic tower families.
 * It builds a staged radial fit model from manufacturing clearances, wall stock,
 * support-seat geometry and locking-pin travel. It has no runtime or source-code
 * dependency on another product.
 */
const finite = (value, fallback) => Number.isFinite(Number(value)) ? Number(value) : fallback;
const positive = (value, fallback) => Math.max(0.01, finite(value, fallback));
const wholeInRange = (value, fallback, min = 1, max = 6) =>
  Math.max(min, Math.min(max, Math.round(finite(value, fallback))));
const radiansToDegrees = (value) => value * 180 / Math.PI;
const safeHalfAngle = (chordHalfWidth, radius) => {
  if (!(radius > chordHalfWidth && chordHalfWidth > 0)) {
    throw new RangeError('La holgura tangencial no cabe en el radio de guiado.');
  }
  return radiansToDegrees(Math.asin(chordHalfWidth / radius));
};

export const FOLDABLE_NATIVE_ARCHITECTURES = Object.freeze({
  apilado: Object.freeze({ id: 'apilado', label: 'Apilado', radialNesting: 'tiered' }),
  compacto: Object.freeze({ id: 'compacto', label: 'Compacto', radialNesting: 'outward' }),
  antena: Object.freeze({ id: 'antena', label: 'Antena', radialNesting: 'inward' }),
});

function readTowerSettings(input = {}) {
  const floorCount = wholeInRange(input.floors, 3);
  const wallMm = positive(input.tubeWallMm ?? input.wallMm, 2);
  const radialClearanceMm = positive(input.radialClearanceMm ?? input.tubeClearanceMm, 0.3);
  const isAntenna = input.model === 'antena';
  // In Antena the user-facing diameter is the outside diameter of the narrowest
  // telescoping sleeve. The fixed outer tube grows by one wall + radial clearance
  // for every nested stage. Compacto keeps the fixed-tube datum as its input.
  const smallestTubeOutsideDiameterMm = positive(
    input.antennaSmallestTubeDiameterMm ?? (isAntenna ? input.tubeInnerDiameterMm : undefined), 14,
  );
  const fixedTubeOutsideDiameterMm = isAntenna
    ? smallestTubeOutsideDiameterMm + 2 * floorCount * (wallMm + radialClearanceMm)
    : positive(input.fixedTubeOutsideDiameterMm ?? input.tubeOuterDiameterMm ?? input.tubeInnerDiameterMm, 14);
  const liftMm = positive(input.liftMm ?? input.tubeTravelMm, 12);
  const supportRiseMm = positive(input.supportRiseMm ?? input.upperTubeRiseMm, 8);
  const fixedBodyHeightMm = positive(input.fixedBodyHeightMm ?? input.fixedTubeHeightMm, 70);
  const pinDiameterMm = positive(input.pinDiameterMm ?? input.tubeLockPinDiameterMm, 4);
  const pinEdgeOffsetMm = positive(input.pinEdgeOffsetMm ?? input.pinEdgeMarginMm, 4);
  const tangentialClearanceMm = positive(input.tangentialClearanceMm ?? input.slotClearanceMm, 0.6);
  const seatClearanceMm = Math.max(0, finite(input.seatClearanceMm ?? input.tubeSeatDropExtraMm, 1.2));
  const requestedGrooveDepthMm = positive(input.grooveDepthMm ?? input.channelDepthMm, 1.2);
  const lockRotationDeg = positive(input.lockRotationDeg ?? input.tubeLockRotationDeg, isAntenna ? 45 : 45);
  const bayonetStopDesign = resolveFoldableBayonetStopDesign({
    wallMm, requestedGrooveDepthMm, pinDiameterMm, lockRotationDeg,
    radialClearanceMm: tangentialClearanceMm,
    seatDropMm: 2 * tangentialClearanceMm + seatClearanceMm,
    direction: isAntenna ? 'inward' : 'outward',
  });
  const grooveDepthMm = bayonetStopDesign.effectiveGrooveDepthMm;
  const knobDiameterMm = positive(input.knobDiameterMm, 34);
  const knobThicknessMm = positive(input.knobThicknessMm, 5);
  const knobStemMm = positive(input.knobStemMm, 10);
  const baseSideMm = positive(input.baseSideMm, 46);
  const baseThicknessMm = positive(input.baseThicknessMm, 3);
  const pinBoreDiameterMm = positive(input.pinBoreDiameterMm ?? input.holeDiameterMm, 4.2);
  const topProjectionMm = Math.max(0, finite(input.topProjectionMm ?? input.topRodOverhangMm, 7));
  const fixedTubeFloorMm = Math.max(0, finite(input.fixedTubeFloorMm, 0.6));

  if (wallMm * 2 + radialClearanceMm >= fixedTubeOutsideDiameterMm) {
    throw new RangeError('El espesor y la holgura dejan sin pared útil al tubo fijo.');
  }
  if (pinDiameterMm + 2 * tangentialClearanceMm >= Math.PI * Math.min(fixedTubeOutsideDiameterMm, smallestTubeOutsideDiameterMm)) {
    throw new RangeError('El pasador y su holgura superan el espacio de guiado disponible.');
  }
  if (grooveDepthMm >= wallMm) {
    throw new RangeError('La profundidad de la ranura debe ser inferior al espesor del tubo.');
  }
  if (isAntenna && fixedTubeOutsideDiameterMm > baseSideMm * 0.92) {
    throw new RangeError('El tubo fijo de Antena no deja margen suficiente dentro de la base.');
  }

  return Object.freeze({
    floors: floorCount,
    tubeOuterDiameterMm: fixedTubeOutsideDiameterMm,
    smallestTubeOuterDiameterMm: smallestTubeOutsideDiameterMm,
    wallMm,
    tubeClearanceMm: radialClearanceMm,
    tubeTravelMm: liftMm,
    hexHeightMm: supportRiseMm,
    topOverhangMm: topProjectionMm,
    fixedTubeHeightMm: fixedBodyHeightMm,
    pinDiameterMm,
    pinEdgeMarginMm: pinEdgeOffsetMm,
    slotClearanceMm: tangentialClearanceMm,
    seatDropExtraMm: seatClearanceMm,
    channelDepthMm: grooveDepthMm,
    requestedChannelDepthMm: requestedGrooveDepthMm,
    bayonetStopDesign,
    lockRotationDeg,
    knobDiameterMm,
    knobThicknessMm,
    knobStemMm,
    baseSideMm,
    baseThicknessMm,
    holeDiameterMm: pinBoreDiameterMm,
    fixedTubeClosedFloorMm: fixedTubeFloorMm,
  });
}

function makeJoint({ index, fixedStage, movingStage, settings, direction }) {
  const liftStartZMm = direction === 'outward'
    ? movingStage.baseZMm - fixedStage.baseZMm + settings.pinEdgeMarginMm
    : fixedStage.lengthMm - settings.pinEdgeMarginMm;
  const liftEndZMm = direction === 'outward'
    ? liftStartZMm + settings.tubeTravelMm
    : liftStartZMm - settings.tubeTravelMm;
  const engagementRadiusMm = direction === 'outward'
    ? fixedStage.outerRadiusMm
    : movingStage.outerRadiusMm;
  const halfPinEnvelopeMm = settings.pinDiameterMm / 2 + settings.slotClearanceMm;
  const seatDropMm = 2 * settings.slotClearanceMm + settings.seatDropExtraMm;
  const radialFitMm = Math.min(0.2, settings.slotClearanceMm / 4);

  return Object.freeze({
    jointIndex: index,
    fixedStageIndex: fixedStage.index,
    movingStageIndex: movingStage.index,
    direction,
    liftStartZMm,
    liftEndZMm,
    travelMm: Math.abs(liftEndZMm - liftStartZMm),
    grooveHalfAngleDeg: safeHalfAngle(halfPinEnvelopeMm, engagementRadiusMm),
    radialPlayAngleDeg: safeHalfAngle(settings.slotClearanceMm, engagementRadiusMm),
    engagementRadiusMm,
    pinTipRadiusMm: engagementRadiusMm - settings.channelDepthMm + radialFitMm,
    grooveDepthMm: settings.channelDepthMm,
    slotStartZMm: direction === 'inward'
      ? liftEndZMm - settings.pinDiameterMm / 2
      : liftStartZMm - settings.pinDiameterMm / 2 - settings.slotClearanceMm,
    slotTopZMm: direction === 'inward'
      ? liftStartZMm + settings.pinDiameterMm / 2 + settings.slotClearanceMm
      : liftEndZMm + settings.pinDiameterMm / 2,
    slotReturnStartZMm: direction === 'inward'
      ? liftEndZMm - settings.pinDiameterMm / 2
      : liftEndZMm - settings.pinDiameterMm / 2 - 2 * settings.slotClearanceMm,
    seatDropMm,
    rotationDeg: settings.lockRotationDeg,
    bayonetStopDesign: Object.freeze({ ...settings.bayonetStopDesign, jointIndex: index }),
    pinAxisZMm: direction === 'outward'
      ? movingStage.baseZMm + settings.pinEdgeMarginMm
      : fixedStage.lengthMm - settings.pinEdgeMarginMm,
    pinBoreDiameterMm: settings.holeDiameterMm,
  });
}

function resolveOutwardTower(settings) {
  const anchorOuterRadiusMm = settings.tubeOuterDiameterMm / 2;
  const anchorInnerRadiusMm = anchorOuterRadiusMm - settings.wallMm;
  const radialPitchMm = settings.wallMm + settings.tubeClearanceMm;
  // Each sleeve is located from the fixed datum, not from a previously-created
  // sleeve. This makes the complete tolerance stack explicit and reproducible.
  const radialSections = Array.from({ length: settings.floors + 1 }, (_, index) => {
    const innerRadiusMm = anchorInnerRadiusMm + index * radialPitchMm;
    return Object.freeze({
      index,
      innerRadiusMm,
      outerRadiusMm: innerRadiusMm + settings.wallMm,
    });
  });

  const stages = radialSections.map((section) => {
    const isFixed = section.index === 0;
    const baseZMm = isFixed ? 0 : (section.index - 1) * settings.hexHeightMm;
    const topZMm = settings.fixedTubeHeightMm
      + (section.index === settings.floors ? settings.topOverhangMm : 0);
    const nextOuterRadiusMm = section.index < settings.floors
      ? anchorInnerRadiusMm + (section.index + 1) * radialPitchMm + settings.wallMm
      : section.outerRadiusMm + radialPitchMm;
    const supportAcrossFlatsMm = isFixed ? null : nextOuterRadiusMm * 2;

    return Object.freeze({
      ...section,
      role: isFixed ? 'fixed' : 'moving',
      baseZMm,
      topZMm,
      lengthMm: topZMm - baseZMm,
      hexFootHeightMm: isFixed ? 0 : settings.hexHeightMm,
      hexFootAcrossFlatsMm: supportAcrossFlatsMm,
      hexFootApothemMm: supportAcrossFlatsMm == null ? null : supportAcrossFlatsMm / 2,
      radialNesting: isFixed ? 'anchor' : 'outside-previous',
      channelForNextStage: section.index < settings.floors,
    });
  });

  const joints = stages.slice(1).map((movingStage, index) => makeJoint({
    index: index + 1,
    fixedStage: stages[index],
    movingStage,
    settings,
    direction: 'outward',
  }));

  return Object.freeze({
    model: 'compacto',
    designFamily: 'telescopic-outward',
    floors: settings.floors,
    options: settings,
    bayonetStopDesign: settings.bayonetStopDesign,
    tubeStages: Object.freeze(stages),
    joints: Object.freeze(joints),
    support: 'nested-hex-seat',
    tubeOrder: 'fixed-to-larger-radius',
    includesStopRings: false,
    includesLid: false,
    knobRequired: true,
    totalClosedHeightMm: Math.max(...stages.map((stage) => stage.topZMm)) + settings.knobThicknessMm,
    totalAvailableTravelMm: settings.floors * settings.tubeTravelMm,
  });
}

function resolveInwardTower(settings) {
  // The widest sleeve is the fixed datum. Every inner sleeve is solved directly
  // from that datum by subtracting one wall-and-fit band per nesting level.
  const anchorOuterRadiusMm = settings.tubeOuterDiameterMm / 2;
  const radialPitchMm = settings.wallMm + settings.tubeClearanceMm;
  const radialSections = Array.from({ length: settings.floors + 1 }, (_, index) => {
    const outerRadiusMm = anchorOuterRadiusMm - index * radialPitchMm;
    const innerRadiusMm = outerRadiusMm - settings.wallMm;
    if (index > 0 && !(innerRadiusMm > 1.5)) {
      throw new RangeError(`El tubo telescópico Antena ${index} queda demasiado estrecho para un vástago resistente.`);
    }
    return Object.freeze({ index, innerRadiusMm, outerRadiusMm });
  });

  const stages = radialSections.map((section) => {
    const isFixed = section.index === 0;
    const lengthMm = settings.fixedTubeHeightMm + section.index * settings.hexHeightMm;
    const headAcrossFlatsMm = isFixed
      ? null
      : 2 * (anchorOuterRadiusMm - (section.index - 1) * radialPitchMm);
    return Object.freeze({
      ...section,
      role: isFixed ? 'fixed' : 'moving',
      baseZMm: 0,
      topZMm: lengthMm,
      lengthMm,
      hexHeadHeightMm: isFixed ? 0 : settings.hexHeightMm,
      hexHeadAcrossFlatsMm: headAcrossFlatsMm,
      hexHeadApothemMm: headAcrossFlatsMm == null ? null : headAcrossFlatsMm / 2,
      radialNesting: isFixed ? 'anchor' : 'inside-previous',
      channelForNextStage: section.index < settings.floors,
      printOrientation: 'inverted-on-hex-head',
    });
  });

  const joints = stages.slice(1).map((movingStage, index) => makeJoint({
    index: index + 1,
    fixedStage: stages[index],
    movingStage,
    settings,
    direction: 'inward',
  }));

  return Object.freeze({
    model: 'antena',
    designFamily: 'telescopic-inward',
    floors: settings.floors,
    options: settings,
    bayonetStopDesign: settings.bayonetStopDesign,
    tubeStages: Object.freeze(stages),
    joints: Object.freeze(joints),
    support: 'upper-hex-stop',
    tubeOrder: 'fixed-outer-to-nested-inner',
    includesStopRings: false,
    includesLid: false,
    knobRequired: true,
    totalClosedHeightMm: Math.max(...stages.map((stage) => stage.topZMm)) + settings.knobThicknessMm,
    totalAvailableTravelMm: settings.floors * settings.tubeTravelMm,
  });
}

export function resolveFoldableArchitectureDimensions(model, input = {}) {
  const settings = readTowerSettings({ ...input, model });
  if (model === 'compacto' || model === 'compact') return resolveOutwardTower(settings);
  if (model === 'antena') return resolveInwardTower(settings);
  throw new RangeError(`La arquitectura telescópica "${model}" no está implementada en MoldLab.`);
}

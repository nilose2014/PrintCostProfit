/**
 * Pure kinematic model for MoldLab foldable assemblies.
 * Preview-only transforms are applied around explicit hinge pivots; printable
 * source meshes remain in their neutral manufacturing pose.
 */
import { resolveSafeFoldableDrawerAngles } from './foldable-clearance.mjs';
import { resolveFoldableBayonetStopDesign } from './foldable-bayonet-stops.mjs';

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

/**
 * Resolve a serial telescope by absolute stage coordinates.
 * Stage priority is highest-to-lowest. Each stage receives the overlap of the
 * requested global stroke interval with its own interval in the cumulative
 * extension axis. No mutable "remaining travel" state is carried between stages.
 */
function solveSerialStageStroke(stageCount, requestedStrokeMm, travelForStage) {
  const solved = new Map();
  let intervalStartMm = 0;
  for (let stage = stageCount; stage >= 1; stage -= 1) {
    const capacityMm = Math.max(0, Number(travelForStage(stage)) || 0);
    const intervalEndMm = intervalStartMm + capacityMm;
    const movedMm = clamp(requestedStrokeMm - intervalStartMm, 0, capacityMm);
    solved.set(stage, Object.freeze({
      movedMm,
      ratio: capacityMm > 1e-9 ? movedMm / capacityMm : 1,
      extended: movedMm >= capacityMm - 1e-9,
      intervalStartMm,
      intervalEndMm,
    }));
    intervalStartMm = intervalEndMm;
  }
  return solved;
}

/**
 * Maps the global twist command to the first fully extended joints in the same
 * priority order as the telescope. A joint cannot consume angle until its
 * complete axial interval has been traversed.
 */
function solveSequentialLockRotation(stageCount, requestedRotationDeg, rotationPerStageDeg, strokeSolution) {
  const solved = new Map();
  let eligibleJointIndex = 0;
  for (let stage = stageCount; stage >= 1; stage -= 1) {
    const stageState = strokeSolution.get(stage);
    if (!stageState?.extended) {
      solved.set(stage, 0);
      continue;
    }
    const intervalStartDeg = eligibleJointIndex * rotationPerStageDeg;
    solved.set(stage, clamp(requestedRotationDeg - intervalStartDeg, 0, rotationPerStageDeg));
    eligibleJointIndex += 1;
  }
  return solved;
}

function resolveKinematicBayonetStopDesign(assembly, sourceJoint, seatDropMm) {
  if (sourceJoint?.bayonetStopDesign) return sourceJoint.bayonetStopDesign;
  const options = assembly.options;
  return resolveFoldableBayonetStopDesign({
    wallMm: options.tubeWallMm ?? options.wallMm,
    requestedGrooveDepthMm: options.channelDepthMm ?? 1.2,
    pinDiameterMm: options.tubeLockPinDiameterMm ?? options.pinDiameterMm ?? 4,
    lockRotationDeg: options.tubeLockRotationDeg ?? options.lockRotationDeg ?? 45,
    radialClearanceMm: options.slotClearanceMm ?? options.tubeClearanceMm ?? 0.6,
    seatDropMm,
    direction: assembly.model === 'antena' ? 'inward' : 'outward',
  });
}

function createJointMechanicalStops(assembly, sourceJoint, availableTravelMm, seatDropMm) {
  const stop = resolveKinematicBayonetStopDesign(assembly, sourceJoint, seatDropMm);
  return Object.freeze({
    liftMinMm: 0,
    liftMaxMm: Math.max(0, availableTravelMm),
    entryAngleDeg: stop.entryStopAngleDeg,
    lockingAngleDeg: stop.lockingStopAngleDeg,
    maximumRotationDeg: stop.angularTravelDeg,
    seatDropMm: Math.max(0, seatDropMm),
    stopBackingWallMm: stop.stopBackingWallMm,
    minimumBackingWallMm: stop.minimumBackingWallMm,
    nominalStopBearingAreaMm2: stop.nominalStopBearingAreaMm2,
    entryStop: 'closed-end-wall',
    lockingStop: 'reinforced-closed-end-wall',
    reverseRotationRequiresSeatClearance: true,
    retractionRequiresUnlockedTrack: true,
    strengthCertification: false,
  });
}

function createTelescopicTowerKinematicPose(assembly, normalisedTelescopicProgress, mechanismState) {
  const { options, dimensions } = assembly;
  const floorCount = Math.max(1, Number(dimensions.floors) || Number(options.floors) || 1);
  const joints = Array.isArray(dimensions.joints) ? dimensions.joints : [];
  const stageTravel = (stage) => {
    const joint = joints[stage - 1];
    const fromContract = Number(joint?.liftEndZMm) - Number(joint?.liftStartZMm);
    return Number.isFinite(fromContract) && Math.abs(fromContract) > 0
      ? Math.abs(fromContract) : Math.max(0, Number(options.travelMm ?? options.tubeTravelMm) || 0);
  };
  const lockPerStage = Math.max(0, Number(options.lockRotationDeg ?? options.tubeLockRotationDeg) || 0);
  const totalTravel = Array.from({ length: floorCount }, (_, index) => stageTravel(index + 1)).reduce((sum, value) => sum + value, 0);
  const totalLockRotation = floorCount * lockPerStage;
  const requestedLiftMm = clamp(Number(mechanismState?.s ?? (totalTravel * normalisedTelescopicProgress / 100)), 0, totalTravel);
  const requestedLockDeg = clamp(Number(mechanismState?.G ?? (totalLockRotation * Number(options.tubeLockProgress || 0) / 100)), 0, totalLockRotation);
  const seated = mechanismState?.asentado === true || (mechanismState?.asentado === undefined && options.tubeSeatEngaged === true);
  // While a pin is still inside its retaining seat, the bayonet cannot turn
  // backwards and the tower cannot retract. The pin must first rise through
  // the complete seat drop; only then may the L-track rotate in reverse.
  const seatReleaseProgress = clamp(Number(mechanismState?.liberarAsiento ?? (seated ? options.tubeSeatReleaseProgress ?? 0 : 100)), 0, 100);
  const seatReleaseRatio = seatReleaseProgress / 100;
  const seatBlocksUnlock = seated && seatReleaseProgress < 100 - 1e-9;
  const liftMm = seated ? totalTravel : requestedLiftMm;
  const effectiveLockRequestDeg = seatBlocksUnlock ? totalLockRotation : requestedLockDeg;

  // The compact tower deploys from the highest sleeve down. A sleeve can
  // rotate only after its full lift, then settles into its retaining seat.
  const strokeSolution = solveSerialStageStroke(floorCount, liftMm, stageTravel);
  const rotationSolution = solveSequentialLockRotation(floorCount, effectiveLockRequestDeg, lockPerStage, strokeSolution);
  const stageTravels = new Map();
  const stageRotations = new Map(rotationSolution);
  const stageDrops = new Map();
  for (let stage = 1; stage <= floorCount; stage += 1) {
    const stageState = strokeSolution.get(stage);
    const moved = stageState?.movedMm ?? 0;
    stageTravels.set(stage, moved);
    const rotation = stageRotations.get(stage) ?? 0;
    const locked = lockPerStage <= 1e-9 || rotation >= lockPerStage - 1e-9;
    const sourceJoint = joints[stage - 1];
    const fullSeatDropMm = Math.max(0, Number(sourceJoint?.seatDropMm) || 0);
    stageDrops.set(stage, seated && stageState?.extended && locked ? fullSeatDropMm * (1 - seatReleaseRatio) : 0);
  }

  const floorKinematics = new Map();
  for (let floor = 1; floor <= floorCount; floor += 1) {
    let translationMm = 0;
    let cumulativeLockDeg = 0;
    for (let stage = 1; stage <= floor; stage += 1) {
      translationMm += (stageTravels.get(stage) || 0) - (stageDrops.get(stage) || 0);
      cumulativeLockDeg += stageRotations.get(stage) || 0;
    }
    floorKinematics.set(floor, {
      translationMm,
      twistRad: -cumulativeLockDeg * Math.PI / 180,
    });
  }

  const transforms = Object.create(null);
  const jointStates = [];
  for (const part of assembly.parts) {
    const metadata = part.metadata || {};
    const fixedStage = metadata.fixedStage === true || part.group === 'base' || part.group === 'mechanism';
    if (fixedStage) continue;
    const floor = Math.max(1, Math.min(floorCount, Number(metadata.floor) || 1));
    const stage = floorKinematics.get(floor) || { translationMm: 0, twistRad: 0 };
    if (Math.abs(stage.translationMm) > 1e-9 || Math.abs(stage.twistRad) > 1e-9) {
      transforms[part.id] = {
        pivot: [0, 0, 0], axis: [0, 0, 1], angle: 0,
        twist: stage.twistRad,
        translation: [0, 0, stage.translationMm],
      };
    }
  }
  for (let stage = floorCount; stage >= 1; stage -= 1) {
    const available = stageTravel(stage);
    const moved = stageTravels.get(stage) || 0;
    const rotation = stageRotations.get(stage) || 0;
    const drop = stageDrops.get(stage) || 0;
    const extended = moved >= available - 1e-9;
    const fullyLocked = lockPerStage <= 1e-9 || rotation >= lockPerStage - 1e-9;
    const fullSeatDropMm = Math.max(0, Number(joints[stage - 1]?.seatDropMm) || 0);
    const phase = !extended
      ? (moved > 1e-9 ? 'lifting' : 'retracted')
      : seated && fullyLocked && seatReleaseProgress < 100 - 1e-9
        ? (seatReleaseProgress > 1e-9 ? 'releasing-seat' : 'seated')
        : seated && fullyLocked && seatReleaseProgress >= 100 - 1e-9
          ? 'seat-cleared'
          : fullyLocked ? 'locked' : rotation > 1e-9 ? 'rotating' : 'raised-unlocked';
    const sourceJoint = joints[stage - 1];
    const mechanicalStops = createJointMechanicalStops(assembly, sourceJoint, available, fullSeatDropMm);
    jointStates.push({
      partId: `${assembly.model}-tube-lock-${stage}`, type: 'bayonet-telescopic', architecture: assembly.model, floor: stage,
      travelMm: moved, availableTravelMm: available,
      lockRotationDeg: -rotation,
      mechanicalStops,
      liftHardStopReached: extended,
      angularHardStopReached: fullyLocked,
      reverseRotationBlockedBySeat: seatBlocksUnlock,
      stageProgress: available > 0 ? moved / available * 100 : 100,
      sequence: floorCount - stage + 1,
      phase,
      retainingSeatEngaged: drop > 1e-9,
      seatDropMm: drop,
      seatLiftMm: seated && extended && fullyLocked ? fullSeatDropMm * seatReleaseRatio : 0,
      seatReleaseProgress: seated ? seatReleaseProgress : 100,
      opposedPins: 2,
    });
  }

  return Object.freeze({
    schema: 'moldlab.foldable-pose', schemaVersion: 6, architecture: assembly.model,
    progress: 0, telescopicProgress: totalTravel > 0 ? liftMm / totalTravel * 100 : 0,
    requestedTelescopicProgress: normalisedTelescopicProgress,
    direction: liftMm <= 1e-9 ? 'tower-lowered' : liftMm >= totalTravel - 1e-9 ? 'tower-raised' : 'tower-transition',
    safeDrawerAnglesDeg: Object.freeze([null]),
    mechanism: Object.freeze({ liftMm, totalTravelMm: totalTravel, lockRotationDeg: effectiveLockRequestDeg, requestedLockRotationDeg: requestedLockDeg, totalLockRotationDeg: totalLockRotation, seated, seatReleaseProgress, seatLiftMm: Array.from({ length: floorCount }, (_, index) => {
      const stage = index + 1;
      const extended = (stageTravels.get(stage) || 0) >= stageTravel(stage) - 1e-9;
      const fullyLocked = lockPerStage <= 1e-9 || (stageRotations.get(stage) || 0) >= lockPerStage - 1e-9;
      return seated && extended && fullyLocked ? Math.max(0, Number(joints[index]?.seatDropMm) || 0) * seatReleaseRatio : 0;
    }).reduce((sum, value) => sum + value, 0) }),
    transforms, joints: jointStates,
    stageSequence: Array.from({ length: floorCount }, (_, index) => floorCount - index),
    stageProgress: Object.fromEntries(Array.from(stageTravels, ([stage, moved]) => [stage, stageTravel(stage) > 0 ? moved / stageTravel(stage) * 100 : 100])),
    stageTravelPerFloorMm: floorCount > 1 ? stageTravel(2) : 0,
    firstFloorTravelMm: stageTravel(1),
    totalStageExtensionMm: floorKinematics.get(floorCount)?.translationMm || 0,
    telescopicLockRotationDeg: -Math.max(0, ...stageRotations.values()),
    totalAvailableTravelMm: totalTravel,
    collapsedHeightMm: dimensions.totalClosedHeightMm,
    deployedHeightMm: dimensions.totalClosedHeightMm + totalTravel,
  });
}

export function createFoldableKinematicPose(
  assembly,
  progress = assembly?.options?.openingProgress ?? 0,
  telescopicProgress = assembly?.options?.telescopicProgress ?? 0,
  handleProgress = assembly?.options?.handleProgress ?? 0,
  mechanismState = null,
) {
  if (!Array.isArray(assembly?.parts) || !assembly?.options || !assembly?.dimensions) {
    throw new TypeError('Se necesita un conjunto plegable MoldLab generado.');
  }
  const value = Number(progress);
  if (!Number.isFinite(value)) throw new TypeError('El progreso de plegado debe ser numérico.');
  const normalisedProgress = clamp(value, 0, 100);
  const telescopeValue = Number(telescopicProgress);
  if (!Number.isFinite(telescopeValue)) throw new TypeError('La extensión telescópica debe ser numérica.');
  const normalisedTelescopicProgress = clamp(telescopeValue, 0, 100);
  const handleValue = Number(handleProgress);
  if (!Number.isFinite(handleValue)) throw new TypeError('La apertura del asa debe ser numérica.');
  const normalisedHandleProgress = clamp(handleValue, 0, 100);
  const drawerRatio = normalisedProgress / 100;
  const handleRatio = normalisedHandleProgress / 100;
  const { options, dimensions } = assembly;
  if (assembly.model === 'acordeon') {
    const transforms = Object.create(null);
    const joints = [];
    const trayCount = Math.max(1, Number(dimensions.trayCount) || Number(options.accordionTrayCount) || 1);
    const requestedHandleFoldDeg = clamp(Number(mechanismState?.G ?? (90 * Number(options.accordionHandleProgress ?? options.accordionLockProgress ?? 0) / 100)), 0, 90);
    const handleFoldInterlocked = normalisedProgress > 0.1 && requestedHandleFoldDeg > 0.1;
    const handleFoldDeg = handleFoldInterlocked ? 0 : requestedHandleFoldDeg;
    // Trays open in a controlled cascade from the lowest level upwards. When
    // closing, the same mapping naturally folds them in reverse order.
    const stagger = Math.min(0.18, 0.42 / Math.max(1, trayCount - 1));
    const activeSpan = Math.max(0.25, 1 - stagger * (trayCount - 1));
    const trayProgressByIndex = Object.create(null);
    for (const part of assembly.parts) {
      const meta = part.metadata || {};
      if (meta.motionType === 'accordion-tray') {
        const index = Math.max(0, Math.min(trayCount - 1, Number(meta.trayIndex) || 0));
        const localLinear = clamp((drawerRatio - index * stagger) / activeSpan, 0, 1);
        const localProgress = localLinear * localLinear * (3 - 2 * localLinear);
        const angleDeg = Number(meta.openingAngleDeg || 0) * localProgress;
        trayProgressByIndex[index + 1] = localProgress * 100;
        transforms[part.id] = {
          pivot: meta.hingePivot.slice(0, 3), axis: meta.hingeAxis.slice(0, 3),
          angle: angleDeg * Math.PI / 180, translation: [0, 0, 0], twist: 0,
        };
        // Child solids (removable dividers and front labels) share the tray
        // transform but do not create duplicate mechanical joints in the UI.
        if (part.group === 'accordion-tray') {
          joints.push({
            partId: part.id, type: 'side-hinge-revolute', trayIndex: index, side: meta.hingeSide,
            angleDeg, progress: localProgress * 100, hardStopStartDeg: 0,
            hardStopEndDeg: Number(meta.openingAngleDeg || 0), captiveFollower: Boolean(meta.stopTrack?.followerDiameterMm),
            followerCount: Number(meta.stopTrack?.followerCount) || 0, followerRadiiMm: meta.stopTrack?.followers?.map((follower) => follower.radiusMm) || [],
          });
        }
      } else if (meta.motionType === 'accordion-handle') {
        const angleDeg = Number(meta.foldAngleDeg || 90) * handleFoldDeg / 90;
        transforms[part.id] = {
          pivot: meta.hingePivot.slice(0, 3), axis: meta.hingeAxis.slice(0, 3),
          angle: angleDeg * Math.PI / 180, translation: [0, 0, 0], twist: 0,
        };
        joints.push({ partId: part.id, type: 'folding-carry-handle', angleDeg, folded: handleFoldDeg >= 89.9 });
      }
    }
    return Object.freeze({
      schema: 'moldlab.foldable-pose', schemaVersion: 8, architecture: 'acordeon',
      progress: normalisedProgress, openingProgress: normalisedProgress,
      telescopicProgress: 0, direction: normalisedProgress <= 1e-9 ? 'folded' : normalisedProgress >= 100 - 1e-9 ? 'deployed' : 'transitioning',
      mechanism: Object.freeze({ openingAngleProgress: normalisedProgress, handleFoldRotationDeg: handleFoldDeg,
        requestedHandleFoldRotationDeg: requestedHandleFoldDeg, handleFolded: handleFoldDeg >= 89.9,
        carryHandleFolded: handleFoldDeg >= 89.9, handleFoldInterlocked }),
      safeDrawerAnglesDeg: Object.freeze([]), transforms, joints: Object.freeze(joints),
      stageSequence: Array.from({ length: trayCount }, (_, index) => index + 1),
      stageProgress: trayProgressByIndex,
      collapsedHeightMm: dimensions.totalClosedHeightMm, deployedHeightMm: dimensions.totalHeightMm,
      totalAvailableTravelMm: 0,
    });
  }
  if (['compacto', 'antena'].includes(assembly.model) && Array.isArray(dimensions.tubeStages) && Array.isArray(dimensions.joints)) {
    return createTelescopicTowerKinematicPose(assembly, normalisedTelescopicProgress, mechanismState);
  }
  const floorCount = Math.max(1, Number(options.floors) || 1);
  const firstTravel = Math.max(0, Number(options.firstFloorTravelMm) || 0);
  const upperTravel = Math.max(0, Number(options.tubeTravelMm) || 0);
  const travelForStage = (stage) => stage === 1 ? firstTravel : upperTravel;
  const totalTravel = firstTravel + Math.max(0, floorCount - 1) * upperTravel;
  const lockRotation = Math.max(0, Number(options.tubeLockRotationDeg) || 0);
  const totalLockRotation = floorCount * lockRotation;
  const seatDropMm = Math.max(0, Number(options.tubeLockSeatDropMm ?? 2.4) || 0);

  // Telescopic motion is staged: lift first, rotate only a fully extended
  // bayonet joint, and apply the retaining-seat drop only after full locking.
  // With the explicit mechanism controls the removable E-cap is animated
  // independently before the tubes lift. The manual travel slider remains a
  // true 0..100% mapping of the 146 mm tube stroke.
  const requestedLiftMm = clamp(Number(mechanismState?.s ?? (totalTravel * normalisedTelescopicProgress / 100)), 0, totalTravel);
  const closureReleasePercent = clamp(Number(mechanismState?.cierre ?? (normalisedTelescopicProgress > 0 ? 100 : 0)), 0, 100);
  const requestedLockDeg = clamp(Number(mechanismState?.G ?? (totalLockRotation * Number(options.tubeLockProgress || 0) / 100)), 0, totalLockRotation);
  const seated = mechanismState?.asentado === undefined ? options.tubeSeatEngaged === true : mechanismState.asentado === true;
  const seatReleaseProgress = clamp(Number(mechanismState?.liberarAsiento ?? (seated ? options.tubeSeatReleaseProgress ?? 0 : 100)), 0, 100);
  const seatReleaseRatio = seatReleaseProgress / 100;
  const seatBlocksUnlock = seated && seatReleaseProgress < 100 - 1e-9;
  const liftMm = seated ? totalTravel : requestedLiftMm;
  const effectiveLockRequestDeg = seatBlocksUnlock ? totalLockRotation : requestedLockDeg;
  const stageProgress = new Map();
  const strokeSolution = solveSerialStageStroke(floorCount, liftMm, travelForStage);
  const rotationSolution = solveSequentialLockRotation(floorCount, effectiveLockRequestDeg, lockRotation, strokeSolution);
  const stageTravels = new Map();
  const stageRotations = new Map(rotationSolution);
  const stageDrops = new Map();
  for (let stage = 1; stage <= floorCount; stage += 1) {
    const stageState = strokeSolution.get(stage);
    stageTravels.set(stage, stageState?.movedMm ?? 0);
    stageProgress.set(stage, stageState?.ratio ?? 0);
    const rotation = stageRotations.get(stage) ?? 0;
    const fullyLocked = lockRotation <= 1e-9 || rotation >= lockRotation - 1e-9;
    stageDrops.set(stage, seated && stageState?.extended && fullyLocked ? seatDropMm * (1 - seatReleaseRatio) : 0);
  }

  const floorKinematics = new Map();
  for (let floor = 1; floor <= floorCount; floor += 1) {
    let translationMm = 0;
    let cumulativeLockDeg = 0;
    for (let stage = 1; stage <= floor; stage += 1) {
      translationMm += (stageTravels.get(stage) || 0) - (stageDrops.get(stage) || 0);
      cumulativeLockDeg += stageRotations.get(stage) || 0;
    }
    floorKinematics.set(floor, {
      translationMm,
      twistRad: cumulativeLockDeg > 1e-9 ? -cumulativeLockDeg * Math.PI / 180 : 0,
      localProgress: drawerRatio,
    });
  }

  const liftByFloor = [0, ...Array.from({ length: floorCount }, (_, index) => floorKinematics.get(index + 1)?.translationMm || 0)];
  const safeDrawerAnglesDeg = resolveSafeFoldableDrawerAngles(options, dimensions, liftByFloor);
  const transforms = Object.create(null);
  const jointStates = [];
  for (const part of assembly.parts) {
    const metadata = part.metadata || {};
    const floor = Math.max(1, Math.min(floorCount, Number(metadata.floor) || 1));
    const fixedStage = metadata.fixedStage === true || part.group === 'base' || part.group === 'mechanism' || part.group === 'base-storage';
    const stage = fixedStage ? { translationMm: 0, twistRad: 0, localProgress: 0 }
      : (floorKinematics.get(floor) || { translationMm: 0, twistRad: 0, localProgress: drawerRatio });
    const translation = [0, 0, stage.translationMm];
    let transform = { pivot: [0, 0, 0], axis: [0, 0, 1], angle: 0, twist: stage.twistRad, translation };

    if (part.id === 'lid-closure-cap' && metadata.motionType === 'removable-retainer') {
      // The removable side-latch cap clears the fixed rod before the top stage rises.
      const releaseRatio = closureReleasePercent / 100;
      const releaseMm = Math.max(0, Number(metadata.releaseTravelMm) || 0);
      transform = {
        pivot: [0, 0, 0], axis: [0, 0, 1], angle: 0,
        translation: [-releaseMm * releaseRatio, 0, 0], twist: 0,
      };
      jointStates.push({
        partId: part.id, type: 'removable-side-latch-cap', progress: releaseRatio * 100,
        releaseMm: releaseMm * releaseRatio, requiredBeforeLift: true,
      });
    } else if (part.group === 'petal' && metadata.motionType === 'revolute') {
      // A tier's drawers remain closed until that tier has actually left its
      // support. A small geometrically collision-free angle is not permission
      // to open a drawer while its own telescopic stage is still seated.
      const tierHasLifted = stage.translationMm > 1e-6;
      const requestedAngle = tierHasLifted
        ? clamp(Number(metadata.openingAngleDeg ?? options.openingAngleDeg), 0, 60) * drawerRatio
        : 0;
      const safeAngle = Number(safeDrawerAnglesDeg[floor] ?? 0);
      const angle = Math.min(requestedAngle, safeAngle);
      transform = {
        pivot: metadata.hingePivot.slice(0, 3),
        axis: metadata.hingeAxis.slice(0, 3),
        angle: angle * Math.PI / 180,
        translation,
        twist: stage.twistRad,
      };
      jointStates.push({ partId: part.id, type: 'revolute', floor, angleDeg: angle, pivot: transform.pivot, axis: transform.axis });
    } else if (part.group === 'hinge') {
      jointStates.push({ partId: part.id, type: 'fixed-axis', floor, angleDeg: 0, pivot: metadata.hingePivot || [0, 0, 0], axis: metadata.hingeAxis || [0, 0, 1] });
    } else if (part.id === 'handle' && metadata.motionType === 'hinged-handle') {
      const angleDeg = Number(metadata.foldAngleDeg ?? -90) * handleRatio;
      transform = {
        pivot: metadata.hingePivot.slice(0, 3),
        axis: metadata.hingeAxis.slice(0, 3),
        angle: angleDeg * Math.PI / 180,
        translation,
        twist: stage.twistRad,
      };
      jointStates.push({
        partId: part.id, type: 'revolute-handle', floor, angleDeg,
        progress: normalisedHandleProgress,
        pivot: transform.pivot, axis: transform.axis,
        stopsDeg: [0, Number(metadata.foldAngleDeg ?? -90)],
      });
    }

    if (!fixedStage && (Math.abs(stage.translationMm) > 1e-9 || Math.abs(transform.angle) > 1e-9 || Math.abs(stage.twistRad) > 1e-9)) {
      transforms[part.id] = transform;
    }
  }

  for (let stage = floorCount; stage >= 1; stage -= 1) {
    const stageLocal = stageProgress.get(stage) || 0;
    const travelMm = stageTravels.get(stage) || 0;
    const lockDeg = stageRotations.get(stage) || 0;
    const availableTravel = travelForStage(stage);
    const extended = travelMm >= availableTravel - 1e-9;
    const fullyLocked = lockRotation <= 1e-9 || lockDeg >= lockRotation - 1e-9;
    const actualSeatDrop = stageDrops.get(stage) || 0;
    const phase = !extended
      ? (travelMm > 1e-9 ? 'lifting' : 'retracted')
      : seated && fullyLocked && seatReleaseProgress < 100 - 1e-9
        ? (seatReleaseProgress > 1e-9 ? 'releasing-seat' : 'seated')
        : seated && fullyLocked && seatReleaseProgress >= 100 - 1e-9
          ? 'seat-cleared'
          : fullyLocked ? 'locked' : lockDeg > 1e-9 ? 'rotating' : 'raised-unlocked';
    const sourceJoint = dimensions.joints?.[stage - 1] ?? null;
    const mechanicalStops = createJointMechanicalStops(assembly, sourceJoint, availableTravel, seatDropMm);
    jointStates.push({
      partId: `tube-lock-${stage}`, type: 'bayonet-telescopic', floor: stage,
      travelMm, availableTravelMm: availableTravel,
      lockRotationDeg: lockDeg > 1e-9 ? -lockDeg : 0,
      mechanicalStops,
      liftHardStopReached: extended,
      angularHardStopReached: fullyLocked,
      reverseRotationBlockedBySeat: seatBlocksUnlock,
      stageProgress: stageLocal * 100,
      sequence: floorCount - stage + 1,
      phase,
      retainingSeatEngaged: actualSeatDrop > 1e-9,
      seatDropMm: actualSeatDrop,
      seatLiftMm: seated && extended && fullyLocked ? seatDropMm * seatReleaseRatio : 0,
      seatReleaseProgress: seated ? seatReleaseProgress : 100,
      opposedPins: 2,
    });
  }
  const maxAngleDeg = Math.max(0, ...jointStates.filter((joint) => joint.type === 'revolute').map((joint) => joint.angleDeg));
  const topStage = floorKinematics.get(floorCount) || { translationMm: 0 };
  return Object.freeze({
    schema: 'moldlab.foldable-pose',
    schemaVersion: 4,
    progress: normalisedProgress,
    telescopicProgress: totalTravel > 0 ? liftMm / totalTravel * 100 : 0,
    handleProgress: normalisedHandleProgress,
    handleAngleDeg: -90 * handleRatio,
    closureReleased: closureReleasePercent >= 100,
    closureReleaseProgress: closureReleasePercent,
    requestedTelescopicProgress: normalisedTelescopicProgress,
    direction: normalisedProgress === 0 ? 'drawers-closed' : normalisedProgress === 100 ? 'drawers-open' : 'drawer-transition',
    safeDrawerAnglesDeg: Object.freeze(safeDrawerAnglesDeg.slice()),
    mechanism: Object.freeze({ liftMm, totalTravelMm: totalTravel, lockRotationDeg: effectiveLockRequestDeg, requestedLockRotationDeg: requestedLockDeg, totalLockRotationDeg: totalLockRotation, seated, seatReleaseProgress, seatLiftMm: Array.from({ length: floorCount }, (_, index) => {
      const stage = index + 1;
      const extended = (stageTravels.get(stage) || 0) >= travelForStage(stage) - 1e-9;
      const fullyLocked = lockRotation <= 1e-9 || (stageRotations.get(stage) || 0) >= lockRotation - 1e-9;
      return seated && extended && fullyLocked ? seatDropMm * seatReleaseRatio : 0;
    }).reduce((sum, value) => sum + value, 0), seatDropMm }),
    transforms,
    joints: jointStates,
    stageSequence: Array.from({ length: floorCount }, (_, index) => floorCount - index),
    stageProgress: Object.fromEntries(stageProgress),
    stageTravelPerFloorMm: floorCount > 1 ? upperTravel : 0,
    firstFloorTravelMm: firstTravel,
    totalStageExtensionMm: topStage.translationMm,
    telescopicLockRotationDeg: -Math.max(0, ...stageRotations.values()),
    totalAvailableTravelMm: totalTravel,
    collapsedHeightMm: dimensions.totalHeightMm,
    deployedHeightMm: dimensions.maxDeployedHeightMm,
  });
}

export function transformFoldableMesh(mesh, transform = {}) {
  if (!mesh?.vert || mesh.vert.length % 3) throw new TypeError('La malla plegable no tiene vértices válidos.');
  const pivot = Array.isArray(transform.pivot) ? transform.pivot.slice(0, 3).map(Number) : [0, 0, 0];
  const translation = Array.isArray(transform.translation) ? transform.translation.slice(0, 3).map(Number) : [0, 0, 0];
  const axisInput = Array.isArray(transform.axis) ? transform.axis.slice(0, 3).map(Number) : [0, 0, 1];
  const angle = Number(transform.angle) || 0;
  const twist = Number(transform.twist) || 0;
  if (![...pivot, ...translation, ...axisInput, angle, twist].every(Number.isFinite)) throw new TypeError('La transformación cinemática contiene valores no finitos.');
  const axisLength = Math.hypot(...axisInput);
  const axis = axisLength > 1e-9 ? axisInput.map((entry) => entry / axisLength) : [0, 0, 1];
  const cosine = Math.cos(angle), sine = Math.sin(angle), oneMinusCosine = 1 - cosine;
  const twistCos = Math.cos(twist), twistSin = Math.sin(twist);
  const vertices = new Float32Array(mesh.vert.length);
  for (let index = 0; index < mesh.vert.length; index += 3) {
    const x = mesh.vert[index] - pivot[0], y = mesh.vert[index + 1] - pivot[1], z = mesh.vert[index + 2] - pivot[2];
    const dot = axis[0] * x + axis[1] * y + axis[2] * z;
    const crossX = axis[1] * z - axis[2] * y;
    const crossY = axis[2] * x - axis[0] * z;
    const crossZ = axis[0] * y - axis[1] * x;
    const rotatedX = x * cosine + crossX * sine + axis[0] * dot * oneMinusCosine + pivot[0];
    const rotatedY = y * cosine + crossY * sine + axis[1] * dot * oneMinusCosine + pivot[1];
    const rotatedZ = z * cosine + crossZ * sine + axis[2] * dot * oneMinusCosine + pivot[2];
    vertices[index] = rotatedX * twistCos - rotatedY * twistSin + translation[0];
    vertices[index + 1] = rotatedX * twistSin + rotatedY * twistCos + translation[1];
    vertices[index + 2] = rotatedZ + translation[2];
  }
  return { vert: vertices, tri: mesh.tri };
}

export function createFoldablePoseParts(assembly, progress = assembly?.options?.openingProgress ?? 0, telescopicProgress = assembly?.options?.telescopicProgress ?? 0, handleProgress = assembly?.options?.handleProgress ?? 0, mechanismState = null) {
  const pose = createFoldableKinematicPose(assembly, progress, telescopicProgress, handleProgress, mechanismState);
  return {
    pose,
    parts: assembly.parts.map((part) => ({
      ...part,
      mesh: pose.transforms[part.id] ? transformFoldableMesh(part.mesh, pose.transforms[part.id]) : part.mesh,
    })),
  };
}

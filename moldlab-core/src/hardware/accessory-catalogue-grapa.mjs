import { finite, clamp, emit } from './accessory-catalogue-shared.mjs?build=2.1.0';
import { buildThermoformGrapaClip } from './thermoform-grapa-clip.mjs?build=2.1.0';
import { THERMOFORM_GRAPA_HOLE_POINT_COUNT } from '../fabrication/thermoform-grapa-hole-profile.mjs?build=2.1.0';

/** Build the PCP-owned adaptive C-channel grapa. */
export function buildGrapaC(runtime, {
  baseThicknessMm = 3,
  profileHeightPerLaminateMm,
  clipLengthMm = 5,
  totalChannelClearanceMm = 0.3,
}) {
  const built = buildThermoformGrapaClip(runtime, {
    baseThicknessMm,
    profileHeightPerLaminateMm,
    clipLengthMm,
    totalChannelClearanceMm,
  });
  return {
    ...built,
    values: built.dimensions,
  };
}

export function buildGrapa(runtime, accessory, sheetThicknessMm = 0.6, baseThicknessMm = 3) {
  const baseThickness = clamp(finite(accessory.baseThicknessMm, baseThicknessMm), 1, 40);
  const resolvedContourHeight = Number(accessory.contourHeightMm);
  if (!Number.isFinite(resolvedContourHeight) || resolvedContourHeight <= 0) {
    throw new RangeError('No se puede generar la grapa: falta la altura real medida del contorno en el punto de unión.');
  }
  const profileHeight = clamp(resolvedContourHeight, 1.2, 40);
  const sheetThickness = clamp(finite(sheetThicknessMm, 0.6), 0.2, 20);
  const separateOffset = 14.0;
  let clip, printClip;
  try {
    const built = buildGrapaC(runtime, {
      baseThicknessMm: baseThickness,
      profileHeightPerLaminateMm: profileHeight,
      clipLengthMm: 5.0,
      totalChannelClearanceMm: 0.3,
    });
    clip = built.assemblySolid;
    printClip = built.printSolid.translate([separateOffset, 0, 0]);
    built.printSolid.delete?.();

    const values = built.values;
    const output = emit(runtime, accessory, accessory.frame, [{
      solid: clip,
      printSolid: printClip,
      suffix: 'grapa-canal-pcp',
      role: 'grapa-clip',
      name: 'Grapa de canal C adaptativa PCP',
      color: '#8099ad',
      outwardOffset: 0,
      alignOutsideEdge: false,
    }], {
      baseThicknessMm: values.baseThicknessMm,
      combinedBaseThicknessMm: Number((2 * values.baseThicknessMm).toFixed(3)),
      baseThicknessScale: values.baseScale,
      sheetThicknessMm: Number(sheetThickness.toFixed(3)),
      profileHeightPerLaminateMm: values.profileHeightPerLaminateMm,
      measuredContourHeightMm: Number(finite(accessory.measuredContourHeightMm, profileHeight).toFixed(3)),
      contourHeightSource: accessory.contourHeightSource || 'resolved-local-contour',
      measuredEnvelopeHeightMm: Number(finite(accessory.suppliedEnvelopeHeightMm, 0).toFixed(3)) || null,
      combinedProfileHeightMm: values.combinedProfileHeightMm,
      innerChannelWidthMm: values.innerChannelHeightMm,
      innerChannelHeightMm: values.innerChannelHeightMm,
      innerChannelClearanceMm: values.channelClearanceMm,
      mouthOpeningMm: values.mouthOpeningMm,
      clipOuterWidthMm: values.clipOuterWidthMm,
      clipHeightMm: values.clipOuterHeightMm,
      clipOuterHeightMm: values.clipOuterHeightMm,
      clipDepthMm: values.clipDepthMm,
      clipThicknessMm: values.clipLengthMm,
      edgeInsertionDepthMm: values.edgeInsertionDepthMm,
      meshSeatCut: true,
      meshSeatType: 'pcp-parametric-d-arch-v1',
      meshSeatWidthMm: values.meshSeatWidthMm,
      meshSeatDepthMm: values.meshSeatDepthMm,
      meshSeatBoundaryPointCount: THERMOFORM_GRAPA_HOLE_POINT_COUNT,
      meshSeatInsetMm: values.meshSeatInsetMm,
      clipCenterOutwardMm: Number((-values.meshSeatInsetMm).toFixed(4)),
      meshSeatWebMm: values.outerWebMm,
      geometryProvenance: 'pcp-authored-parametric-c-channel-v1',
      geometryProfile: values.geometryProfile,
      profileVertexCount: built.profile.outer.length,
      jointType: 'adaptive-c-channel-through-hole-grapa',
      matingSurface: 'PCP D-arch through-seat; axial channel receives both mating laminate profiles',
      capturesBothLaminas: true,
      hollowMeshChannel: true,
      throughEntrySlot: true,
      axialInsertion: true,
      separatePrintablePart: true,
      printOrientation: 'PCP C-channel profile laid flat on the print bed; mouth faces outward when installed',
      separatePlacementOffsetMm: separateOffset,
      contourAdaptive: true,
      profilePairAdaptive: true,
      springRetention: false,
      flexibleLips: false,
      noVerticalPins: true,
      noBridgePlate: true,
      noSpringLips: true,
      noBlindAnchorHoles: true,
      noLaminateRails: true,
    });
    clip = null;
    printClip = null;
    return output;
  } finally {
    clip?.delete?.();
    printClip?.delete?.();
  }
}

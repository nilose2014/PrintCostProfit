/**
 * Export-role contract for the original PCP Thermoform hardware catalogue.
 * Attached geometry stays part of the formed sheet; only removable hardware
 * is exported as an independent printable component.
 */
const ATTACHED_ROLES = new Set([
  'argolla', 'arito', 'rosca', 'gancho',
  'neck-front', 'neck-rear', 'neck-foot',
  'hinge', 'grapa-labio', 'grapa-clip-preview', 'saliente-tab',
]);

const SEPARATE_ROLES = new Set([
  'neck-cap', 'hinge-pin', 'hinge-coupler', 'grapa-clip', 'saliente-clip',
]);

function roleCandidates(value) {
  const role = String(value ?? '').trim().toLowerCase();
  // Exact role wins first: `neck-rear` is integral even when stale family
  // metadata says that another component of the neck is printable separately.
  const withoutSide = role.replace(/-(?:front|rear)$/i, '');
  return [...new Set([role, withoutSide])];
}

export function isSeparatelyPrintableThermoformAccessory(item) {
  if (!item || typeof item !== 'object') return false;
  const roles = roleCandidates(item.role);
  // Explicit attached roles take precedence over broad catalogue flags such as
  // `printableSeparately` that describe a multi-component accessory family.
  if (roles.some((role) => ATTACHED_ROLES.has(role))) return false;
  if (roles.some((role) => SEPARATE_ROLES.has(role))) return true;
  return item.metadata?.printableSeparately === true
    || item.metadata?.printSeparately === true
    || item.printableSeparately === true;
}

function meshIsExportable(mesh) {
  const vertices = mesh?.vert;
  const triangles = mesh?.tri;
  if (!vertices || !triangles || vertices.length < 9 || triangles.length < 3 || vertices.length % 3 !== 0 || triangles.length % 3 !== 0) return false;
  const vertexCount = vertices.length / 3;
  for (let index = 0; index < vertices.length; index += 1) if (!Number.isFinite(Number(vertices[index]))) return false;
  for (let index = 0; index < triangles.length; index += 1) {
    const vertex = Number(triangles[index]);
    if (!Number.isInteger(vertex) || vertex < 0 || vertex >= vertexCount) return false;
  }
  return true;
}

function exportMeshFor(item) {
  return [item?.mallaImpresion, item?.malla].find(meshIsExportable) || null;
}



const FRONT_HARDWARE_SEAT_ROLES = new Set([
  'argolla', 'arito', 'rosca', 'gancho', 'hinge', 'neck-front', 'neck-foot', 'saliente-tab',
]);
const REAR_HARDWARE_SEAT_ROLES = new Set([
  'argolla', 'arito', 'rosca', 'gancho', 'hinge', 'neck-rear', 'neck-foot', 'saliente-tab',
]);

function accessoryFamilyKey(item) {
  const id = String(item?.id ?? '');
  const match = id.match(/^(tf-accessory-\d+)(?:-|$)/);
  return match?.[1] || id;
}

function missingSeat(item, review, side) {
  const status = (review || []).find((entry) => entry?.id === item?.id)?.status || 'missing-seat';
  return { id: String(item?.id ?? ''), role: String(item?.role ?? ''), side, status };
}


const JOINT_INTEGRITY_RULES = Object.freeze({
  argolla: [{ field: 'minimumOutsideOverlapMm', min: 0.12 }, { field: 'bridgeWidthMm', min: 1.2 }],
  arito: [{ field: 'minimumOutsideOverlapMm', min: 0.12 }, { field: 'bridgeWidthMm', min: 1.2 }],
  rosca: [{ field: 'minimumOutsideOverlapMm', min: 0.12 }, { field: 'bridgeWidthMm', min: 6 }, { field: 'bridgeThicknessMm', min: 1.2 }],
  gancho: [{ field: 'minimumOutsideOverlapMm', min: 0.12 }, { field: 'bodyWidthMm', min: 0.8 }],
  hinge: [{ field: 'minimumOutsideOverlapMm', min: 0.12 }, { field: 'knuckleWallMm', min: 0.8 }],
  'neck-foot': [{ field: 'minimumOutsideOverlapMm', min: 0.12 }, { field: 'footWidthMm', min: 10 }],
  'saliente-tab': [{ field: 'minimumOutsideOverlapMm', min: 0.12 }, { field: 'tabWidthMm', min: 6 }],
  'grapa-clip': [],
});

/**
 * Check geometric proxies for the integral joint of each native catalogue part.
 * This does not predict tensile strength; it prevents exporting a joint whose
 * designed overlap/bridge/wall metadata is absent or below the engine minimum.
 */
export function validateThermoformAccessoryJointIntegrity(items) {
  const source = Array.isArray(items) ? items : [];
  const checks = [];
  for (const item of source) {
    if (item?.metadata?.nativeParametric !== true) continue;
    const role = String(item?.role ?? '');
    const rules = JOINT_INTEGRITY_RULES[role];
    if (!rules) continue;
    const values = item.metadata;
    const failed = rules.filter(({ field, min }) => {
      const value = Number(values[field]);
      return !Number.isFinite(value) || value < min;
    }).map(({ field, min }) => ({ field, min, actual: Number.isFinite(Number(values[field])) ? Number(values[field]) : null }));
    if (role === 'grapa-clip') {
      const positiveFields = [
        'baseThicknessMm', 'baseThicknessScale', 'profileHeightPerLaminateMm', 'combinedProfileHeightMm',
        'innerChannelHeightMm', 'innerChannelClearanceMm', 'mouthOpeningMm', 'clipHeightMm',
        'clipDepthMm', 'clipThicknessMm', 'meshSeatWidthMm', 'meshSeatDepthMm', 'meshSeatInsetMm',
      ];
      for (const field of positiveFields) {
        if (!Number.isFinite(Number(values[field])) || Number(values[field]) <= 0) {
          failed.push({ field, expected: 'positive finite dimension', actual: values[field] ?? null });
        }
      }
      if (values.meshSeatCut !== true) failed.push({ field: 'meshSeatCut', expected: true, actual: values.meshSeatCut ?? null });
      if (values.geometryProvenance !== 'pcp-authored-parametric-c-channel-v1') {
        failed.push({ field: 'geometryProvenance', expected: 'pcp-authored-parametric-c-channel-v1', actual: values.geometryProvenance ?? null });
      }
      if (values.meshSeatType !== 'pcp-parametric-d-arch-v1') {
        failed.push({ field: 'meshSeatType', expected: 'pcp-parametric-d-arch-v1', actual: values.meshSeatType ?? null });
      }
      const base = Number(values.baseThicknessMm), scale = Number(values.baseThicknessScale);
      if (Number.isFinite(base) && Number.isFinite(scale)) {
        const expectedScale = base / 3;
        if (Math.abs(scale - expectedScale) > 0.002) failed.push({ field: 'baseThicknessScale', expected: expectedScale, actual: scale });
        if (Math.abs(Number(values.meshSeatWidthMm) - 11.1544 * expectedScale) > 0.03) failed.push({ field: 'meshSeatWidthMm', expected: 11.1544 * expectedScale, actual: values.meshSeatWidthMm });
        if (Math.abs(Number(values.meshSeatDepthMm) - 6.0098 * expectedScale) > 0.03) failed.push({ field: 'meshSeatDepthMm', expected: 6.0098 * expectedScale, actual: values.meshSeatDepthMm });
      }
      const pairHeight = Number(values.profileHeightPerLaminateMm) * 2;
      if (Number.isFinite(pairHeight) && Number(values.innerChannelHeightMm) < pairHeight + Number(values.innerChannelClearanceMm) - 0.01) {
        failed.push({ field: 'innerChannelHeightMm', expected: `>= ${pairHeight + Number(values.innerChannelClearanceMm)}`, actual: values.innerChannelHeightMm });
      }
      if (Number(values.mouthOpeningMm) >= Number(values.innerChannelHeightMm)) {
        failed.push({ field: 'mouthOpeningMm', expected: 'narrower than the inner channel', actual: values.mouthOpeningMm });
      }
    }
    checks.push({ id: String(item.id ?? ''), role, ok: failed.length === 0, metrics: Object.fromEntries(rules.map(({ field }) => [field, Number(values[field])])), failed });
  }
  const failed = checks.filter((item) => !item.ok);
  return { required: checks.length > 0, ok: failed.length === 0, inspectedCount: checks.length, failedCount: failed.length, checks, failed };
}

/**
 * Verify that every integral catalogue component has a matching negative seat
 * in the female tooling. The mirrored rear mode may reuse the front seat for
 * the same catalogue accessory family; independently generated rear tooling
 * must contain the exact rear component seat.
 */
export function validateThermoformHardwareSeatCoverage(moulds) {
  const accessories = Array.isArray(moulds?.accesorios) ? moulds.accesorios : [];
  const hasSeatSystem = moulds?.forma === 'height-field-MoldLab'
    || Array.isArray(moulds?.metadata?.hardwareSeats)
    || Array.isArray(moulds?.atras?.metadata?.hardwareSeats);
  const frontSeats = Array.isArray(moulds?.metadata?.hardwareSeats) ? moulds.metadata.hardwareSeats : [];
  const frontReview = Array.isArray(moulds?.metadata?.hardwareSeatReview) ? moulds.metadata.hardwareSeatReview : [];
  const frontExpected = hasSeatSystem
    ? accessories.filter((item) => FRONT_HARDWARE_SEAT_ROLES.has(String(item?.role ?? '')) && item?.side !== 'rear')
    : [];
  const frontIds = new Set([
    ...frontSeats.filter((seat) => ['cut', 'mirrored'].includes(seat?.status)).map((seat) => String(seat?.id ?? '')) ,
    ...frontReview.filter((seat) => ['not-required-below-contact-face', 'not-required-no-female-collision', 'no-intersection-with-female-face'].includes(seat?.status)).map((seat) => String(seat?.id ?? '')),
  ]);
  const missingFront = frontExpected
    .filter((item) => !frontIds.has(String(item?.id ?? '')))
    .map((item) => missingSeat(item, frontReview, 'front'));

  const rearMode = moulds?.atras?.metadata?.mode || null;
  const rearSeats = Array.isArray(moulds?.atras?.metadata?.hardwareSeats) ? moulds.atras.metadata.hardwareSeats : [];
  const rearReview = Array.isArray(moulds?.atras?.metadata?.hardwareSeatReview) ? moulds.atras.metadata.hardwareSeatReview : [];
  const rearExpected = moulds?.atras
    ? accessories.filter((item) => REAR_HARDWARE_SEAT_ROLES.has(String(item?.role ?? '')))
    : [];
  const rearSeatRows = rearSeats.filter((seat) => ['cut', 'mirrored'].includes(seat?.status));
  const rearNotRequired = new Set(rearReview.filter((seat) => ['not-required-below-contact-face', 'not-required-no-female-collision', 'no-intersection-with-female-face'].includes(seat?.status)).map((seat) => String(seat?.id ?? '')));
  const missingRear = rearExpected.filter((item) => {
    if (rearMode !== 'espejo') return !rearSeatRows.some((seat) => String(seat?.id ?? '') === String(item?.id ?? '')) && !rearNotRequired.has(String(item?.id ?? ''));
    const expectedRole = item?.role === 'neck-rear' ? 'neck-front' : String(item?.role ?? '');
    const family = accessoryFamilyKey(item);
    return !rearSeatRows.some((seat) => accessoryFamilyKey(seat) === family && String(seat?.role ?? '') === expectedRole)
      && !frontReview.some((seat) => accessoryFamilyKey(seat) === family && String(seat?.role ?? '') === expectedRole && ['not-required-below-contact-face', 'not-required-no-female-collision', 'no-intersection-with-female-face'].includes(seat?.status));
  }).map((item) => missingSeat(item, rearReview, 'rear'));

  const required = hasSeatSystem && (frontExpected.length > 0 || rearExpected.length > 0);
  return {
    required,
    ok: !required || (missingFront.length === 0 && missingRear.length === 0),
    front: { expected: frontExpected.length, generated: frontSeats.length, notRequired: frontReview.filter((seat) => ['not-required-below-contact-face', 'not-required-no-female-collision', 'no-intersection-with-female-face'].includes(seat?.status)).length, missing: missingFront },
    rear: { enabled: Boolean(moulds?.atras), mode: rearMode, expected: rearExpected.length, generated: rearSeats.length, notRequired: rearReview.filter((seat) => ['not-required-below-contact-face', 'not-required-no-female-collision', 'no-intersection-with-female-face'].includes(seat?.status)).length, missing: missingRear },
    missingCount: missingFront.length + missingRear.length,
  };
}

/** Refuse an export that would silently omit a removable catalogue component. */
export function validateThermoformAccessoryExport(items, expectedAccessories = null, moulds = null) {
  const sourceItems = Array.isArray(items) ? items : [];
  const removable = sourceItems.filter(isSeparatelyPrintableThermoformAccessory);
  // Each editor accessory is assigned a stable tf-accessory-N prefix before
  // its parametric builder emits one or more component roles. Comparing those
  // prefixes catches a completely missing family even when the export list is
  // empty (which otherwise looks like a valid export with nothing detachable).
  const expected = Array.isArray(expectedAccessories) ? expectedAccessories : [];
  const generatedSourceIds = new Set(sourceItems.map((item) => {
    const match = String(item?.id ?? '').match(/^(tf-accessory-\d+)(?:-|$)/);
    return match?.[1] || '';
  }).filter(Boolean));
  const missingCatalogueAccessories = expected.map((item, index) => ({
    id: `tf-accessory-${index + 1}`, type: String(item?.tipo ?? item?.type ?? ''), index,
  })).filter((item) => !generatedSourceIds.has(item.id));
  const describe = (item) => ({ id: String(item.id ?? ''), role: String(item.role ?? ''), name: String(item.nombre ?? item.name ?? item.id ?? 'Pieza de herraje') });
  const missingGeometry = removable.filter((item) => !exportMeshFor(item)).map(describe);
  const missingIdentity = removable.filter((item) => !String(item.id ?? '').trim()).map(describe);
  const ids = removable.map((item) => String(item.id ?? '').trim()).filter(Boolean);
  const duplicates = ids.filter((id, index) => ids.indexOf(id) !== index);
  const duplicateIds = [...new Set(duplicates)];
  const invalidIds = new Set([...missingIdentity.map((item) => item.id), ...duplicateIds]);
  const exportableCount = removable.filter((item) => meshIsExportable(exportMeshFor(item)) && String(item.id ?? '').trim() && !invalidIds.has(String(item.id).trim())).length;
  const hardwareSeats = moulds ? validateThermoformHardwareSeatCoverage(moulds) : { required: false, ok: true, missingCount: 0, front: null, rear: null };
  const jointIntegrity = validateThermoformAccessoryJointIntegrity(sourceItems);
  return {
    ok: missingCatalogueAccessories.length === 0 && missingGeometry.length === 0 && missingIdentity.length === 0 && duplicateIds.length === 0 && hardwareSeats.ok && jointIntegrity.ok,
    removableCount: removable.length,
    exportableCount,
    missingCatalogueAccessories,
    missingGeometry,
    missingIdentity,
    duplicateIds,
    hardwareSeats,
    jointIntegrity,
  };
}

export function describeThermoformAccessoryForExport(item) {
  return {
    id: String(item?.id ?? ''),
    name: String(item?.nombre ?? item?.name ?? item?.id ?? 'Pieza de herraje'),
    type: String(item?.tipo ?? item?.type ?? ''),
    role: String(item?.role ?? ''),
    side: String(item?.side ?? 'front'),
    printableSeparately: isSeparatelyPrintableThermoformAccessory(item),
    metadata: item?.metadata && typeof item.metadata === 'object' ? item.metadata : {},
    meshReady: Boolean(exportMeshFor(item)),
  };
}


/**
 * Build the independent-print list consumed by the PCP 3MF/STL packager.
 * Integral components are deliberately excluded even when their family-level
 * metadata says that the accessory family has removable parts.
 */
export function prepareThermoformAccessoryExportParts(items) {
  return (Array.isArray(items) ? items : [])
    .filter(isSeparatelyPrintableThermoformAccessory)
    .map((item) => {
      const mesh = exportMeshFor(item);
      if (!mesh) return null;
      const name = String(item.nombre ?? item.name ?? item.id ?? 'Pieza de herraje');
      return {
        id: String(item.id ?? ''),
        role: String(item.role ?? ''),
        side: String(item.side ?? 'front'),
        nombre: name,
        nombreArchivo: name,
        nombreVisible: name,
        malla: mesh,
        color: String(item.color ?? '#8795a5'),
        metadata: item.metadata && typeof item.metadata === 'object' ? item.metadata : {},
      };
    })
    .filter(Boolean);
}

/** Create the manufacturing inventory used inside the delivered ZIP. */
export function buildThermoformHardwareExportManifest(moulds, engine = 'unknown', expectedAccessories = null) {
  const accessories = moulds?.accesorios || [];
  const catalogue = accessories.map(describeThermoformAccessoryForExport);
  const exportReview = validateThermoformAccessoryExport(accessories, expectedAccessories, moulds);
  return {
    schema: 'pcp-moldlab-thermoform-hardware-export-1.0',
    engine: String(engine || 'unknown'),
    frontSeats: moulds?.metadata?.hardwareSeats || [],
    frontSeatReview: moulds?.metadata?.hardwareSeatReview || [],
    rear: moulds?.atras ? {
      mode: moulds.atras.metadata?.mode || null,
      method: moulds.atras.metadata?.method || null,
      seats: moulds.atras.metadata?.hardwareSeats || [],
      seatReview: moulds.atras.metadata?.hardwareSeatReview || [],
    } : null,
    registrationPins: moulds?.pines?.metadata || null,
    seatCoverage: exportReview.hardwareSeats,
    catalogue,
    exportReview,
    separatelyPrintable: catalogue.filter((item) => item.printableSeparately).map((item) => item.id),
    attachedToSheetOrAssembly: catalogue.filter((item) => !item.printableSeparately).map((item) => item.id),
  };
}

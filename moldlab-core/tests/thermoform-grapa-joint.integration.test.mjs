import test from 'node:test';
import assert from 'node:assert/strict';
import { loadManifoldRuntime } from '../src/geometry/manifold-runtime.mjs';
import { buildProjectFromThermoform, buildThermoformAccessoryMeshes } from '../src/integration/thermoform-vector-bridge.mjs';
import { buildThermoformGridMoulds, buildThermoformPrintedSheet } from '../src/integration/thermoform-production-bridge.mjs';
import { isSeparatelyPrintableThermoformAccessory, prepareThermoformAccessoryExportParts, validateThermoformAccessoryExport } from '../src/hardware/accessory-export.mjs';

const rect = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
const outline = rect(-10, -8, 10, 8);
const design = (withGrapa = true, motor = 'nuevo', base = 3, contourHeight = 3.4) => ({
  nombre: 'Grapa de canal C adaptativa PCP con alojamiento paramétrico',
  regiones: [{ poligonos: [outline] }],
  colores: [{ nombre: 'Base', color: '#245c19', incluir: true, formado: 0, impresion: 0 }],
  dibujo: [outline],
  opciones: {
    modo: 'altura', apilado: 'filamento', ancho: 40, grosor: 1.6, grosorBase: 1.6,
    formMode: 'plane', marco: { activo: true, ancho: 4, color: 0 },
    pared: { activa: true, ancho: 6, alto: 4 },
    molde: { motor, margen: 10, base, holgura: 0.3, pines: 'ninguno', respiraderos: false },
    accesorios: withGrapa ? [{ id: 'grapa-1', tipo: 'grapa', dir: 0, contourHeightMm: contourHeight, baseThicknessMm: base }] : [],
    atras: 'espejo',
  },
});

function meshVolume(mesh) {
  let volume = 0;
  for (let index = 0; index < mesh.tri.length; index += 3) {
    const a = mesh.tri[index] * 3, b = mesh.tri[index + 1] * 3, c = mesh.tri[index + 2] * 3;
    const ax = mesh.vert[a], ay = mesh.vert[a + 1], az = mesh.vert[a + 2];
    const bx = mesh.vert[b], by = mesh.vert[b + 1], bz = mesh.vert[b + 2];
    const cx = mesh.vert[c], cy = mesh.vert[c + 1], cz = mesh.vert[c + 2];
    volume += (ax * (by * cz - bz * cy) + ay * (bz * cx - bx * cz) + az * (bx * cy - by * cx)) / 6;
  }
  return Math.abs(volume);
}

function meshBounds(mesh) {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (let index = 0; index < mesh.vert.length; index += 3) {
    for (let axis = 0; axis < 3; axis += 1) {
      min[axis] = Math.min(min[axis], mesh.vert[index + axis]);
      max[axis] = Math.max(max[axis], mesh.vert[index + axis]);
    }
  }
  return { min, max, size: max.map((value, axis) => value - min[axis]) };
}

const sorted = (values) => [...values].sort((a, b) => a - b).map((value) => Number(value.toFixed(3)));

test('grapa uses the PCP-authored adaptive C-channel and is placed in its parametric seat', async () => {
  const runtime = await loadManifoldRuntime();
  const source = design(true);
  const converted = buildProjectFromThermoform(source);
  const accessories = buildThermoformAccessoryMeshes(runtime, source, converted.scaling, converted.project, null, {
    mode: 'printed-sheet', bedPlaneZ: 0, contourTopZ: 3.4, contourHeightMm: 3.4,
  });
  assert.equal(accessories.length, 1);
  const clip = accessories[0];
  assert.equal(clip.role, 'grapa-clip');
  assert.equal(clip.metadata.jointType, 'adaptive-c-channel-through-hole-grapa');
  assert.equal(clip.metadata.geometryProvenance, 'pcp-authored-parametric-c-channel-v1');
  assert.equal(clip.metadata.geometryProfile, 'pcp-adaptive-c-channel-v1');
  assert.equal(clip.metadata.profileHeightPerLaminateMm, 3.4);
  assert.equal(clip.metadata.combinedProfileHeightMm, 6.8);
  assert.equal(clip.metadata.innerChannelWidthMm, 7.1, 'the channel must contain both 3.4 mm profiles plus 0.3 mm clearance');
  assert.equal(clip.metadata.innerChannelClearanceMm, 0.3);
  assert.equal(clip.metadata.mouthOpeningMm, 1.2, 'entry throat scales with the actual base thickness');
  assert.equal(clip.metadata.clipDepthMm, 5.9298);
  assert.equal(clip.metadata.clipThicknessMm, 5);
  assert.equal(clip.metadata.profileVertexCount, 32);
  assert.equal(clip.metadata.meshSeatBoundaryPointCount, 180);
  assert.equal(clip.metadata.meshSeatCut, true);
  assert.equal(clip.metadata.meshSeatType, 'pcp-parametric-d-arch-v1');
  assert.equal(clip.metadata.meshSeatWidthMm, 11.1544);
  assert.equal(clip.metadata.meshSeatDepthMm, 6.0098);
  assert.equal(clip.metadata.meshSeatInsetMm, 4.995);
  assert.equal(clip.metadata.meshSeatWebMm, 1.9901);
  assert.equal(clip.metadata.clipCenterOutwardMm, -4.995);
  assert.equal(clip.metadata.springRetention, false);
  assert.equal(clip.metadata.baseThicknessScale, 1);
  assert.equal(clip.metadata.flexibleLips, false);
  assert.equal(isSeparatelyPrintableThermoformAccessory(clip), true);

  const printBounds = meshBounds(clip.mallaImpresion);
  assert.deepEqual(sorted(printBounds.size), [5, 5.93, 9.2], 'the PCP channel encloses both laminas with its own parametric wall thickness');
  assert.ok(Math.abs(printBounds.min[2]) < 1e-4, 'separate PCP grapa print copy rests on the bed');
  const boxVolume = printBounds.size.reduce((product, value) => product * value, 1);
  assert.ok(meshVolume(clip.mallaImpresion) < boxVolume * 0.65, 'the PCP clip has a real hollow channel and a narrower retaining mouth');

  const assemblyBounds = meshBounds(clip.malla);
  assert.deepEqual(sorted(assemblyBounds.size), [5, 5.93, 9.2], 'installed grapa is upright and its contour-height axis remains vertical');
  const projected = clip.metadata.clipCenterOutwardMm;
  assert.ok(Math.abs(projected + clip.metadata.meshSeatInsetMm) < 1e-4, 'installed pin centre aligns with the cut-out centre');

  const exported = prepareThermoformAccessoryExportParts(accessories);
  assert.equal(exported.length, 1);
  assert.equal(exported[0].role, 'grapa-clip');
  const review = validateThermoformAccessoryExport(accessories, source.opciones.accesorios);
  assert.equal(review.ok, true, JSON.stringify(review));
  assert.equal(review.jointIntegrity.ok, true, JSON.stringify(review.jointIntegrity));
});

test('the PCP grapa channel grows until it fits both laminate profiles and scales to each base', async () => {
  const runtime = await loadManifoldRuntime();
  for (const [base, profileHeight] of [[2, 2.5], [3, 3.4], [4, 4.2]]) {
    const source = design(true, 'nuevo', base, profileHeight);
    const converted = buildProjectFromThermoform(source);
    const [clip] = buildThermoformAccessoryMeshes(runtime, source, converted.scaling, converted.project, null, {
      mode: 'printed-sheet', bedPlaneZ: 0, contourTopZ: profileHeight, contourHeightMm: profileHeight,
    });
    const combined = Number((profileHeight * 2).toFixed(3));
    assert.equal(clip.metadata.baseThicknessMm, base);
    assert.equal(clip.metadata.combinedBaseThicknessMm, base * 2);
    assert.equal(clip.metadata.profileHeightPerLaminateMm, profileHeight);
    assert.equal(clip.metadata.combinedProfileHeightMm, combined);
    const expectedChannel = Number((combined + 0.3).toFixed(3));
    const expectedWall = Number((1.05 * base / 3).toFixed(3));
    const expectedOuterHeight = Number((expectedChannel + 2 * expectedWall).toFixed(3));
    assert.equal(clip.metadata.innerChannelHeightMm, expectedChannel);
    assert.equal(clip.metadata.innerChannelClearanceMm, 0.3);
    assert.equal(clip.metadata.clipHeightMm, expectedOuterHeight);
    assert.equal(clip.metadata.baseThicknessScale, Number((base / 3).toFixed(6)));
    assert.equal(clip.metadata.meshSeatWidthMm, Number((11.1544 * base / 3).toFixed(4)));
    assert.equal(clip.metadata.meshSeatDepthMm, Number((6.0098 * base / 3).toFixed(4)));
    assert.equal(clip.metadata.clipThicknessMm, Number((5 * base / 3).toFixed(4)));
    assert.equal(clip.metadata.clipDepthMm, Number((6.0098 * base / 3 - 0.08 * base / 3).toFixed(4)));
    assert.ok(clip.metadata.innerChannelHeightMm >= combined + 0.3 - 1e-6, 'the slot must physically fit both profiles');
    assert.equal(clip.metadata.profileVertexCount, 32);
  assert.equal(clip.metadata.meshSeatBoundaryPointCount, 180);
    const printBounds = meshBounds(clip.mallaImpresion);
    assert.ok(Math.abs(printBounds.size[1] - expectedOuterHeight) < 0.02, 'outer print profile scales from the required internal channel size');
  }
});

test('D-arch anchor seats scale with the real base thickness and remain present on front and mirrored rear', async () => {
  const runtime = await loadManifoldRuntime();
  for (const base of [1.5, 3, 4.5]) {
    const source = design(true, 'rejilla', base, 3.4);
    const result = buildThermoformPrintedSheet(runtime, source);
    assert.equal(result.supported, true, JSON.stringify(result));
    const hole = result.campo.grapaNotches.holes[0];
    const scale = base / 3;
    assert.equal(hole.baseThicknessMm, base);
    assert.equal(hole.baseThicknessScale, Number(scale.toFixed(6)));
    assert.equal(hole.widthMm, Number((11.1544 * scale).toFixed(4)));
    assert.equal(hole.depthMm, Number((6.0098 * scale).toFixed(4)));
    assert.equal(hole.remainingOuterWebMm, Number((1.9901 * scale).toFixed(4)));
    assert.deepEqual(hole.faces, ['front', 'rear']);
    assert.equal(hole.mirroredRearFace, true);
    assert.ok(result.atras?.cuerpos?.length, 'the rear base receives its own corresponding opening');
  }
});

test('the PCP channel scales to the real 5.625 mm contour without using mould base as contour height', async () => {
  const runtime = await loadManifoldRuntime();
  const contourHeight = 5.625;
  const source = design(true, 'nuevo', 3, contourHeight);
  const converted = buildProjectFromThermoform(source);
  const [clip] = buildThermoformAccessoryMeshes(runtime, source, converted.scaling, converted.project, null, {
    mode: 'printed-sheet', bedPlaneZ: 0, contourTopZ: contourHeight, contourHeightMm: contourHeight,
  });
  assert.equal(clip.metadata.baseThicknessMm, 3, 'mould base is retained as separate metadata');
  assert.equal(clip.metadata.profileHeightPerLaminateMm, 5.625, 'the real contour height drives the clip');
  assert.equal(clip.metadata.combinedProfileHeightMm, 11.25, 'the clip captures both equal laminate profiles');
  assert.equal(clip.metadata.contourHeightSource, 'physical-manufacturing-envelope');
  assert.equal(clip.metadata.measuredEnvelopeHeightMm, 5.625);
  assert.equal(clip.metadata.innerChannelWidthMm, 11.55,
    'the hollow channel must fit both 5.625 mm profiles plus the 0.3 mm total clearance');
  assert.equal(clip.metadata.innerChannelClearanceMm, 0.3);
  const printBounds = meshBounds(clip.mallaImpresion);
  assert.ok(Math.abs(printBounds.size[1] - 13.65) < 0.02,
    'the printable PCP channel wall encloses both actual contour profiles');
  assert.ok(clip.metadata.innerChannelWidthMm >= 11.25 + 0.3 - 1e-6,
    'the 5.625 mm profile pair must physically fit inside the channel with clearance');
});

test('the matching D-shaped hole is cut through the laminate while male/female moulds stay unchanged', async () => {
  const runtime = await loadManifoldRuntime();
  const without = buildThermoformPrintedSheet(runtime, design(false, 'rejilla'));
  const withClip = buildThermoformPrintedSheet(runtime, design(true, 'rejilla'));
  assert.equal(without.supported, true);
  assert.equal(withClip.supported, true);
  const notchInfo = withClip.campo.grapaNotches;
  assert.equal(notchInfo.count, 1);
  assert.equal(notchInfo.holes[0].profile, 'moldlab-parametric-d-arch-v1');
  assert.equal(notchInfo.holes[0].throughSheet, true);
  assert.equal(notchInfo.holes[0].pointCount, 180);
  assert.deepEqual(notchInfo.holes[0].faces, ['front', 'rear'], 'the anchor opening is mirrored into both laminate bases');
  assert.equal(notchInfo.holes[0].mirroredRearFace, true);
  assert.equal(notchInfo.holes[0].widthMm, 11.1544);
  assert.equal(notchInfo.holes[0].depthMm, 6.0098);
  assert.equal(withClip.cuerpos.some((body) => ['grapa-labio', 'grapa-clip'].includes(body.accesorio)), false,
    'the PCP grapa remains a separate printed item, not fused into the sheet');

  const sheetBodiesWithout = without.cuerpos.filter((body) => ['laminate-base', 'laminate-design-border', 'laminate-frame', 'laminate-wall'].includes(body.accesorio));
  const sheetBodiesWith = withClip.cuerpos.filter((body) => ['laminate-base', 'laminate-design-border', 'laminate-frame', 'laminate-wall'].includes(body.accesorio));
  const totalSheetVolume = (bodies) => bodies.reduce((sum, body) => sum + meshVolume(body.malla), 0);
  assert.ok(totalSheetVolume(sheetBodiesWith) < totalSheetVolume(sheetBodiesWithout) - 1,
    'the laminate structural mesh loses real volume because the D-shaped opening is cut through it');
  assert.ok(withClip.atras?.cuerpos?.length, 'the mirrored rear laminate is emitted');
  const frontStructural = withClip.cuerpos.filter((body) => ['laminate-base', 'laminate-design-border', 'laminate-frame', 'laminate-wall'].includes(body.accesorio));
  const rearStructural = withClip.atras.cuerpos.filter((body) => ['laminate-base', 'laminate-design-border', 'laminate-frame', 'laminate-wall'].includes(body.accesorio));
  assert.equal(rearStructural.length, frontStructural.length, 'both bases contain corresponding structural bodies');
  for (let index = 0; index < frontStructural.length; index += 1) {
    assert.equal(rearStructural[index].accesorio, frontStructural[index].accesorio);
    assert.ok(Math.abs(meshVolume(rearStructural[index].malla) - meshVolume(frontStructural[index].malla)) < 1e-4,
      `rear ${rearStructural[index].accesorio} preserves the same through-hole volume as the front`);
  }

  const mouldWithout = buildThermoformGridMoulds(runtime, design(false, 'rejilla'), without.campo);
  const mouldWith = buildThermoformGridMoulds(runtime, design(true, 'rejilla'), withClip.campo);
  assert.equal(mouldWithout.supported, true);
  assert.equal(mouldWith.supported, true);
  for (const half of ['macho', 'hembra']) {
    assert.ok(Math.abs(meshVolume(mouldWithout.moldes[half].malla) - meshVolume(mouldWith.moldes[half].malla)) < 1e-4,
      `${half} mould remains unchanged: the hole belongs to the laminate, not the mould`);
  }
  assert.equal(mouldWith.moldes.accesorios.filter((item) => item.role === 'grapa-clip').length, 2,
    'front and mirrored rear both receive an independent PCP grapa');
});

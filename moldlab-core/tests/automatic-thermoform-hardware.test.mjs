import test from 'node:test';
import assert from 'node:assert/strict';
import { loadManifoldRuntime } from '../src/geometry/manifold-runtime.mjs';
import { buildProjectFromThermoform } from '../src/integration/thermoform-vector-bridge.mjs';
import { appendRasterThermoformHardware } from '../src/automatic/automatic-thermoform-hardware.mjs';
import { resolveThermoformHingePlacementEnvelope } from '../src/integration/thermoform-production-bridge.mjs';

const ring = [[-20, -12], [20, -12], [20, 12], [-20, 12]];
const design = {
  nombre: 'MoldLab raster hardware integration',
  opciones: { modo: 'plana', apilado: 'filamento', ancho: 100, grosor: 1.2, accesorios: [] },
  regiones: [{ poligonos: [ring] }],
  colores: [{ nombre: 'Base', color: '#b66b3c', formado: 2, incluir: true }],
  dibujo: [ring],
};

test('all eight editor hardware types become closed MoldLab solids in the formed model', async () => {
  const runtime = await loadManifoldRuntime();
  const project = buildProjectFromThermoform(design).project;
  const formedModel = { bodies: [], summary: [] };
  const items = [
    { tipo: 'argolla', dir: 90 }, { tipo: 'arito', dir: 270 }, { tipo: 'rosca', dir: 0 },
    { tipo: 'gancho', dir: 180 }, { tipo: 'cuello', dir: 90 }, { tipo: 'bisagra', dir: 270 },
    { tipo: 'grapa', dir: 45 }, { tipo: 'saliente', dir: 135 },
  ];
  const result = appendRasterThermoformHardware(runtime, project, formedModel, items);
  assert.ok(result.count >= 8, `expected at least one printable body per type, got ${result.count}`);
  assert.deepEqual(new Set(result.types), new Set(items.map((item) => item.tipo)));
  const neckRoles = result.parts.filter((part) => part.type === 'cuello').map((part) => part.role);
  assert.ok(neckRoles.includes('neck-front'), 'the threaded neck must include its front half');
  assert.ok(neckRoles.includes('neck-rear'), 'the threaded neck must automatically include its matching rear half');
  assert.ok(formedModel.bodies.some((body) => body.accessoryRole === 'hinge' && body.side === 'front'), 'the front laminate must carry its own hinge knuckle');
  assert.ok(result.rearHinges.some((body) => body.accessoryRole === 'hinge-rear' && body.side === 'rear'), 'the rear laminate must carry the reflected hinge knuckle');
  assert.ok(result.looseHardware.some((body) => body.accessoryRole === 'hinge-pin-rear' && body.side === 'rear'), 'the hinge pin is one detachable assembly part');
  assert.ok(result.looseHardware.some((body) => body.accessoryRole === 'hinge-coupler-rear' && body.side === 'rear'), 'the hinge coupler is one detachable assembly part');
  assert.equal(formedModel.bodies.length + result.rearHardware.length + result.rearHinges.length + result.looseHardware.length, result.count);
  assert.equal(formedModel.summary.length, formedModel.bodies.length);
  for (const body of [...formedModel.bodies, ...result.rearHardware, ...result.rearHinges, ...result.looseHardware]) {
    assert.equal(body.hardware, true);
    assert.equal(body.solid.status(), 'NoError');
    assert.ok(body.solid.volume() > 0);
  }
  assert.equal(project.metadata.hardwareCount, result.count);
  for (const body of [...formedModel.bodies, ...result.rearHardware, ...result.rearHinges, ...result.looseHardware]) body.solid.delete();
});

test('vector design automatically grows the pin flange and base when pin geometry increases', () => {
  const source = {
    ...design,
    opciones: {
      ...design.opciones,
      marco: { activo: true, ancho: 4, grosor: 1.6 },
      pared: { activa: true, ancho: 0.85, alto: 3 },
      molde: { motor: 'nuevo', margen: 2.5, base: 4, juego: 0.3,
        pines: 'sueltos', diametroPin: 6, holguraPin: 0.4, altoPin: 9,
        respiraderos: false },
    },
  };
  const converted = buildProjectFromThermoform(source);
  const tooling = converted.project.tooling;
  assert.equal(converted.toolingDimensions.wallMm, 2.5, 'the requested mould margin is retained as a separate user value');
  assert.equal(tooling.pinFlangeWidthMm, 7.6, 'the frame plus anchor wall grows to support the larger pin');
  assert.equal(tooling.wall, 7.6, 'the actual native mould offset follows the resolved structural flange');
  assert.equal(tooling.base, 10.2, 'the backing base grows to keep the minimum floor below the pin seat');
  assert.equal(tooling.alignmentPinMode, 'separate');
  assert.equal(tooling.fastenersEnabled, false);
});

test('empty hardware configuration leaves the formed model unchanged', async () => {
  const runtime = await loadManifoldRuntime();
  const project = buildProjectFromThermoform(design).project;
  const formedModel = { bodies: [], summary: [] };
  assert.deepEqual(appendRasterThermoformHardware(runtime, project, formedModel, []), { count: 0, parts: [], types: [], looseHardware: [], rearHardware: [], rearHinges: [], rearAxis: null, placement: { contour: [], anchors: [] } });
  assert.equal(formedModel.bodies.length, 0);
});

test('closure neck stays at the tip, hinge exists on both sheets, and rear neck is mirrored across the hinge line', async () => {
  const runtime = await loadManifoldRuntime();
  const tree = [[0, -15], [4, -9], [7, -7], [4, -3], [9, 0], [5, 4], [0, 12], [-5, 4], [-9, 0], [-4, -3], [-7, -7], [-4, -9]];
  const sourceDesign = { ...design, dibujo: [tree], regiones: [{ poligonos: [tree] }],
    opciones: { ...design.opciones, accesorios: [{ tipo: 'cuello', dir: 90 }, { tipo: 'bisagra', dir: 270 }] } };
  const project = buildProjectFromThermoform(sourceDesign).project;
  const formedModel = { bodies: [], summary: [] };
  const result = appendRasterThermoformHardware(runtime, project, formedModel, sourceDesign.opciones.accesorios);
  const frontHinge = formedModel.bodies.find((body) => body.accessoryRole === 'hinge' && body.side === 'front');
  const rearHinge = result.rearHinges.find((body) => body.accessoryRole === 'hinge-rear' && body.side === 'rear');
  const frontNeck = formedModel.bodies.find((body) => body.accessoryRole === 'neck-front');
  const rearNeck = result.rearHardware.find((body) => body.accessoryRole === 'neck-rear');
  assert.ok(frontHinge && rearHinge, 'both laminate faces must have their own hinge knuckle');
  assert.ok(frontNeck && rearNeck, 'both threaded-neck halves must be generated');
  assert.equal(rearNeck.metadata.mirroredAcrossHingeAxis, true);
  const axis = result.rearAxis;
  const signedCentreDistance = (solid) => {
    const bounds = solid.boundingBox();
    const centreX = (bounds.min[0] + bounds.max[0]) / 2;
    const centreY = (bounds.min[1] + bounds.max[1]) / 2;
    return (centreX - axis.p[0]) * axis.t[0] + (centreY - axis.p[1]) * axis.t[1];
  };
  assert.ok(signedCentreDistance(frontNeck.solid) < -2, 'the front threaded half must remain on the front side of the hinge fold line');
  assert.ok(signedCentreDistance(rearNeck.solid) > 2, 'rear threaded half must lie across the hinge fold line, opposite the front tip');
  for (const body of [...formedModel.bodies, ...result.rearHardware, ...result.rearHinges, ...result.looseHardware]) body.solid.delete();
});


test('automatic raster hinge never rises above the measured outer rim when coloured artwork is taller', async () => {
  const runtime = await loadManifoldRuntime();
  const raisedDesign = {
    ...design,
    opciones: { ...design.opciones, modo: 'altura', grosor: 1.2, accesorios: [{ tipo: 'bisagra', dir: 270 }] },
    colores: [{ nombre: 'Relieve alto', color: '#b66b3c', formado: 8, impresion: 5, incluir: true }],
  };
  const project = buildProjectFromThermoform(raisedDesign).project;
  assert.ok(project.regions[0].height > 3.2, 'the artwork region must be taller than the outside rim used for the hinge');
  const formedModel = { bodies: [], summary: [] };
  const physicalRim = { mode: 'printed-sheet', bedPlaneZ: 0, contourTopZ: 3.2, contourHeightMm: 3.2 };
  const result = appendRasterThermoformHardware(
    runtime, project, formedModel, raisedDesign.opciones.accesorios, raisedDesign, physicalRim,
  );
  const front = formedModel.bodies.find((body) => body.accessoryRole === 'hinge' && body.side === 'front');
  const rear = result.rearHinges.find((body) => body.accessoryRole === 'hinge-rear' && body.side === 'rear');
  assert.ok(front && rear, 'both hinge leaves must be generated');
  for (const body of [front, rear]) {
    const bounds = body.solid.boundingBox();
    assert.ok(bounds.min[2] >= -1e-4, `${body.side} hinge must rest on the laminate bed`);
    assert.ok(bounds.max[2] <= physicalRim.contourTopZ + 1e-4,
      `${body.side} hinge must not rise above the outer rim (${bounds.max[2]} > ${physicalRim.contourTopZ})`);
    assert.equal(body.metadata.verticalFitLimit?.topWithinContour, true);
  }
  for (const body of [...formedModel.bodies, ...result.rearHinges, ...result.looseHardware]) body.solid.delete();
});

test('production bridge derives the hinge ceiling from the outer rim, not the higher colour mesh', () => {
  const raisedDesign = {
    ...design,
    opciones: { ...design.opciones, modo: 'altura', grosor: 1.2, accesorios: [{ tipo: 'bisagra', dir: 270 }] },
    regiones: [{ ...design.regiones[0], sourceColorIndex: 0, height: 8 }],
    colores: [{ nombre: 'Relieve alto', color: '#b66b3c', formado: 8, impresion: 5, incluir: true }],
  };
  const envelope = resolveThermoformHingePlacementEnvelope(
    { wallBand: {}, frameBand: {}, designBorderBand: {} }, raisedDesign, 1.2,
  );
  assert.equal(envelope.mode, 'printed-sheet');
  assert.equal(envelope.bedPlaneZ, 0);
  assert.equal(envelope.contourTopZ, 2.0, 'the structural wall, not the 6.2 mm colour top, caps the hinge');
  assert.equal(envelope.contourHeightMm, envelope.contourTopZ);
});


test('the PCP adaptive grapa joins the two mesh halves as separate C-channel parts, with a matching rear copy', async () => {
  const runtime = await loadManifoldRuntime();
  const mouldDesign = { ...design, opciones: { ...design.opciones, molde: { base: 3 }, atras: 'espejo' } };
  const project = buildProjectFromThermoform(mouldDesign).project;
  const formedModel = { bodies: [], summary: [] };
  const physicalRim = { mode: 'printed-sheet', bedPlaneZ: 0, contourTopZ: 3.4, contourHeightMm: 3.4 };
  const result = appendRasterThermoformHardware(runtime, project, formedModel, [{ tipo: 'grapa', dir: 270 }], mouldDesign, physicalRim);
  const clips = result.looseHardware.filter((body) => body.accessoryRole === 'grapa-clip');
  assert.equal(clips.length, 2, 'front and rear sheet pairs each receive their own PCP grapa');
  const clip = clips.find((body) => body.side === 'front');
  const rearClip = clips.find((body) => body.side === 'rear');
  assert.ok(clip && rearClip);
  assert.equal(formedModel.bodies.some((body) => body.accessoryRole.startsWith('grapa-')), false,
    'the grapa remains separate from the printed laminate');
  const bounds = clip.solid.boundingBox();
  assert.ok(bounds.min[2] >= -1e-4, 'the C clamp print mesh must sit on the print bed');
  assert.equal(clip.metadata.jointType, 'adaptive-c-channel-through-hole-grapa');
  assert.equal(clip.metadata.baseThicknessMm, 3);
  assert.equal(clip.metadata.combinedBaseThicknessMm, 6);
  assert.equal(clip.metadata.profileHeightPerLaminateMm, 3.4);
  assert.equal(clip.metadata.combinedProfileHeightMm, 6.8);
  assert.equal(clip.metadata.innerChannelWidthMm, 7.1, 'channel fits both 3.4 mm profiles plus total clearance');
  assert.equal(clip.metadata.clipOuterWidthMm, 5.9298);
  assert.equal(clip.metadata.clipHeightMm, 9.2);
  assert.equal(clip.metadata.clipThicknessMm, 5);
  assert.equal(clip.metadata.mouthOpeningMm, 1.2);
  assert.equal(clip.metadata.meshSeatCut, true);
  assert.equal(clip.metadata.meshSeatWidthMm, 11.1544);
  assert.equal(clip.metadata.meshSeatDepthMm, 6.0098);
  assert.equal(clip.metadata.meshSeatInsetMm, 4.995);
  assert.equal(clip.metadata.edgeInsertionDepthMm, 4.0197);
  assert.equal(clip.metadata.noVerticalPins, true);
  assert.equal(clip.metadata.noBridgePlate, true);
  assert.equal(clip.metadata.noBlindAnchorHoles, true);
  assert.equal(clip.metadata.geometryProvenance, 'pcp-authored-parametric-c-channel-v1');
  assert.equal(clip.metadata.baseThicknessScale, 1);
  assert.equal(rearClip.metadata.mirroredFrom, clip.id);
  for (const body of [...formedModel.bodies, ...result.rearHardware, ...result.rearHinges, ...result.looseHardware]) body.solid.delete();
});

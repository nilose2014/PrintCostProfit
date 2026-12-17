import test from 'node:test';
import assert from 'node:assert/strict';
import { loadManifoldRuntime, describeSolid } from '../src/geometry/manifold-runtime.mjs';
import { buildThermoformVectorMoulds, buildProjectFromThermoform, buildThermoformAccessoryMeshes, resolveThermoformAccessoriesAndAxis, thermoformVectorBridgeSupport } from '../src/integration/thermoform-vector-bridge.mjs';
import { buildCatalogueHardware } from '../src/hardware/catalogue-components.mjs';
// Test-only adapter: call MoldLab Core directly; never load the retired application.
async function ejecutar(runtime, action, payload = {}) {
  if (action !== 'moldes') throw new TypeError(`Unsupported MoldLab test action: ${action}`);
  return buildThermoformVectorMoulds(runtime, payload.diseno);
}
function transferibles(value, buffers = new Set(), seen = new Set()) {
  if (!value || typeof value !== 'object' || seen.has(value)) return [...buffers];
  seen.add(value);
  if (ArrayBuffer.isView(value)) { if (value.buffer instanceof ArrayBuffer) buffers.add(value.buffer); return [...buffers]; }
  if (value instanceof ArrayBuffer) { buffers.add(value); return [...buffers]; }
  for (const child of Object.values(value)) transferibles(child, buffers, seen);
  return [...buffers];
}

let runtime;
const getRuntime = async () => (runtime ??= await loadManifoldRuntime());

function rectangle(x0, y0, x1, y1) {
  return [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
}
function design(overrides = {}) {
  return {
    nombre: 'Prueba profesional PCP',
    opciones: {
      modo: 'plana', apilado: 'filamento', ancho: 100, grosor: 1.6,
      suavizado: 'recto', anchoSuavizado: 0,
      molde: { motor: 'nuevo', muro: 8, base: 6, juego: 0.3, pines: 'ninguno', tornillos: false, respiraderos: false, refuerzo: false },
      ...overrides.opciones,
    },
    regiones: overrides.regiones ?? [
      { poligonos: [rectangle(-20, -15, -4, 15)] },
      { poligonos: [rectangle(4, -15, 20, 15)] },
    ],
    colores: overrides.colores ?? [
      { nombre: 'Rojo', color: '#ff0000', formado: 2, incluir: true },
      { nombre: 'Azul', color: '#0000ff', formado: 3, incluir: true },
    ],
    dibujo: overrides.dibujo ?? [],
    borde: overrides.borde ?? null,
    grupos: overrides.grupos ?? [],
  };
}

test('Professional Thermoform worker routes compatible vector moulds through independent PCP MoldLab', async () => {
  const result = await ejecutar(await getRuntime(), 'moldes', { diseno: design() });
  assert.equal(result.motor.id, 'moldlab-core');
  assert.equal(result.motor.version, '2.63.0');
  assert.equal(result.moldes.metadata.input, 'professional-thermoform-vector-regions');
  assert.equal(result.moldes.metadata.printMode, 'multicolor');
  assert.equal(result.moldes.metadata.colourChannels, 2);
  for (const half of ['macho', 'hembra']) {
    const mesh = result.moldes[half].malla;
    assert.ok(mesh.vert instanceof Float32Array);
    assert.ok(mesh.tri instanceof Uint32Array);
    assert.ok(mesh.vert.length > 0 && mesh.tri.length > 0);
    assert.equal(mesh.vert.length % 3, 0);
    assert.equal(mesh.tri.length % 3, 0);
  }
});

test('MoldLab preserves a vector cut-out and maps layer-change printing to one channel', async () => {
  const outer = rectangle(-20, -20, 20, 20);
  const hole = [[-5, -5], [-5, 5], [5, 5], [5, -5]]; // clockwise: interior cut-out
  const source = design({
    opciones: { modo: 'altura', apilado: 'filamento' },
    regiones: [{ poligonos: [outer, hole] }],
    colores: [{ nombre: 'Verde', color: '#35a36b', formado: 2.4, incluir: true }],
  });
  const result = buildThermoformVectorMoulds(await getRuntime(), source);
  assert.equal(result.supported, true);
  assert.equal(result.moldes.metadata.printMode, 'monocolor');
  assert.equal(result.moldes.metadata.colourChannels, 1);
  assert.equal(result.moldes.metadata.generatedRegions, 1);
  assert.ok(result.moldes.macho.resumen.volumeMm3 > 0);
  assert.ok(result.moldes.hembra.resumen.volumeMm3 > 0);
});

test('MoldLab maps grouped flat colours to the same multicolour tool channel', async () => {
  const source = design({ colores: [
    { nombre: 'Rojo base', color: '#ff0000', formado: 2, incluir: true },
    { nombre: 'Rojo agrupado', color: '#cc2222', formado: 2, incluir: true, grupo: 'grupo-rojo', de: 0 },
  ] });
  const result = buildThermoformVectorMoulds(await getRuntime(), source);
  assert.equal(result.moldes.metadata.printMode, 'multicolor');
  assert.equal(result.moldes.metadata.colourChannels, 1);
});

test('native MoldLab result contains valid positive and negative Manifold-derived meshes', async () => {
  const source = design();
  const result = buildThermoformVectorMoulds(await getRuntime(), source);
  assert.equal(result.supported, true);
  for (const half of ['macho', 'hembra']) {
    const mesh = result.moldes[half].malla;
    const bounds = result.moldes[half].resumen.boundsMm;
    assert.ok(mesh.tri.length / 3 > 10);
    assert.ok(bounds.max[0] > bounds.min[0]);
    assert.ok(bounds.max[1] > bounds.min[1]);
    assert.ok(result.moldes[half].resumen.volumeMm3 > 0);
  }
});

test('double-sided mirror, flat and rounded rear tooling are all built by native MoldLab', async () => {
  const runtime = await getRuntime();
  for (const mode of ['espejo', 'lisa', 'redondeada']) {
    const source = design({
      opciones: { atras: mode, accesorios: [
        { tipo: 'cuello', dir: 90 },
        { tipo: 'bisagra', dir: 270, pasador: 2.5, largo: 24, entre: 0.25, separacion: 0.25 },
      ] },
      colores: [
        { nombre: 'Rojo', color: '#ff0000', formado: 2.5, incluir: true },
        { nombre: 'Azul', color: '#0000ff', formado: 3, incluir: true },
      ],
    });
    const result = await ejecutar(runtime, 'moldes', { diseno: source });
    assert.equal(result.motor.id, 'moldlab-core', `rear mode ${mode} must not use legacy fallback`);
    assert.equal(result.motor.version, '2.63.0');
    assert.equal(result.moldes.metadata.twoSided.enabled, true);
    assert.equal(result.moldes.metadata.twoSided.mode, mode);
    assert.ok(result.moldes.atras.macho.malla.vert.length > 0);
    assert.ok(result.moldes.atras.hembra.malla.tri.length > 0);
    assert.equal(result.moldes.atras.metadata.mode, mode);
    const parts = result.moldes.accesorios;
    assert.ok(parts.some((part) => part.role === 'neck-front'));
    assert.ok(parts.some((part) => part.role === 'neck-rear' && part.side === 'rear')); 
    assert.ok(parts.some((part) => part.role === 'neck-cap'));
    const neckCap = parts.find((part) => part.role === 'neck-cap');
    assert.equal(neckCap.metadata.fitAssessment.status, 'ready');
    assert.equal(neckCap.metadata.fitAssessment.measurements.capWallMm, 1.7);
    assert.ok(parts.some((part) => part.role === 'hinge'));
    assert.ok(parts.some((part) => part.role === 'hinge-pin'));
    assert.ok(parts.some((part) => part.role === 'hinge-coupler'));
    const hinge = parts.find((part) => part.role === 'hinge');
    assert.ok(hinge.metadata.pinDiameterMm >= 1.6 && hinge.metadata.pinDiameterMm <= 2.5,
      'the native hinge may compact its pin to keep the whole barrel within a low contour');
    assert.equal(hinge.metadata.requestedPinDiameterMm, 2.5);
    assert.equal(hinge.metadata.knuckleLengthMm, 24);
    assert.equal(hinge.metadata.separationMm, 0.25);
    assert.equal(hinge.metadata.betweenKnucklesMm, 0.25);
    assert.ok(hinge.metadata.pinClearanceMm >= 0.16);
    assert.ok(hinge.metadata.minimumMeasuredBarrelWallMm >= 0.8 - 1e-4);
    assert.equal(hinge.metadata.fitAssessment.status, 'ready');
    assert.ok(parts.some((part) => part.side === 'rear'));
    for (const part of parts) {
      assert.ok(part.malla.vert.length > 0, `${part.nombre} has vertices`);
      assert.ok(part.malla.tri.length > 0, `${part.nombre} has triangles`);
    }
    assert.ok(result.comprobaciones.some((item) => item.code === 'MOLDLAB_TWO_SIDED_NATIVE'));
    assert.ok(result.comprobaciones.some((item) => item.code === 'MOLDLAB_ACCESSORIES_NATIVE'));
    assert.ok(result.moldes.metadata.hardwareFit.length >= 2, 'the manufacturing hand-off must expose the hinge and neck fit assessments');
    assert.ok(result.moldes.metadata.hardwareFit.every((item) => item.ok && item.status === 'ready'), 'default hinge and neck geometry must pass the fit preflight');
  }
});

test('all eight original catalogue hardware types are accepted by native MoldLab and unknown types rejected', () => {
  const base = design();
  for (const tipo of ['argolla', 'arito', 'rosca', 'gancho', 'cuello', 'bisagra', 'grapa', 'saliente']) assert.deepEqual(thermoformVectorBridgeSupport({ ...base, opciones: { ...base.opciones, accesorios: [{ tipo }] } }), { supported: true, reason: null }, `${tipo} must be native-supported`);
  assert.deepEqual(thermoformVectorBridgeSupport({ ...base, opciones: { ...base.opciones, accesorios: [{ tipo: 'catalogo-incorrecto' }] } }), { supported: false, reason: 'unknown-accessory' });
  assert.deepEqual(thermoformVectorBridgeSupport({ ...base, opciones: { ...base.opciones, atras: 'espejo' } }), { supported: true, reason: null });
  assert.deepEqual(thermoformVectorBridgeSupport({ ...base, opciones: { ...base.opciones, atras: 'unknown', accesorios: [{ tipo: 'cuello' }] } }), { supported: false, reason: 'unsupported-rear-mode' });
  assert.deepEqual(thermoformVectorBridgeSupport({ ...base, opciones: { ...base.opciones, cuidarImagen: true } }), { supported: true, reason: null });
  for (const mode of ['ninguno', 'sueltos', 'impresos', 'filamento']) {
    assert.deepEqual(thermoformVectorBridgeSupport({ ...base, opciones: { ...base.opciones, molde: { ...base.opciones.molde, pines: mode } } }), { supported: true, reason: null }, `${mode} registration pins must be native-supported`);
  }
  assert.deepEqual(thermoformVectorBridgeSupport({ ...base, colores: base.colores.map((colour) => ({ ...colour, sentido: 'adentro' })) }), { supported: false, reason: 'inward-relief' });
});

test('all four original registration-pin modes are generated natively with the matching hole and loose-pin contracts', async () => {
  const runtime = await getRuntime();
  const expected = [
    { mode: 'ninguno', engine: 'none', count: 0, separate: false, diameter: 0 },
    { mode: 'sueltos', engine: 'separate', count: 4, separate: true, diameter: 4 },
    { mode: 'impresos', engine: 'integrated', count: 4, separate: false, diameter: 4 },
    { mode: 'filamento', engine: 'filament', count: 4, separate: false, diameter: 1.75 },
  ];
  for (const item of expected) {
    const base = design();
    const source = design({ opciones: { accesorios: [], atras: null, molde: { ...base.opciones.molde, pines: item.mode, diametroPin: 4, holguraPin: 0.3, altoPin: 6 } } });
    const result = buildThermoformVectorMoulds(runtime, source);
    assert.equal(result.supported, true, `${item.mode} must build natively`);
    assert.equal(result.motor.id, 'moldlab-core');
    assert.equal(result.moldes.metadata.tooling.alignmentPinMode, item.engine);
    assert.equal(result.moldes.metadata.tooling.alignmentPins.length, item.count);
    assert.equal(result.moldes.pines != null, item.separate);
    if (item.separate) {
      assert.ok(result.moldes.pines.malla.vert.length > 0);
      assert.equal(result.moldes.pines.metadata.count, 4);
      assert.equal(result.moldes.pines.metadata.diameterMm, item.diameter);
      assert.equal(result.moldes.pines.metadata.lengthMm, 11);
      assert.ok(result.moldes.metadata.nativeFeatures.includes('separate-registration-pins'));
    }
  }
});

test('separate registration pin buffers are included exactly once in worker transferables', async () => {
  const base = design();
  const source = design({ opciones: { ...base.opciones, accesorios: [], molde: { ...base.opciones.molde, pines: 'sueltos', diametroPin: 3.5, holguraPin: 0.25, altoPin: 5 } } });
  const result = await ejecutar(await getRuntime(), 'moldes', { diseno: source });
  assert.equal(result.motor?.id, 'moldlab-core');
  assert.ok(result.moldes.pines?.malla?.vert instanceof Float32Array);
  const pinVertexBuffer = result.moldes.pines.malla.vert.buffer;
  const buffers = transferibles(result);
  assert.ok(buffers.includes(pinVertexBuffer));
  assert.equal(buffers.filter((buffer) => buffer === pinVertexBuffer).length, 1);
});

test('MoldLab native engine generates meshes for the six restored catalogue hardware types', async () => {
  const source = design({ opciones: { accesorios: ['argolla', 'arito', 'rosca', 'gancho', 'grapa', 'saliente'].map((tipo, index) => ({ tipo, pos: 0.12 + index * 0.13, dir: 90 })) } });
  const result = await ejecutar(await getRuntime(), 'moldes', { diseno: source });
  assert.equal(result.motor.id, 'moldlab-core');
  const accessories = result.moldes.accesorios;
  for (const type of ['argolla', 'arito', 'rosca', 'gancho', 'grapa', 'saliente']) {
    const part = accessories.find((item) => item.tipo === type);
    assert.ok(part, `${type} mesh should be generated by MoldLab`);
    assert.ok(part.malla.vert.length > 0 && part.malla.tri.length > 0, `${type} mesh should contain triangles`);
    assert.equal(part.metadata?.nativeParametric, true);
  }
});


test('native catalogue generators respect saved dimensions, offsets and sheet thickness', async () => {
  const runtime = await getRuntime();
  const sourceFor = (accessory, grosor = 1.2) => design({
    opciones: { grosor, accesorios: [accessory] },
  });

  const ring = buildThermoformVectorMoulds(runtime, sourceFor({ tipo: 'argolla', tamano: 'grande', agujero: 7, grosor: 3, afuera: 4 }));
  const ringPart = ring.moldes.accesorios.find((part) => part.tipo === 'argolla');
  assert.equal(ringPart.metadata.outerDiameterMm, 13);
  assert.equal(ringPart.metadata.holeDiameterMm, 7);
  assert.equal(ringPart.metadata.thicknessMm, 3);
  assert.equal(ringPart.metadata.profile, 'rounded-revolved');
  assert.equal(ringPart.metadata.outsideOffsetMm, 4);

  const hook = buildThermoformVectorMoulds(runtime, sourceFor({ tipo: 'gancho', tamano: 'mano', diametro: 9, cuerpo: 4, reves: true, afuera: 3, giro: 15 }));
  const hookPart = hook.moldes.accesorios.find((part) => part.tipo === 'gancho');
  assert.equal(hookPart.metadata.innerDiameterMm, 9);
  assert.equal(hookPart.metadata.bodyWidthMm, 4);
  assert.equal(hookPart.metadata.reversed, true);
  assert.equal(hookPart.metadata.outsideOffsetMm, 3);

  const screw = buildThermoformVectorMoulds(runtime, sourceFor({ tipo: 'rosca', afuera: 5 }));
  const screwPart = screw.moldes.accesorios.find((part) => part.tipo === 'rosca');
  assert.equal(screwPart.metadata.pilotDiameterMm, 2.5);
  assert.equal(screwPart.metadata.heightMm, 6);
  assert.equal(screwPart.metadata.outsideOffsetMm, 5);
  assert.equal(screwPart.metadata.threadType, 'helical-trapezoid-female');
  assert.equal(screwPart.metadata.threadStandard, 'M3x0.5');
  assert.equal(screwPart.metadata.femaleThreadIncludedInPrintableMesh, true);
  assert.equal(screwPart.mallaImpresion, screwPart.malla);

  const [threadedTower] = buildCatalogueHardware(runtime, {
    id: 'thread-profile-regression', tipo: 'rosca',
    frame: { p: [0, 0], t: [1, 0], n: [0, 1] },
  });
  assert.equal(threadedTower.metadata.threadSegmentsPerTurn, 48);
  const axisY = 4.5 + 0.5 + threadedTower.metadata.outsideOffsetMm + threadedTower.metadata.edgeAttachmentCorrectionMm;
  const radii = [];
  for (let index = 0; index < threadedTower.mallaImpresion.vert.length; index += 3) {
    const x = threadedTower.mallaImpresion.vert[index];
    const y = threadedTower.mallaImpresion.vert[index + 1];
    const z = threadedTower.mallaImpresion.vert[index + 2];
    const radius = Math.hypot(x, y - axisY);
    if (z >= 1 && z <= 5.7 && radius < 2.2) radii.push(radius);
  }
  assert.ok(radii.length > 200, 'M3 female-thread surface vertices must be present in the printable mesh');
  assert.ok(Math.max(...radii) - Math.min(...radii) > 0.32, 'M3 internal wall must be helical, not a smooth pilot bore');

  const clip = buildThermoformVectorMoulds(runtime, sourceFor({ tipo: 'grapa', dir: 90 }));
  assert.deepEqual(clip.moldes.accesorios.map((part) => part.role).sort(), ['grapa-clip']);
  assert.ok(clip.moldes.accesorios.every((part) => part.metadata.sheetThicknessMm === 1.2));
  assert.ok(clip.moldes.accesorios.every((part) => part.metadata.baseThicknessMm === 6), 'the mould base thickness must remain a separate dimension from the laminate thickness');
  assert.ok(clip.moldes.accesorios.find((part) => part.role === 'grapa-clip').malla.tri.length > 0);

  const tab = buildThermoformVectorMoulds(runtime, sourceFor({ tipo: 'saliente', sale: 8, giro: -20 }));
  assert.deepEqual(tab.moldes.accesorios.map((part) => part.role).sort(), ['saliente-clip', 'saliente-tab']);
  assert.equal(tab.moldes.accesorios[0].metadata.protrusionMm, 8);
  assert.ok(tab.moldes.accesorios.every((part) => part.metadata.sheetThicknessMm === 1.2));
});

test('fallback is not silently reported as native when no valid vector regions exist', () => {
  const source = design({ regiones: [{ poligonos: [] }], colores: [{ color: '#ff0000', incluir: true }] });
  assert.equal(thermoformVectorBridgeSupport(source).supported, false);
  assert.equal(thermoformVectorBridgeSupport(source).reason, 'no-included-regions');
});


test('native two-sided result transfers front, rear and accessory mesh buffers to the worker without duplicates', async () => {
  const source = design({ opciones: { atras: 'lisa', accesorios: [
    { tipo: 'cuello', dir: 90, diametro: 10, paso: 1.5, largo: 10 },
    { tipo: 'bisagra', dir: 270, largo: 24, pasador: 2.5, separacion: 0.25 },
  ] } });
  const result = await ejecutar(await getRuntime(), 'moldes', { diseno: source });
  assert.equal(result.motor.id, 'moldlab-core');
  const buffers = transferibles(result);
  const expected = [
    result.moldes.macho.malla.vert.buffer, result.moldes.hembra.malla.vert.buffer,
    result.moldes.atras.macho.malla.vert.buffer, result.moldes.atras.hembra.malla.vert.buffer,
    ...result.moldes.accesorios.flatMap((item) => [item.malla.vert.buffer, item.malla.tri.buffer]),
  ];
  for (const buffer of expected) assert.ok(buffers.includes(buffer), 'all native mesh buffers must be transferable');
  assert.equal(new Set(buffers).size, buffers.length, 'transfer list must not contain duplicates');
});


test('native two-sided modes infer a centered extraction/reflection axis when no neck is configured', async () => {
  const runtime = await getRuntime();
  for (const mode of ['espejo', 'lisa', 'redondeada']) {
    const source = design({ opciones: { atras: mode, accesorios: [] } });
    const result = await ejecutar(runtime, 'moldes', { diseno: source });
    assert.equal(result.motor.id, 'moldlab-core', `no-neck ${mode} must remain native`);
    assert.equal(result.moldes.metadata.twoSided.enabled, true);
    assert.equal(result.moldes.metadata.twoSided.axisSource, 'inferred-longest-axis');
    assert.ok(result.moldes.atras.macho.malla.tri.length > 0);
    assert.ok(result.comprobaciones.some((item) => item.code === 'MOLDLAB_INFERRED_REAR_AXIS'));
  }
});


test('Accessory anchors are resolved on the union silhouette, not the largest individual colour region', async () => {
  const runtime = await getRuntime();
  const source = design({
    regiones: [
      { poligonos: [rectangle(-16, -16, 16, 16)] }, // largest individual colour region, but not the outer silhouette
      { poligonos: [rectangle(-24, 16, 24, 24)] },
      { poligonos: [rectangle(-24, -24, 24, -16)] },
      { poligonos: [rectangle(-24, -16, -16, 16)] },
      { poligonos: [rectangle(16, -16, 24, 16)] },
    ],
    colores: [0, 1, 2, 3, 4].map((index) => ({ name: `Color ${index}`, color: ['#702b16', '#d1a16a', '#aa5522', '#e0be91', '#ffcc99'][index], formado: 2, incluir: true })),
    opciones: { accesorios: [{ tipo: 'argolla', dir: 90 }] },
  });
  const converted = buildProjectFromThermoform(source);
  const resolved = resolveThermoformAccessoriesAndAxis(source, converted.scaling, runtime, converted.project);
  assert.equal(resolved.accessories.length, 1);
  assert.ok(resolved.accessories[0].frame.p[1] > 49, `source drawing top must map to native positive Y, got y=${resolved.accessories[0].frame.p[1]}`);
  assert.ok(resolved.accessories[0].frame.n[1] > 0.9, 'the local normal must point outwards from the complete silhouette');
});

test('all eight native fittings are oriented outside the union silhouette with a flush external foot', async () => {
  const runtime = await getRuntime();
  const sourceFor = (tipo) => design({
    regiones: [{ poligonos: [rectangle(-20, -15, 20, 15)] }],
    colores: [{ nombre: 'Figura', color: '#8b4526', formado: 2, incluir: true }],
    opciones: { accesorios: [{ tipo, dir: 90 }] },
  });
  for (const tipo of ['argolla', 'arito', 'rosca', 'gancho', 'grapa', 'saliente', 'bisagra', 'cuello']) {
    const source = sourceFor(tipo);
    const converted = buildProjectFromThermoform(source);
    const edgeY = Math.max(...converted.project.regions.flatMap((region) => region.contour.map((point) => point[1])));
    const result = buildThermoformVectorMoulds(runtime, source);
    assert.equal(result.supported, true, `${tipo} must stay in the native engine`);
    const parts = result.moldes.accesorios.filter((part) => part.tipo === tipo);
    assert.ok(parts.length, `${tipo} must produce native geometry`);
    const primaryRole = ({
      argolla: 'argolla', arito: 'arito', rosca: 'rosca', gancho: 'gancho',
      grapa: 'grapa-clip', saliente: 'saliente-tab', bisagra: 'hinge', cuello: 'neck-front',
    })[tipo];
    const primary = parts.find((part) => part.role === primaryRole);
    assert.ok(primary, `${tipo} primary component ${primaryRole} must exist`);
    if (tipo === 'grapa') {
      // The reference hinge-pin clip is a removable, separately printed part;
      // it must not be fused to or dragged into the white perimeter wall.
      assert.equal(primary.metadata.edgeAttachment, 'loose-separate-print-part');
      assert.equal(primary.metadata.printableSeparately, true);
      assert.equal(primary.metadata.separatePlacementOffsetMm, 14);
      continue;
    }
    const expectedOverlap = ['rosca', 'cuello'].includes(tipo) ? 0.30 : 0.12;
    assert.ok(Math.abs(primary.metadata.minimumMeasuredOutsideProjectionMm + expectedOverlap) < 0.002,
      `${tipo} attachment foot must overlap the white outside rim by ${expectedOverlap} mm, got ${primary.metadata.minimumMeasuredOutsideProjectionMm}`);
    assert.ok(primary.metadata.boundsMm.max[1] > edgeY + 0.5,
      `${tipo} must project outwards from the source-top exterior edge (edge=${edgeY}, max=${primary.metadata.boundsMm.max[1]})`);
    if (tipo === 'saliente') assert.ok(parts.some((part) => part.role === 'saliente-clip' && part.metadata.separatePrintablePart), 'the removable C-clip must remain a separate printable part');
    if (tipo === 'cuello') {
      const foot = parts.find((part) => part.role === 'neck-foot');
      assert.ok(foot, 'the native neck must have its original sheet-continuation foot');
      assert.equal(foot.metadata.threadClearanceVerified, true, 'the neck foot must be relieved around the full threaded barrel');
      assert.ok(foot.metadata.footMaximumMeasuredOutsideProjectionMm <= -0.05, 'the neck foot must remain inboard rather than underneath the external thread');
    }
  }
});

test('native hinge meshes are transformed onto the real outside edge and physically overlap only the white rim', async () => {
  const runtime = await getRuntime();
  for (const dir of [0, 180]) {
    const source = design({
      regiones: [{ poligonos: [rectangle(-20, -20, 20, 20)] }],
      colores: [{ nombre: 'Contorno', color: '#8b4526', formado: 4, incluir: true }],
      dibujo: [rectangle(-20, -20, 20, 20)],
      borde: { ancho: 4, hacia: 'afuera' },
      opciones: { accesorios: [{ tipo: 'bisagra', dir, largo: 24, pasador: 2.5, desnivelMm: 25 }] },
    });
    const converted = buildProjectFromThermoform(source);
    const resolved = resolveThermoformAccessoriesAndAxis(source, converted.scaling, runtime, converted.project);
    const frame = resolved.accessories[0].frame;
    const parts = buildThermoformAccessoryMeshes(runtime, source, converted.scaling, converted.project);
    const hinge = parts.find((part) => part.role === 'hinge');
    assert.ok(hinge, 'the attached barrel must be present');

    let minimumProjection = Infinity, maximumProjection = -Infinity;
    for (let index = 0; index < hinge.malla.vert.length; index += 3) {
      const dx = hinge.malla.vert[index] - frame.p[0];
      const dy = hinge.malla.vert[index + 1] - frame.p[1];
      const projection = dx * frame.n[0] + dy * frame.n[1];
      minimumProjection = Math.min(minimumProjection, projection);
      maximumProjection = Math.max(maximumProjection, projection);
    }
    assert.ok(Math.abs(minimumProjection + 0.12) < 0.002,
      `the attachment foot must overlap the OUTSIDE edge of the white rim by 0.12 mm, got ${minimumProjection}`);
    assert.ok(maximumProjection > 4,
      `the hinge barrel must project outwards from the physical edge, got ${maximumProjection}`);
    assert.ok(Math.abs(hinge.metadata.boundsMm.min[0] - Math.min(...Array.from({ length: hinge.malla.vert.length / 3 }, (_, i) => hinge.malla.vert[i * 3]))) < 1e-4);
    assert.ok(hinge.metadata.boundsMm.max[2] <= hinge.metadata.verticalFitLimit.contourHeightMm + 1e-4,
      'the positioned hinge must not exceed the white contour height');
    assert.equal(hinge.metadata.verticalFitLimit.topWithinContour, true);
    for (const loose of parts.filter((part) => part.tipo === 'bisagra' && part.role !== 'hinge')) {
      const centreX = (loose.metadata.boundsMm.min[0] + loose.metadata.boundsMm.max[0]) / 2;
      const centreY = (loose.metadata.boundsMm.min[1] + loose.metadata.boundsMm.max[1]) / 2;
      assert.ok(Math.hypot(centreX, centreY) > 10, 'loose pin and coupler must retain their world-space edge layout, not sit at the origin');
    }
  }
});

test('catalogue fitting overlap follows its rotated outward normal', async () => {
  const runtime = await getRuntime();
  const giro = 32;
  const source = design({
    regiones: [{ poligonos: [rectangle(-20, -20, 20, 20)] }],
    colores: [{ nombre: 'Contorno', color: '#8b4526', formado: 4, incluir: true }],
    dibujo: [rectangle(-20, -20, 20, 20)],
    borde: { ancho: 4, hacia: 'afuera' },
    opciones: { accesorios: [{ tipo: 'argolla', dir: 0, giro }] },
  });
  const converted = buildProjectFromThermoform(source);
  const resolved = resolveThermoformAccessoriesAndAxis(source, converted.scaling, runtime, converted.project);
  const frame = resolved.accessories[0].frame;
  const angle = giro * Math.PI / 180;
  const normal = [
    frame.n[0] * Math.cos(angle) - frame.n[1] * Math.sin(angle),
    frame.n[0] * Math.sin(angle) + frame.n[1] * Math.cos(angle),
  ];
  const parts = buildThermoformAccessoryMeshes(runtime, source, converted.scaling, converted.project);
  const fitting = parts.find((part) => part.tipo === 'argolla' && part.role === 'argolla');
  assert.ok(fitting, 'the rotated native fitting must be generated');
  let minimumProjection = Infinity;
  for (let index = 0; index < fitting.malla.vert.length; index += 3) {
    const dx = fitting.malla.vert[index] - frame.p[0];
    const dy = fitting.malla.vert[index + 1] - frame.p[1];
    minimumProjection = Math.min(minimumProjection, dx * normal[0] + dy * normal[1]);
  }
  assert.ok(Math.abs(minimumProjection + 0.12) < 0.002,
    `the rotated fitting's attachment face must overlap the white rim by 0.12 mm, got ${minimumProjection}`);
});

test('outward border width stays in millimetres and accessory anchors land on its outside edge', async () => {
  const runtime = await getRuntime();
  const source = design({
    regiones: [{ poligonos: [rectangle(-20, -20, 20, 20)] }],
    colores: [{ nombre: 'Contorno', color: '#8b4526', formado: 4, incluir: true }],
    dibujo: [rectangle(-20, -20, 20, 20)],
    borde: { ancho: 4, hacia: 'afuera' },
    opciones: { accesorios: [{ tipo: 'bisagra', dir: 0, largo: 24, pasador: 2.5 }] },
  });
  const converted = buildProjectFromThermoform(source);
  assert.ok(Math.abs(converted.project.plate.width - 108) < 1e-4,
    `40 source units scale to 100 mm plus an 8 mm border, got ${converted.project.plate.width}`);
  const resolved = resolveThermoformAccessoriesAndAxis(source, converted.scaling, runtime, converted.project);
  const hinge = resolved.accessories[0];
  assert.ok(Math.abs(hinge.frame.p[0] - 54) < 0.15, `the right-side anchor must sit at the 4 mm expanded edge, got x=${hinge.frame.p[0]}`);
  assert.ok(hinge.frame.n[0] > 0.9, 'the hinge normal must point away from the artwork');
});

test('hinge components clamp their vertical adjustment to the contour envelope so the two halves still mate', async () => {
  const runtime = await getRuntime();
  const source = design({
    regiones: [{ poligonos: [rectangle(-20, -20, 20, 20)] }],
    colores: [{ nombre: 'Contorno', color: '#8b4526', formado: 4, incluir: true, grupo: 'contorno', de: 0 }],
    grupos: [{ id: 'contorno', nombre: 'Contorno' }],
    dibujo: [rectangle(-20, -20, 20, 20)],
    borde: { ancho: 4, hacia: 'afuera' },
    opciones: { accesorios: [{ tipo: 'bisagra', dir: 0, largo: 24, pasador: 2.5, desnivelMm: 25 }] },
  });
  const converted = buildProjectFromThermoform(source);
  const accessories = buildThermoformAccessoryMeshes(runtime, source, converted.scaling, converted.project);
  const hingeParts = accessories.filter((part) => part.tipo === 'bisagra');
  assert.equal(hingeParts.length, 3);
  const attachedBarrel = hingeParts.find((part) => part.role === 'hinge');
  const bounds = attachedBarrel.metadata.boundsMm;
  assert.ok(Math.abs(bounds.min[2]) < 1e-4, `the attached barrel must rest on the print bed at Z=0: ${bounds.min[2]}`);
  assert.ok(bounds.max[2] <= 5.6001, `the attached barrel must stay within 5.6 mm total contour height: ${bounds.max[2]}`);
  assert.equal(attachedBarrel.metadata.verticalFitLimit?.clamped, true);
  assert.equal(attachedBarrel.metadata.verticalFitLimit?.bottomOnBed, true);
  assert.equal(attachedBarrel.metadata.verticalFitLimit?.topWithinContour, true);
  assert.ok(attachedBarrel.metadata.verticalFitLimit?.contourHeightMm <= 5.6 + 1e-4);
  for (const loosePart of hingeParts.filter((part) => part.role !== 'hinge')) {
    assert.equal(loosePart.metadata.verticalFitLimit, undefined, 'loose pin/coupler keep their independent flat print-bed layout');
  }
});



test('native hinge refuses an impossible low contour instead of sinking below the print bed', async () => {
  const source = design({
    regiones: [{ poligonos: [rectangle(-20, -20, 20, 20)] }],
    colores: [{ nombre: 'Contorno', color: '#8b4526', formado: 0.2, incluir: true }],
    dibujo: [rectangle(-20, -20, 20, 20)],
    opciones: { accesorios: [{ tipo: 'bisagra', dir: 0, largo: 24, pasador: 2.5 }] },
  });
  const converted = buildProjectFromThermoform(source);
  assert.equal(converted.project.metadata.hingeEnvelopeAdjustment, undefined);
  assert.ok(Math.abs(converted.project.regions[0].height - 0.2) < 1e-4, 'the source contour height must remain unchanged');
  const runtime = await getRuntime();
  assert.throws(() => buildThermoformAccessoryMeshes(runtime, source, converted.scaling, converted.project),
    (error) => error.code === 'HINGE_CONTOUR_HEIGHT_INSUFFICIENT');
});

test('native hinge compacts its pin to fit a low contour without leaving the bed', async () => {
  const runtime = await getRuntime();
  const source = design({
    regiones: [{ poligonos: [rectangle(-20, -20, 20, 20)] }],
    colores: [{ nombre: 'Contorno', color: '#8b4526', formado: 2, incluir: true }],
    dibujo: [rectangle(-20, -20, 20, 20)],
    opciones: { accesorios: [{ tipo: 'bisagra', dir: 0, largo: 24, pasador: 2.5 }] },
  });
  const converted = buildProjectFromThermoform(source);
  const parts = buildThermoformAccessoryMeshes(runtime, source, converted.scaling, converted.project);
  const hinge = parts.find((part) => part.role === 'hinge');
  assert.ok(hinge, 'a mechanically valid compact hinge should still be generated');
  assert.ok(hinge.metadata.pinDiameterMm >= 1.6 - 1e-4);
  assert.ok(hinge.metadata.pinDiameterMm < 2, 'the requested pin is reduced only as much as the lower contour requires');
  assert.ok(Math.abs(hinge.metadata.boundsMm.min[2]) < 1e-4, 'the hinge foot must sit on Z=0');
  assert.ok(hinge.metadata.boundsMm.max[2] <= 3.6 + 1e-4, 'the barrel must remain inside the actual contour height');
});

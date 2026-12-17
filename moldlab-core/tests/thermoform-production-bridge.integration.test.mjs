import test from 'node:test';
import assert from 'node:assert/strict';
import { loadManifoldRuntime } from '../src/geometry/manifold-runtime.mjs';
import { buildThermoformPressedPart, buildThermoformPrintedSheet, buildThermoformRearPressedPart, buildThermoformGridMoulds, thermoformProductionSupport } from '../src/integration/thermoform-production-bridge.mjs';
import { ajustesDeZona } from '../src/fabrication/print-zones.mjs';
import { writeProfessionalProject3MF } from '../src/export/professional-3mf.mjs';
import { reflectTriangleMesh } from '../src/geometry/manifold-mesh.mjs';
import { buildThermoformVectorMoulds, buildThermoformAccessoryMeshes } from '../src/integration/thermoform-vector-bridge.mjs';
import { validateThermoformHardwareSeatCoverage, validateThermoformAccessoryJointIntegrity, prepareThermoformAccessoryExportParts } from '../src/hardware/accessory-export.mjs';
import { buildThermoformRasterEditorMap, rebuildThermoformRasterEditorMap } from '../src/integration/thermoform-raster-editor-bridge.mjs';


let runtime;
const getRuntime = async () => (runtime ??= await loadManifoldRuntime());

// Test-only dispatcher matching the old test vocabulary while invoking only
// the current MoldLab Core production API. No retired engine is loaded.
async function ejecutar(wasm, action, payload = {}) {
  const design = payload.diseno;
  const buildTooling = (sheetOverride = null) => {
    if (design?.opciones?.molde?.motor === 'rejilla') {
      const sheet = sheetOverride || buildThermoformPrintedSheet(wasm, design);
      if (!sheet.supported) return sheet;
      return buildThermoformGridMoulds(wasm, design, sheet.campo);
    }
    return buildThermoformVectorMoulds(wasm, design);
  };
  if (action === 'forma') return buildThermoformPressedPart(wasm, design);
  if (action === 'formaAtras') return buildThermoformRearPressedPart(wasm, design, payload.atras);
  if (action === 'moldes') return buildTooling();
  if (action === 'generar') {
    const result = buildThermoformPrintedSheet(wasm, design);
    if (result.supported && payload.partes?.includes('moldes')) {
      const tooling = buildTooling(result);
      result.moldes = tooling.moldes;
      result.motor = tooling.motor;
      result.comprobaciones = [...(result.comprobaciones || []), ...(tooling.comprobaciones || [])];
    }
    return result;
  }
  throw new TypeError(`Unsupported MoldLab production test action: ${action}`);
}

function transferibles(value, buffers = new Set(), seen = new Set()) {
  if (!value || typeof value !== 'object' || seen.has(value)) return [...buffers];
  seen.add(value);
  if (ArrayBuffer.isView(value)) buffers.add(value.buffer);
  else if (Array.isArray(value)) value.forEach((item) => transferibles(item, buffers, seen));
  else Object.values(value).forEach((item) => transferibles(item, buffers, seen));
  return [...buffers];
}

function escribirProyecto3MF(groups, options = {}) {
  return writeProfessionalProject3MF(groups, {
    title: options.titulo || options.title,
    bed: options.cama,
    targetSlicer: options.targetSlicer || 'auto',
  });
}
const rect = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
function project(overrides = {}) {
  return {
    nombre: 'MoldLab professional production migration',
    opciones: {
      modo: 'altura', apilado: 'filamento', ancho: 80, grosor: 1.2, grosorBase: 1.4,
      suavizado: 'rampa', anchoSuavizado: 0.6,
      marco: { activo: true, ancho: 3, grosor: 1 }, pared: { activa: true, ancho: 1, alto: 3.0 },
      molde: { motor: 'nuevo', muro: 8, base: 6, juego: 0.3, pines: 'ninguno', tornillos: false, respiraderos: false, refuerzo: false },
      accesorios: [
        { tipo: 'cuello', dir: 90, diametro: 10, paso: 1.5, largo: 10 },
        { tipo: 'bisagra', dir: 270, largo: 22, pasador: 2.5, separacion: 0.25, entre: 0.25 },
      ],
      atras: 'redondeada', radioAtras: 2,
      ...overrides.opciones,
    },
    regiones: overrides.regiones ?? [
      { poligonos: [rect(-20, -15, -4, 15)] },
      { poligonos: [rect(4, -15, 20, 15)] },
    ],
    colores: overrides.colores ?? [
      { nombre: 'Rojo', color: '#ff0000', formado: 2, incluir: true, impresion: 0 },
      { nombre: 'Azul', color: '#0000ff', formado: 3, incluir: true, impresion: 0.4 },
    ],
    dibujo: overrides.dibujo ?? [rect(-24, -19, 24, 19), rect(-2, -2, 2, 2).reverse()],
    borde: overrides.borde ?? null,
  };
}
function assertMeshes(items, label) {
  assert.ok(Array.isArray(items) && items.length > 0, `${label} should contain meshes`);
  for (const item of items) {
    assert.ok(item.malla?.vert instanceof Float32Array, `${label} vertex buffer`);
    assert.ok(item.malla?.tri instanceof Uint32Array, `${label} triangle buffer`);
    assert.ok(item.malla.vert.length > 0 && item.malla.tri.length > 0, `${label} non-empty mesh`);
    assert.equal(item.malla.vert.length % 3, 0);
    assert.equal(item.malla.tri.length % 3, 0);
  }
}

test('professional pressed-part route builds front geometry with MoldLab and Manifold', async () => {
  const source = project();
  const result = await ejecutar(await getRuntime(), 'forma', { diseno: source });
  assert.equal(result.motor?.id, 'moldlab-core');
  assert.equal(result.motor?.version, '2.65.0');
  assert.equal(result.motor?.input, 'thermoform-pressed-part');
  assert.equal(result.motor.metadata.generatedRegions, 2);
  assertMeshes(result.piezas, 'pressed part');
  const pressedAccessoryRoles = result.piezas.map((part) => part.accesorio).filter(Boolean);
  assert.equal(pressedAccessoryRoles.includes('neck-rear'), false, 'the front pressed body must not contain the rear neck half');
  assert.equal(pressedAccessoryRoles.includes('neck-cap'), false, 'the removable neck cap must be exported separately');
  assert.equal(pressedAccessoryRoles.includes('hinge-pin'), false, 'the removable hinge pin must be exported separately');
  assert.equal(pressedAccessoryRoles.includes('hinge-coupler'), false, 'the removable hinge coupler must be exported separately');
  assert.ok(result.contornos.length === 2);
  assert.ok(result.contorno.length >= 4, 'native bridge must return the real outside contour to the interactive viewer');
  assert.equal(result.accesorios.length, 2);
  for (const accessory of result.accesorios) {
    assert.ok(accessory.ancla?.length === 2 && accessory.c?.length === 2 && accessory.n?.length === 2, 'viewer accessory anchor/centre/normal contract');
    assert.ok(Number.isFinite(accessory.giro));
    assert.equal(accessory.desnivelMm, 0);
    assert.equal(accessory.meshCoordinatesIncludeZOffset, true);
  }
  assert.deepEqual([...new Set(result.piezas.filter((part) => part.indiceAccesorio != null).map((part) => part.indiceAccesorio))].sort(), [0, 1]);
  assert.ok(result.medidas.ancho > 0 && result.medidas.alto > 0);
});

test('pressed-part production route contains the native female M3 thread in its final printable body', async () => {
  const runtime = await getRuntime();
  const source = project({ opciones: { accesorios: [{ tipo: 'rosca', dir: 90, afuera: 0, agujero: 2.5, diametroRosca: 3, paso: 0.5 }] } });
  const nativeHardware = buildThermoformAccessoryMeshes(runtime, source);
  const nativeThread = nativeHardware.find((item) => item.role === 'rosca');
  assert.ok(nativeThread, 'the catalogue M3 threaded tower must be generated');
  assert.equal(nativeThread.metadata.femaleThreadIncludedInPrintableMesh, true);
  const pressed = buildThermoformPressedPart(runtime, source);
  assert.equal(pressed.supported, true);
  const printableBody = pressed.piezas.find((body) => body.accesorio === 'rosca');
  assert.ok(printableBody, 'the integral M3 threaded tower must be included in the pressed printable assembly');
  assert.deepEqual(Array.from(printableBody.malla.vert), Array.from(nativeThread.mallaImpresion.vert));
  assert.deepEqual(Array.from(printableBody.malla.tri), Array.from(nativeThread.mallaImpresion.tri));
});

test('professional printed-sheet route returns the exact viewer field contract natively', async () => {
  const source = project();
  const result = await ejecutar(await getRuntime(), 'generar', { diseno: source, partes: ['lamina'] });
  assert.equal(result.motor?.id, 'moldlab-core');
  assert.equal(result.motor?.version, '2.65.0');
  assert.equal(result.motor?.input, 'thermoform-printed-laminate');
  assert.equal(result.motor.metadata.generatedRegions, 2);
  assertMeshes(result.cuerpos, 'printed laminate');
  assert.ok(result.contorno.length >= 4, 'printed laminate must expose its actual contour for dragging hardware');
  assert.equal(result.accesorios.length, 2);
  assert.ok(result.zonas.length >= 2, 'native printed laminate must return printable modifier meshes');
  for (const zone of result.zonas) {
    assert.ok(zone.malla?.vert instanceof Float32Array && zone.malla.tri instanceof Uint32Array, 'zone modifier mesh');
    assert.ok(Number.isFinite(zone.k) && Number.isFinite(zone.paredes));
  }
  assert.ok(result.campo);
  assert.equal(result.campo.H.length, result.campo.nx * result.campo.ny);
  assert.equal(result.campo.T.length, result.campo.nx * result.campo.ny);
  assert.equal(result.campo.etiqueta.length, result.campo.nx * result.campo.ny);
  assert.ok(result.campo.paso > 0 && result.campo.nx > 1 && result.campo.ny > 1);
  assert.equal(result.motor.metadata.printMode, 'monocolor');
});

test('printed-sheet export clamps the attached hinge to the actual white wall and the build bed', async () => {
  const runtime = await getRuntime();
  const source = project({
    colores: [
      { nombre: 'Rojo', color: '#ff0000', formado: 2, incluir: true, impresion: 8 },
      { nombre: 'Azul', color: '#0000ff', formado: 3, incluir: true, impresion: 0.4 },
    ],
    opciones: {
      modo: 'altura',
      accesorios: [{ tipo: 'bisagra', dir: 270, largo: 22, pasador: 2.5, separacion: 0.25, entre: 0.25, desnivelMm: 18 }],
      marco: { activo: true, ancho: 3, grosor: 1 },
      pared: { activa: true, ancho: 1, alto: 3.0 },
    },
  });
  const sheet = buildThermoformPrintedSheet(runtime, source);
  assert.equal(sheet.supported, true);
  const hinge = sheet.cuerpos.find((body) => body.accesorio === 'hinge');
  assert.ok(hinge?.malla?.vert instanceof Float32Array, 'the actual printable sheet body contains the attached hinge mesh');
  let minZ = Infinity, maxZ = -Infinity;
  for (let index = 2; index < hinge.malla.vert.length; index += 3) {
    minZ = Math.min(minZ, hinge.malla.vert[index]);
    maxZ = Math.max(maxZ, hinge.malla.vert[index]);
  }
  assert.ok(Math.abs(minZ) < 0.001, `printed-sheet hinge must start on the bed (minZ=${minZ})`);
  assert.ok(maxZ <= 3.001, `printed-sheet hinge must not exceed the real 3.0 mm white wall (maxZ=${maxZ})`);
  const viewerHinge = sheet.accesorios.find((item) => item.tipo === 'bisagra');
  assert.equal(viewerHinge?.verticalFitLimit?.bottomOnBed, true);
  assert.equal(viewerHinge?.verticalFitLimit?.topWithinContour, true);
});

function unzipStoredEntries(buffer) {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const decoder = new TextDecoder();
  const entries = new Map();
  let offset = 0;
  while (offset + 4 <= bytes.length && view.getUint32(offset, true) === 0x04034b50) {
    const method = view.getUint16(offset + 8, true);
    assert.equal(method, 0, 'MoldLab export ZIP uses stored entries for deterministic validation');
    const size = view.getUint32(offset + 18, true);
    const nameLength = view.getUint16(offset + 26, true);
    const extraLength = view.getUint16(offset + 28, true);
    const nameStart = offset + 30;
    const name = decoder.decode(bytes.subarray(nameStart, nameStart + nameLength));
    const dataStart = nameStart + nameLength + extraLength;
    entries.set(name, decoder.decode(bytes.subarray(dataStart, dataStart + size)));
    offset = dataStart + size;
  }
  return entries;
}

function distanceToRing(point, ring) {
  let best = Infinity;
  for (let index = 0; index < ring.length; index += 1) {
    const a = ring[index], b = ring[(index + 1) % ring.length];
    const dx = b[0] - a[0], dy = b[1] - a[1], length2 = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, ((point[0] - a[0]) * dx + (point[1] - a[1]) * dy) / length2));
    best = Math.min(best, Math.hypot(point[0] - (a[0] + dx * t), point[1] - (a[1] + dy * t)));
  }
  return best;
}

test('native accessories preserve legacy top/bottom directions, stay outside the white contour and return drag/rotate handles', async () => {
  const source = project({
    opciones: { accesorios: [
      { tipo: 'cuello', dir: 90, diametro: 10, paso: 1.5, largo: 10 },
      { tipo: 'bisagra', dir: 270, largo: 22, pasador: 2.5, separacion: 0.25, entre: 0.25 },
    ] },
    dibujo: [rect(-24, -19, 24, 19)],
  });
  const runtime = await getRuntime();
  const result = buildThermoformPressedPart(runtime, source);
  assert.equal(result.supported, true);
  assert.equal(result.accesorios.length, 2);
  const [top, bottom] = result.accesorios;
  const ys = result.contorno.map((point) => point[1]);
  const midY = (Math.min(...ys) + Math.max(...ys)) / 2;
  assert.ok(top.ancla[1] > midY, 'dir=90 resolves to the visible upper edge after source-Y conversion into the +Y manufacturing plane');
  assert.ok(bottom.ancla[1] < midY, 'dir=270 resolves to the visible lower edge after source-Y conversion into the +Y manufacturing plane');
  assert.ok(distanceToRing(top.ancla, result.contorno) < 1e-3, 'upper hardware anchor must lie exactly on the outside contour');
  assert.ok(distanceToRing(bottom.ancla, result.contorno) < 1e-3, 'lower hardware anchor must lie exactly on the outside contour');
  assert.ok(result.piezas.some((part) => part.indiceAccesorio === 0));
  assert.ok(result.piezas.some((part) => part.indiceAccesorio === 1));
  const hardware = buildThermoformAccessoryMeshes(runtime, source);
  assert.ok(hardware.some((part) => part.role === 'neck-foot' && part.metadata.threadClearanceVerified === true && part.metadata.footMaximumMeasuredOutsideProjectionMm <= -0.05), 'neck continuation foot must stay inboard and leave the female-thread entry unobstructed');
  assert.ok(hardware.some((part) => part.role === 'hinge' && Math.abs(part.metadata.minimumMeasuredOutsideProjectionMm + 0.12) < 0.002), 'hinge foot must fuse to the outside laminate rim with a controlled 0.12 mm overlap');
  assert.ok(hardware.every((part) => part.metadata.userZOffsetMm === 0), 'default hardware has no manual vertical offset');
  for (const part of hardware.filter((item) => ['cuello', 'bisagra'].includes(item.tipo))) {
    assert.ok(Math.abs(part.metadata.boundsMm.min[2]) < 1e-4, `${part.role} must touch the print bed at Z=0`);
    assert.equal(part.metadata.totalZOffsetMm, 0, `${part.role} must not float on the sampled artwork surface`);
    assert.equal(part.metadata.bedContactConstraint?.onBed, true);
  }
  const visor = await (await import('node:fs/promises')).readFile(new URL('../../moldlab-core/src/viewer/thermoform-viewer.mjs', import.meta.url), 'utf8');
  const presentationPrimitives = await (await import('node:fs/promises')).readFile(new URL('../src/viewer/interaction-primitives.mjs', import.meta.url), 'utf8');
  const assemblyFacade = await (await import('node:fs/promises')).readFile(new URL('../src/hardware/thermoform-accessory-assembly.mjs', import.meta.url), 'utf8');
  const environment = await (await import('node:fs/promises')).readFile(new URL('../src/hardware/accessory-surface-elevation.mjs', import.meta.url), 'utf8');
  const accessoryPanel = await (await import('node:fs/promises')).readFile(new URL('../src/hardware/accessory-panel-controller.mjs', import.meta.url), 'utf8');
  assert.ok(visor.includes("anchor.userData.tipo = 'accesorio'"), 'viewer assigns the accessory drag role to the marker created by MoldLab presentation primitives');
  assert.ok(presentationPrimitives.includes('createAccessoryAnchorMarker'), 'MoldLab presentation primitives create the accessory anchor marker');
  assert.ok(presentationPrimitives.includes("role: 'accessory-anchor'"), 'the anchor marker exposes its independent semantic role');
  assert.ok(visor.includes("tipo: 'largo'"));
  assert.ok(visor.includes("dial.userData.tipo = 'giro'"), 'rotation controls are tagged by the viewer using the independent marker contract');
  assert.ok(visor.includes("tipo: 'altura-accesorio'"));
  assert.ok(visor.includes("if (!['rosca', 'cuello', 'bisagra'].includes(accessory.tipo))"),
    'bed-mounted thread and hinge parts must not expose a vertical drag control');
  assert.ok(visor.includes('this.cb.alSoltarAlturaAccesorio?.(data.n, value)'));
  assert.ok(assemblyFacade.includes('accessory-surface-elevation.mjs'), 'assembly facade delegates surface offsets to its dedicated policy module');
  assert.ok(environment.includes('desnivelMm'), 'the independent surface elevation policy keeps the measured surface offset');
  assert.ok(accessoryPanel.includes('tf.e.altura-accesorio-ayuda'), 'the shared Core accessory panel owns the vertical-offset help text');
  assert.ok(visor.includes('this.cb.alSoltarAccesorio?.(data.n, value)'));
  assert.ok(visor.includes('this.cb.alSoltarLargo?.(data.n, value)'));
  assert.ok(visor.includes('this.cb.alSoltarGiro?.(data.n, value)'));
});


test('both native hinges anchor to the outer face of the manufactured white rim, including frame and wall bands', async () => {
  const source = project({
    opciones: {
      accesorios: [
        { tipo: 'bisagra', dir: 0, largo: 22, pasador: 2.5, separacion: 0.25, entre: 0.25 },
        { tipo: 'bisagra', dir: 180, largo: 22, pasador: 2.5, separacion: 0.25, entre: 0.25 },
      ],
      marco: { activo: true, ancho: 3, grosor: 1 },
      pared: { activa: true, ancho: 1, alto: 3.0 },
    },
    dibujo: [rect(-24, -19, 24, 19)],
  });
  const result = buildThermoformPressedPart(await getRuntime(), source);
  assert.equal(result.supported, true);
  assert.equal(result.accesorios.length, 2);

  // The source drawing is 80 mm wide after conversion. The visible manufactured
  // rim extends a further 3 mm frame + 1 mm wall on each side.
  const maxX = Math.max(...result.contorno.map(([x]) => x));
  assert.ok(Math.abs(maxX - 44) < 0.03, `outer contour should include the 4 mm frame+wall stack; got ${maxX}`);
  const right = result.accesorios[0], left = result.accesorios[1];
  const minX = Math.min(...result.contorno.map(([x]) => x));
  assert.ok(Math.abs(right.ancla[0] - maxX) < 0.03, 'right hinge anchor must sit on the outer face of the visible rim');
  assert.ok(Math.abs(left.ancla[0] - minX) < 0.03, 'left hinge anchor must sit on the outer face of the visible rim');
  assert.deepEqual(result.motor.metadata.accessoryPlacementEnvelopeMm, { drawingBorderMm: 0, frameOuterMm: 3, wallOuterMm: 1, totalMm: 4 });
  assert.ok(right.n[0] > 0.99 && left.n[0] < -0.99, 'both hinges must extend outwards from their respective sides');

  // Validate the actual printable meshes, not only the viewer handles or metadata.
  for (const [index, accessory] of result.accesorios.entries()) {
    assert.ok(distanceToRing(accessory.ancla, result.contorno) < 0.03, `hinge ${index + 1} anchor must touch the outside rim`);
    const hinge = result.piezas.find((part) => part.indiceAccesorio === index && part.accesorio === 'hinge');
    assert.ok(hinge?.malla?.vert instanceof Float32Array, `hinge ${index + 1} must be part of the actual pressed-part mesh`);
    let minProjection = Infinity, maxProjection = -Infinity;
    for (let vertex = 0; vertex < hinge.malla.vert.length; vertex += 3) {
      const projection = (hinge.malla.vert[vertex] - accessory.ancla[0]) * accessory.n[0]
        + (hinge.malla.vert[vertex + 1] - accessory.ancla[1]) * accessory.n[1];
      minProjection = Math.min(minProjection, projection);
      maxProjection = Math.max(maxProjection, projection);
    }
    assert.ok(Math.abs(minProjection + 0.12) < 0.025, `hinge ${index + 1} foot should overlap the outer rim by 0.12 mm; got ${minProjection}`);
    assert.ok(maxProjection > 3, `hinge ${index + 1} barrel must project beyond the white rim; got ${maxProjection}`);
  }
});

test('outward uniform border becomes a dedicated full-solid modifier and extends the default hardware anchor outside', async () => {
  const source = project({
    borde: { ancho: 3, hacia: 'afuera' },
    dibujo: [rect(-24, -19, 24, 19)],
    opciones: { accesorios: [{ tipo: 'cuello', dir: 0, diametro: 10, largo: 10 }], marco: { activo: false, ancho: 0 }, pared: { activa: false, ancho: 0 }, zonasModo: 'clasica' },
  });
  const runtime = await getRuntime();
  const sheet = buildThermoformPrintedSheet(runtime, source);
  assert.equal(sheet.supported, true);
  const border = sheet.zonas.find((zone) => zone.tipo === 'borde');
  assert.ok(border, 'uniform outward border is isolated as a structural modifier');
  const accessories = sheet.accesorios;
  assert.equal(accessories.length, 1);
  assert.ok(distanceToRing(accessories[0].ancla, sheet.contorno) < 1e-3);
  const boundsX = sheet.contorno.map((point) => point[0]);
  const centreX = (Math.min(...boundsX) + Math.max(...boundsX)) / 2;
  assert.ok(accessories[0].ancla[0] > centreX, 'default dir=0 anchor resolves to the outside/right side of the expanded border');
  assert.ok(accessories[0].n[0] > 0.9, 'hardware local +N normal points outside the silhouette');
});

test('bed-mounted threaded neck keeps Z=0 even when a legacy manual height offset is saved', async () => {
  const runtime = await getRuntime();
  const base = project({ opciones: { accesorios: [{ tipo: 'cuello', dir: 90, diametro: 10, largo: 10 }] } });
  const lowered = project({ opciones: { accesorios: [{ tipo: 'cuello', dir: 90, diametro: 10, largo: 10, desnivelMm: -4.5 }] } });
  const baseParts = buildThermoformAccessoryMeshes(runtime, base);
  const loweredParts = buildThermoformAccessoryMeshes(runtime, lowered);
  assert.equal(baseParts.length, loweredParts.length);
  for (let index = 0; index < loweredParts.length; index += 1) {
    assert.equal(loweredParts[index].metadata.userZOffsetMm, -4.5);
    assert.equal(loweredParts[index].metadata.totalZOffsetMm, 0, 'the requested legacy offset must not lift bed-mounted thread hardware');
    assert.ok(Math.abs(loweredParts[index].metadata.boundsMm.min[2]) < 1e-4, `${loweredParts[index].role} must sit on Z=0`);
    assert.equal(loweredParts[index].metadata.bedContactConstraint?.onBed, true);
    assert.ok(Math.abs(loweredParts[index].malla.vert[2] - baseParts[index].malla.vert[2]) < 1e-4,
      'a saved vertical offset must not move a bed-mounted thread part away from the bed');
  }
});

test('thread tower and hinge keep real production vertices on Z=0 even with a raised artwork height field', async () => {
  const runtime = await getRuntime();
  const source = project({ opciones: { accesorios: [
    { tipo: 'rosca', dir: 90, diametro: 10, alto: 6, desnivelMm: 8 },
    { tipo: 'bisagra', dir: 270, largo: 22, pasador: 2.5, separacion: 0.25, entre: 0.25, desnivelMm: 8 },
  ] } });
  const heightField = {
    nx: 256, ny: 256, x0: -64, y0: -64, paso: 0.5,
    H: new Float32Array(256 * 256).fill(8),
    T: new Float32Array(256 * 256).fill(1.2),
    etiqueta: new Int16Array(256 * 256).fill(0),
  };
  const parts = buildThermoformAccessoryMeshes(runtime, source, null, null, heightField);
  const thread = parts.find((part) => part.tipo === 'rosca' && part.role === 'rosca');
  const hinge = parts.find((part) => part.tipo === 'bisagra' && part.role === 'hinge');
  assert.ok(thread && hinge, 'both physical accessory meshes must be generated');
  for (const part of [thread, ...parts.filter((item) => item.tipo === 'bisagra')]) {
    let minimumVertexZ = Infinity;
    for (let index = 2; index < part.malla.vert.length; index += 3) minimumVertexZ = Math.min(minimumVertexZ, part.malla.vert[index]);
    assert.ok(Math.abs(minimumVertexZ) < 1e-4, `${part.role} must touch the actual bed plane at Z=0`);
    assert.ok(Math.abs(part.metadata.boundsMm.min[2]) < 1e-4);
    assert.equal(part.metadata.bedContactConstraint?.onBed, true);
    assert.equal(part.metadata.totalZOffsetMm, 0, 'the sampled artwork height must not lift this hardware');
  }
  assert.ok(thread.metadata.minimumMeasuredOutsideProjectionMm <= -0.30 + 0.002,
    'the M3 thread bridge must overlap the white rim by at least 0.30 mm');
  assert.ok(hinge.metadata.boundsMm.max[2] <= hinge.metadata.verticalFitLimit.contourHeightMm + 1e-4,
    'the hinge top must never exceed the measured contour height');
  assert.equal(hinge.metadata.verticalFitLimit.bottomOnBed, true);
  assert.equal(hinge.metadata.verticalFitLimit.topWithinContour, true);
});


test('pressed hinge rests on the actual assembly bed plane and never rises above the white structural rim', async () => {
  const runtime = await getRuntime();
  const source = project();
  // Artwork is deliberately taller than the white perimeter wall. The hinge
  // must follow the wall, not the tallest coloured region or a metadata proxy.
  source.colores[1].formado = 3.4;
  source.opciones.grosorBase = 1.4;
  source.opciones.pared = { activa: true, ancho: 1, alto: 2.5 };
  const result = buildThermoformPressedPart(runtime, source);
  assert.equal(result.supported, true);
  const bounds = (mesh) => {
    const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    for (let index = 0; index < mesh.vert.length; index += 3) {
      for (let axis = 0; axis < 3; axis += 1) {
        min[axis] = Math.min(min[axis], mesh.vert[index + axis]);
        max[axis] = Math.max(max[axis], mesh.vert[index + axis]);
      }
    }
    return { min, max };
  };
  const base = result.piezas.find((part) => part.accesorio === 'pressed-base');
  const wall = result.piezas.find((part) => part.accesorio === 'pressed-wall');
  const hinge = result.piezas.find((part) => part.accesorio === 'hinge');
  assert.ok(base && wall && hinge, 'pressed base, structural wall and attached hinge must all be present');
  const baseBounds = bounds(base.malla), wallBounds = bounds(wall.malla), hingeBounds = bounds(hinge.malla);
  assert.ok(Math.abs(hingeBounds.min[2] - baseBounds.min[2]) < 1e-4,
    `hinge foot must share the real assembly bed plane (${baseBounds.min[2]}), got ${hingeBounds.min[2]}`);
  assert.ok(Math.abs(hingeBounds.min[2] + 1.4) < 1e-4, 'hinge must follow the 1.4 mm pressed base depth, not local Z=0');
  assert.ok(Math.abs(wallBounds.max[2] - 2.5) < 1e-4, 'white wall top is the actual contour-height reference');
  assert.ok(hingeBounds.max[2] <= wallBounds.max[2] + 1e-4,
    `hinge top must not exceed the physical white rim (${wallBounds.max[2]}), got ${hingeBounds.max[2]}`);
  assert.ok(hingeBounds.max[2] >= wallBounds.max[2] - 0.02,
    'hinge may reach the rim height but must not be artificially shortened when the fitted profile can use the full envelope');
  assert.equal(result.accesorios.find((item) => item.tipo === 'bisagra')?.totalZOffsetMm, -1.4,
    'viewer accessory handle must report the same physical Z placement as the printable hinge mesh');
});

test('mirrored rear laminate contains only attached face geometry and the native rear neck half', async () => {
  const runtime = await getRuntime();
  const source = project({ opciones: { atras: 'espejo' } });
  const sheet = buildThermoformPrintedSheet(runtime, source);
  const hardware = buildThermoformAccessoryMeshes(runtime, source);
  assert.equal(sheet.supported, true);

  const frontRoles = sheet.cuerpos.map((body) => body.accesorio).filter(Boolean);
  const rearRoles = (sheet.atras?.cuerpos || []).map((body) => body.accesorio).filter(Boolean);
  for (const forbidden of ['neck-cap', 'hinge-pin', 'hinge-coupler', 'neck-rear']) {
    assert.equal(frontRoles.includes(forbidden), false, `front sheet must not contain ${forbidden}`);
  }
  for (const forbidden of ['neck-cap', 'hinge-pin', 'hinge-coupler', 'neck-front']) {
    assert.equal(rearRoles.includes(forbidden), false, `rear sheet must not contain ${forbidden}`);
  }
  assert.ok(frontRoles.includes('neck-front'), 'front sheet keeps its front threaded half');
  const frontExportBodies = sheet.cuerpos.filter((body) => body.malla?.vert instanceof Float32Array);
  assert.ok(frontExportBodies.some((body) => body.accesorio === 'neck-foot'), 'the inboard thread-relieved foot is part of the production laminate');
  const serializedLaminate = escribirProyecto3MF([{ nombre: 'Lámina con herrajes', objetos: [{
    nombre: 'Lámina frontal', partes: frontExportBodies.map((body) => ({
      nombre: body.accesorio || `Color ${body.color + 1}`, color: source.colores?.[body.color]?.color || '#8795a5', malla: body.malla,
    }))
  }] }], { titulo: 'PCP exported neck foot integration', cama: 240 });
  const serializedLaminateEntries = unzipStoredEntries(serializedLaminate.datos);
  const serializedLaminateModel = serializedLaminateEntries.get('3D/Objects/object_1.model') || '';
  assert.ok(serializedLaminateModel, 'the 3MF contains the independent MoldLab Core mesh resource model');
  const serializedLaminateObjects = [...serializedLaminateModel.matchAll(/<object id="(\d+)" type="model">([\s\S]*?)<\/object>/g)];
  assert.equal(serializedLaminateObjects.length, frontExportBodies.length, 'every front laminate body, including the thread-relieved foot, reaches the serialized 3MF');
  for (let index = 0; index < frontExportBodies.length; index += 1) {
    assert.equal((serializedLaminateObjects[index][2].match(/<triangle /g) || []).length, frontExportBodies[index].malla.tri.length / 3, `${frontExportBodies[index].accesorio || 'colour body'} preserves all production triangles in 3MF`);
  }
  assert.ok(rearRoles.includes('neck-rear'), 'rear sheet replaces the reflected front half with the native rear threaded half');
  assert.ok(frontRoles.includes('neck-foot') && rearRoles.includes('neck-foot'), 'the keyed edge foot is present on both faces');
  assert.ok(frontRoles.includes('hinge') && rearRoles.includes('hinge'), 'integral hinge knuckle is reflected to the rear face');

  const rearNeck = (sheet.atras?.cuerpos || []).find((body) => body.accesorio === 'neck-rear');
  const nativeRearNeck = hardware.find((item) => item.role === 'neck-rear');
  assert.ok(rearNeck && nativeRearNeck, 'the rear sheet uses the separately generated rear thread half');
  const expectedRearNeck = reflectTriangleMesh(nativeRearNeck.mallaImpresion || nativeRearNeck.malla, sheet.atras.eje);
  assert.deepEqual(Array.from(rearNeck.malla.vert), Array.from(expectedRearNeck.vert), 'rear neck half must share the exact reflection transform used by the rear laminate');
  assert.deepEqual(Array.from(rearNeck.malla.tri), Array.from(expectedRearNeck.tri));

  const detachable = prepareThermoformAccessoryExportParts(hardware).map((item) => item.role);
  assert.ok(detachable.includes('neck-cap'), 'threaded cap remains exportable as a separate part');
  assert.ok(detachable.includes('hinge-pin') && detachable.includes('hinge-coupler'), 'loose hinge components remain exportable separately');
  assert.ok((sheet.atras?.cuerpos || []).every((body) => {
    const vertices = body.malla.vert;
    let maxZ = -Infinity;
    for (let index = 2; index < vertices.length; index += 3) maxZ = Math.max(maxZ, vertices[index]);
    return maxZ < 10;
  }), 'the rear sheet no longer contains the raised detachable cap/handle that created the empty Z-layer interval');

  const toManifold = (mesh) => runtime.Manifold.ofMesh({ numProp: 3, triVerts: mesh.tri, vertProperties: mesh.vert });
  for (const [side, bodies] of [['front', sheet.cuerpos], ['rear', sheet.atras.cuerpos]]) {
    const solids = bodies.map((body) => toManifold(body.malla));
    let assembly;
    try {
      assembly = runtime.Manifold.union(solids);
      assert.equal(assembly.status(), 'NoError', `${side} laminate manifold assembly must remain valid`);
      const connected = assembly.decompose();
      assert.equal(connected.length, 1, `${side} laminate and attached accessories must form one connected solid, with no floating islands`);
      for (const component of connected) component.delete();
    } finally {
      assembly?.delete();
      for (const solid of solids) solid.delete();
    }
  }
});

test('downloaded 3MF contains native per-zone modifier meshes and slicer settings without replacing Snapmaker U1', async () => {
  const source = project();
  const sheet = await ejecutar(await getRuntime(), 'generar', { diseno: source, partes: ['lamina'], strictNative: true });
  assert.equal(sheet.motor?.id, 'moldlab-core');
  assert.ok(sheet.zonas.length >= 2, 'MoldLab must deliver native modifier zones to the download path');
  const borderZone = sheet.zonas.find((zone) => zone.tipo === 'borde');
  assert.ok(borderZone, 'the structural border must have its own modifier, separate from decorative colour zones');
  const borderAdjustments = ajustesDeZona(borderZone);
  assert.equal(borderAdjustments.top_shell_layers, 3);
  assert.equal(borderAdjustments.bottom_shell_layers, 2);
  assert.equal(borderAdjustments.sparse_infill_density, '40%');
  assert.equal(borderAdjustments.sparse_infill_pattern, undefined, 'the structural border must inherit the active slicer process pattern');
  const byColour = new Map();
  for (const body of sheet.cuerpos) {
    if (body.accesorio) continue;
    const old = byColour.get(body.color);
    byColour.set(body.color, old ? { ...old, malla: { vert: Float32Array.from([...old.malla.vert, ...body.malla.vert]), tri: Uint32Array.from([...old.malla.tri, ...Array.from(body.malla.tri, (v) => v + old.malla.vert.length / 3)]) } } : { nombre: `Color ${body.color + 1}`, color: source.colores[body.color]?.color, malla: body.malla });
  }
  const normalParts = [...byColour.values()];
  const modifierParts = sheet.zonas.map((zone) => ({ nombre: `Zona ${zone.tipo || zone.k}`, color: source.colores[zone.k]?.color, malla: zone.malla, modificador: true, ajustes: ajustesDeZona(zone) }));
  const exportResult = escribirProyecto3MF([{ nombre: 'Lámina MoldLab', cambios: [], objetos: [{ nombre: 'Lámina', partes: [...normalParts, ...modifierParts] }] }], { titulo: 'MoldLab native per-zone settings', cama: 240 });
  const entries = unzipStoredEntries(exportResult.datos);
  const modelSettings = entries.get('Metadata/model_settings.config') || '';
  const projectSettings = entries.get('Metadata/project_settings.config') || '';
  assert.equal((modelSettings.match(/subtype="modifier_part"/g) || []).length, sheet.zonas.length, 'one real 3MF modifier part per generated MoldLab zone');
  assert.ok(modelSettings.includes('key="sparse_infill_pattern" value="honeycomb"') || modelSettings.includes('key="sparse_infill_pattern" value="gyroid"'));
  assert.ok(modelSettings.includes('key="sparse_infill_density" value="30%"'), 'the laminate zone must carry the legacy 30% infill recipe');
  assert.ok(modelSettings.includes('key="sparse_infill_density" value="40%"'), 'raised colour zones must carry the legacy 40% infill recipe');
  assert.ok(modelSettings.includes('key="wall_loops" value="3"'), 'raised and border zones must carry their wall count');
  assert.ok(modelSettings.includes('key="top_shell_layers" value="0"') && modelSettings.includes('key="bottom_shell_layers" value="0"'), 'decorative colour modifiers retain the zero-shell legacy recipe');
  assert.ok(modelSettings.includes('key="top_shell_layers" value="3"') && modelSettings.includes('key="bottom_shell_layers" value="2"'), 'the structural border carries exactly three top and two bottom solid layers');
  const filamentSettings = JSON.parse(projectSettings);
  assert.ok(Array.isArray(filamentSettings.filament_colour) && filamentSettings.filament_colour.length > 0, 'project carries the model palette to avoid geometry-only imports');
  assert.deepEqual(Object.keys(filamentSettings), ['filament_colour'], 'project must not embed printer or process presets');
  assert.ok(!/printer_model|printer_settings_id|filament_settings_id|print_settings_id|default_print_profile|Bambu Lab A1|Generic PLA/i.test(projectSettings), '3MF must leave active machine and process presets untouched');
  const buffers = transferibles(sheet);
  for (const zone of sheet.zonas) assert.ok(buffers.includes(zone.malla.vert.buffer), 'modifier mesh must survive worker transfer and reach the actual export flow');
});

test('native MoldLab height field honours the requested grid resolution and legacy ramp/rounded smoothing passes', async () => {
  const runtime = await getRuntime();
  const base = project({ opciones: { accesorios: [], atras: null, marco: { activo: false, ancho: 0 }, pared: { activa: false, ancho: 0 }, molde: { motor: 'rejilla', muro: 8, base: 6, juego: 0.3, pines: 'ninguno' }, resolucion: 0.4, anchoSuavizado: 1.6 } });
  const recto = buildThermoformPrintedSheet(runtime, { ...base, opciones: { ...base.opciones, suavizado: 'recto' } });
  const rampa = buildThermoformPrintedSheet(runtime, { ...base, opciones: { ...base.opciones, suavizado: 'rampa' } });
  const redondeado = buildThermoformPrintedSheet(runtime, { ...base, opciones: { ...base.opciones, suavizado: 'redondeado' } });
  for (const result of [recto, rampa, redondeado]) {
    assert.equal(result.supported, true);
    assert.equal(result.campo.modoRejilla, true);
    assert.equal(result.campo.algoritmo, 'moldlab-height-field-v1');
    assert.ok(result.campo.paso >= 0.4 - 1e-6);
    assert.equal(result.campo.resolucionSolicitada, 0.4);
  }
  assert.equal(recto.campo.pasadasSuavizado, 0);
  assert.equal(rampa.campo.pasadasSuavizado, 1);
  assert.equal(redondeado.campo.pasadasSuavizado, 3);
  assert.notDeepEqual([...recto.campo.H], [...rampa.campo.H]);
  assert.notDeepEqual([...rampa.campo.H], [...redondeado.campo.H]);
});

test('native rear pressed part handles rounded and flat back modes in the professional worker', async () => {
  const source = project();
  for (const mode of ['lisa', 'redondeada']) {
    const result = await ejecutar(await getRuntime(), 'formaAtras', { diseno: source, atras: mode });
    assert.equal(result.motor?.id, 'moldlab-core', `rear ${mode} should be native`);
    assert.equal(result.motor?.version, '2.65.0');
    assert.equal(result.motor?.input, `thermoform-rear-${mode}`);
    assertMeshes(result.piezas, `rear ${mode}`);
  }
});

test('two-sided vector project keeps the rear axis and exports both laminate sides through worker transferables', async () => {
  const source = project({ opciones: { atras: 'espejo' } });
  const result = await ejecutar(await getRuntime(), 'generar', { diseno: source, partes: ['lamina'] });
  assert.equal(result.motor?.id, 'moldlab-core');
  assert.ok(result.atras?.eje);
  assert.equal(result.atras.cuerpos.length, result.cuerpos.length);
  assert.equal(result.atras.zonas.length, result.zonas.length, 'mirrored rear laminate must carry its own per-zone modifier meshes');
  const buffers = transferibles(result);
  assert.ok(buffers.length > 0);
  assert.equal(new Set(buffers).size, buffers.length, 'no duplicate transferable buffers');
  for (const body of result.atras.cuerpos) assert.ok(buffers.includes(body.malla.vert.buffer));
  for (const zone of result.zonas) assert.ok(buffers.includes(zone.malla.vert.buffer), 'front modifier buffers must be transferable');
  for (const zone of result.atras.zonas) assert.ok(buffers.includes(zone.malla.vert.buffer), 'rear modifier buffers must be transferable');
});

test('inward relief remains native and produces negative pressed height without corrupting the sheet grid', async () => {
  const source = project({
    opciones: { accesorios: [], atras: null, suavizado: 'recto' },
    regiones: [{ poligonos: [rect(-16, -12, 16, 12)] }],
    colores: [{ nombre: 'Azul', color: '#2255cc', formado: 2.5, sentido: 'adentro', incluir: true, impresion: 0 }],
    dibujo: [rect(-20, -16, 20, 16)],
  });
  const runtime = await getRuntime();
  const pressed = buildThermoformPressedPart(runtime, source);
  const sheet = buildThermoformPrintedSheet(runtime, source);
  assert.equal(pressed.supported, true);
  assert.equal(sheet.supported, true);
  assert.ok(pressed.piezas.length > 0 && sheet.cuerpos.length > 0);
  assert.ok(Math.min(...sheet.campo.H) < 0, 'inward relief must remain negative in viewer field');
});

test('image expansion and the former grid tooling option are handled natively by MoldLab', async () => {
  const runtime = await getRuntime();
  const noBorder = project({ opciones: { cuidarImagen: true } });
  assert.deepEqual(thermoformProductionSupport(noBorder, 'pressed'), { supported: true, reason: null });
  const unchanged = buildThermoformPressedPart(runtime, noBorder);
  assert.equal(unchanged.motor?.id, 'moldlab-core');
  assert.equal(unchanged.motor?.metadata?.imageExpander?.applied, false);
  assert.ok(unchanged.comprobaciones.some((entry) => entry.code === 'IMAGE_EXPANDER_REQUIRES_OUTWARD_BORDER'));

  const source = project({
    opciones: { cuidarImagen: true, anchoExpansor: 3, accesorios: [], atras: null, suavizado: 'recto',
      marco: { activo: false, ancho: 0, grosor: 1, color: 0 }, pared: { activa: false, ancho: 0, alto: 0 },
      molde: { motor: 'rejilla', muro: 8, base: 6, juego: 0.3, pines: 'ninguno', tornillos: false, respiraderos: false, refuerzo: false } },
    regiones: [
      { poligonos: [rect(-25, -20, 25, 20), rect(-16, -11, 16, 11).reverse()] },
      { poligonos: [rect(-16, -11, 16, 11)] },
    ],
    colores: [
      { nombre: 'Borde exterior', color: '#8b4b25', formado: 2.4, sentido: 'afuera', incluir: true, impresion: 0 },
      { nombre: 'Figura', color: '#e6c49b', formado: 3, sentido: 'afuera', incluir: true, impresion: 0.4 },
    ],
    dibujo: [rect(-24, -19, 24, 19)],
    borde: { ancho: 3, hacia: 'afuera' },
  });
  assert.deepEqual(thermoformProductionSupport(source, 'pressed'), { supported: true, reason: null });
  assert.deepEqual(thermoformProductionSupport(source, 'sheet'), { supported: true, reason: null });
  const pressed = buildThermoformPressedPart(runtime, source);
  const sheet = buildThermoformPrintedSheet(runtime, source);
  const tooling = buildThermoformVectorMoulds(runtime, source);
  assert.equal(pressed.motor?.id, 'moldlab-core');
  assert.equal(sheet.motor?.id, 'moldlab-core');
  assert.equal(tooling.motor?.id, 'moldlab-core');
  assert.equal(pressed.motor.metadata.imageExpander.applied, true);
  assert.equal(sheet.motor.metadata.imageExpander.applied, true);
  assert.ok(pressed.piezas.some((body) => body.accesorio === 'image-expander-foot'));
  assert.ok(pressed.piezas.some((body) => body.accesorio === 'image-expander-ramp'));
  assert.ok(sheet.cuerpos.some((body) => body.accesorio === 'laminate-expander-band'));
  assert.ok(tooling.moldes.macho.malla.tri.length > 0);

  const grid = project({ opciones: { molde: { motor: 'rejilla' } } });
  assert.deepEqual(thermoformProductionSupport(grid, 'sheet'), { supported: true, reason: null });
  const gridResult = await ejecutar(runtime, 'generar', { diseno: grid, partes: ['lamina', 'moldes'], strictNative: true });
  assert.equal(gridResult.motor?.id, 'moldlab-core', 'legacy grid selection must be rebuilt by the native engine');
  assert.ok(gridResult.moldes?.macho?.malla?.tri?.length > 0);
  assert.ok(gridResult.moldes?.hembra?.malla?.tri?.length > 0);
  assert.equal(gridResult.moldes.forma, 'height-field-MoldLab', 'grid mode must generate actual native height-field mould solids');
  assert.ok(!gridResult.comprobaciones.some((entry) => entry.code === 'MOLDLAB_REPLACES_LEGACY_GRID'), 'native grid mode must not report that it was replaced by parametric tooling');
});


test('guided automatic mode preserves native image-expander geometry and never falls back to legacy', async () => {
  const source = project({
    opciones: { cuidarImagen: true, anchoExpansor: 2, accesorios: [], atras: null, suavizado: 'recto',
      marco: { activo: false, ancho: 0, grosor: 1 }, pared: { activa: false, ancho: 0, alto: 0 },
      molde: { motor: 'nuevo', muro: 8, base: 6, juego: 0.3, pines: 'ninguno', tornillos: false, respiraderos: false, refuerzo: false } },
    regiones: [{ poligonos: [rect(-25, -20, 25, 20), rect(-16, -11, 16, 11).reverse()] }, { poligonos: [rect(-16, -11, 16, 11)] }],
    colores: [
      { nombre: 'Borde', color: '#884422', formado: 2.5, sentido: 'afuera', incluir: true, impresion: 0 },
      { nombre: 'Interior', color: '#edcfaa', formado: 3, sentido: 'afuera', incluir: true, impresion: 0.4 },
    ],
    dibujo: [rect(-24, -19, 24, 19)], borde: { ancho: 2, hacia: 'afuera' },
  });
  const wasm = await getRuntime();
  const pressed = await ejecutar(wasm, 'forma', { diseno: source, strictNative: true });
  const sheet = await ejecutar(wasm, 'generar', { diseno: source, partes: ['lamina'], strictNative: true });
  assert.equal(pressed.motor?.id, 'moldlab-core');
  assert.equal(sheet.motor?.id, 'moldlab-core');
  assert.equal(pressed.motor.metadata.imageExpander.applied, true);
  assert.equal(sheet.motor.metadata.imageExpander.applied, true);
});

test('professional MoldLab bridge repairs a self-crossing raster hole without falling back to legacy geometry', async () => {
  const vertices = Array.from({ length: 5 }, (_, index) => {
    const vertex = [0, 2, 4, 1, 3][index];
    const angle = -Math.PI / 2 + (2 * Math.PI * vertex / 5);
    return [6 * Math.cos(angle), 6 * Math.sin(angle)];
  }).reverse();
  const source = project({
    opciones: { accesorios: [], atras: null, suavizado: 'recto', molde: { motor: 'nuevo', muro: 8, base: 6, juego: 0.3, pines: 'ninguno', tornillos: false, respiraderos: false, refuerzo: false } },
    regiones: [{ poligonos: [rect(-20, -15, 20, 15), vertices] }],
    colores: [{ nombre: 'Verde', color: '#229966', formado: 2.4, incluir: true, impresion: 0 }],
    dibujo: [rect(-24, -19, 24, 19)],
  });
  const runtime = await getRuntime();
  const pressed = buildThermoformPressedPart(runtime, source);
  const sheet = buildThermoformPrintedSheet(runtime, source);
  assert.equal(pressed.supported, true);
  assert.equal(sheet.supported, true);
  assertMeshes(pressed.piezas, 'repaired pressed part');
  assertMeshes(sheet.cuerpos, 'repaired printed sheet');
});


test('overlapping raster holes are repaired by Manifold across every strict automatic production stage', async () => {
  const outer = rect(-30, -30, 30, 30);
  const source = project({
    opciones: {
      accesorios: [], atras: 'lisa', suavizado: 'recto', anchoSuavizado: 0,
      marco: { activo: false, ancho: 0, grosor: 1 },
      pared: { activa: false, ancho: 0, alto: 0 },
      molde: { motor: 'nuevo', muro: 8, base: 6, juego: 0.3, pines: 'ninguno', tornillos: false, respiraderos: false, refuerzo: false },
    },
    regiones: [{ poligonos: [outer, rect(-20, -20, 5, 5).reverse(), rect(-5, -5, 20, 20).reverse()] }],
    colores: [{ nombre: 'Rojo', color: '#ff0000', formado: 2, incluir: true, impresion: 0 }],
    dibujo: [outer],
  });
  source.sourceType = 'imagen';
  source.sourceEngine = 'moldlab-core';
  const wasm = await getRuntime();
  const calls = [
    ['forma', { diseno: source, strictNative: true }, 'pressed'],
    ['generar', { diseno: source, partes: ['lamina'], strictNative: true }, 'sheet'],
    ['formaAtras', { diseno: source, atras: 'lisa', strictNative: true }, 'rear'],
    ['moldes', { diseno: source, strictNative: true }, 'tooling'],
    ['generar', { diseno: source, partes: ['lamina', 'moldes'], strictNative: true }, 'combined-tooling'],
  ];
  for (const [type, payload, stage] of calls) {
    const result = await ejecutar(wasm, type, payload);
    assert.equal(result.motor?.id, 'moldlab-core', `${stage} must never silently fall back to legacy`);
    assert.equal(result.motor?.version, type === 'moldes' && source.opciones.molde?.motor !== 'rejilla' ? '2.63.0' : '2.65.0');
    if (stage === 'pressed' || stage === 'rear') assertMeshes(result.piezas, stage);
    if (stage === 'sheet' || stage === 'combined-tooling') assertMeshes(result.cuerpos, stage);
    if (stage === 'tooling' || stage === 'combined-tooling') assert.ok(result.moldes?.macho?.malla?.tri?.length > 0);
  }
  const direct = buildThermoformVectorMoulds(wasm, source);
  assert.equal(direct.motor?.id, 'moldlab-core');
  assert.ok(direct.moldes?.macho?.malla?.tri?.length > 0);
});


test('outward border is included in the MoldLab manufacturing outline without being duplicated as a frame', async () => {
  const runtime = await getRuntime();
  const sourceOutline = runtime.CrossSection.ofPolygons([rect(-20, -15, 20, 15)]);
  const expandedOutline = sourceOutline.offset(2, 'Round', 2, 32);
  const expandedContours = expandedOutline.toPolygons();
  expandedOutline.delete();
  sourceOutline.delete();
  const source = project({
    opciones: {
      accesorios: [], atras: null, suavizado: 'recto', anchoSuavizado: 0,
      marco: { activo: false, ancho: 0, grosor: 1 },
      pared: { activa: false, ancho: 0, alto: 0 },
      molde: { motor: 'nuevo', muro: 8, base: 6, juego: 0.3, pines: 'ninguno', tornillos: false, respiraderos: false, refuerzo: false },
    },
    regiones: [{ poligonos: expandedContours }],
    colores: [{ nombre: 'Borde', color: '#2255cc', formado: 2.4, incluir: true, impresion: 0 }],
    dibujo: [rect(-20, -15, 20, 15)],
    borde: { ancho: 2, hacia: 'afuera' },
  });
  const pressed = buildThermoformPressedPart(runtime, source);
  const sheet = buildThermoformPrintedSheet(runtime, source);
  assert.equal(pressed.supported, true, 'the expanded outer-border band is part of the design silhouette');
  assert.equal(sheet.supported, true);
  assertMeshes(pressed.piezas, 'pressed part with outside border');
  assertMeshes(sheet.cuerpos, 'sheet with outside border');
  assert.ok(pressed.motor.metadata.outsideBorderWidthMm > 0);
  assert.equal(pressed.motor.metadata.outsideBorderWidthMm, sheet.motor.metadata.outsideBorderWidthMm);
  assert.equal(sheet.motor.metadata.frameWidthMm, 0, 'the editor border must not be duplicated as an additional frame');
});

test('curved raster outside border uses the exact same Manifold offset as the editor', async () => {
  const runtime = await getRuntime();
  const outline = Array.from({ length: 48 }, (_, index) => {
    const angle = (Math.PI * 2 * index) / 48;
    const radius = index % 2 === 0 ? 28 : 24;
    return [Math.cos(angle) * radius, Math.sin(angle) * radius];
  });
  const sourceSection = runtime.CrossSection.ofPolygons([outline], 'Positive');
  const expanded = sourceSection.offset(2.2, 'Round', 2, 24);
  const expandedContours = expanded.toPolygons();
  expanded.delete();
  sourceSection.delete();
  const source = project({
    opciones: {
      accesorios: [], atras: 'lisa', suavizado: 'recto', anchoSuavizado: 0,
      marco: { activo: false, ancho: 0, grosor: 1 },
      pared: { activa: false, ancho: 0, alto: 0 },
      molde: { motor: 'nuevo', muro: 8, base: 6, juego: 0.3, pines: 'ninguno', tornillos: false, respiraderos: false, refuerzo: false },
    },
    regiones: [{ poligonos: expandedContours }],
    colores: [{ nombre: 'Borde irregular', color: '#2255cc', formado: 2.4, incluir: true, impresion: 0 }],
    dibujo: [outline],
    borde: { ancho: 2.2, hacia: 'afuera' },
  });
  const pressed = buildThermoformPressedPart(runtime, source);
  const sheet = buildThermoformPrintedSheet(runtime, source);
  assert.equal(pressed.supported, true, `pressed: ${pressed.reason || pressed.error || ''}`);
  assert.equal(sheet.supported, true, `sheet: ${sheet.reason || sheet.error || ''}`);
  assertMeshes(pressed.piezas, 'curved outside-border pressed part');
  assertMeshes(sheet.cuerpos, 'curved outside-border sheet');
});

test('inward uniform border stays native from pressed part through rear and both tooling halves', async () => {
  const runtime = await getRuntime();
  const sourceOutline = runtime.CrossSection.ofPolygons([rect(-20, -15, 20, 15)], 'Positive');
  const inside = sourceOutline.offset(-2, 'Round', 2, 24);
  const borderBand = sourceOutline.subtract(inside);
  const insidePolygons = inside.toPolygons();
  const borderPolygons = borderBand.toPolygons();
  borderBand.delete(); inside.delete(); sourceOutline.delete();
  const source = project({
    opciones: {
      accesorios: [], atras: 'lisa', suavizado: 'recto', anchoSuavizado: 0,
      marco: { activo: false, ancho: 0, grosor: 1 },
      pared: { activa: false, ancho: 0, alto: 0 },
      molde: { motor: 'nuevo', muro: 8, base: 6, juego: 0.3, pines: 'ninguno', tornillos: false, respiraderos: false, refuerzo: false },
    },
    regiones: [{ poligonos: insidePolygons }, { poligonos: borderPolygons }],
    colores: [
      { nombre: 'Interior', color: '#e8c99e', formado: 2, incluir: true, impresion: 0 },
      { nombre: 'Borde', color: '#a34a23', formado: 1.5, incluir: true, impresion: 0 },
    ],
    dibujo: [rect(-20, -15, 20, 15)],
    borde: { ancho: 2, hacia: 'adentro' },
  });
  const calls = [
    ['forma', { diseno: source, strictNative: true }, 'pressed'],
    ['generar', { diseno: source, partes: ['lamina'], strictNative: true }, 'sheet'],
    ['formaAtras', { diseno: source, atras: 'lisa', strictNative: true }, 'rear'],
    ['moldes', { diseno: source, strictNative: true }, 'tooling'],
    ['generar', { diseno: source, partes: ['lamina', 'moldes'], strictNative: true }, 'combined'],
  ];
  for (const [kind, payload, label] of calls) {
    const result = await ejecutar(runtime, kind, payload);
    assert.equal(result.motor?.id, 'moldlab-core', `${label}: ${result.motor?.id || result.reason || ''}`);
    if (label === 'pressed' || label === 'rear') assertMeshes(result.piezas, label);
    if (label === 'sheet' || label === 'combined') assertMeshes(result.cuerpos, label);
    if (label === 'tooling' || label === 'combined') assert.ok(result.moldes?.macho?.malla?.tri?.length > 0);
  }
});

test('MoldLab still rejects real region overflow when no outward border explains it', async () => {
  const source = project({
    opciones: { accesorios: [], atras: null, marco: { activo: false, ancho: 0, grosor: 1 }, pared: { activa: false, ancho: 0, alto: 0 } },
    regiones: [{ poligonos: [rect(-22, -17, 22, 17)] }],
    colores: [{ nombre: 'Fuera', color: '#cc5522', formado: 2.4, incluir: true, impresion: 0 }],
    dibujo: [rect(-20, -15, 20, 15)],
    borde: null,
  });
  const result = buildThermoformPressedPart(await getRuntime(), source);
  assert.equal(result.supported, false);
  assert.equal(result.reason, 'regions-outside-outline');
});


test('real MoldLab raster editor outside border passes every guided automatic production stage', async () => {
  const runtime = await getRuntime();
  const width = 32, height = 24, etq = new Int16Array(width * height), par = new Int16Array(width * height).fill(-2), fr = new Float32Array(width * height);
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) etq[y * width + x] = x < 16 ? 0 : 1;
  const imported = await buildThermoformRasterEditorMap(runtime, {
    etq, par, fr, w: width, h: height, ancho: 80, nivel: 3, colores: ['#a34a23', '#e8c99e'],
  });
  assert.equal(imported.supported, true);
  const edited = await rebuildThermoformRasterEditorMap(runtime, imported.map, {
    colourMap: [0, 1], colours: ['#a34a23', '#e8c99e'], scaleY: 1,
    border: { width: 2.2, colourIndex: 0, direction: 'outside', holes: null },
  });
  assert.equal(edited.supported, true);
  assert.ok(edited.dibujo?.length, 'the editor must preserve its pre-border source outline');
  const design = {
    nombre: 'Raster exterior border integration', sourceType: 'imagen', sourceEngine: 'moldlab-core',
    regiones: edited.regions.map((region) => ({ poligonos: region.poligonos })),
    colores: edited.regions.map((region, index) => ({ nombre: `Color ${index + 1}`, color: region.color, formado: 2 + index, incluir: true, impresion: 0 })),
    dibujo: edited.dibujo,
    borde: { ancho: 2.2, hacia: 'afuera' },
    opciones: {
      modo: 'altura', apilado: 'filamento', ancho: 80, grosor: 1.2, grosorBase: 1.4,
      suavizado: 'recto', anchoSuavizado: 0,
      marco: { activo: false, ancho: 0, grosor: 1 }, pared: { activa: false, ancho: 0, alto: 0 },
      molde: { motor: 'nuevo', muro: 8, base: 6, juego: 0.3, pines: 'ninguno', tornillos: false, respiraderos: false, refuerzo: false },
      accesorios: [], atras: 'lisa',
    },
  };
  const stages = [
    ['forma', { diseno: design, strictNative: true }, 'pressed'],
    ['generar', { diseno: design, partes: ['lamina'], strictNative: true }, 'sheet'],
    ['formaAtras', { diseno: design, atras: 'lisa', strictNative: true }, 'rear'],
    ['moldes', { diseno: design, strictNative: true }, 'tooling'],
    ['generar', { diseno: design, partes: ['lamina', 'moldes'], strictNative: true }, 'combined-tooling'],
  ];
  for (const [kind, payload, label] of stages) {
    const result = await ejecutar(runtime, kind, payload);
    assert.equal(result.motor?.id, 'moldlab-core', `${label} stage must stay in MoldLab`);
    assert.equal(result.motor?.version, kind === 'moldes' && design.opciones.molde?.motor !== 'rejilla' ? '2.63.0' : '2.65.0');
    if (label === 'pressed' || label === 'rear') assertMeshes(result.piezas, label);
    if (label === 'sheet' || label === 'combined-tooling') assertMeshes(result.cuerpos, label);
    if (label === 'tooling' || label === 'combined-tooling') assert.ok(result.moldes?.macho?.malla?.tri?.length > 0);
  }
});

test('automatic grid option builds native Manifold height-field mould halves, loose pins and vents', async () => {
  const runtime = await getRuntime();
  const source = project({
    opciones: {
      accesorios: [{ tipo: 'argolla', dir: 0, diametro: 7, grosor: 2.2 }], atras: null, suavizado: 'rampa', anchoSuavizado: 0.8,
      marco: { activo: false, ancho: 0, grosor: 1 }, pared: { activa: false, ancho: 0, alto: 0 },
      molde: { motor: 'rejilla', muro: 8, base: 5, holgura: 0.2, pines: 'sueltos', diametroPin: 4, holguraPin: 0.25, altoPin: 6, respiraderos: true, diametroRespiradero: 1.0 },
      resolucion: 0.6,
    },
    regiones: [{ poligonos: [rect(-18, -12, 18, 12)] }],
    colores: [{ nombre: 'Terracota', color: '#9b4c2c', formado: 2.5, incluir: true, impresion: 0 }],
    dibujo: [rect(-20, -14, 20, 14)],
  });
  const result = await ejecutar(runtime, 'generar', { diseno: source, partes: ['lamina', 'moldes'], strictNative: true });
  assert.equal(result.motor?.id, 'moldlab-core');
  assert.equal(result.motor?.version, '2.65.0');
  assert.equal(result.motor?.input, 'thermoform-native-height-field-tooling');
  assert.equal(result.moldes?.forma, 'height-field-MoldLab');
  assert.ok(result.moldes.macho.volumen > 0 && result.moldes.hembra.volumen > 0);
  assertMeshes([{ malla: result.moldes.macho.malla }, { malla: result.moldes.hembra.malla }], 'native grid tooling halves');
  assert.equal(result.moldes.pines.metadata.count, 4);
  assert.ok(result.moldes.accesorios.length > 0, 'original native fittings are retained with grid tooling');
  assert.ok(result.campo.margenRejillaMm > 0);
  assert.equal(result.moldes.metadata.pins.mode, 'sueltos');
  assert.ok(result.moldes.metadata.vents.length > 0, 'raised relief plateaus should receive female-cavity vents');
  const transferableBuffers = transferibles(result);
  assert.ok(transferableBuffers.includes(result.moldes.macho.malla.vert.buffer));
  assert.ok(transferableBuffers.includes(result.moldes.hembra.malla.vert.buffer));
  assert.ok(transferableBuffers.includes(result.moldes.pines.malla.vert.buffer));
  assert.ok(result.moldes.accesorios.every((item) => transferableBuffers.includes(item.malla.vert.buffer)));
  assert.equal(new Set(transferableBuffers).size, transferableBuffers.length, 'grid tooling buffers transfer once without duplicates');
});


test('native grid tooling cuts clearance-aware female seats for all eight original attached hardware types', async () => {
  const runtime = await getRuntime();
  const accessories = ['argolla', 'arito', 'rosca', 'gancho', 'cuello', 'bisagra', 'grapa', 'saliente']
    .map((tipo, index) => ({ tipo, dir: index * 45, tamano: 'mediano', diametro: 10, paso: 2,
      largo: 10, largoRosca: 10, pasador: 2.5, separacion: 0.3, entre: 0.2 }));
  const source = project({
    opciones: { accesorios: accessories, atras: null, suavizado: 'recto', grosor: 1.2,
      marco: { activo: true, ancho: 3, grosor: 1 }, pared: { activa: true, ancho: 1, alto: 3.0 },
      molde: { motor: 'rejilla', margen: 12, base: 6, holgura: 0.3, pines: 'ninguno' } },
    colores: [
      { nombre: 'Rojo', color: '#ff0000', formado: 2.4, incluir: true, impresion: 0 },
      { nombre: 'Azul', color: '#0000ff', formado: 2.4, incluir: true, impresion: 0 },
    ],
  });
  const sheet = buildThermoformPrintedSheet(runtime, source);
  const moulds = buildThermoformGridMoulds(runtime, source, sheet.campo);
  assert.equal(moulds.supported, true);
  const seats = moulds.moldes.metadata.hardwareSeats;
  const seatCoverage = validateThermoformHardwareSeatCoverage(moulds.moldes);
  assert.equal(seatCoverage.required, true);
  assert.equal(seatCoverage.ok, true, 'all integral front hardware roles must be covered by real negative female-mould seats');
  assert.equal(seatCoverage.missingCount, 0);
  const attachedRoles = ['argolla', 'arito', 'rosca', 'gancho', 'neck-front', 'hinge', 'saliente-tab'];
  for (const role of attachedRoles) assert.ok(seats.some((seat) => seat.role === role), `missing female negative seat for ${role}`);
  assert.ok(moulds.moldes.metadata.hardwareSeatReview.some((seat) => seat.role === 'neck-foot' && seat.status === 'not-required-below-contact-face'), 'the inboard neck foot is documented as not requiring a female recess below the contact face');
  assert.ok(seats.every((seat) => seat.status === 'cut' && seat.removedVolumeMm3 > 0));
  assert.ok(seats.every((seat) => seat.clearanceMm === 0.3), 'the mould clearance must be applied to each seat');
  assert.ok(seats.every((seat) => seat.rawFootprintAreaMm2 > 0 && seat.footprintAreaMm2 >= seat.rawFootprintAreaMm2), 'the manifest must retain actual footprint and clearance-expanded areas');
  assert.ok(seats.every((seat) => seat.seatCutBoundsMm.maxZ > seat.seatCutBoundsMm.minZ && seat.accessoryBoundsMm.maxZ >= seat.accessoryBoundsMm.minZ), 'each seat records the actual Z cut interval and accessory bounds');
  const ringSeat = seats.find((seat) => seat.role === 'argolla');
  assert.equal(ringSeat.projectedContours, 2, 'the ring opening must remain open in the 2D seat footprint');
  assert.ok(moulds.moldes.metadata.hardwareSeatReview.length >= seats.length);
  const jointIntegrity = validateThermoformAccessoryJointIntegrity(moulds.moldes.accesorios);
  assert.equal(jointIntegrity.ok, true, JSON.stringify(jointIntegrity.failed));
  assert.ok(jointIntegrity.inspectedCount >= 7, 'all native integral accessory joints expose their actual geometric overlap metrics');
  assert.ok(moulds.moldes.hembra.volumen > 0);
  assert.ok(moulds.moldes.accesorios.some((item) => item.role === 'hinge-pin'), 'loose hinge pin stays a separate printable part');
  assert.ok(moulds.moldes.accesorios.some((item) => item.role === 'hinge-coupler'), 'hinge coupler stays a separate printable part');
  assert.ok(moulds.moldes.accesorios.some((item) => item.role === 'grapa-clip'), 'removable U clip stays a separate printable part');
  assert.ok(moulds.moldes.accesorios.some((item) => item.role === 'saliente-clip'), 'removable C clip stays a separate printable part');
});

test('native height-field tooling honours all four legacy registration pin modes', async () => {
  const runtime = await getRuntime();
  const base = project({
    opciones: {
      accesorios: [], atras: null, suavizado: 'recto',
      marco: { activo: false, ancho: 0, grosor: 1 }, pared: { activa: false, ancho: 0, alto: 0 },
      resolucion: 0.8,
    },
  });
  for (const mode of ['ninguno', 'impresos', 'sueltos', 'filamento']) {
    const source = { ...base, opciones: { ...base.opciones, molde: { motor: 'rejilla', base: 5, holgura: 0.2, pines: mode, diametroPin: 4, altoPin: 6, holguraPin: 0.25 } } };
    const result = await ejecutar(runtime, 'generar', { diseno: source, partes: ['lamina', 'moldes'], strictNative: true });
    assert.equal(result.motor?.id, 'moldlab-core', `${mode} must remain in MoldLab`);
    assert.ok(result.moldes.macho.volumen > 0 && result.moldes.hembra.volumen > 0, `${mode} must leave valid mould halves`);
    assert.equal(result.moldes.metadata.pins.mode, mode);
    if (mode === 'sueltos') assert.equal(result.moldes.pines.metadata.count, 4);
    else assert.equal(result.moldes.pines, undefined);
  }
});

test('native grid tooling generates matching rear mould pairs for mirror, flat and rounded modes', async () => {
  const runtime = await getRuntime();
  for (const mode of ['espejo', 'lisa', 'redondeada']) {
    const source = project({
      opciones: { accesorios: [], atras: mode, radioAtras: 2, suavizado: 'recto',
        marco: { activo: true, ancho: 3, grosor: 1 }, pared: { activa: false, ancho: 0 },
        molde: { motor: 'rejilla', margen: 10, base: 6, holgura: 0.3, pines: 'ninguno' } },
      colores: [
        { nombre: 'Rojo', color: '#ff0000', formado: 2, incluir: true, impresion: 0 },
        { nombre: 'Azul', color: '#0000ff', formado: 3, incluir: true, impresion: 0 },
      ],
    });
    const result = await ejecutar(runtime, 'generar', { diseno: source, partes: ['lamina', 'moldes'], strictNative: true });
    assert.equal(result.motor?.id, 'moldlab-core', `${mode} rear grid must stay native`);
    assert.ok(result.moldes?.atras, `${mode} rear mould pair must exist`);
    assertMeshes([{ malla: result.moldes.atras.macho.malla }, { malla: result.moldes.atras.hembra.malla }], `${mode} rear grid tooling`);
    assert.equal(result.moldes.atras.metadata.mode, mode);
    assert.equal(result.moldes.atras.metadata.nativeEngine, 'moldlab-core');
    const buffers = transferibles(result);
    assert.ok(buffers.includes(result.moldes.atras.macho.malla.vert.buffer));
    assert.ok(buffers.includes(result.moldes.atras.hembra.malla.vert.buffer));
    assert.ok(result.comprobaciones.some((check) => check.code === 'MOLDLAB_GRID_TWO_SIDED_NATIVE'));
  }
});

test('native flat and rounded rear grids cut real negative seats for rear-attached catalogue hardware', async () => {
  const runtime = await getRuntime();
  const accessories = [
    { tipo: 'argolla', dir: 0, diametro: 8, grosor: 2.4 },
    { tipo: 'arito', dir: 90, diametro: 7 },
    { tipo: 'gancho', dir: 180, tamano: 'M', cuerpo: 2.2 },
    { tipo: 'rosca', dir: 270, alto: 7, diametroExterior: 6, agujero: 2 },
    { tipo: 'grapa', dir: 225 },
    { tipo: 'saliente', dir: 315, sale: 3, entra: 2 },
    { tipo: 'cuello', dir: 135, diametro: 10, paso: 1.5, largo: 10 },
    { tipo: 'bisagra', dir: 45, largo: 22, pasador: 2.5, separacion: 0.25, entre: 0.25 },
  ];
  for (const mode of ['espejo', 'lisa', 'redondeada']) {
    const source = project({
      regiones: [{ poligonos: [rect(-20, -16, 20, 16)] }],
      dibujo: [rect(-20, -16, 20, 16)],
      colores: [{ nombre: 'Base', color: '#806050', formado: 6, incluir: true, impresion: 0 }],
      opciones: {
        accesorios: accessories, atras: mode, radioAtras: 2, suavizado: 'recto', ancho: 80,
        marco: { activo: true, ancho: 4, grosor: 1 }, pared: { activa: true, ancho: 1, alto: 8.0 },
        molde: { motor: 'rejilla', margen: 10, base: 6, holgura: 0.3, pines: 'ninguno', respiraderos: false },
      },
    });
    const result = await ejecutar(runtime, 'generar', { diseno: source, partes: ['lamina', 'moldes'], strictNative: true });
    const rear = result.moldes.atras;
    const seatCoverage = validateThermoformHardwareSeatCoverage(result.moldes);
    assert.equal(seatCoverage.ok, true, `${mode} rear tooling must cover every required front and rear hardware seat`);
    assert.equal(seatCoverage.missingCount, 0);
    const grapaToolPart = result.moldes.accesorios.find((part) => part.role === 'grapa-clip');
    const grapaLaminatePart = result.cuerpos.find((part) => part.accesorio === 'grapa-labio' && part.indiceAccesorio === 4);
    assert.ok(grapaToolPart?.role === 'grapa-clip', 'the grapa is a separate printable part in the accessory list');
    assert.equal(grapaLaminatePart, undefined, 'no part of the grapa may be fused into the printed laminate');
    assert.equal(result.moldes.metadata.hardwareSeats.some((seat) => seat.role.startsWith('grapa-')), false, 'a loose clip requires no female mould seat');
    if (mode !== 'espejo') assert.equal(rear.metadata.hardwareSeats.some((seat) => seat.role.startsWith('grapa-')), false);
    assert.ok(rear, `${mode} rear tooling exists`);
    const mirrored = mode === 'espejo';
    assert.equal(rear.metadata.method, mirrored ? 'mirrored-native-height-field-tooling' : 'independent-native-rear-silhouette-tooling-with-hardware-seats');
    const cutRoles = new Set(rear.metadata.hardwareSeats.map((seat) => seat.role));
    if (mirrored) {
      assert.deepEqual([...cutRoles].sort(), [...new Set(result.moldes.metadata.hardwareSeats.map((seat) => seat.role))].sort(), 'mirror mode carries the exact front seat set to the rear');
    } else {
      for (const role of ['argolla', 'arito', 'gancho', 'rosca', 'saliente-tab', 'neck-rear', 'neck-foot']) {
        assert.ok(cutRoles.has(role), `${mode} rear tooling has ${role}`);
      }
      assert.ok(rear.metadata.hardwareSeatReview.some((seat) => seat.role === 'hinge' && ['cut', 'not-required-no-female-collision', 'not-required-below-contact-face'].includes(seat.status)),
        `${mode} records the external hinge either with a real recess or as clear of the female contact surface`);
    }
    assert.ok(rear.metadata.hardwareSeats.every((seat) => mirrored
      ? seat.status === 'mirrored' && seat.side === 'rear-mirrored'
      : seat.status === 'cut' && seat.side === 'rear'));
    if (!mirrored) assert.ok(rear.metadata.backingBaseMm > source.opciones.molde.base, 'rear backing is thickened only to preserve the seat floor');
    assertMeshes([{ malla: rear.macho.malla }, { malla: rear.hembra.malla }], `${mode} rear moulds with hardware seats`);
    const buffers = transferibles(result);
    assert.ok(buffers.includes(rear.hembra.malla.vert.buffer), `${mode} rear female seats are transferred to the worker`);
    if (!mirrored) assert.ok(result.comprobaciones.some((check) => check.code === 'MOLDLAB_GRID_REAR_HARDWARE_SEATS'));
  }
});

test('native grid reports when its automatic sampling step is coarsened to fit the geometry budget', async () => {
  const runtime = await getRuntime();
  const source = project({
    opciones: {
      ancho: 600, resolucion: 0.25, accesorios: [], atras: null,
      marco: { activo: false, ancho: 0, grosor: 1 }, pared: { activa: false, ancho: 0, alto: 0 },
      molde: { motor: 'rejilla', margen: 8, base: 5, holgura: 0.2, pines: 'ninguno', respiraderos: false },
    },
  });
  const result = buildThermoformPrintedSheet(runtime, source);
  assert.equal(result.supported, true);
  assert.ok(result.campo.paso > 0.25 + 1e-6);
  assert.equal(result.campo.resolucionLimitada, true);
});

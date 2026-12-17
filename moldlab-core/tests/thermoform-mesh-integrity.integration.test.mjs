import test from 'node:test';
import assert from 'node:assert/strict';
import { loadManifoldRuntime } from '../src/geometry/manifold-runtime.mjs';
import { buildThermoformPrintedSheet } from '../src/integration/thermoform-production-bridge.mjs';
import { buildThermoformAccessoryMeshes } from '../src/integration/thermoform-vector-bridge.mjs';
import { prepareThermoformAccessoryExportParts } from '../src/hardware/accessory-export.mjs';
import {
  auditThermoformMeshAssembly,
  inspectThermoformSolid,
  sanitizeThermoformMeshPayload,
} from '../src/validation/thermoform-mesh-audit.mjs';
import { writeProfessionalProject3MF } from '../src/export/professional-3mf.mjs';

function escribirProyecto3MF(groups, options = {}) {
  return writeProfessionalProject3MF(groups, {
    title: options.titulo || options.title,
    bed: options.cama,
    targetSlicer: options.targetSlicer || 'auto',
  });
}

let runtime;
const getRuntime = async () => (runtime ??= await loadManifoldRuntime());
const rect = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];

function project(overrides = {}) {
  return {
    nombre: 'MoldLab mesh continuity and 3MF parity',
    opciones: {
      modo: 'altura', apilado: 'filamento', ancho: 80, grosor: 1.2, grosorBase: 1.4,
      suavizado: 'rampa', anchoSuavizado: 0.6,
      marco: { activo: true, ancho: 3, grosor: 1 },
      pared: { activa: true, ancho: 1, alto: 3.0 },
      molde: { motor: 'nuevo', muro: 8, base: 6, juego: 0.3, pines: 'ninguno', tornillos: false, respiraderos: false, refuerzo: false },
      accesorios: [
        { tipo: 'cuello', dir: 90, diametro: 10, paso: 1.5, largo: 10, asa: 'reforzado' },
        { tipo: 'bisagra', dir: 270, largo: 22, pasador: 2.5, separacion: 0.25, entre: 0.25 },
      ],
      atras: 'espejo', radioAtras: 2,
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

function unzipStoredEntries(buffer) {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const decoder = new TextDecoder();
  const entries = new Map();
  let offset = 0;
  while (offset + 4 <= bytes.length && view.getUint32(offset, true) === 0x04034b50) {
    const method = view.getUint16(offset + 8, true);
    assert.equal(method, 0, 'deterministic MoldLab 3MF test expects stored ZIP entries');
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

function parseModelMeshes(xml) {
  const objects = [];
  const objectPattern = /<object id="(\d+)" type="model">(?:<metadata\b[^>]*>[\s\S]*?<\/metadata>)*<mesh><vertices>([\s\S]*?)<\/vertices><triangles>([\s\S]*?)<\/triangles><\/mesh><\/object>/g;
  for (const match of xml.matchAll(objectPattern)) {
    const vertices = [];
    const triangles = [];
    for (const vertex of match[2].matchAll(/<vertex x="([^"]+)" y="([^"]+)" z="([^"]+)"\/>/g)) vertices.push(Number(vertex[1]), Number(vertex[2]), Number(vertex[3]));
    for (const triangle of match[3].matchAll(/<triangle v1="(\d+)" v2="(\d+)" v3="(\d+)"\/>/g)) triangles.push(Number(triangle[1]), Number(triangle[2]), Number(triangle[3]));
    objects.push({ id: Number(match[1]), malla: { vert: vertices, tri: Uint32Array.from(triangles) } });
  }
  return objects;
}

function expectedSerialisedCoordinate(value) {
  const rounded = Math.round(Number(value) * 1e4) / 1e4;
  return Object.is(rounded, -0) ? 0 : rounded;
}

function bodyParts(bodies, side, colours) {
  return bodies.map((body, index) => ({
    nombre: `${side} · ${body.accesorio || body.role || body.nombre || `cuerpo ${index + 1}`}`,
    color: colours[body.color]?.color || '#808080',
    malla: body.malla,
  }));
}

function zoneParts(zones, side, colours) {
  return (zones || []).map((zone, index) => ({
    nombre: `${side} · modificador ${zone.tipo || index + 1}`,
    color: colours[zone.k]?.color || '#808080',
    malla: zone.malla,
    modificador: true,
    ajustes: {
      wall_loops: String(zone.paredes ?? 0),
      sparse_infill_density: `${Math.round((zone.k ?? 0) * 10 + 30)}%`,
    },
  }));
}

test('front and mirrored rear sheets remain one watertight connected solid with no consecutive empty Z layers', async () => {
  const native = await getRuntime();
  const sheet = buildThermoformPrintedSheet(native, project());
  assert.equal(sheet.supported, true);
  assert.ok(sheet.atras?.cuerpos?.length, 'mirrored rear sheet must be generated');

  for (const [side, bodies] of [['front', sheet.cuerpos], ['rear', sheet.atras.cuerpos]]) {
    const report = auditThermoformMeshAssembly(native, bodies, { label: `${side} sheet`, layerHeightMm: 0.2 });
    assert.equal(report.ok, true, `${side} audit issues: ${JSON.stringify(report.issues)}`);
    assert.equal(report.manifoldStatus, 'NoError');
    assert.equal(report.componentCount, 1, `${side} must be one connected print body`);
    assert.equal(report.layerCoverage.emptyRuns.length, 0, `${side} cannot contain a run of consecutive empty 0.2 mm Z layers`);
    assert.ok(report.volumeMm3 > 0);
    assert.equal(report.parts.length, bodies.length);
    assert.ok(report.parts.every((part) => part.validSolid), `${side} source parts must be valid Manifold solids`);
  }
});

test('all native neck-cap handle choices are one supported printable solid with continuous Z coverage', async () => {
  const native = await getRuntime();
  for (const handle of ['reforzado', 'aro', 'oreja', 'cabeza', 'no']) {
    const design = project({ opciones: { accesorios: [{ tipo: 'cuello', dir: 90, diametro: 10, paso: 1.5, largo: 10, asa: handle }] } });
    const hardware = buildThermoformAccessoryMeshes(native, design, null);
    const cap = prepareThermoformAccessoryExportParts(hardware).find((item) => item.role === 'neck-cap');
    assert.ok(cap, `neck-cap with handle ${handle} must remain separately printable`);
    const report = inspectThermoformSolid(native, cap.malla, { label: `neck-cap-${handle}`, layerHeightMm: 0.2, requireSingleComponent: true });
    assert.equal(report.ok, true, `${handle} cap issues: ${JSON.stringify(report.issues)}`);
    assert.equal(report.componentCount, 1, `${handle} cap and handle must be joined into one solid`);
    assert.equal(report.layerCoverage.emptyRuns.length, 0, `${handle} cap cannot have a floating upper-handle interval`);
  }
});

test('detachable hinge pin and coupler remain individual printable solids', async () => {
  const native = await getRuntime();
  const design = project();
  const hardware = buildThermoformAccessoryMeshes(native, design, null);
  const separate = prepareThermoformAccessoryExportParts(hardware);
  for (const role of ['hinge-pin', 'hinge-coupler']) {
    const item = separate.find((part) => part.role === role);
    assert.ok(item, `${role} must remain in the separate parts group`);
    const report = inspectThermoformSolid(native, item.malla, { label: role, layerHeightMm: 0.2, requireSingleComponent: true });
    assert.equal(report.ok, true, `${role} issues: ${JSON.stringify(report.issues)}`);
    assert.equal(report.componentCount, 1);
    assert.equal(report.layerCoverage.emptyRuns.length, 0);
  }
});

test('mesh validator reports triangles collapsed by 3MF precision without deleting native faces', () => {
  const mesh = {
    vert: Float32Array.from([0, 0, 0, 1, 0, 0, 0.000001, 0.000001, 0, 0, 1, 0]),
    tri: Uint32Array.from([0, 1, 2, 0, 3, 1]),
  };
  const report = sanitizeThermoformMeshPayload(mesh, 'precision probe');
  assert.equal(report.ok, true);
  assert.ok(report.degenerateAt3mfPrecision >= 1);
  assert.equal(report.mesh.vert, mesh.vert, 'the exact native vertex buffer is preserved');
  assert.equal(report.mesh.tri, mesh.tri, 'the exact native triangle buffer is preserved; no topology is silently deleted');

  const invalid = sanitizeThermoformMeshPayload({ vert: Float32Array.from([0, 0, 0, 1, 0, 0, 0, 1, 0]), tri: Uint32Array.from([0, 1, 9]) }, 'bad indices');
  assert.equal(invalid.ok, false);
  assert.ok(invalid.issues.some((issue) => issue.code === 'triangle-index-out-of-range'));
});


test('vertical Z audit flags even a single truly empty print-layer band', async () => {
  const native = await getRuntime();
  const lower = native.Manifold.cube([4, 4, 1], true).translate([0, 0, 0.5]);
  const upper = native.Manifold.cube([4, 4, 1], true).translate([0, 0, 2.5]);
  const toMesh = (solid) => {
    const source = solid.getMesh();
    const count = source.vertProperties.length / source.numProp;
    const vert = new Float32Array(count * 3);
    for (let index = 0; index < count; index += 1) {
      vert[index * 3] = source.vertProperties[index * source.numProp];
      vert[index * 3 + 1] = source.vertProperties[index * source.numProp + 1];
      vert[index * 3 + 2] = source.vertProperties[index * source.numProp + 2];
    }
    return { vert, tri: Uint32Array.from(source.triVerts) };
  };
  try {
    const report = auditThermoformMeshAssembly(native, [
      { nombre: 'lower block', malla: toMesh(lower) },
      { nombre: 'upper block', malla: toMesh(upper) },
    ], { label: 'intentional Z-gap probe', layerHeightMm: 0.2 });
    assert.equal(report.ok, false);
    assert.ok(report.issues.some((issue) => issue.code === 'assembly-vertical-empty-layer-run'));
    assert.ok(report.layerCoverage.emptyLayers.length > 0);
  } finally { lower.delete(); upper.delete(); }
});

test('3MF round trip preserves every front/rear viewer mesh vertex and triangle index', async () => {
  const native = await getRuntime();
  const design = project();
  const sheet = buildThermoformPrintedSheet(native, design);
  assert.equal(sheet.supported, true);
  const frontParts = [
    ...bodyParts(sheet.cuerpos, 'frente', design.colores),
    ...zoneParts(sheet.zonas, 'frente', design.colores),
  ];
  const rearParts = [
    ...bodyParts(sheet.atras.cuerpos, 'atrás', design.colores),
    ...zoneParts(sheet.atras.zonas, 'atrás', design.colores),
  ];
  const expected = [...frontParts, ...rearParts];
  const exportResult = escribirProyecto3MF([
    { nombre: 'Láminas MoldLab', objetos: [
      { nombre: 'Lámina frontal', partes: frontParts },
      { nombre: 'Lámina trasera', partes: rearParts },
    ] },
  ], { titulo: 'MoldLab front/rear exact geometry handoff', cama: 240 });
  assert.ok(exportResult.datos instanceof Uint8Array);
  const entries = unzipStoredEntries(exportResult.datos);
  const objectXml = entries.get('3D/Objects/object_1.model');
  assert.ok(objectXml, '3MF must contain the MoldLab mesh payload');
  const actual = parseModelMeshes(objectXml);
  assert.equal(actual.length, expected.length, 'every viewer body and modifier must have one 3MF mesh object');

  for (let index = 0; index < expected.length; index += 1) {
    const source = expected[index].malla;
    const saved = actual[index].malla;
    assert.equal(saved.vert.length, source.vert.length, `${expected[index].nombre}: no vertex may be lost`);
    assert.equal(saved.tri.length, source.tri.length, `${expected[index].nombre}: no triangle may be lost`);
    for (let coordinate = 0; coordinate < source.vert.length; coordinate += 1) {
      assert.equal(saved.vert[coordinate], expectedSerialisedCoordinate(source.vert[coordinate]), `${expected[index].nombre}: vertex coordinate ${coordinate} must match the writer's 0.0001 mm precision`);
    }
    assert.deepEqual(Array.from(saved.tri), Array.from(source.tri), `${expected[index].nombre}: triangle index order must remain identical`);
  }

  const rootModel = entries.get('3D/3dmodel.model') || '';
  const productionModel = objectXml;
  const modelSettings = entries.get('Metadata/model_settings.config') || '';
  const componentIds = new Set(actual.map((mesh) => mesh.id));
  const componentRefs = [...rootModel.matchAll(/<component p:path="[^"]+" objectid="(\d+)"\/>/g)];
  assert.equal(entries.has('3D/Objects/object_1.model'), true, 'MoldLab exporter must include its mesh submodel');
  assert.equal(entries.has('3D/_rels/3dmodel.model.rels'), true, 'project exporter must link the production-extension submodel');
  assert.match(rootModel, /p:path="\/3D\/Objects\/object_1\.model"/, 'project root must reference the external production model');
  assert.equal(componentRefs.length, expected.length, 'each exported mesh is referenced from the project assembly');
  for (const reference of componentRefs) assert.ok(componentIds.has(Number(reference[1])), `component reference ${reference[1]} resolves inside the production model`);
  const parentIds = [...rootModel.matchAll(/<object id="(\d+)" type="model">(?:(?!<\/object>)[\s\S])*?<components>/g)].map((match) => Number(match[1]));
  const configuredParentIds = [...modelSettings.matchAll(/<object id="(\d+)">/g)].map((match) => Number(match[1]));
  assert.deepEqual(configuredParentIds, parentIds, 'each exported assembly has a corresponding Orca object-settings record');
  assert.equal((modelSettings.match(/<part id=/g) || []).length, expected.length, 'each serialized mesh has an Orca part-settings record');
  const instanceIds = [...modelSettings.matchAll(/<model_instance>([\s\S]*?)<\/model_instance>/g)].map((match) => match[1]);
  assert.ok(instanceIds.length > 0, 'every build plate stores its object instances');
  assert.ok(instanceIds.every((entry) => /key="object_id"/.test(entry) && /key="instance_id"/.test(entry) && /key="identify_id"/.test(entry)), 'each plate instance carries stable object, instance and identify ids');
  const projectSettings = JSON.parse(entries.get('Metadata/project_settings.config') || '{}');
  assert.ok(Array.isArray(projectSettings.filament_colour) && projectSettings.filament_colour.length > 0, 'project exports its own colour palette');
  assert.deepEqual(Object.keys(projectSettings), ['filament_colour'], 'no machine, process or filament presets are embedded');
  assert.ok(modelSettings.includes('modifier_part'), 'per-zone modifier parts must remain in the project');
  const roundTripFront = actual.slice(0, frontParts.length).filter((_, index) => !frontParts[index].modificador).map((mesh, index) => ({ nombre: frontParts[index].nombre, malla: { vert: Float32Array.from(mesh.malla.vert), tri: mesh.malla.tri } }));
  const roundTripRear = actual.slice(frontParts.length).filter((_, index) => !rearParts[index].modificador).map((mesh, index) => ({ nombre: rearParts[index].nombre, malla: { vert: Float32Array.from(mesh.malla.vert), tri: mesh.malla.tri } }));
  for (const [side, bodies] of [['front 3MF', roundTripFront], ['rear 3MF', roundTripRear]]) {
    const report = auditThermoformMeshAssembly(native, bodies, { label: side, layerHeightMm: 0.2 });
    assert.equal(report.ok, true, `${side} round trip must retain connected topology and continuous Z: ${JSON.stringify(report.issues)}`);
  }
});

test('3MF writer blocks invalid indices instead of writing a broken mesh', () => {
  const badGroups = [{ nombre: 'Bad', objetos: [{ nombre: 'Bad object', partes: [{ nombre: 'Bad part', malla: {
    vert: Float32Array.from([0, 0, 0, 1, 0, 0, 0, 1, 0]),
    tri: Uint32Array.from([0, 1, 7]),
  } }] }] }];
  assert.throws(() => escribirProyecto3MF(badGroups), /no se puede exportar la malla|No se puede exportar la malla/i);
});

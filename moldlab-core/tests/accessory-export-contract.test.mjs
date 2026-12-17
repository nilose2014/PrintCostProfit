import test from 'node:test';
import assert from 'node:assert/strict';
import { describeThermoformAccessoryForExport, isSeparatelyPrintableThermoformAccessory as separate, validateThermoformAccessoryExport, validateThermoformHardwareSeatCoverage, validateThermoformAccessoryJointIntegrity } from '../src/hardware/accessory-export.mjs';

const attached = ['argolla', 'arito', 'rosca', 'gancho', 'neck-front', 'neck-rear', 'neck-foot', 'hinge', 'hinge-rear', 'grapa-labio', 'saliente-tab'];
const removable = ['neck-cap', 'hinge-pin', 'hinge-pin-rear', 'hinge-coupler', 'hinge-coupler-rear', 'grapa-clip', 'saliente-clip'];

test('original catalogue components are exported as separate parts only when removable', () => {
  for (const role of attached) assert.equal(separate({ role }), false, `${role} must remain attached to the formed sheet or hardware assembly`);
  for (const role of removable) assert.equal(separate({ role }), true, `${role} must be exported as a separate printable part`);
});

test('explicit family-level flags cannot detach integral lips, tabs or rear neck bodies', () => {
  assert.equal(separate({ role: 'grapa-labio', metadata: { separatePrintablePart: true, printableSeparately: true } }), false);
  assert.equal(separate({ role: 'saliente-tab', metadata: { separatePrintablePart: true, printableSeparately: true } }), false);
  assert.equal(separate({ role: 'neck-rear', side: 'rear', metadata: { printableSeparately: true, separatePrintablePart: true } }), false, 'the rear neck body is integral even when family metadata is stale');
  assert.equal(separate({ role: 'neck-foot-rear', side: 'rear', printableSeparately: true }), false);
  assert.equal(separate({ role: 'hinge-rear', side: 'rear', printableSeparately: true }), false);
  assert.equal(separate({ role: 'grapa-clip-rear', side: 'rear' }), true);
  assert.equal(separate({ role: 'future-removable', metadata: { printableSeparately: true } }), true);
});

test('export descriptor preserves original accessory identity, side and manufacturing parameters', () => {
  const item = { id: 'hinge-1-pin-rear', nombre: 'Bisagra · pasante posterior', tipo: 'bisagra', role: 'hinge-pin-rear', side: 'rear', metadata: { pinDiameterMm: 2.5, radialPlayMm: 0.3 } };
  assert.deepEqual(describeThermoformAccessoryForExport(item), {
    id: item.id, name: item.nombre, type: item.tipo, role: item.role, side: 'rear', printableSeparately: true, metadata: item.metadata, meshReady: false,
  });
});

test('separate printable export builder excludes integral geometry and rejects empty mesh records', async () => {
  const { prepareThermoformAccessoryExportParts } = await import('../src/hardware/accessory-export.mjs');
  const integral = { id: 'neck-foot', role: 'neck-foot', nombre: 'Pie del cuello', metadata: { printableSeparately: true }, malla: { vert: new Float32Array([0, 0, 0]), tri: new Uint32Array([0, 0, 0]) } };
  const empty = { id: 'pin-empty', role: 'hinge-pin', nombre: 'Pasador vacío', malla: { vert: [], tri: [] } };
  const pinMesh = { vert: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]), tri: new Uint32Array([0, 1, 2]) };
  const pin = { id: 'hinge-pin-front', role: 'hinge-pin', side: 'front', nombre: 'Pasador de bisagra', mallaImpresion: pinMesh, metadata: { diameterMm: 2.5 } };
  const rearClip = { id: 'clip-rear', role: 'grapa-clip-rear', side: 'rear', nombre: 'Clip posterior', malla: pinMesh, color: '#123456' };
  const parts = prepareThermoformAccessoryExportParts([integral, empty, pin, rearClip]);
  assert.deepEqual(parts.map((part) => part.id), ['hinge-pin-front', 'clip-rear']);
  assert.equal(parts[0].malla, pinMesh);
  assert.equal(parts[0].nombreVisible, 'Pasador de bisagra');
  assert.deepEqual(parts[0].metadata, { diameterMm: 2.5 });
  assert.equal(parts[1].side, 'rear');
  assert.equal(parts[1].color, '#123456');
});

test('hardware manifest inventories front and rear seats and separates attached from removable items', async () => {
  const { buildThermoformHardwareExportManifest } = await import('../src/hardware/accessory-export.mjs');
  const moulds = {
    metadata: { hardwareSeats: [{ id: 'front-seat-1' }], hardwareSeatReview: [{ code: 'front-review' }] },
    atras: { metadata: { mode: 'rounded', method: 'native-height-field', hardwareSeats: [{ id: 'rear-seat-1' }], hardwareSeatReview: [{ code: 'rear-review' }] } },
    pines: { metadata: { mode: 'four-pins', count: 4 } },
    accesorios: [
      { id: 'neck-front', role: 'neck-front', tipo: 'cuello' },
      { id: 'neck-cap', role: 'neck-cap', tipo: 'cuello' },
      { id: 'hinge-pin-rear', role: 'hinge-pin-rear', tipo: 'bisagra', side: 'rear' },
    ],
  };
  const manifest = buildThermoformHardwareExportManifest(moulds, 'moldlab-core');
  assert.equal(manifest.schema, 'pcp-moldlab-thermoform-hardware-export-1.0');
  assert.equal(manifest.engine, 'moldlab-core');
  assert.deepEqual(manifest.frontSeats, [{ id: 'front-seat-1' }]);
  assert.deepEqual(manifest.rear, { mode: 'rounded', method: 'native-height-field', seats: [{ id: 'rear-seat-1' }], seatReview: [{ code: 'rear-review' }] });
  assert.deepEqual(manifest.registrationPins, { mode: 'four-pins', count: 4 });
  assert.deepEqual(manifest.separatelyPrintable, ['neck-cap', 'hinge-pin-rear']);
  assert.deepEqual(manifest.attachedToSheetOrAssembly, ['neck-front']);
  assert.equal(manifest.exportReview.ok, false, 'missing geometry for a removable catalogue item must be visible in the hand-off manifest');
  assert.deepEqual(manifest.exportReview.missingGeometry.map((item) => item.id), ['neck-cap', 'hinge-pin-rear']);
});


test('export validation blocks missing or malformed removable meshes instead of silently dropping parts', () => {
  const validMesh = { vert: new Float32Array([0,0,0, 1,0,0, 0,1,0]), tri: new Uint32Array([0,1,2]) };
  const review = validateThermoformAccessoryExport([
    { id: 'integral-neck', role: 'neck-rear', metadata: { printableSeparately: true } },
    { id: 'pin-front', role: 'hinge-pin', malla: validMesh },
    { id: 'pin-rear-missing', role: 'hinge-pin-rear', side: 'rear', malla: { vert: [], tri: [] } },
    { id: 'clip-invalid-index', role: 'grapa-clip', malla: { vert: validMesh.vert, tri: new Uint32Array([0,1,99]) } },
  ]);
  assert.equal(review.ok, false);
  assert.equal(review.removableCount, 3);
  assert.equal(review.exportableCount, 1);
  assert.deepEqual(review.missingGeometry.map((item) => item.id), ['pin-rear-missing', 'clip-invalid-index']);
  assert.deepEqual(review.duplicateIds, []);
});

test('export validation detects duplicate removable part ids that would overwrite STL names', () => {
  const mesh = { vert: new Float32Array([0,0,0, 1,0,0, 0,1,0]), tri: new Uint32Array([0,1,2]) };
  const review = validateThermoformAccessoryExport([
    { id: 'pin-1', role: 'hinge-pin', malla: mesh },
    { id: 'pin-1', role: 'hinge-pin-rear', side: 'rear', malla: mesh },
  ]);
  assert.equal(review.ok, false);
  assert.deepEqual(review.duplicateIds, ['pin-1']);
});

test('export validation rejects removable geometry without a stable catalogue id', () => {
  const mesh = { vert: new Float32Array([0,0,0, 1,0,0, 0,1,0]), tri: new Uint32Array([0,1,2]) };
  const review = validateThermoformAccessoryExport([{ role: 'hinge-pin', malla: mesh }]);
  assert.equal(review.ok, false);
  assert.deepEqual(review.missingIdentity, [{ id: '', role: 'hinge-pin', name: 'Pieza de herraje' }]);
  assert.equal(review.exportableCount, 0);
});


test('export validation rejects configured catalogue accessories that the engine did not return', () => {
  const mesh = { vert: new Float32Array([0,0,0, 1,0,0, 0,1,0]), tri: new Uint32Array([0,1,2]) };
  const expected = [{ tipo: 'argolla' }, { tipo: 'bisagra' }, { tipo: 'cuello' }];
  const generated = [
    { id: 'tf-accessory-1-argolla', role: 'argolla', malla: mesh },
    { id: 'tf-accessory-3-neck-cap', role: 'neck-cap', malla: mesh },
  ];
  const review = validateThermoformAccessoryExport(generated, expected);
  assert.equal(review.ok, false);
  assert.deepEqual(review.missingCatalogueAccessories, [{ id: 'tf-accessory-2', type: 'bisagra', index: 1 }]);
});

test('export validation accepts all configured catalogue families when at least one component is generated for each', () => {
  const mesh = { vert: new Float32Array([0,0,0, 1,0,0, 0,1,0]), tri: new Uint32Array([0,1,2]) };
  const expected = [{ tipo: 'argolla' }, { tipo: 'bisagra' }];
  const generated = [
    { id: 'tf-accessory-1-argolla', role: 'argolla', malla: mesh },
    { id: 'tf-accessory-2-hinge', role: 'hinge', malla: mesh },
    { id: 'tf-accessory-2-hinge-pin', role: 'hinge-pin', malla: mesh },
  ];
  const review = validateThermoformAccessoryExport(generated, expected);
  assert.equal(review.ok, true);
  assert.deepEqual(review.missingCatalogueAccessories, []);
});

test('hardware delivery manifest records configured catalogue families absent from the engine result', async () => {
  const { buildThermoformHardwareExportManifest } = await import('../src/hardware/accessory-export.mjs');
  const mesh = { vert: new Float32Array([0,0,0, 1,0,0, 0,1,0]), tri: new Uint32Array([0,1,2]) };
  const manifest = buildThermoformHardwareExportManifest({
    accesorios: [{ id: 'tf-accessory-1-ring', role: 'argolla', tipo: 'argolla', malla: mesh }],
  }, 'moldlab-core', [{ tipo: 'argolla' }, { tipo: 'bisagra' }]);
  assert.equal(manifest.exportReview.ok, false);
  assert.deepEqual(manifest.exportReview.missingCatalogueAccessories, [
    { id: 'tf-accessory-2', type: 'bisagra', index: 1 },
  ]);
});


test('MoldLab export coverage blocks an accessory when its front female-mould seat is missing', () => {
  const moulds = {
    forma: 'height-field-MoldLab',
    metadata: { hardwareSeats: [], hardwareSeatReview: [] },
    accesorios: [{ id: 'tf-accessory-1-ring', role: 'argolla', tipo: 'argolla' }],
  };
  const coverage = validateThermoformHardwareSeatCoverage(moulds);
  assert.equal(coverage.required, true);
  assert.equal(coverage.ok, false);
  assert.equal(coverage.missingCount, 1);
  assert.deepEqual(coverage.front.missing, [{ id: 'tf-accessory-1-ring', role: 'argolla', side: 'front', status: 'missing-seat' }]);
  const review = validateThermoformAccessoryExport(moulds.accesorios, [{ tipo: 'argolla' }], moulds);
  assert.equal(review.ok, false, 'a missing seat must block export even if catalogue geometry exists');
});

test('MoldLab export coverage accepts front and independently cut rear seats for every attached half', () => {
  const moulds = {
    forma: 'height-field-MoldLab',
    metadata: { hardwareSeats: [{ id: 'tf-accessory-1-neck-front', role: 'neck-front', status: 'cut' }, { id: 'tf-accessory-1-neck-foot', role: 'neck-foot', status: 'cut' }] },
    atras: { metadata: { mode: 'redondeada', hardwareSeats: [{ id: 'tf-accessory-1-neck-rear', role: 'neck-rear', status: 'cut' }, { id: 'tf-accessory-1-neck-foot', role: 'neck-foot', status: 'cut' }] } },
    accesorios: [
      { id: 'tf-accessory-1-neck-front', role: 'neck-front', tipo: 'cuello' },
      { id: 'tf-accessory-1-neck-rear', role: 'neck-rear', tipo: 'cuello', side: 'rear' },
      { id: 'tf-accessory-1-neck-foot', role: 'neck-foot', tipo: 'cuello' },
    ],
  };
  const coverage = validateThermoformHardwareSeatCoverage(moulds);
  assert.equal(coverage.ok, true);
  assert.equal(coverage.front.expected, 2);
  assert.equal(coverage.rear.expected, 2);
  assert.equal(coverage.missingCount, 0);
});

test('mirrored rear matrix reuses the matching front seat for its accessory family', () => {
  const moulds = {
    forma: 'height-field-MoldLab',
    metadata: { hardwareSeats: [{ id: 'tf-accessory-1-neck-front', role: 'neck-front', status: 'cut' }, { id: 'tf-accessory-1-neck-foot', role: 'neck-foot', status: 'cut' }] },
    atras: { metadata: { mode: 'espejo', hardwareSeats: [
      { id: 'tf-accessory-1-neck-front', role: 'neck-front', status: 'mirrored' },
      { id: 'tf-accessory-1-neck-foot', role: 'neck-foot', status: 'mirrored' },
    ] } },
    accesorios: [
      { id: 'tf-accessory-1-neck-front', role: 'neck-front', tipo: 'cuello' },
      { id: 'tf-accessory-1-neck-rear', role: 'neck-rear', tipo: 'cuello', side: 'rear' },
      { id: 'tf-accessory-1-neck-foot', role: 'neck-foot', tipo: 'cuello' },
    ],
  };
  const coverage = validateThermoformHardwareSeatCoverage(moulds);
  assert.equal(coverage.ok, true);
  assert.equal(coverage.rear.missing.length, 0);
});

test('seat coverage remains optional for non-grid mould routes without hardware-seat metadata', () => {
  const coverage = validateThermoformHardwareSeatCoverage({ forma: 'vector-MoldLab', accesorios: [{ id: 'tf-accessory-1-ring', role: 'argolla' }] });
  assert.equal(coverage.required, false);
  assert.equal(coverage.ok, true);
});


test('native integral-joint inspection blocks weak overlap, bridge and wall metadata', () => {
  const items = [
    { id: 'ring-1', role: 'argolla', metadata: { nativeParametric: true, minimumOutsideOverlapMm: 0.12, bridgeWidthMm: 1.5 } },
    { id: 'hinge-1', role: 'hinge', metadata: { nativeParametric: true, minimumOutsideOverlapMm: 0, knuckleWallMm: 1.2 } },
    { id: 'neck-foot-1', role: 'neck-foot', metadata: { nativeParametric: true, minimumOutsideOverlapMm: 0.12, footWidthMm: 10 } },
  ];
  const review = validateThermoformAccessoryJointIntegrity(items);
  assert.equal(review.required, true);
  assert.equal(review.ok, false);
  assert.deepEqual(review.failed.map((entry) => entry.id), ['hinge-1']);
  assert.equal(review.failed[0].failed[0].field, 'minimumOutsideOverlapMm');
});

test('export readiness includes native joint integrity without changing legacy non-native manifests', () => {
  const weak = validateThermoformAccessoryExport([
    { id: 'tf-accessory-1-hinge', role: 'hinge', metadata: { nativeParametric: true, minimumOutsideClearanceMm: 0, knuckleWallMm: 1.2 } },
  ]);
  assert.equal(weak.ok, false);
  assert.equal(weak.jointIntegrity.failedCount, 1);
  const legacy = validateThermoformAccessoryExport([{ id: 'tf-accessory-1-hinge', role: 'hinge', metadata: {} }]);
  assert.equal(legacy.ok, true);
  assert.equal(legacy.jointIntegrity.required, false);
});

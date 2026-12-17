import test from 'node:test';
import assert from 'node:assert/strict';
import { loadManifoldRuntime, describeSolid } from '../src/geometry/manifold-runtime.mjs';
import { splitSolidToPrinterBed, segmentRasterMouldSet, summariseSegmentation } from '../src/fabrication/segmented-mould.mjs';
import { exportRasterMould3mfBrowser, exportRasterMouldPackageBrowser } from '../src/export/browser-3mf.mjs';

function readStoredZipEntry(bytes, wanted) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let offset = 0;
  while (offset + 30 <= bytes.length && view.getUint32(offset, true) === 0x04034b50) {
    const nameLength = view.getUint16(offset + 26, true);
    const extraLength = view.getUint16(offset + 28, true);
    const size = view.getUint32(offset + 18, true);
    const name = new TextDecoder().decode(bytes.subarray(offset + 30, offset + 30 + nameLength));
    const start = offset + 30 + nameLength + extraLength;
    if (name === wanted) return bytes.subarray(start, start + size);
    offset = start + size;
  }
  throw new Error(`ZIP entry not found: ${wanted}`);
}

let runtime;
test('real Manifold segmentation creates printable closed parts and registration joints', async () => {
  runtime ??= await loadManifoldRuntime();
  const source = runtime.Manifold.cube([210, 170, 130]);
  const segmentation = splitSolidToPrinterBed(runtime, source, {
    printerBedMm: [120, 100, 90], marginMm: 5,
    addRegistration: true, connectorCount: 2,
    connectorDiameterMm: 5, connectorPinLengthMm: 8,
    connectorClearanceMm: 0.3, connectorEdgeInsetMm: 8,
  });
  try {
    assert.ok(segmentation.totalParts > 1);
    assert.equal(segmentation.parts.length, segmentation.totalParts);
    assert.ok(segmentation.complete);
    assert.ok(segmentation.parts.every((part) => part.report.status === 'NoError'));
    assert.ok(segmentation.parts.every((part) => part.fitBed));
    assert.ok(segmentation.parts.every((part) => part.sizeMm.every((size, axis) => size <= [120, 100, 90][axis] - 10 + 1e-3)));
    assert.ok(segmentation.connectorInterfaces > 0);
    assert.ok(segmentation.connectorCount > 0);
    assert.ok(segmentation.parts.every((part) => describeSolid(part.solid).volumeMm3 > 0));
    for (const part of segmentation.parts) {
      const components = part.solid.decompose();
      assert.equal(components.length, 1, `${part.id} must remain one connected solid with open blind sockets`);
      components.forEach((component) => component.delete());
    }
  } finally {
    segmentation.dispose();
    source.delete();
  }
});

test('segmentation planner summary reports fit and connector data', async () => {
  runtime ??= await loadManifoldRuntime();
  const source = runtime.Manifold.cube([80, 60, 20]);
  const segmentation = splitSolidToPrinterBed(runtime, source, { printerBedMm: [50, 50, 40], marginMm: 4, connectorPinLengthMm: 6 });
  try {
    const summary = summariseSegmentation({
      enabled: true, male: segmentation, female: segmentation, colourComponents: [],
      summary: { connectorInterfaces: segmentation.connectorInterfaces * 2, connectorCount: segmentation.connectorCount * 2, allFitBed: segmentation.complete },
      warnings: segmentation.warnings,
    });
    assert.ok(summary.enabled);
    assert.ok(summary.totalParts >= segmentation.totalParts * 2);
    assert.equal(summary.allFitBed, segmentation.complete);
  } finally {
    segmentation.dispose();
    source.delete();
  }
});

test('a rotated source solid is not split when an orthogonal orientation fits the bed', async () => {
  runtime ??= await loadManifoldRuntime();
  const source = runtime.Manifold.cube([150, 50, 40]);
  const segmentation = splitSolidToPrinterBed(runtime, source, { printerBedMm: [100, 160, 100], marginMm: 5, addRegistration: true });
  try {
    assert.equal(segmentation.totalParts, 1);
    assert.equal(segmentation.parts[0].printOrientation.fits, true);
    assert.deepEqual(segmentation.parts[0].printOrientation.orientedSizeMm, [50, 150, 40]);
  } finally { segmentation.dispose(); source.delete(); }
});

test('segmentation validates printer envelope and preserves source solid ownership', async () => {
  runtime ??= await loadManifoldRuntime();
  const source = runtime.Manifold.cube([10, 10, 10]);
  assert.throws(() => splitSolidToPrinterBed(runtime, source, { printerBedMm: [10, 10, 10], marginMm: 6 }), /usable print volume/);
  assert.equal(source.status(), 'NoError');
  source.delete();
});


test('complete mould segmentation exports positioned 3MF bodies and per-block STL kit', async () => {
  runtime ??= await loadManifoldRuntime();
  const male = runtime.Manifold.cube([150, 120, 40]);
  const frame = runtime.Manifold.cube([150, 120, 10]);
  const female = runtime.Manifold.cube([150, 120, 40]);
  const colour = runtime.Manifold.cube([150, 120, 12]).translate([0, 0, 12]);
  const mould = {
    version: '2.7.0',
    male: { id: 'male', name: 'Positive former', solid: male, summary: describeSolid(male) },
    maleFrame: { id: 'frame', name: 'Backing frame', color: '#AAB4BE', solid: frame },
    female: { id: 'female', name: 'Negative cavity', solid: female, summary: describeSolid(female) },
    multicolorComponents: [{ id: 'region-red', name: 'Red region', color: '#FF0000', channel: 1, solid: colour, heightMm: 12 }],
    project: { plate: { width: 150, depth: 120, thickness: 1.6 }, printMode: 'multicolor', channelCount: 2, regions: [], tooling: {} },
    metadata: { vacuumVentilation: { ventCount: 0, channelCount: 0, vents: [], channels: [] } },
    source: {}, scaling: {}, readiness: { ok: true, errors: [], warnings: [] },
    releaseAnalysis: { warnings: [], summary: { recommendedAxis: 'Z', undercutFaces: 0, undercutAreaPercent: 0, lowDraftAreaPercent: 0 } },
    notices: [],
  };
  const segmentation = segmentRasterMouldSet(runtime, mould, {
    printerBedMm: [90, 80, 60], marginMm: 4,
    connectorCount: 2, connectorDiameterMm: 4,
    connectorPinLengthMm: 6, connectorClearanceMm: 0.3,
  });
  mould.segmentation = segmentation;
  try {
    assert.ok(segmentation.summary.totalParts > 3);
    assert.ok(segmentation.summary.allFitBed);
    assert.ok(segmentation.summary.printPlateCount >= 1);
    assert.equal(segmentation.summary.printPlacedCount, segmentation.summary.totalParts);
    assert.equal(segmentation.summary.printUnplacedCount, 0);
    assert.equal(segmentation.summary.nestingMode, 'concave-outline-polygon-distance');
    assert.equal(segmentation.summary.printability.analyzedPartCount, segmentation.summary.totalParts);
    assert.ok(segmentation.summary.printability.totalSurfaceAreaMm2 > 0);
    assert.ok(segmentation.summary.printability.weightedOverhangRiskPercent >= 0);
    assert.ok(segmentation.printability.every((part) => part.surfaceAreaMm2 > 0));
    assert.ok(segmentation.male.parts.every((part) => part.footprintPolygonMm.length >= 3));
    assert.ok(segmentation.female.parts.every((part) => part.footprintPolygonMm.length >= 3));
    assert.equal(new Set(segmentation.printLayout.placements && Object.keys(segmentation.printLayout.placements)).size, segmentation.summary.totalParts);
    const model3mf = exportRasterMould3mfBrowser(mould, { title: 'Segmented proof', bedSizeMm: 300 });
    const modelText = new TextDecoder().decode(model3mf);
    assert.match(modelText, /Backing frame/);
    assert.match(modelText, /Red region/);
    assert.match(modelText, /Negative/);
    const machineName = 'PCP Segmented Test Machine';
    const processName = 'PCP Segmented Test Process';
    const filaments = [0, 1].map((index) => ({
      name: `PLA ${index + 1}`,
      settings: { filament_type: 'PLA', nozzle_temperature: 210, bed_temperature: 60 },
    }));
    const bedProfile = {
      slicer: 'creality', width: 90, depth: 80, minX: 0, minY: 0, maxX: 90, maxY: 80,
      activeProfiles: {
        complete: true,
        machine: { name: machineName, settings: { printer_model: machineName, nozzle_diameter: 0.4, printable_height: 60 } },
        process: { name: processName, settings: { layer_height: 0.2, wall_loops: 2 } },
        filaments,
        selected: { machine: machineName, process: processName, filaments: filaments.map((item) => item.name) },
      },
    };
    const packageZip = exportRasterMouldPackageBrowser(mould, { title: 'Segmented proof', bedProfile, targetSlicer: 'creality' });
    const archiveText = new TextDecoder().decode(packageZip);
    assert.match(archiveText, /segmentation\.json/);
    assert.match(archiveText, /parts\/segmented\/positive-frame/);
    assert.match(archiveText, /parts\/segmented\/negative/);
    assert.match(archiveText, /parts\/segmented\/colour\/region-red/);
    assert.match(archiveText, /connectorInterfaces/);
    assert.match(archiveText, /print-plates\/plate-001\.3mf/);
    assert.match(archiveText, /assembly\/guia-montaje\.html/);
    assert.match(archiveText, /print-layout\.json/);
    assert.match(archiveText, /printability/);
    assert.match(archiveText, /concave-outline-polygon-distance/);
    assert.match(archiveText, /Contacto cama/);
    assert.match(archiveText, /assembly\/guia-montaje\.html/);
    const plateBytes = readStoredZipEntry(packageZip, 'print-plates/plate-001.3mf');
    const plateXml = new TextDecoder().decode(readStoredZipEntry(plateBytes, '3D/3dmodel.model'));
    const plateParts = plateXml;
    assert.match(plateXml, /Segmented proof/);
    const printLayout = JSON.parse(new TextDecoder().decode(readStoredZipEntry(packageZip, 'print-layout.json')));
    assert.ok(Object.keys(printLayout.placements ?? {}).length > 0, 'print-layout.json must include the placed components');
    assert.match(plateXml, /<item[^>]+transform=\"[^\"]+\"/, '3MF build items must retain their physical placement transform');
  } finally {
    segmentation.dispose();
    for (const solid of [male, frame, female, colour]) solid.delete();
  }
});

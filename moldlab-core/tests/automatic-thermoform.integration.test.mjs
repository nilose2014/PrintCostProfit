import test from 'node:test';
import assert from 'node:assert/strict';
import { inflateRawSync } from 'node:zlib';
import { analyzeRasterImage } from '../src/automatic/image-analysis.mjs';
import { buildAutomaticThermoformFromRaster, refreshAutomaticThermoformHardwarePreview, completeAutomaticThermoformTooling, measureRasterProjectBounds } from '../src/automatic/automatic-thermoform.mjs';
import { loadManifoldRuntime } from '../src/geometry/manifold-runtime.mjs';
import { exportAutomaticThermoform3mfBrowser, exportAutomaticThermoformKitBrowser } from '../src/export/browser-3mf.mjs';
import { createRasterMouldProject } from '../src/automatic/raster-mould.mjs';
import { createRegionCrossSection } from '../src/geometry/region-shape.mjs';
import { addThermoformAccessory } from '../src/hardware/accessory-config.mjs';
import { createInteractiveTwoSidedThermoformPreviewObjects } from '../../moldlab-workspace/thermoform-preview.mjs';
import { workflowContainsConfiguredHardware } from '../../moldlab-workspace/hardware-workflow-contract.mjs';

let runtimePromise;
const runtime = () => (runtimePromise ??= loadManifoldRuntime());
function rgba(width, height, pixelAt) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) data.set(pixelAt(x, y), (y * width + x) * 4);
  return data;
}

function storedZipEntries(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const decoder = new TextDecoder();
  const entries = new Map();
  let offset = 0;
  while (offset + 30 <= bytes.length && view.getUint32(offset, true) === 0x04034b50) {
    const method = view.getUint16(offset + 8, true);
    const compressedSize = view.getUint32(offset + 18, true);
    const uncompressedSize = view.getUint32(offset + 22, true);
    const nameLength = view.getUint16(offset + 26, true);
    const extraLength = view.getUint16(offset + 28, true);
    const nameStart = offset + 30;
    const dataStart = nameStart + nameLength + extraLength;
    const name = decoder.decode(bytes.subarray(nameStart, nameStart + nameLength));
    const compressed = bytes.subarray(dataStart, dataStart + compressedSize);
    const raw = method === 0 ? compressed : method === 8 ? new Uint8Array(inflateRawSync(compressed)) : null;
    assert.ok(raw, `ZIP entry ${name} uses supported compression`);
    assert.equal(raw.length, uncompressedSize, `ZIP entry ${name} has its declared length`);
    entries.set(name, raw);
    offset = dataStart + compressedSize;
  }
  return entries;
}

const quietOptions = {
  designName: 'Automatic workflow integration test', maxDimensionMm: 42,
  minDimensionMm: 20, reliefHeightMm: 2, sheetThicknessMm: 1.2,
  wallMm: 5, baseMm: 4, clearanceMm: 0.2,
  machineMode: 'multicolor', heightMode: 'color-steps', reliefMinHeightMm: 1.2, reliefMaxHeightMm: 2.8,
  draftMode: 'none', alignmentPins: false, fastenersEnabled: false,
  ventilationEnabled: false, vacuumChannelsEnabled: false, reinforcementEnabled: false,
};


test('raster project bounds scan very large contours without argument-stack expansion', () => {
  const contour = Array.from({ length: 250_000 }, (_, index) => [index - 125_000, (index % 17) - 8]);
  const bounds = measureRasterProjectBounds({ regions: [{ contour, holes: [[[ -4, -30 ], [ 4, -30 ], [ 4, 30 ], [ -4, 30 ]]] }] });
  assert.equal(bounds.pointCount, 250_004);
  assert.equal(bounds.minX, -125_000);
  assert.equal(bounds.maxX, 124_999);
  assert.equal(bounds.minY, -30);
  assert.equal(bounds.maxY, 30);
  assert.equal(Math.max(bounds.width, bounds.height), 249_999);
});

test('automatic mesh-margin setting controls the gap around the mesh without scaling the artwork', async () => {
  const width = 28, height = 22;
  const data = rgba(width, height, (x, y) => (x >= 4 && x <= 23 && y >= 3 && y <= 18)
    ? [80, 150, 90, 255] : [0, 0, 0, 0]);
  const analysis = analyzeRasterImage({ data, width, height, maxColors: 2, minRegionPixels: 1, minAlpha: 16 });
  const narrow = buildAutomaticThermoformFromRaster(await runtime(), analysis, { ...quietOptions, frameWidthMm: 2.5 });
  const wide = buildAutomaticThermoformFromRaster(await runtime(), analysis, { ...quietOptions, frameWidthMm: 7 });
  try {
    assert.equal(narrow.toolingDimensions.frameWidthMm, 2.5);
    assert.equal(wide.toolingDimensions.frameWidthMm, 7);
    assert.equal(narrow.project.metadata.nativeThermoformProduction.frameWidthMm, 2.5);
    assert.equal(wide.project.metadata.nativeThermoformProduction.frameWidthMm, 7);
    assert.ok(wide.project.plate.width > narrow.project.plate.width,
      'increasing the mesh margin increases only the exterior envelope');
    assert.deepEqual(narrow.project.regions[0].contour, wide.project.regions[0].contour,
      'the artwork contour and its requested size remain unchanged');
    assert.ok(Math.abs(narrow.project.metadata.automaticContourMm - (2.5 + narrow.toolingDimensions.anchorWallWidthMm)) < 1e-6);
    assert.ok(Math.abs(wide.project.metadata.automaticContourMm - (7 + wide.toolingDimensions.anchorWallWidthMm)) < 1e-6);
  } finally { narrow.dispose(); wide.dispose(); }
});

test('automatic raster workflow creates preview-ready pressed part and two valid tooling halves', async () => {
  const width = 32, height = 24;
  const data = rgba(width, height, (x, y) => {
    if (x < 14 && y < 20) return [236, 72, 80, 255];
    if (x >= 18 && y >= 4 && y < 22) return [55, 130, 220, 255];
    return [0, 0, 0, 0];
  });
  const analysis = analyzeRasterImage({ data, width, height, maxColors: 4, minRegionPixels: 2, minAlpha: 16 });
  assert.equal(analysis.summary.regionCount, 2);
  const result = buildAutomaticThermoformFromRaster(await runtime(), analysis, quietOptions);
  try {
    assert.equal(result.automaticWorkflow.status, 'ready');
    assert.equal(result.project.metadata.automaticContourMm, 4.85, 'automatic contour includes the 4 mm frame and 0.85 mm anchor wall');
    assert.ok(result.formedModel.bodies.some((body) => body.id === 'base'), 'the continuous silhouette perimeter must be part of the formed model');
    assert.equal(result.automaticWorkflow.stages.physicalPullAxis, 'complete', 'the default +Z build direction must be physically applied');
    assert.equal(result.automaticWorkflow.stages.toolReleaseReview, 'deferred');
    assert.equal(result.automaticWorkflow.readyForExport, true, 'advisory release warnings must not be treated as hard geometry blockers');
    assert.equal(result.automaticWorkflow.engine, 'MoldLab');
    assert.equal(result.automaticWorkflow.engineVersion, '2.63.0');
    assert.ok(result.automaticWorkflow.topologySummary);
    assert.ok(result.manufacturingIntegrity.release);
    assert.equal(result.manufacturingIntegrity.release.confidence, 'unavailable');
    assert.equal(result.smartToolingPlan.available, false);
    assert.equal(result.smartToolingPlan.candidateCount, undefined);
    assert.equal(result.smartToolingPlan.recommendedAxis, null);
    assert.ok(result.automaticWorkflow.smartToolingPlanSummary);
    assert.equal(result.automaticWorkflow.stages.toolReleaseReview, 'deferred');
    assert.equal(result.automaticWorkflow.regionCount, 2);
    assert.ok(result.formedModel.bodies.length >= 2);
    assert.equal(result.preview.forma.piezas.length, result.formedModel.bodies.length);
    assert.ok(result.preview.forma.piezas.every((piece) => piece.malla.vert instanceof Float32Array && piece.malla.tri instanceof Uint32Array && piece.malla.norm instanceof Float32Array));
    assert.ok(result.preview.colores.length >= 2);
    assert.ok(result.materialEstimate.totalVolumeCm3 > 0);
    assert.ok(result.materialEstimate.totalGrams > 0);
    assert.equal(result.materialEstimate.basis, '100-percent-solid-model-volume');
    assert.ok(result.manufacturingIntegrity && result.manufacturingIntegrity.ok);
    assert.equal(result.automaticWorkflow.manufacturingIntegrityStatus, "passed");
    assert.ok(result.qualityReport && Array.isArray(result.qualityReport.warnings));
    assert.equal(result.automaticPlan.engineVersion, '2.63.0');
    assert.equal(result.male.solid.status(), 'NoError');
    assert.equal(result.female.solid.status(), 'NoError');
    assert.ok(result.male.solid.volume() > 0);
    assert.ok(result.female.solid.volume() > 0);
    const assembly = await exportAutomaticThermoform3mfBrowser(result, { title: 'Automatic workflow test', bedSizeMm: 256 });
    const kit = await exportAutomaticThermoformKitBrowser(result, { title: 'Automatic workflow test', bedSizeMm: 256 });
    assert.equal(assembly[0], 0x50); assert.equal(assembly[1], 0x4b);
    assert.equal(kit[0], 0x50); assert.equal(kit[1], 0x4b);
    const kitFiles = storedZipEntries(kit);
    const manufacturingManifest = JSON.parse(new TextDecoder().decode(kitFiles.get('05_DOCUMENTACION/manufacturing.json')));
    const kitNames = Object.keys(manufacturingManifest);
    assert.ok(kit.length > 0, 'compressed manufacturing kit must be generated alongside the single-plate laminate 3MF');
    assert.ok(kitFiles.has('01_PROYECTO/01_Laminas.3mf'), 'kit must include the laminate plate as a standard single-plate 3MF');
    assert.ok(kitFiles.has('01_PROYECTO/02_Moldes_delanteros.3mf'), 'kit must include the front tooling as a separate single-plate 3MF');
    assert.ok(kitFiles.has('02_MATRICES/Macho_delantero.stl'));
    assert.ok(kitFiles.has('02_MATRICES/Hembra_delantera.stl'));
    assert.ok(kitFiles.has('05_DOCUMENTACION/manufacturing.json'));
    assert.ok(kitFiles.size < 20, 'compact kit must not duplicate dozens of colour-region STL files');
    assert.ok(kitNames.includes('materialEstimate'));
    assert.ok(kitNames.includes('rasterQuality'));
    assert.ok(kitNames.includes('automaticPlan'));
    assert.ok(kitNames.includes('smartToolingPlan'));
  } finally {
    result.dispose();
  }
});



test('automatic image moulds do not add optional M3 screw bosses unless explicitly enabled', async () => {
  const width = 24, height = 20;
  const data = rgba(width, height, (x, y) => (x >= 4 && x <= 19 && y >= 3 && y <= 16)
    ? [80, 150, 90, 255] : [0, 0, 0, 0]);
  const analysis = analyzeRasterImage({ data, width, height, maxColors: 2, minRegionPixels: 1, minAlpha: 16 });
  const settings = { ...quietOptions, alignmentPins: true };
  delete settings.fastenersEnabled;
  const result = buildAutomaticThermoformFromRaster(await runtime(), analysis, settings);
  try {
    assert.equal(result.metadata.screwBosses.length, 0, 'automatic moulds must not grow four unused screw bosses around the perimeter');
    assert.equal(result.metadata.alignmentPins.length, 4, 'default registration pins remain available when optional screw bosses are disabled');
    assert.equal(result.male.solid.status(), 'NoError');
    assert.equal(result.female.solid.status(), 'NoError');
  } finally { result.dispose(); }
});

test('automatic raster keeps Base separated from a backing frame with fasteners', async () => {
  const width = 32, height = 24;
  const data = rgba(width, height, (x, y) => {
    if (x < 14 && y < 20) return [236, 72, 80, 255];
    if (x >= 18 && y >= 4 && y < 22) return [55, 130, 220, 255];
    return [0, 0, 0, 0];
  });
  const analysis = analyzeRasterImage({ data, width, height, maxColors: 4, minRegionPixels: 2, minAlpha: 16 });
  const result = buildAutomaticThermoformFromRaster(await runtime(), analysis, {
    ...quietOptions,
    wallMm: 8,
    alignmentPins: true,
    alignmentPinMode: 'integrated',
    fastenersEnabled: true,
  });
  try {
    const base = result.multicolorComponents.find((component) => component.id === 'base' || component.name === 'Base');
    assert.ok(base, 'the image-derived perimeter/base body remains a separate colour object');
    const overlap = result.maleFrame.solid.intersect(base.solid);
    try {
      assert.equal(overlap.status(), 'NoError');
      assert.ok(overlap.volume() <= 1e-4, `Backing frame with fasteners overlaps Base by ${overlap.volume()} mm³`);
    } finally { overlap.delete(); }
    assert.equal(result.physicalManufacturingPreflight.ok, true, JSON.stringify(result.physicalManufacturingPreflight.errors));
  } finally { result.dispose(); }
});

test('automatic contour is a true 4 mm offset of an irregular silhouette, not a rectangular image frame', async () => {
  const width = 30, height = 30;
  const data = rgba(width, height, (x, y) => ((x >= 4 && x <= 24 && y >= 4 && y <= 10) || (x >= 4 && x <= 10 && y >= 4 && y <= 24))
    ? [230, 90, 50, 255] : [0, 0, 0, 0]);
  const analysis = analyzeRasterImage({ data, width, height, maxColors: 2, minRegionPixels: 1 });
  assert.equal(analysis.summary.regionCount, 1, 'L-shaped artwork should remain one connected silhouette');
  const result = buildAutomaticThermoformFromRaster(await runtime(), analysis, { ...quietOptions, machineMode: 'monocolor', heightMode: 'uniform' });
  const testRuntime = await runtime();
  let occupied = null, offset = null, band = null;
  try {
    const sections = result.project.regions.map((region) => createRegionCrossSection(testRuntime, region));
    // Runtime handles used for the independent geometric measurement are disposed below.
    occupied = sections.length === 1 ? sections[0] : testRuntime.CrossSection.union(sections);
    const contourMm = result.project.metadata.automaticContourMm;
    offset = occupied.offset(contourMm, 'Round', 2, 32);
    band = offset.subtract(occupied);
    const base = result.formedModel.bodies.find((body) => body.id === 'base');
    assert.ok(base, 'the automatic perimeter band must become its own printable base body');
    const expectedVolume = band.area() * result.project.plate.thickness;
    assert.ok(base.solid.volume() >= expectedVolume,
      'the continuous perimeter body must contain the full silhouette offset band; its additional volume is the integrated anchor wall');
    const sourcePoints = result.project.regions.flatMap((region) => region.contour);
    const sourceBounds = { minX: Math.min(...sourcePoints.map(([x]) => x)), maxX: Math.max(...sourcePoints.map(([x]) => x)), minY: Math.min(...sourcePoints.map(([, y]) => y)), maxY: Math.max(...sourcePoints.map(([, y]) => y)) };
    const baseBounds = base.solid.boundingBox();
    assert.ok(Math.abs((sourceBounds.minX - baseBounds.min[0]) - contourMm) < 0.15
      && Math.abs((baseBounds.max[0] - sourceBounds.maxX) - contourMm) < 0.15
      && Math.abs((sourceBounds.minY - baseBounds.min[1]) - contourMm) < 0.15
      && Math.abs((baseBounds.max[1] - sourceBounds.maxY) - contourMm) < 0.15,
    'the moulding frame must follow the actual irregular artwork silhouette with the configured outward offset');
    assert.ok(result.automaticWorkflow.readyForExport);
  } finally {
    try { band?.delete(); } catch {}
    try { offset?.delete(); } catch {}
    try { occupied?.delete(); } catch {}
    result.dispose();
  }
});


test('96-region four-colour raster builds 97 printable bodies and exports without a false blocking error', async () => {
  const columns = 12, rows = 8, cell = 13;
  const width = columns * cell, height = rows * cell;
  const data = new Uint8ClampedArray(width * height * 4);
  const colors = [[230, 70, 60], [50, 160, 80], [50, 110, 220], [235, 190, 40]];
  for (let row = 0; row < rows; row += 1) for (let column = 0; column < columns; column += 1) {
    const color = colors[(row * columns + column) % colors.length];
    for (let y = row * cell + 3; y < row * cell + 9; y += 1) for (let x = column * cell + 3; x < column * cell + 9; x += 1) {
      const offset = (y * width + x) * 4;
      data[offset] = color[0]; data[offset + 1] = color[1]; data[offset + 2] = color[2]; data[offset + 3] = 255;
    }
  }
  const analysis = analyzeRasterImage({ data, width, height, maxColors: 4, minRegionPixels: 1 });
  assert.equal(analysis.summary.regionCount, 96);
  const result = buildAutomaticThermoformFromRaster(await runtime(), analysis, {
    ...quietOptions, designName: '96-region regression', maxDimensionMm: 120,
    machineMode: 'multicolor', maxColorChannels: 4, heightMode: 'uniform',
  });
  try {
    assert.equal(result.automaticWorkflow.regionCount, 96);
    assert.equal(result.formedModel.bodies.length, 97, '96 colour regions plus one continuous silhouette band');
    assert.equal(result.preview.forma.piezas.length, 97);
    assert.equal(result.automaticWorkflow.readyForExport, true);
    assert.equal(result.qualityReport.errors.length, 0);
    assert.equal(result.manufacturingIntegrity.errors.length, 0);
    assert.equal(result.physicalManufacturingPreflight.errors.length, 0);
    assert.equal(result.physicalManufacturingPreflight.collisionAnalysis.truncated, false, 'a pixel-partitioned design must not exhaust the quadratic collision budget');
    assert.ok(result.physicalManufacturingPreflight.collisionAnalysis.skippedPairsByConstruction >= 9_000, 'region-to-region tests are safely omitted only for the exclusive raster partition');
    assert.ok(result.physicalManufacturingPreflight.collisionAnalysis.candidatePairs < 1_200, 'the backing frame is still checked against each printable region');
    const assembly = await exportAutomaticThermoform3mfBrowser(result, { title: '96-region regression', bedSizeMm: 256 });
    const kit = await exportAutomaticThermoformKitBrowser(result, { title: '96-region regression', bedSizeMm: 256 });
    assert.ok(assembly instanceof Uint8Array && assembly.length > 50_000);
    assert.ok(kit instanceof Uint8Array && kit.length > 0);
    const compactFiles = storedZipEntries(kit);
    const manufacturingJson = new TextDecoder().decode(compactFiles.get('05_DOCUMENTACION/manufacturing.json'));
    assert.match(manufacturingJson, /manufacturingIntegrity/);
    assert.ok(compactFiles.has('01_PROYECTO/01_Laminas.3mf'), 'large raster kit must export the laminate as its own standard 3MF');
    assert.ok(compactFiles.has('01_PROYECTO/02_Moldes_delanteros.3mf'), 'large raster kit must export tooling separately from the laminate');
  } finally { result.dispose(); }
});

test('automatic workflow honours configured depth and keeps a single channel for monochrome mode', async () => {
  const width = 18, height = 18;
  const data = rgba(width, height, (x, y) => (x > 2 && x < 15 && y > 2 && y < 15) ? [30 + x * 4, 80 + y * 3, 160, 255] : [0, 0, 0, 0]);
  const analysis = analyzeRasterImage({ data, width, height, maxColors: 3, minRegionPixels: 1 });
  const result = buildAutomaticThermoformFromRaster(await runtime(), analysis, { ...quietOptions, machineMode: 'monocolor', reliefHeightMm: 3.1, heightMode: 'uniform' });
  try {
    assert.equal(result.project.printMode, 'monocolor');
    assert.equal(result.project.channelCount, 1);
    assert.equal(result.automaticWorkflow.depthSource, 'configured-relief-height');
    assert.ok(result.project.regions.every((region) => Math.abs(region.height - 3.1) < 1e-6));
    assert.ok(result.preview.forma.piezas.length > 0);
  } finally {
    result.dispose();
  }
});


test('automatic raster project reduces source palette to the configured multicolour toolhead count', () => {
  const palette = [
    { color: '#F00000', rgb: [240, 0, 0], pixels: 100 },
    { color: '#D04000', rgb: [208, 64, 0], pixels: 80 },
    { color: '#00E000', rgb: [0, 224, 0], pixels: 90 },
    { color: '#0000E0', rgb: [0, 0, 224], pixels: 70 },
    { color: '#F0F0F0', rgb: [240, 240, 240], pixels: 60 },
  ];
  const rect = (x0, y0, x1, y1) => [[x0,y0],[x1,y0],[x1,y1],[x0,y1]];
  const regions = palette.map((entry, index) => ({
    id: `r${index}`, paletteIndex: index, color: entry.color, areaPixels: entry.pixels,
    areaPercent: 20, contoursPixel: [rect(2 + index * 9, 4, 8 + index * 9, 10)],
  }));
  const generated = createRasterMouldProject({ width: 52, height: 18, palette, regions }, {
    maxDimensionMm: 100, machineMode: 'multicolor', maxColorChannels: 2,
    reinforcementEnabled: false, ventilationEnabled: false, vacuumChannelsEnabled: false,
  });
  assert.equal(generated.project.printMode, 'multicolor');
  assert.equal(generated.project.channelCount, 2);
  assert.ok(generated.project.regions.every((region) => region.channel < 2));
  assert.equal(generated.source.originalColorCount, 5);
  assert.equal(generated.source.effectiveColorCount, 2);
  assert.equal(generated.source.mergedColorCount, 3);
  assert.ok(generated.notices.some((notice) => notice.includes('reduced from 5 colours to 2 print channels')));
});


test('automatic raster palette never exceeds four output channels and merges the remaining source colours', () => {
  const palette = [
    { color: '#F00000', rgb: [240, 0, 0], pixels: 100 },
    { color: '#D04000', rgb: [208, 64, 0], pixels: 80 },
    { color: '#00E000', rgb: [0, 224, 0], pixels: 90 },
    { color: '#0000E0', rgb: [0, 0, 224], pixels: 70 },
    { color: '#F0F0F0', rgb: [240, 240, 240], pixels: 60 },
    { color: '#D0D0D0', rgb: [208, 208, 208], pixels: 50 },
  ];
  const rect = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
  const regions = palette.map((entry, index) => ({ id: `cap-${index}`, paletteIndex: index, color: entry.color, areaPixels: entry.pixels, contoursPixel: [rect(2 + index * 8, 4, 7 + index * 8, 10)] }));
  const generated = createRasterMouldProject({ width: 56, height: 18, palette, regions }, {
    maxDimensionMm: 100, machineMode: 'multicolor', maxColorChannels: 8,
    reinforcementEnabled: false, ventilationEnabled: false, vacuumChannelsEnabled: false,
  });
  assert.equal(generated.project.channelCount, 4, 'legacy values above four must be safely clamped');
  assert.ok(generated.project.regions.every((region) => region.channel >= 0 && region.channel < 4));
  assert.equal(generated.source.originalColorCount, 6);
  assert.equal(generated.source.effectiveColorCount, 4);
  assert.equal(generated.source.mergedColorCount, 2);
  assert.equal(generated.source.channelColors.length, 4);
});

test('automatic workflow honours a selected pull axis and keeps geometry-orientation limits explicit', async () => {
  const width = 20, height = 16;
  const data = rgba(width, height, (x, y) => (x > 2 && x < 17 && y > 2 && y < 13) ? [60, 140, 210, 255] : [0, 0, 0, 0]);
  const analysis = analyzeRasterImage({ data, width, height, maxColors: 2, minRegionPixels: 1 });
  const result = buildAutomaticThermoformFromRaster(await runtime(), analysis, { ...quietOptions, pullDirection: 'x+', machineMode: 'monocolor' });
  try {
    assert.equal(result.smartToolingPlan.available, false);
    assert.equal(result.smartToolingPlan.selectedAxis, 'x+');
    assert.equal(result.automaticWorkflow.smartToolingPlanSummary.selectedAxis, 'x+');
    assert.match(result.smartToolingPlan.note, /comparison remains deferred/);
  } finally { result.dispose(); }
});

test('automatic workflow rebuilds self-touching raster contours in Manifold and keeps a warning instead of blocking export', async () => {
  const starHole = Array.from({ length: 5 }, (_, index) => {
    const vertex = [0, 2, 4, 1, 3][index];
    const angle = -Math.PI / 2 + (2 * Math.PI * vertex / 5);
    return [49 + 6 * Math.cos(angle), 16 + 6 * Math.sin(angle)];
  }).reverse();
  const analysis = {
    width: 64, height: 32,
    palette: [{ color: '#E04040', rgb: [224, 64, 64], pixels: 1000 }],
    regions: [
      { id: 'outer-bowtie', paletteIndex: 0, color: '#E04040', areaPixels: 300, areaPercent: 30, contoursPixel: [[[3,4],[24,28],[3,28],[24,4]]] },
      { id: 'star-hole', paletteIndex: 0, color: '#E04040', areaPixels: 700, areaPercent: 70, contoursPixel: [[[38,4],[60,4],[60,28],[38,28]], starHole] },
    ],
  };
  const result = buildAutomaticThermoformFromRaster(await runtime(), analysis, {
    ...quietOptions, maxDimensionMm: 100, minDimensionMm: 20,
    machineMode: 'monocolor', ventilationEnabled: false, vacuumChannelsEnabled: false,
  });
  try {
    assert.equal(result.automaticWorkflow.readyForExport, true);
    assert.equal(result.manufacturingIntegrity.errors.length, 0);
    const repaired = result.manufacturingIntegrity.warnings.filter((issue) => issue.repair === 'manifold-even-odd');
    assert.ok(repaired.length >= 1, 'self-crossing raster contours must report their Manifold even-odd repair');
    assert.ok(result.readiness.warnings.some((issue) => issue.repair === 'manifold-even-odd'));
    assert.equal(result.male.solid.status(), 'NoError');
    assert.equal(result.female.solid.status(), 'NoError');
    const kit = await exportAutomaticThermoformKitBrowser(result, { title: 'EvenOdd raster repair', bedSizeMm: 256 });
    assert.equal(kit[0], 0x50); assert.equal(kit[1], 0x4b);
    const contents = storedZipEntries(kit);
    const manufacturing = new TextDecoder().decode(contents.get('05_DOCUMENTACION/manufacturing.json'));
    assert.ok(manufacturing.includes('manufacturingIntegrity'));
    assert.ok(manufacturing.includes('manifold-even-odd'));
  } finally { result.dispose(); }
});


test('automatic raster image unions overlapping and nested holes for both matrices and the formed multicolour part', async () => {
  const rect = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
  const analysis = {
    width: 100, height: 100,
    palette: [{ color: '#ff0000', rgb: [255, 0, 0], pixels: 6400 }],
    regions: [{
      id: 'region-498', paletteIndex: 0, color: '#ff0000', areaPixels: 6400, areaPercent: 64,
      bounds: { width: 90, height: 90 },
      contoursPixel: [rect(5, 5, 95, 95), rect(20, 20, 60, 60).reverse(), rect(40, 40, 80, 80).reverse()],
    }],
    summary: { regionCount: 1, coveredPercent: 64, discardedRegions: 0 },
  };
  const result = buildAutomaticThermoformFromRaster(await runtime(), analysis, {
    ...quietOptions, maxDimensionMm: 100, machineMode: 'monocolor', splitForBed: false,
    ventilationEnabled: false, vacuumChannelsEnabled: false, fastenersEnabled: false,
    alignmentPins: false, reinforcementEnabled: false,
  });
  try {
    assert.equal(result.automaticWorkflow.engine, 'MoldLab');
    assert.equal(result.automaticWorkflow.engineVersion, '2.63.0');
    assert.equal(result.automaticWorkflow.readyForExport, true, 'a successful Manifold boolean union is repairable, not a blocking geometry failure');
    assert.ok(result.male.solid.volume() > 0 && result.female.solid.volume() > 0);
    assert.ok(result.formedModel.bodies.length > 0);
    const overlap = result.manufacturingIntegrity.warnings.find((warning) => warning.code === 'HOLES_OVERLAP');
    assert.equal(overlap?.repair, 'manifold-hole-union');
    assert.equal(result.manufacturingIntegrity.topology.overlappingHolePairs, 1);
    assert.ok(result.preview.forma.piezas.every((piece) => piece.malla.norm instanceof Float32Array));
    assert.equal(result.automaticWorkflow.stages.formedPart, 'complete');
    assert.equal(result.automaticWorkflow.stages.positiveTool, 'complete');
    assert.equal(result.automaticWorkflow.stages.negativeTool, 'complete');
  } finally { result.dispose(); }
});

test('four-colour raster fuses the rear neck into the frame and removes cross-colour overlaps', async () => {
  const width = 40, height = 32;
  const palette = [[220, 70, 70, 255], [50, 160, 80, 255], [40, 100, 210, 255], [230, 180, 40, 255]];
  const data = rgba(width, height, (x, y) => {
    if (x < 4 || x >= 36 || y < 4 || y >= 28) return [0, 0, 0, 0];
    const index = (x < 20 ? 0 : 1) + (y < 16 ? 0 : 2);
    return palette[index];
  });
  const analysis = analyzeRasterImage({ data, width, height, maxColors: 4, minRegionPixels: 2, minAlpha: 16 });
  assert.equal(analysis.summary.regionCount, 4);
  const result = buildAutomaticThermoformFromRaster(await runtime(), analysis, {
    ...quietOptions, machineMode: 'multicolor', heightMode: 'uniform',
    accessories: [{ tipo: 'cuello', dir: 90 }],
  });
  try {
    const rearBase = result.rearFormedModel.bodies.find((body) => body.id === 'rear-base');
    assert.ok(rearBase?.integratedHardware?.some((part) => part.accessoryRole === 'neck-rear'));
    assert.ok(Array.isArray(rearBase.carvedBodyIds), 'rear frame records any differently-coloured regions that required neck clearance cuts');
    assert.equal(result.previewParity.ok, true, 'the rear neck/frame union must preserve the exported preview geometry');
    assert.equal(result.previewParity.ok, true);
    assert.deepEqual(result.physicalManufacturingPreflight.errors, [], 'rear frame/neck union must not leave false interpenetration errors');
    assert.equal(result.automaticWorkflow.readyForExport, true, 'advisory warnings do not block a geometrically valid four-colour neck assembly');
  } finally { result.dispose(); }
});

test('raster workflow passes all configured hardware through Core solids, preview and 3MF export', async () => {
  const width = 32, height = 24;
  const data = rgba(width, height, (x, y) => (x >= 4 && x < 28 && y >= 4 && y < 20)
    ? [210, 110, 70, 255] : [0, 0, 0, 0]);
  const analysis = analyzeRasterImage({ data, width, height, maxColors: 2, minRegionPixels: 2, minAlpha: 16 });
  const accessories = [
    { tipo: 'argolla', dir: 90 }, { tipo: 'arito', dir: 270 }, { tipo: 'rosca', dir: 0 },
    { tipo: 'gancho', dir: 180 }, { tipo: 'cuello', dir: 90 }, { tipo: 'bisagra', dir: 270 },
    { tipo: 'grapa', dir: 45 }, { tipo: 'saliente', dir: 135 },
  ];
  const result = buildAutomaticThermoformFromRaster(await runtime(), analysis, { ...quietOptions, machineMode: 'monocolor', heightMode: 'uniform', accessories });
  try {
    const hardwareBodies = result.formedModel.bodies.filter((body) => body.hardware === true);
    const rearHardwareBodies = result.rearFormedModel?.bodies.filter((body) => body.hardware === true) ?? [];
    const rearBase = result.rearFormedModel?.bodies.find((body) => body.id === 'rear-base');
    assert.ok(hardwareBodies.length > 0);
    assert.ok(rearBase, 'the rear face keeps its own automatic contour/frame body');
    assert.equal(result.automaticWorkflow.hardware.count, hardwareBodies.length + rearHardwareBodies.filter((body) => String(body.accessoryRole || '').endsWith('-rear')).length + (rearBase.integratedHardware?.length ?? 0) + result.looseHardware.length, 'hardware count must include the fused rear neck half and removable hardware, not mirrored copies of the sheet');
    assert.ok(result.looseHardware.length > 0);
    assert.deepEqual(new Set(result.automaticWorkflow.hardware.types), new Set(accessories.map((item) => item.tipo)));
    const neckRoles = hardwareBodies.filter((body) => body.accessoryType === 'cuello').map((body) => body.accessoryRole);
    const rearNeckRoles = (rearBase.integratedHardware ?? []).filter((item) => item.accessoryType === 'cuello').map((item) => item.accessoryRole);
    assert.ok(neckRoles.includes('neck-front'), 'front sheet contains the front threaded-neck half');
    assert.ok(!neckRoles.includes('neck-rear'), 'rear neck must not be fused into the front sheet');
    assert.ok(rearNeckRoles.includes('neck-rear'), 'rear neck half is fused into the rear frame body, as in the legacy assembly');
    assert.ok(rearBase.solid.volume() > rearBase.integratedHardware[0].frameVolumeBeforeMm3, 'fusing the rear neck increases the rear frame volume');
    assert.ok(!rearHardwareBodies.some((body) => body.accessoryRole === 'neck-rear'), 'the rear half is not exported as a separate overlapping shell');
    assert.ok(hardwareBodies.some((body) => body.accessoryRole === 'hinge' && body.side === 'front'), 'front sheet carries its hinge knuckle');
    assert.ok(rearHardwareBodies.some((body) => body.accessoryRole === 'hinge-rear' && body.side === 'rear'), 'rear sheet carries the reflected hinge knuckle');
    assert.equal(result.preview.forma.piezas.length, result.formedModel.bodies.length,
      'formed-part preview must remain exactly aligned with printable front solids');
    assert.equal(result.preview.posterior.piezas.length, result.rearFormedModel.bodies.length,
      'rear formed-part preview must remain exactly aligned with printable rear solids');
    assert.equal(result.preview.hardwareAccessories.front.length,
      result.looseHardware.filter((body) => body.side !== 'rear').length);
    assert.equal(result.preview.hardwareAccessories.rear.length,
      result.looseHardware.filter((body) => body.side === 'rear').length);
    assert.equal(result.previewParity.ok, true, 'both front and rear previews must match the export solids');
    assert.equal(result.physicalManufacturingPreflight.ok, true, 'the physical preflight includes the rear face without bypassing real errors');
    assert.ok(result.physicalManufacturingPreflight.parts.some((part) => part.id === 'formed-part-rear'), 'the rear face is a separately inspected manufacturing part');
    for (const frontBody of result.formedModel.bodies.filter((body) => !['neck-front', 'hinge'].includes(body.accessoryRole))) {
      if (rearBase.absorbedBodyIds?.includes(`rear-${frontBody.id}`)) continue;
      const mirrored = result.rearFormedModel.bodies.find((body) => body.id === `rear-${frontBody.id}`);
      assert.ok(mirrored, `missing mirrored rear body for ${frontBody.id}`);
      if (frontBody.id === 'base' && rearBase.integratedHardware?.length) {
        assert.ok(mirrored.solid.volume() > frontBody.solid.volume(), 'rear base adds the fused rear threaded half and same-colour frame regions');
      } else if (rearBase.carvedBodyIds?.includes(`rear-${frontBody.id}`)) {
        assert.ok(mirrored.solid.volume() <= frontBody.solid.volume() && mirrored.solid.volume() > 0,
          `rear body ${mirrored.id} must have the neck overlap removed before export`);
      } else {
        assert.ok(Math.abs(mirrored.solid.volume() - frontBody.solid.volume()) <= Math.max(0.001, frontBody.solid.volume() * 1e-5),
          `rear body ${mirrored.id} must preserve the front body's volume`);
      }
    }
    for (const body of [...hardwareBodies, ...rearHardwareBodies, ...result.looseHardware]) {
      assert.equal(body.solid.status(), 'NoError');
      assert.ok(body.solid.volume() > 0);
    }
    const exported = await exportAutomaticThermoform3mfBrowser(result, { title: 'Hardware integration', bedSizeMm: 256 });
    assert.ok(exported instanceof Uint8Array);
    assert.ok(exported.length > 1000);
    const directEntries = storedZipEntries(exported);
    assert.ok(directEntries.has('3D/3dmodel.model'));
    const directModel = new TextDecoder().decode(directEntries.get('3D/3dmodel.model'));
    assert.match(directModel, /<basematerials id="1">/, 'portable direct laminate 3MF uses standard BaseMaterials colours');
    assert.match(directModel, /PCP:assembly">formed-part-front/);
    assert.match(directModel, /PCP:assembly">formed-part-rear/);
    assert.match(directModel, /<build>.*<item /s, 'portable laminate uses direct Core build items');
    assert.equal(directEntries.has('Metadata/model_settings.config'), false, 'portable 3MF does not carry incomplete slicer-private settings');
    const kit = await exportAutomaticThermoformKitBrowser(result, { title: 'Hardware kit', bedSizeMm: 256 });
    assert.ok(kit instanceof Uint8Array);
    assert.ok(kit.length > 1000);
    const kitContents = storedZipEntries(kit);
    assert.ok([...kitContents.keys()].some((name) => name.startsWith('03_HERRAJES/')), 'manufacturing kit must include the removable hardware STL folder');
    assert.ok(kitContents.has('02_MATRICES/Macho_posterior.stl'), 'kit must include the rear-face tooling');
    const laminateProject = storedZipEntries(kitContents.get('01_PROYECTO/01_Laminas.3mf'));
    const laminateModel = new TextDecoder().decode(laminateProject.get('3D/3dmodel.model'));
    assert.match(laminateModel, /PCP:assembly">formed-part-rear/, 'laminate 3MF must contain the rear formed face alongside the front face');
    assert.match(laminateModel, /<basematerials id="1">/, 'kit laminate uses standard core material colours');
    assert.equal(laminateProject.has('Metadata/model_settings.config'), false, 'kit laminate omits incomplete vendor-specific settings');
    const rearToolProject = storedZipEntries(kitContents.get('01_PROYECTO/03_Moldes_traseros.3mf'));
    const rearToolModel = new TextDecoder().decode(rearToolProject.get('3D/3dmodel.model'));
    assert.match(rearToolModel, /PCP:assembly">tooling-rear/, 'rear tooling is delivered in its own single-plate 3MF');
    assert.match(rearToolModel, /<build>.*<item /s, 'rear tooling 3MF contains printable build items');
    assert.equal(rearToolProject.has('Metadata/model_settings.config'), false, 'rear tooling portable 3MF omits incomplete slicer metadata');
  } finally { result.dispose(); }
});

test('96-region raster with threaded neck and hinge exports both complete faces without exhausting collision checks', async () => {
  const columns = 12, rows = 8, cell = 13;
  const width = columns * cell, height = rows * cell;
  const data = new Uint8ClampedArray(width * height * 4);
  const colors = [[230, 70, 60], [50, 160, 80], [50, 110, 220], [235, 190, 40]];
  for (let row = 0; row < rows; row += 1) for (let column = 0; column < columns; column += 1) {
    const color = colors[(row * columns + column) % colors.length];
    for (let y = row * cell + 3; y < row * cell + 9; y += 1) for (let x = column * cell + 3; x < column * cell + 9; x += 1) {
      const offset = (y * width + x) * 4;
      data[offset] = color[0]; data[offset + 1] = color[1]; data[offset + 2] = color[2]; data[offset + 3] = 255;
    }
  }
  const analysis = analyzeRasterImage({ data, width, height, maxColors: 4, minRegionPixels: 1 });
  assert.equal(analysis.summary.regionCount, 96);
  const result = buildAutomaticThermoformFromRaster(await runtime(), analysis, {
    ...quietOptions, designName: '96-region raster with neck and hinge', maxDimensionMm: 120,
    machineMode: 'multicolor', maxColorChannels: 4, heightMode: 'uniform',
    accessories: [{ tipo: 'cuello', dir: 90 }, { tipo: 'bisagra', dir: 270 }],
  });
  try {
    assert.equal(result.automaticWorkflow.regionCount, 96);
    assert.ok(result.formedModel.bodies.length >= 97);
    assert.ok(result.rearFormedModel?.bodies?.length >= 70, 'rear colour regions may be merged into the continuous frame when they share its channel; the complete rear face must still be represented');
    assert.ok(result.rearFormedModel?.bodies?.some((body) => body.id === 'rear-base' && body.integratedHardware?.length), 'the rear threaded connector must remain fused into the rear frame');
    assert.equal(result.previewParity.ok, true);
    assert.deepEqual(result.physicalManufacturingPreflight.errors, []);
    assert.equal(result.physicalManufacturingPreflight.collisionAnalysis.truncated, false);
    assert.ok(result.physicalManufacturingPreflight.collisionAnalysis.skippedPairsByConstruction > 9000);
    assert.ok(result.physicalManufacturingPreflight.parts.some((part) => part.id === 'formed-part'));
    assert.ok(result.physicalManufacturingPreflight.parts.some((part) => part.id === 'formed-part-rear'));
    assert.equal(result.automaticWorkflow.readyForExport, true);
    const assembly = await exportAutomaticThermoform3mfBrowser(result, { title: '96-region neck and hinge regression', bedSizeMm: 256 });
    const kit = await exportAutomaticThermoformKitBrowser(result, { title: '96-region neck and hinge regression', bedSizeMm: 256 });
    assert.ok(assembly instanceof Uint8Array && assembly.length > 100_000);
    assert.ok(kit instanceof Uint8Array && kit.length > 0);
    const assemblyFiles = storedZipEntries(assembly);
    const assemblyModelText = new TextDecoder().decode(assemblyFiles.get('3D/3dmodel.model'));
    assert.ok(assemblyFiles.has('3D/3dmodel.model'), 'the combined project must contain the 3MF model XML');
    assert.match(assemblyModelText, /formed-part-front/, 'the project must retain the front formed part');
    assert.match(assemblyModelText, /formed-part-rear/, 'the project must retain the rear formed part');
  } finally { result.dispose(); }
});


test('the actual Conector roscado add action builds both connector halves without forcing a hinge', async () => {
  const width = 24, height = 22;
  const data = rgba(width, height, (x, y) => (x >= 3 && x <= 20 && y >= 3 && y <= 18)
    ? [196, 86, 54, 255] : [0, 0, 0, 0]);
  const analysis = analyzeRasterImage({ data, width, height, maxColors: 2, minRegionPixels: 1 });
  const added = addThermoformAccessory([], 'cuello');
  assert.equal(added.ok, true);
  assert.deepEqual(added.items.map((item) => item.tipo), ['cuello']);
  const result = buildAutomaticThermoformFromRaster(await runtime(), analysis, {
    ...quietOptions, deferTooling: true, machineMode: 'monocolor', heightMode: 'uniform', accessories: added.items,
  });
  try {
    assert.equal(result.automaticWorkflow.previewReady, true);
    assert.deepEqual(new Set(result.automaticWorkflow.hardware.types), new Set(['cuello']));
    assert.equal(workflowContainsConfiguredHardware(result, added.items), true, 'the workspace guard accepts the real Core-generated front and rear connector meshes without a hinge');
    assert.ok(result.preview.forma.piezas.some((part) => part.accessoryRole === 'neck-front'));
    assert.equal(result.preview.forma.piezas.some((part) => part.accessoryRole === 'hinge'), false);
    assert.ok(result.preview.hardwareAccessories.rear.some((part) => part.accessoryRole === 'neck-rear'));
    assert.equal(result.preview.hardwareAccessories.rear.some((part) => part.accessoryRole === 'hinge-rear'), false);
  } finally { result.dispose(); }
});

test('hinge knuckles are present on front and rear faces while the threaded neck stays at the tip', async () => {
  const width = 24, height = 22;
  const data = rgba(width, height, (x, y) => (x >= 3 && x <= 20 && y >= 3 && y <= 18)
    ? [196, 86, 54, 255] : [0, 0, 0, 0]);
  const analysis = analyzeRasterImage({ data, width, height, maxColors: 2, minRegionPixels: 1 });
  const result = buildAutomaticThermoformFromRaster(await runtime(), analysis, {
    ...quietOptions,
    machineMode: 'monocolor',
    heightMode: 'uniform',
    accessories: [
      { id: 'neck-front-test', tipo: 'cuello', dir: 90, asa: 'reforzado' },
      { id: 'hinge-rear-test', tipo: 'bisagra', dir: 270 },
    ],
  });
  try {
    const front = result.formedModel.bodies;
    const rear = result.rearFormedModel?.bodies || [];
    assert.ok(front.some((body) => body.accessoryRole === 'neck-front'), 'front face must carry the front threaded half');
    assert.ok(front.some((body) => body.accessoryRole === 'hinge' && body.accessoryType === 'bisagra'), 'front face must carry its hinge knuckle');
    assert.ok(rear.some((body) => body.accessoryRole === 'hinge-rear'), 'rear face must carry the mirrored hinge knuckle');
    assert.ok(!rear.some((body) => body.accessoryRole === 'neck-front'), 'rear face must not duplicate the front neck half');
    assert.ok(rear.some((body) => body.integratedHardware?.some((part) => part.accessoryRole === 'neck-rear')),
      'rear neck half must remain integrated into the mating rear frame');
    assert.ok(result.looseHardware.some((body) => body.accessoryRole === 'hinge-pin-rear' && body.side === 'rear'));
    assert.ok(result.looseHardware.some((body) => body.accessoryRole === 'hinge-coupler-rear' && body.side === 'rear'));
    assert.ok(result.preview.forma.piezas.some((part) => part.accessoryRole === 'neck-front' && part.side === 'front'));
    assert.ok(result.preview.forma.piezas.some((part) => part.accessoryRole === 'hinge' && part.side === 'front'), 'front preview must show the hinge knuckle');
    assert.ok(result.preview.posterior.piezas.some((part) => part.accessoryRole === 'hinge-rear' && part.side === 'rear'));
    assert.equal(result.automaticWorkflow.rearFace.enabled, true);
    assert.equal(result.automaticWorkflow.hardware.components.find((part) => part.type === 'bisagra' && part.role === 'hinge')?.side, 'front');
    assert.equal(result.automaticWorkflow.hardware.components.find((part) => part.type === 'bisagra' && part.role === 'hinge-rear')?.side, 'rear');
  } finally {
    result.dispose();
  }
});


test('native Bambu laminate export carries the exact clone zone recipe, a normal contour profile and single-nozzle AMS mapping', async () => {
  const width = 96, height = 48;
  const palette = [
    [230, 30, 30, 255], [30, 100, 230, 255], [30, 180, 60, 255], [230, 180, 20, 255],
  ];
  const data = rgba(width, height, (x) => palette[Math.min(3, Math.floor(x / 24))]);
  const analysis = analyzeRasterImage({ data, width, height, maxColors: 4, minRegionPixels: 1 });
  assert.equal(analysis.summary.regionCount, 4);
  const result = buildAutomaticThermoformFromRaster(await runtime(), analysis, {
    ...quietOptions,
    designName: 'Clone-compatible 4-channel laminate',
    maxDimensionMm: 84,
    machineMode: 'multicolor',
    maxColorChannels: 4,
    heightMode: 'color-steps',
    reliefMinHeightMm: 2,
    reliefMaxHeightMm: 3.2,
    frameWidthMm: 3,
    frameThicknessMm: 1,
    anchorWallWidthMm: 0.85,
    anchorWallHeightMm: 3,
    reinforcementEnabled: false,
  });
  try {
    assert.ok(Array.isArray(result.nativePrintZones) && result.nativePrintZones.length >= 4,
      'the automatic workflow must preserve Core-generated laminate, colour and border modifier meshes');
    const bedProfile = {
      printer: 'Bambu Lab A1 0.4 nozzle',
      slicer: 'bambu',
      minX: 0, minY: 0, maxX: 256, maxY: 256,
      width: 256, depth: 256,
      safe: { minX: 8, minY: 8, maxX: 248, maxY: 248, width: 240, depth: 240 },
      polygon: [{ x: 0, y: 0 }, { x: 256, y: 0 }, { x: 256, y: 256 }, { x: 0, y: 256 }],
      activeProfiles: {
        schema: 'pcp-active-slicer-presets-1.0',
        complete: true,
        selected: {
          machine: 'Bambu Lab A1 0.4 nozzle',
          process: '0.20mm Standard @BBL A1',
          filaments: Array.from({ length: 4 }, () => 'Generic PLA @BBL A1'),
        },
        machine: {
          name: 'Bambu Lab A1 0.4 nozzle',
          settings: {
            printer_model: 'Bambu Lab A1',
            nozzle_diameter: ['0.4'],
            printable_height: 256,
            printer_extruder_id: ['1'],
            single_extruder_multi_material: '1',
          },
        },
        process: {
          name: '0.20mm Standard @BBL A1',
          settings: {
            layer_height: 0.2,
            wall_loops: 2,
            wall_generator: 'classic',
            top_shell_layers: 5,
            bottom_shell_layers: 3,
            sparse_infill_pattern: 'gyroid',
            sparse_infill_density: '15%',
          },
        },
        filaments: Array.from({ length: 4 }, (_, index) => ({
          name: 'Generic PLA @BBL A1',
          settings: {
            filament_id: 'GFL99',
            filament_type: ['PLA'],
            filament_vendor: ['Generic'],
            nozzle_temperature: ['220'],
            bed_temperature: ['55'],
            filament_flow_ratio: ['0.98'],
          },
        })),
      },
    };
    const archive = storedZipEntries(await exportAutomaticThermoform3mfBrowser(result, {
      title: 'Clone-compatible 4-channel laminate',
      bedProfile,
      targetSlicer: 'bambu',
    }));
    const projectSettings = JSON.parse(new TextDecoder().decode(archive.get('Metadata/project_settings.config')));
    const modelSettings = new TextDecoder().decode(archive.get('Metadata/model_settings.config'));

    // Match the supplied manufacturing reference: a 0.20 mm A1 process, ordinary
    // two-wall contour, four RGB filament colours, all AMS slots on extruder 1.
    assert.equal(projectSettings.print_settings_id, '0.20mm Standard @BBL A1');
    assert.equal(projectSettings.layer_height, 0.2);
    assert.equal(projectSettings.wall_loops, 2);
    assert.equal(projectSettings.wall_generator, 'classic');
    assert.deepEqual(projectSettings.filament_self_index, ['1', '2', '3', '4']);
    assert.deepEqual(projectSettings.filament_map, ['1', '1', '1', '1']);
    assert.deepEqual(projectSettings.filament_colour_type, ['0', '0', '0', '0']);
    assert.ok(projectSettings.filament_colour.every((colour) => /^#[0-9A-F]{6}$/i.test(colour)));
    assert.equal(Object.hasOwn(projectSettings, 'from'), false);

    const modifierParts = [...modelSettings.matchAll(/<part\b([^>]*)>([\s\S]*?)<\/part>/g)]
      .filter((match) => /subtype="modifier_part"/.test(match[1]))
      .map((match) => match[2]);
    assert.equal(modifierParts.length, result.nativePrintZones.filter((zone) => zone.tipo === 'borde' || zone.tipo === 'lamina' || zone.lamina === true || Number(zone.paredes ?? 0) > 1).length,
      'only the clone-compatible sheet/border and 2/3-wall colour zones become native modifiers');
    const metadataOf = (part) => Object.fromEntries([...part.matchAll(/<metadata key="([^"]+)" value="([^"]*)"\/>/g)].map((match) => [match[1], match[2]]));
    const modifiers = modifierParts.map(metadataOf);
    const border = modifiers.find((meta) => meta.name === 'Zona borde');
    const laminate = modifiers.find((meta) => meta.name === 'Zona lámina');
    assert.ok(border, 'the structural outline/frame must be a dedicated modifier');
    assert.ok(laminate, 'the open-shell laminate infill must be a dedicated modifier');
    assert.equal(border.wall_loops, '3');
    assert.equal(border.top_shell_layers, '3');
    assert.equal(border.bottom_shell_layers, '2');
    assert.equal(border.sparse_infill_density, '40%');
    assert.equal(Object.hasOwn(border, 'sparse_infill_pattern'), false,
      'the clone leaves the border infill pattern inherited from the standard process');
    assert.equal(laminate.wall_loops, '0');
    assert.equal(laminate.sparse_infill_pattern, 'honeycomb');
    assert.equal(laminate.sparse_infill_density, '30%');
    assert.equal(laminate.top_shell_layers, '0');
    assert.equal(laminate.bottom_shell_layers, '0');
    const colourModifiers = modifiers.filter((meta) => !['Zona borde', 'Zona lámina'].includes(meta.name));
    assert.ok(colourModifiers.length >= 2, 'raised colour regions keep their own per-region modifier settings');
    for (const meta of colourModifiers) {
      assert.ok(['2', '3'].includes(meta.wall_loops), "raised colours use the clone two/three wall recipe");
      assert.ok(['honeycomb', 'gyroid'].includes(meta.sparse_infill_pattern));
      assert.equal(meta.sparse_infill_density, '40%');
      assert.equal(meta.top_shell_layers, '0');
      assert.equal(meta.bottom_shell_layers, '0');
    }
    const normalParts = [...modelSettings.matchAll(/<part\b([^>]*)>([\s\S]*?)<\/part>/g)].filter((match) => /subtype="normal_part"/.test(match[1]));
    assert.ok(normalParts.length > 0, 'printable colour/outline geometry remains normal_part rather than a modifier');
    const normalMetadata = normalParts.map((match) => metadataOf(match[2]));
    assert.ok(normalMetadata.some((meta) => meta.extruder && !Object.hasOwn(meta, 'wall_loops')
      && !Object.hasOwn(meta, 'top_shell_layers') && !Object.hasOwn(meta, 'bottom_shell_layers')),
    'the normal contour must inherit the selected process profile, not a zone override');
  } finally {
    result.dispose();
  }
});


test('incremental hardware refresh reuses the already-built formed solids and rebuilds only accessory preview meshes', async () => {
  const width = 32, height = 24;
  const data = rgba(width, height, (x, y) => {
    if (x >= 4 && x <= 25 && y >= 4 && y <= 18) return [230, 92, 70, 255];
    return [0, 0, 0, 0];
  });
  const analysis = analyzeRasterImage({ data, width, height, maxColors: 2, minRegionPixels: 2, minAlpha: 16 });
  const result = buildAutomaticThermoformFromRaster(await runtime(), analysis, {
    ...quietOptions, deferTooling: true, accessories: [],
  });
  try {
    assert.equal(result.automaticWorkflow.previewReady, true);
    assert.equal(result.automaticWorkflow.toolingReady, false);
    const baseBodies = result.formedModel.bodies.filter((body) => body.hardware !== true);
    const baseSolidRefs = new Map(baseBodies.map((body) => [body.id, body.solid]));
    const originalBasePreview = result.preview.forma.piezas.filter((piece) => piece.herraje !== true);
    const originalBaseBuffers = new Map(originalBasePreview.map((piece) => [piece.id, piece.malla.vert]));
    const initialViewerObjects = createInteractiveTwoSidedThermoformPreviewObjects(
      originalBasePreview, [], result.preview.colores,
    );
    assert.ok(initialViewerObjects.length > 0, 'Step 3 must have a visible base mesh before any accessory is selected');
    assert.ok(initialViewerObjects.every((object) => object.mesh.vert instanceof Float32Array
      && object.mesh.tri instanceof Uint32Array), 'the initial base mesh must satisfy the WebGL viewer contract');
    assert.ok(initialViewerObjects.every((object) => object.hardwarePreview !== true), 'the initial base mesh is independent of accessory selection');

    refreshAutomaticThermoformHardwarePreview(result, [{ tipo: 'argolla', dir: 90 }]);
    assert.equal(result.automaticWorkflow.previewReady, true);
    assert.equal(result.automaticWorkflow.toolingReady, false);
    assert.equal(result.automaticWorkflow.hardware.count, 1);
    assert.ok(result.formedModel.bodies.some((body) => body.hardware === true));
    for (const body of result.formedModel.bodies.filter((item) => item.hardware !== true)) {
      assert.strictEqual(body.solid, baseSolidRefs.get(body.id), `base solid ${body.id} must be reused, not rebuilt`);
    }
    for (const piece of result.preview.forma.piezas.filter((item) => item.herraje !== true)) {
      assert.strictEqual(piece.malla.vert, originalBaseBuffers.get(piece.id), `base preview buffer ${piece.id} must be reused`);
    }
    assert.equal(result._deferredConstruction.nativeDesign.opciones.accesorios.length, 1);
    assert.ok(result._hardwarePreviewDelta?.pieces?.some((piece) => piece.herraje === true));

    // A second update replaces only accessory solids; the original colour bodies
    // and their transferred preview buffers remain the same object identities.
    refreshAutomaticThermoformHardwarePreview(result, [{ tipo: 'argolla', dir: 90 }, { tipo: 'gancho', dir: 270 }]);
    assert.equal(result.automaticWorkflow.hardware.count, 2);
    for (const body of result.formedModel.bodies.filter((item) => item.hardware !== true)) {
      assert.strictEqual(body.solid, baseSolidRefs.get(body.id));
    }
    assert.equal(result._deferredConstruction.nativeDesign.opciones.accesorios.length, 2);
    assert.equal(result.preview.forma.piezas.filter((piece) => piece.herraje === true).length, result.automaticWorkflow.hardware.count);
  } finally {
    result.dispose();
  }
});

test('deferred hardware preview includes front fittings, loose pins and rear hardware for live interaction', async () => {
  const width = 32, height = 24;
  const data = rgba(width, height, (x, y) => (x >= 4 && x <= 27 && y >= 4 && y <= 19)
    ? [216, 104, 66, 255] : [0, 0, 0, 0]);
  const analysis = analyzeRasterImage({ data, width, height, maxColors: 2, minRegionPixels: 2, minAlpha: 16 });
  const accessories = [
    { id: 'neck-preview', tipo: 'cuello', dir: 90 },
    { id: 'hinge-preview', tipo: 'bisagra', dir: 270 },
  ];
  const result = buildAutomaticThermoformFromRaster(await runtime(), analysis, {
    ...quietOptions, deferTooling: true, machineMode: 'monocolor', heightMode: 'uniform', accessories,
  });
  try {
    const front = result.preview.forma.piezas.filter((piece) => piece.herraje === true);
    const rear = result.preview.hardwareAccessories?.rear ?? [];
    const looseFront = result.preview.hardwareAccessories?.front ?? [];
    assert.ok(front.some((piece) => piece.accessoryRole === 'neck-front' && piece.accessoryIndex === 0));
    assert.ok(front.some((piece) => piece.accessoryRole === 'hinge' && piece.accessoryIndex === 1));
    assert.ok(rear.some((piece) => piece.accessoryRole === 'neck-rear' && piece.side === 'rear'));
    assert.ok(rear.some((piece) => piece.accessoryRole === 'hinge-rear' && piece.side === 'rear'));
    assert.ok(rear.some((piece) => piece.accessoryRole === 'hinge-pin-rear' && piece.side === 'rear'));
    assert.ok(rear.some((piece) => piece.accessoryRole === 'hinge-coupler-rear' && piece.side === 'rear'));
    const averageY = (piece) => {
      const vertices = piece?.malla?.vert;
      if (!(vertices instanceof Float32Array) || vertices.length < 3) return NaN;
      let total = 0, count = 0;
      for (let index = 1; index < vertices.length; index += 3) { total += vertices[index]; count += 1; }
      return total / count;
    };
    const frontNeck = front.find((piece) => piece.accessoryRole === 'neck-front');
    const rearNeck = rear.find((piece) => piece.accessoryRole === 'neck-rear');
    const foldY = Number(result.automaticWorkflow?.rearFace?.axis?.p?.[1]);
    assert.ok(Number.isFinite(foldY), 'the rear face exposes the mechanical hinge fold line');
    assert.ok(averageY(frontNeck) > foldY, 'the front threaded neck remains above the lower hinge');
    assert.ok(averageY(rearNeck) < foldY, 'the reflected rear threaded neck moves below the hinge line');
    assert.ok(looseFront.every((piece) => piece.herraje === true && piece.accessoryIndex !== undefined));
    assert.ok(front.every((piece) => piece.malla.vert instanceof Float32Array && piece.malla.tri instanceof Uint32Array));
    assert.ok(rear.every((piece) => piece.malla.vert instanceof Float32Array && piece.malla.tri instanceof Uint32Array));

    refreshAutomaticThermoformHardwarePreview(result, accessories);
    const delta = result._hardwarePreviewDelta;
    assert.ok(delta.pieces.some((piece) => piece.accessoryRole === 'neck-front'));
    assert.ok(delta.pieces.some((piece) => piece.accessoryRole === 'hinge'));
    assert.ok(delta.rearPieces.some((piece) => piece.accessoryRole === 'neck-rear'));
    assert.ok(delta.rearPieces.some((piece) => piece.accessoryRole === 'hinge-pin-rear'));
    assert.ok(result.preview.hardwareAccessories.rear.some((piece) => piece.accessoryRole === 'hinge-coupler-rear'));
    assert.equal(result.automaticWorkflow.previewReady, true);
    assert.equal(result.automaticWorkflow.toolingReady, false);
  } finally {
    result.dispose();
  }
});


test('deferred hardware preview survives final tooling completion with accessory meshes on both faces', async () => {
  const width = 32, height = 24;
  const data = rgba(width, height, (x, y) => (x >= 4 && x <= 27 && y >= 4 && y <= 19)
    ? [208, 96, 58, 255] : [0, 0, 0, 0]);
  const analysis = analyzeRasterImage({ data, width, height, maxColors: 2, minRegionPixels: 2, minAlpha: 16 });
  const accessories = [
    { id: 'neck-final-preview', tipo: 'cuello', dir: 90 },
    { id: 'hinge-final-preview', tipo: 'bisagra', dir: 270 },
  ];
  const result = buildAutomaticThermoformFromRaster(await runtime(), analysis, {
    ...quietOptions, deferTooling: true, machineMode: 'monocolor', heightMode: 'uniform', accessories,
  });
  try {
    assert.equal(result.automaticWorkflow.toolingReady, false);
    assert.ok(result.preview.hardwareAccessories?.rear?.length, 'deferred preview must retain rear accessory-only meshes');
    completeAutomaticThermoformTooling(result, { ...quietOptions });
    assert.equal(result.automaticWorkflow.toolingReady, true, 'final tooling must complete exactly once');
    assert.equal(workflowContainsConfiguredHardware(result, accessories), true, 'the connector guard also accepts the completed rear frame with its integrated rear neck');
    assert.equal(result.previewParity.ok, true, 'detachable preview accessories must not break formed-solid export parity');
    assert.ok(result.preview.posterior.piezas.some((piece) => piece.accessoryRole === 'hinge-rear'), 'rear hinge knuckle remains part of the printable rear face');
    assert.ok(result.preview.hardwareAccessories.front.every((piece) => piece.herraje === true), 'front loose hardware is preserved for the final viewer');
    assert.ok(result.preview.hardwareAccessories.rear.every((piece) => piece.herraje === true), 'rear loose pins and couplers are preserved for the final viewer');
    assert.ok(result.preview.hardwareAccessories.rear.some((piece) => piece.accessoryRole === 'hinge-pin-rear'));
    assert.ok(result.preview.hardwareAccessories.rear.some((piece) => piece.accessoryRole === 'hinge-coupler-rear'));
    const assembly = await exportAutomaticThermoform3mfBrowser(result, { title: 'Deferred hardware completion', bedSizeMm: 220 });
    assert.ok(assembly instanceof Uint8Array && assembly.length > 10_000, 'final 3MF export keeps the completed hardware assembly intact');
  } finally {
    result.dispose();
  }
});


test('automatic tooling resolves pin flange and base dependencies without widening the user mould margin', async () => {
  const width = 24, height = 20;
  const data = rgba(width, height, (x, y) => (x >= 4 && x <= 19 && y >= 3 && y <= 16)
    ? [80, 150, 90, 255] : [0, 0, 0, 0]);
  const analysis = analyzeRasterImage({ data, width, height, maxColors: 2, minRegionPixels: 1, minAlpha: 16 });
  const settings = {
    ...quietOptions,
    wallMm: 2.5,
    baseMm: 4,
    frameWidthMm: 4,
    anchorWallWidthMm: 0.85,
    alignmentPins: true,
    pinDiameterMm: 6,
    alignmentPinClearanceMm: 0.4,
    pinHeightMm: 9,
  };
  const result = buildAutomaticThermoformFromRaster(await runtime(), analysis, settings);
  try {
    const dimensions = result.toolingDimensions;
    assert.equal(result.project.tooling.alignmentPinMode, 'separate');
    assert.ok(dimensions, 'the resolved dependent dimensions must be retained for diagnostics');
    assert.ok(dimensions.pinFlangeWidthMm >= dimensions.requiredPinFlangeMm,
      `the combined frame and anchor wall must support the pin bores (${dimensions.pinFlangeWidthMm} < ${dimensions.requiredPinFlangeMm})`);
    assert.ok(dimensions.anchorWallWidthMm > settings.anchorWallWidthMm,
      'only the structural anchor band grows; the independent mould-margin setting remains unchanged');
    assert.equal(dimensions.wallMm, 2.5);
    assert.ok(dimensions.baseMm >= settings.pinHeightMm + 1.2,
      'the base grows automatically to preserve a floor beneath the deeper loose-pin seats');
    assert.equal(result.readiness.ok, true, JSON.stringify(result.readiness.errors));
    assert.equal(result.automaticWorkflow.readyForExport, true, JSON.stringify(result.automaticWorkflow.reviewSummary));
    assert.ok(dimensions.pinGridInsetMm > dimensions.gridMarginMm,
      'pin centres must be positioned inside the structural flange, not on the outside of its edge');
  } finally { result.dispose(); }
});
